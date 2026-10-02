"""
Store data from Shopify and WooCommerce.

Both stores could be "connected" before this module, but the connection kept
only a SHA-256 hash of the key, so the server could never call the store
again: nothing was ever pulled. Credentials are now encrypted (Fernet, key
in MAA_CREDENTIAL_KEY) so they can be used, and never stored in plain text.
If the key is not configured the connection is refused rather than stored
unprotected.
"""
from __future__ import annotations

import ipaddress
import json
import os
import re
import socket
import urllib.parse
from datetime import datetime, timedelta, timezone
from typing import Optional

import httpx

SHOPIFY_API = "2024-01"
MAX_PAGES = 5                      # 5 x 250 Shopify / 5 x 100 Woo orders
_SHOP_RE = re.compile(r"^[a-z0-9][a-z0-9-]*\.myshopify\.com$")
# Orders that did not bring in money are left out of revenue.
_SHOPIFY_EXCLUDED = {"voided", "refunded"}
_WOO_COUNTED = "completed,processing"


class CommerceError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


# ── credential encryption ────────────────────────────────────────────────────

def _fernet():
    from cryptography.fernet import Fernet
    key = (os.getenv("MAA_CREDENTIAL_KEY") or "").strip()
    if not key:
        raise CommerceError(503, "Store connections are not available yet: credential "
                                 "encryption is not configured on the server.")
    try:
        return Fernet(key.encode())
    except Exception as exc:  # noqa: BLE001
        raise CommerceError(503, "Server credential encryption key is invalid.") from exc


def encrypt(credentials: dict) -> str:
    return _fernet().encrypt(json.dumps(credentials).encode()).decode()


def decrypt(ciphertext: str) -> dict:
    from cryptography.fernet import InvalidToken
    try:
        return json.loads(_fernet().decrypt(ciphertext.encode()).decode())
    except InvalidToken as exc:
        raise CommerceError(409, "The stored store connection can no longer be read. Reconnect the store.") from exc


# ── outbound request safety ──────────────────────────────────────────────────

def assert_public_host(hostname: str) -> None:
    """Refuse hosts that resolve to private, loopback or link-local addresses,
    so a store URL cannot be used to reach this server's own network."""
    if not hostname:
        raise CommerceError(400, "The store address is missing a host.")
    try:
        infos = socket.getaddrinfo(hostname, None)
    except socket.gaierror as exc:
        raise CommerceError(400, "The store address could not be resolved.") from exc
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if (ip.is_loopback or ip.is_link_local or ip.is_private or ip.is_multicast
                or ip.is_reserved or ip.is_unspecified):
            raise CommerceError(400, "That store address is not a public address.")


def assert_public_peer(response: httpx.Response) -> None:
    """Check the address the connection actually reached.

    The host is resolved and checked before the request, but the HTTP client
    resolves it again; a hostname that answers with a public address first and
    a private one second would slip through. This rejects the response when
    the peer turns out to be private, so nothing from an internal service is
    ever read or returned.
    """
    stream = response.extensions.get("network_stream")
    addr = stream.get_extra_info("server_addr") if stream is not None else None
    if not addr:
        return                      # mocked transport in tests: nothing to check
    ip = ipaddress.ip_address(addr[0])
    if (ip.is_loopback or ip.is_link_local or ip.is_private or ip.is_multicast
            or ip.is_reserved or ip.is_unspecified):
        raise CommerceError(400, "That store address is not a public address.")


def normalise_shop_domain(value: str) -> str:
    host = (value or "").strip().lower()
    host = re.sub(r"^https?://", "", host).split("/")[0]
    if not _SHOP_RE.match(host):
        raise CommerceError(400, "Enter the store's myshopify.com address, for example my-store.myshopify.com.")
    return host


def normalise_site_url(value: str) -> str:
    parsed = urllib.parse.urlparse((value or "").strip())
    if parsed.scheme != "https" or not parsed.hostname:
        raise CommerceError(400, "Enter the store address starting with https://")
    return f"https://{parsed.netloc}{parsed.path.rstrip('/')}"


# ── summaries ────────────────────────────────────────────────────────────────

def _summary(provider: str, days: int, orders: int, revenue: float,
             currency: Optional[str], truncated: bool) -> dict:
    return {
        "provider": provider, "days": days, "orders": orders,
        "revenue": round(revenue, 2), "currency": currency,
        "average_order_value": round(revenue / orders, 2) if orders else None,
        # True when the store has more orders in the window than were read;
        # the totals are then a floor, not the full figure.
        "truncated": truncated,
    }


def _next_link(header: Optional[str]) -> Optional[str]:
    for part in (header or "").split(","):
        if 'rel="next"' in part:
            m = re.search(r"<([^>]+)>", part)
            if m:
                return m.group(1)
    return None


async def shopify_summary(shop_domain: str, access_token: str, days: int = 30,
                          client: Optional[httpx.AsyncClient] = None,
                          now: Optional[datetime] = None) -> dict:
    shop = normalise_shop_domain(shop_domain)
    since = ((now or datetime.now(timezone.utc)) - timedelta(days=days)).isoformat()
    url: Optional[str] = f"https://{shop}/admin/api/{SHOPIFY_API}/orders.json"
    params: Optional[dict] = {"status": "any", "created_at_min": since, "limit": 250,
                              "fields": "id,total_price,currency,financial_status"}
    own = client is None
    if own:
        assert_public_host(shop)
    client = client or httpx.AsyncClient(timeout=25, follow_redirects=False)
    orders, revenue, currency, pages = 0, 0.0, None, 0
    try:
        while url and pages < MAX_PAGES:
            r = await client.get(url, params=params, headers={"X-Shopify-Access-Token": access_token})
            if r.status_code in (401, 403):
                raise CommerceError(409, "Shopify rejected the stored access token. Reconnect the store.")
            if r.status_code != 200:
                raise CommerceError(502, f"Shopify could not be read (HTTP {r.status_code}).")
            try:
                page_orders = r.json().get("orders", [])
            except (ValueError, AttributeError) as exc:
                raise CommerceError(502, "Shopify returned an unreadable response.") from exc
            for o in page_orders:
                if (o.get("financial_status") or "") in _SHOPIFY_EXCLUDED:
                    continue
                orders += 1
                revenue += float(o.get("total_price") or 0)
                currency = currency or o.get("currency")
            pages += 1
            url, params = _next_link(r.headers.get("link")), None
            # The next link is on the same shop; anything else is not followed.
            if url and urllib.parse.urlparse(url).hostname != shop:
                url = None
    finally:
        if own:
            await client.aclose()
    return _summary("shopify", days, orders, revenue, currency, truncated=bool(url))


async def woocommerce_summary(site_url: str, consumer_key: str, consumer_secret: str,
                              days: int = 30, client: Optional[httpx.AsyncClient] = None,
                              now: Optional[datetime] = None) -> dict:
    base = normalise_site_url(site_url)
    since = ((now or datetime.now(timezone.utc)) - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%S")
    own = client is None
    if own:
        assert_public_host(urllib.parse.urlparse(base).hostname or "")
    client = client or httpx.AsyncClient(timeout=25, follow_redirects=False)
    orders, revenue, currency, page, more = 0, 0.0, None, 1, True
    try:
        while more and page <= MAX_PAGES:
            r = await client.get(f"{base}/wp-json/wc/v3/orders",
                                 params={"after": since, "per_page": 100, "page": page,
                                         "status": _WOO_COUNTED},
                                 auth=(consumer_key, consumer_secret))
            assert_public_peer(r)
            if r.status_code in (401, 403):
                raise CommerceError(409, "WooCommerce rejected the stored keys. Reconnect the store.")
            if r.status_code != 200:
                raise CommerceError(502, f"WooCommerce could not be read (HTTP {r.status_code}).")
            try:
                batch = r.json() or []
            except ValueError as exc:
                raise CommerceError(502, "WooCommerce returned an unreadable response.") from exc
            if not isinstance(batch, list):
                raise CommerceError(502, "WooCommerce returned an unexpected response.")
            for o in batch:
                if not isinstance(o, dict):
                    continue
                orders += 1
                revenue += float(o.get("total") or 0)
                currency = currency or o.get("currency")
            more = len(batch) == 100
            page += 1
    finally:
        if own:
            await client.aclose()
    return _summary("woocommerce", days, orders, revenue, currency, truncated=more)


async def summary_for(provider: str, credentials: dict, days: int = 30) -> dict:
    if provider == "shopify":
        return await shopify_summary(credentials["shop_domain"], credentials["access_token"], days)
    if provider == "woocommerce":
        return await woocommerce_summary(credentials["site_url"], credentials["consumer_key"],
                                         credentials["consumer_secret"], days)
    raise CommerceError(400, f"Unsupported store: {provider}")
