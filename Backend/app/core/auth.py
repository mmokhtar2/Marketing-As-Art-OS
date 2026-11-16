"""
Phase 2 — Inbound JWT validation for the FastAPI backend.

Phase 1 wired the frontend to send a real Supabase `Authorization: Bearer
<access_token>` header (see Frontend `campaigns/page.tsx` -> getAuthHeaders()),
but Phase 1's own audit found the backend never reads or verifies that header
anywhere. This module closes that gap.

Verification strategy
----------------------
`Backend/.env` has NO `SUPABASE_JWT_SECRET` (checked — only
NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY / SUPABASE_SECRET_KEY /
SUPABASE_SERVICE_ROLE_KEY are present). Manually decoding the JWT with
python-jose/PyJWT against an HS256 secret is therefore not an option without
either introducing a new secret into the deployment or guessing at Supabase's
internal signing key, both of which are worse than the alternative below.

`supabase` (>=2.6) is already a hard dependency (see requirements.txt), and the
project already builds a `Client` with `create_client(SUPABASE_URL, key)`
elsewhere (main.py). That client exposes `auth.get_user(jwt)`, which performs a
real network call to Supabase's `/auth/v1/user` endpoint and returns the user
record if and only if the token is a valid, non-expired, non-revoked Supabase
access token. This is simpler, requires no extra secret/dependency, and is the
official, supported way to verify a Supabase-issued access token from a
non-Node backend. We use it here.

A short-lived in-process cache (60s) avoids hitting the Supabase auth API on
every single request from the same token.
"""
from __future__ import annotations

import asyncio
import logging
import os
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, Optional

from fastapi import Header, HTTPException, status
from supabase import create_client, Client

from app.core.config import settings

logger = logging.getLogger("maa.auth")

_SUPABASE_URL = settings.SUPABASE_URL
# Prefer the anon key for user-token verification (this is a read-only,
# token-scoped call — it does not need the service-role key). Fall back to
# the secret/service key only if no anon key is configured.
_SUPABASE_VERIFY_KEY = settings.SUPABASE_ANON_KEY or settings.SUPABASE_SECRET_KEY

_auth_client: Optional[Client] = None
if _SUPABASE_URL and _SUPABASE_VERIFY_KEY:
    try:
        _auth_client = create_client(_SUPABASE_URL, _SUPABASE_VERIFY_KEY)
    except Exception as e:  # pragma: no cover
        logger.error("[auth] Failed to init Supabase auth client: %s", e)
        _auth_client = None
else:
    logger.error(
        "[auth] SUPABASE_URL / SUPABASE_ANON_KEY missing — inbound token "
        "verification will fail closed (401) on every request."
    )

# token -> (expires_at_epoch, user_dict)
_TOKEN_CACHE: Dict[str, tuple[float, Dict[str, Any]]] = {}
_CACHE_TTL_SECS = 60.0
# Evaluation server only (MAA_EVAL_MODE=1): the harness reuses one login for a whole run, so
# verify a token with Supabase once per 10 minutes instead of once per minute. Production
# keeps 60 s so a revoked session stops working within a minute.
if os.getenv("MAA_EVAL_MODE", "").strip().lower() in ("1", "true", "yes"):
    _CACHE_TTL_SECS = 600.0


def _extract_bearer_token(authorization: Optional[str]) -> str:
    if not authorization or not isinstance(authorization, str):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Authorization header. Expected 'Authorization: Bearer <token>'.",
        )
    parts = authorization.strip().split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer" or not parts[1].strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed Authorization header. Expected 'Authorization: Bearer <token>'.",
        )
    return parts[1].strip()


def _jwt_claim(token: str, claim: str) -> Optional[str]:
    """Read one claim from a JWT's payload WITHOUT verifying it. Only ever used
    on a token Supabase has already verified in the same call."""
    try:
        import base64
        import json as _json
        payload = token.split(".")[1]
        payload += "=" * (-len(payload) % 4)
        return _json.loads(base64.urlsafe_b64decode(payload)).get(claim)
    except Exception:  # noqa: BLE001
        return None


def _verify_token(token: str) -> Dict[str, Any]:
    now = time.time()
    cached = _TOKEN_CACHE.get(token)
    if cached and cached[0] > now:
        return cached[1]

    # ── API key (Neural OS API). Scope is enforced by the access middleware:
    #    a key is accepted only on the Neural API routes.
    from app.services import api_keys as _api_keys
    if _api_keys.is_api_key(token):
        owner = _api_keys.lookup_sync(token)
        if not owner:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"error": "invalid_api_key"},
            )
        key_user: Dict[str, Any] = {
            "id": owner["id"], "email": owner.get("email"), "role": "authenticated",
            "app_metadata": {}, "user_metadata": {}, "created_at": None,
            "api_key_id": owner["api_key_id"],
        }
        _TOKEN_CACHE[token] = (now + _CACHE_TTL_SECS, key_user)
        return key_user

    if _auth_client is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Auth verification is not configured on the server (missing Supabase URL/key).",
        )

    try:
        resp = _auth_client.auth.get_user(token)
    except Exception as e:
        logger.warning("[auth] Supabase get_user() call failed: %s", e)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session token.",
        )

    user = getattr(resp, "user", None)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session token.",
        )

    user_dict: Dict[str, Any] = {
        "id": getattr(user, "id", None),
        "email": getattr(user, "email", None),
        "role": getattr(user, "role", None),
        "app_metadata": getattr(user, "app_metadata", None) or {},
        "user_metadata": getattr(user, "user_metadata", None) or {},
        # Signup time: the early-access clock (app/services/access.py) starts
        # here, so it cannot be reset by anything the client controls.
        "created_at": str(getattr(user, "created_at", "") or "") or None,
    }
    if not user_dict["id"]:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session token.",
        )

    # ── Two-factor: an account that has enrolled a verified factor must present
    # a session that has passed it (aal2). Without this, 2FA would be a screen
    # in the browser and nothing more — a password alone would still work
    # against the API.
    factors = getattr(user, "factors", None) or []
    has_verified_factor = any(
        str(getattr(f, "status", "") or (f.get("status") if isinstance(f, dict) else "")) == "verified"
        for f in factors
    )
    if has_verified_factor and _jwt_claim(token, "aal") != "aal2":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": "mfa_required",
                    "message": "Enter your authenticator code to continue."},
        )

    _TOKEN_CACHE[token] = (now + _CACHE_TTL_SECS, user_dict)
    return user_dict


# Resilience fix (2026-11-09, live-testing 504 on /api/audience/personas):
# _verify_token() above makes a real, synchronous network call to
# Supabase's /auth/v1/user endpoint (`_auth_client.auth.get_user(token)`
# and, on the API-key path, a sync DB lookup). Every dependency that calls
# it -- get_current_user, get_current_user_optional,
# get_authenticated_user_id -- is `async def`, but each one called
# _verify_token() directly: no `run_in_executor`, no timeout. This app runs
# as a single uvicorn worker on one asyncio event loop (Backend/render.yaml
# `startCommand: uvicorn main:app --host 0.0.0.0 --port $PORT`, no
# --workers), so that blocking call froze the ENTIRE process for its
# duration -- every other in-flight request on the same worker, including
# an unrelated request's already-bounded, already-racing
# chat_with_fallback() asyncio.gather(). get_current_user alone gates 140+
# routes in main.py plus dozens more across app/api, so one slow or
# momentarily-hanging Supabase Auth response under concurrent load could
# stall completely unrelated endpoints -- e.g. a 504 on
# /api/audience/personas even though that endpoint's own LLM-call path
# (chat_with_fallback, per_call_timeout=25s) is already correctly bounded.
# This mirrors the same class of bug this round's remediation already
# fixed for chat_with_fallback and for main.py's Supabase reads/writes
# (_load_brand_profile/_save_brand_profile already use run_in_executor) --
# it just hadn't been applied to the auth dependency itself. Fixed the
# same way: the blocking call now runs on a dedicated thread pool, bounded
# by an explicit timeout, so a slow Supabase Auth response degrades to an
# honest 503 instead of hanging the one process every request shares.
_auth_executor = ThreadPoolExecutor(max_workers=8)
_AUTH_VERIFY_TIMEOUT = 8.0  # seconds: bounds one Supabase auth round-trip


async def _verify_token_async(token: str) -> Dict[str, Any]:
    """Non-blocking wrapper around _verify_token(). A cache hit resolves
    synchronously (no I/O, no thread hop). A cache miss's Supabase network
    call (or API-key DB lookup) runs on a worker thread, bounded by
    _AUTH_VERIFY_TIMEOUT, so it can never block the event loop and never
    hangs indefinitely."""
    now = time.time()
    cached = _TOKEN_CACHE.get(token)
    if cached and cached[0] > now:
        return cached[1]
    loop = asyncio.get_event_loop()
    try:
        return await asyncio.wait_for(
            loop.run_in_executor(_auth_executor, _verify_token, token),
            timeout=_AUTH_VERIFY_TIMEOUT,
        )
    except asyncio.TimeoutError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Auth verification timed out. Please retry.",
        )


async def get_current_user(authorization: Optional[str] = Header(None)) -> Dict[str, Any]:
    """FastAPI dependency: 401s on missing/malformed/invalid/expired token,
    otherwise returns {"id", "email", "role", "app_metadata", "user_metadata"}."""
    token = _extract_bearer_token(authorization)
    return await _verify_token_async(token)


async def get_current_user_optional(
    authorization: Optional[str] = Header(None),
) -> Optional[Dict[str, Any]]:
    """Same verification as get_current_user, but returns None instead of
    raising when there's no Authorization header at all — for routes that
    should serve both authenticated and anonymous callers. A *present but
    invalid* token still raises 401 (a caller presenting a bad token should
    not silently fall back to anonymous)."""
    if not authorization:
        return None
    token = _extract_bearer_token(authorization)
    return await _verify_token_async(token)


# ── Caller user-id, for routes that only need identity ─────────────────────
#
# WHY THIS LIVES HERE (2026-09-07): four modules — app/api/payments.py,
# app/api/v1/{intelligence,strategy,vision}.py — each defined their own
# `get_authenticated_user_id` that decoded the token with PyJWT against
# os.environ["SUPABASE_JWT_SECRET"], and 500'd with {"error":
# "auth_not_configured"} when that variable was unset.
#
# It has never been set. The module docstring above records the deliberate
# decision not to introduce it, and to verify tokens through Supabase's own
# /auth/v1/user endpoint instead. So those four dependencies returned 500 on
# every single request, in every environment. GET /api/entitlements/me failing
# this way is what rendered Vision Lab as {"message": "Internal server error"}.
#
# One definition, here, next to the verification it shares. The HS256 path is
# kept as a fast local check for any deployment that does configure the secret;
# without it we fall back to the same verifier every other authenticated route
# already uses, so identity is established by exactly one mechanism.
_JWT_SECRET = os.environ.get("SUPABASE_JWT_SECRET")
_JWT_AUDIENCE = os.environ.get("SUPABASE_JWT_AUDIENCE", "authenticated")


async def get_authenticated_user_id(
    authorization: Optional[str] = Header(None, alias="authorization"),
) -> str:
    """FastAPI dependency returning the verified caller's user id.

    Identity comes only from a verified token — never from a body field,
    query parameter or client-supplied header.
    """
    token = _extract_bearer_token(authorization)

    # One verification path for every route (2026-10-02). The local HS256 fast
    # path that used to sit here decoded the token without asking Supabase, so
    # it could not see whether the account had two-factor enrolled and would
    # have accepted a password-only session for a 2FA account. _verify_token
    # caches for 60 seconds, so the cost is one call per minute per session.
    user = await _verify_token_async(token)
    return str(user["id"])
