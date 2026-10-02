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

import logging
import os
import time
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


def _verify_token(token: str) -> Dict[str, Any]:
    now = time.time()
    cached = _TOKEN_CACHE.get(token)
    if cached and cached[0] > now:
        return cached[1]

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

    _TOKEN_CACHE[token] = (now + _CACHE_TTL_SECS, user_dict)
    return user_dict


async def get_current_user(authorization: Optional[str] = Header(None)) -> Dict[str, Any]:
    """FastAPI dependency: 401s on missing/malformed/invalid/expired token,
    otherwise returns {"id", "email", "role", "app_metadata", "user_metadata"}."""
    token = _extract_bearer_token(authorization)
    return _verify_token(token)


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
    return _verify_token(token)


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

    if _JWT_SECRET:
        import jwt  # local import: only needed on the configured-secret path

        try:
            claims = jwt.decode(
                token,
                _JWT_SECRET,
                algorithms=["HS256"],
                audience=_JWT_AUDIENCE,
            )
        except jwt.ExpiredSignatureError:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"error": "unauthenticated", "reason": "token_expired"},
            )
        except jwt.InvalidTokenError:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"error": "unauthenticated", "reason": "invalid_token"},
            )
        uid = claims.get("sub")
        if uid:
            return str(uid)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": "unauthenticated", "reason": "token_missing_subject"},
        )

    return str(_verify_token(token)["id"])
