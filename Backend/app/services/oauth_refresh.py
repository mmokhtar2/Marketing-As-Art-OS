"""
OAuth access-token refresh for connected platforms.

Before this module only Google refreshed its tokens. Every other connection
(TikTok, X, Pinterest, LinkedIn, HubSpot, Zoho, Salesforce) worked until its
access token expired — typically one to two hours — and then failed until the
user reconnected by hand.

`ensure_fresh()` is called whenever a stored token is read. It refreshes when
the token is inside REFRESH_SKEW of expiry, persists the result through the
caller's `save` callback, and otherwise reports `needs_reconnect` so the UI can
say "reconnect" instead of failing somewhere downstream.

Providers that issue NO refresh token (Meta: a 60-day long-lived token) cannot
be refreshed silently; they are reported as needing reconnection once expired.
"""
from __future__ import annotations

import base64
import json
import logging
import os
from datetime import datetime, timedelta, timezone
from typing import Any, Awaitable, Callable, Optional

import httpx

logger = logging.getLogger("maa.oauth")

REFRESH_SKEW = timedelta(minutes=5)

# auth: "body"  -> client id/secret sent as form fields
#       "basic" -> HTTP Basic client authentication
PROVIDERS: dict[str, dict] = {
    "tiktok": {
        "token_url": "https://open.tiktokapis.com/v2/oauth/token/",
        "id_env": "TIKTOK_APP_ID", "secret_env": "TIKTOK_APP_SECRET",
        "auth": "body", "id_field": "client_key",
    },
    "twitter": {
        "token_url": "https://api.twitter.com/2/oauth2/token",
        "id_env": "TWITTER_CLIENT_ID", "secret_env": "TWITTER_CLIENT_SECRET",
        "auth": "basic", "send_client_id": True,
    },
    "pinterest": {
        "token_url": "https://api.pinterest.com/v5/oauth/token",
        "id_env": "PINTEREST_APP_ID", "secret_env": "PINTEREST_APP_SECRET",
        "auth": "basic",
    },
    "linkedin": {
        "token_url": "https://www.linkedin.com/oauth/v2/accessToken",
        "id_env": "LINKEDIN_CLIENT_ID", "secret_env": "LINKEDIN_CLIENT_SECRET",
        "auth": "body",
    },
    "hubspot": {
        "token_url": "https://api.hubapi.com/oauth/v1/token",
        "id_env": "HUBSPOT_CLIENT_ID", "secret_env": "HUBSPOT_CLIENT_SECRET",
        "auth": "body",
    },
    "zoho": {
        "token_url": "https://accounts.zoho.com/oauth/v2/token",
        "id_env": "ZOHO_CLIENT_ID", "secret_env": "ZOHO_CLIENT_SECRET",
        "auth": "body",
    },
    "salesforce": {
        "token_url": "https://login.salesforce.com/services/oauth2/token",
        "id_env": "SALESFORCE_CLIENT_ID", "secret_env": "SALESFORCE_CLIENT_SECRET",
        "auth": "body",
    },
}
# Same app, same token endpoint.
PROVIDERS["tiktok_ads"] = PROVIDERS["tiktok"]

# Providers whose tokens cannot be refreshed without the user.
NO_REFRESH = {"meta", "facebook", "instagram", "whatsapp", "shopline"}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _parse(ts: Any) -> Optional[datetime]:
    if not ts:
        return None
    try:
        dt = datetime.fromisoformat(str(ts).replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _extra(token: dict) -> dict:
    extra = token.get("extra")
    if isinstance(extra, dict):
        return extra
    if isinstance(extra, str) and extra:
        try:
            return json.loads(extra)
        except json.JSONDecodeError:
            return {}
    return {}


def expires_at(token: dict) -> Optional[datetime]:
    """When the access token stops working, or None if that is not known."""
    extra = _extra(token)
    explicit = _parse(token.get("expires_at") or extra.get("expires_at"))
    if explicit:
        return explicit
    expires_in = token.get("expires_in") or extra.get("expires_in")
    connected = _parse(token.get("connected_at"))
    try:
        if expires_in and connected:
            return connected + timedelta(seconds=int(expires_in))
    except (TypeError, ValueError):
        pass
    return None


def with_expiry(token_data: dict, now: Optional[datetime] = None) -> dict:
    """Stamp an absolute `expires_at` on a token response that only carries
    the relative `expires_in`, so expiry survives being stored and reloaded."""
    out = dict(token_data)
    try:
        if out.get("expires_in") and not out.get("expires_at"):
            out["expires_at"] = ((now or _now()) + timedelta(seconds=int(out["expires_in"]))).isoformat()
    except (TypeError, ValueError):
        pass
    return out


def status(provider: str, token: Optional[dict], now: Optional[datetime] = None) -> dict:
    """Connection state for the integrations screen."""
    if not token:
        return {"connected": False, "needs_reconnect": False, "expires_at": None}
    now = now or _now()
    exp = expires_at(token)
    refreshable = bool(token.get("refresh_token")) and provider in PROVIDERS
    expired = bool(exp and exp <= now)
    return {
        "connected": not (expired and not refreshable),
        "needs_reconnect": expired and not refreshable,
        "expires_at": exp.isoformat() if exp else None,
        "auto_refresh": refreshable,
    }


async def refresh(provider: str, refresh_token: str,
                  client: Optional[httpx.AsyncClient] = None,
                  token_url: Optional[str] = None) -> dict:
    """Exchange a refresh token for a new access token. Raises on failure."""
    cfg = PROVIDERS.get(provider)
    if not cfg:
        raise ValueError(f"{provider} does not support token refresh")
    client_id = os.getenv(cfg["id_env"], "")
    client_secret = os.getenv(cfg["secret_env"], "")
    if not client_id or not client_secret:
        raise RuntimeError(f"{cfg['id_env']} / {cfg['secret_env']} not configured")

    data = {"grant_type": "refresh_token", "refresh_token": refresh_token}
    headers = {"Content-Type": "application/x-www-form-urlencoded"}
    if cfg["auth"] == "basic":
        basic = base64.b64encode(f"{client_id}:{client_secret}".encode()).decode()
        headers["Authorization"] = f"Basic {basic}"
        if cfg.get("send_client_id"):
            data["client_id"] = client_id
    else:
        data[cfg.get("id_field", "client_id")] = client_id
        data["client_secret"] = client_secret

    own = client is None
    client = client or httpx.AsyncClient(timeout=20)
    try:
        resp = await client.post(token_url or cfg["token_url"], data=data, headers=headers)
    finally:
        if own:
            await client.aclose()
    if resp.status_code >= 400:
        # Never log the response body: some providers echo the token in errors.
        raise RuntimeError(f"{provider} token refresh failed (HTTP {resp.status_code})")
    body = resp.json()
    if not body.get("access_token"):
        raise RuntimeError(f"{provider} token refresh returned no access_token")
    # Some providers rotate the refresh token, others omit it and expect the
    # old one to be reused.
    body.setdefault("refresh_token", refresh_token)
    return with_expiry(body)


async def ensure_fresh(provider: str, token: Optional[dict],
                       save: Callable[[dict], Awaitable[None]],
                       now: Optional[datetime] = None,
                       client: Optional[httpx.AsyncClient] = None,
                       token_url: Optional[str] = None) -> Optional[dict]:
    """Return a usable token row, refreshing it first when it is about to expire.

    Never raises: a failed refresh returns the token marked `needs_reconnect`
    (when it has actually expired) so the caller can report that precisely.
    """
    if not token:
        return None
    now = now or _now()
    exp = expires_at(token)
    if exp is None or exp - now > REFRESH_SKEW:
        return token
    refresh_token = token.get("refresh_token")
    if not refresh_token or provider not in PROVIDERS:
        if exp <= now:
            return {**token, "needs_reconnect": True}
        return token
    try:
        fresh = await refresh(provider, refresh_token, client=client, token_url=token_url)
    except Exception as e:  # noqa: BLE001
        logger.warning("[OAuth] %s refresh failed: %s", provider, e)
        if exp <= now:
            return {**token, "needs_reconnect": True}
        return token
    merged = {**_extra(token), **fresh}
    try:
        await save(merged)
    except Exception as e:  # noqa: BLE001
        logger.warning("[OAuth] %s refreshed token could not be saved: %s", provider, e)
    logger.info("[OAuth] %s access token refreshed", provider)
    return {**token, **fresh, "needs_reconnect": False}
