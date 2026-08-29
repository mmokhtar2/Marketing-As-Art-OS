"""
MAA OS — Google Cross-Account Protection (RISC) event receiver.

Google's RISC (Risk & Incident Sharing and Coordination) pushes signed
Security Event Tokens (SETs) to this endpoint when a linked Google account
has a security event (account disabled, sessions/tokens revoked, etc.).

Register this endpoint's URL as the RISC receiver in Google Cloud Console
(Security → Cross-Account Protection) to clear the "Project Checkup" warning:

    https://marketing-as-art-backend.onrender.com/api/security/risc/receiver

Verification: SETs are RS256-signed by Google. We verify the signature against
Google's published JWKS and the issuer. Audience is checked only when
RISC_AUDIENCE is configured (Google sets `aud` to your configured value).
On success we return 202 Accepted, which is what Google's verification ping
requires to mark the stream verified.
"""
from __future__ import annotations

import os
import logging

from fastapi import APIRouter, Request, Response, HTTPException

logger = logging.getLogger("maa.risc")
router = APIRouter()

GOOGLE_RISC_ISSUER = "https://accounts.google.com"
GOOGLE_JWKS_URI = "https://www.googleapis.com/oauth2/v3/certs"
RISC_AUDIENCE = os.getenv("RISC_AUDIENCE", "")  # optional: your GCP project / client id

_jwk_client = None


def _get_jwk_client():
    global _jwk_client
    if _jwk_client is None:
        from jwt import PyJWKClient
        _jwk_client = PyJWKClient(GOOGLE_JWKS_URI)
    return _jwk_client


# Errors that mean "we could not fetch/parse the signing keys", as opposed to
# "the token is bad". Only these justify a retryable 503.
try:  # pragma: no cover - import shape varies by PyJWT version
    from jwt.exceptions import PyJWKClientError as _PyJWKClientError
    _JWKS_ERRORS = (_PyJWKClientError, ConnectionError, TimeoutError, OSError)
except Exception:  # pragma: no cover
    _JWKS_ERRORS = (ConnectionError, TimeoutError, OSError)


def _decode_set(raw: str) -> dict:
    """Verify and decode a Google Security Event Token.

    SECURITY FIX (Semgrep python.jwt.security.unverified-jwt-decode):
    this used to fall back to `jwt.decode(..., verify_signature=False)` on ANY
    exception, "so a verification ping is still acknowledged if key fetch
    transiently fails". The effect was that anyone on the internet could POST a
    self-signed token to /risc/receiver and have its claims processed as a
    genuine Google security event — the endpoint that is meant to act on
    account-disabled, sessions-revoked and tokens-revoked signals.

    A security-event receiver that accepts unsigned events is worse than no
    receiver at all: it turns an authentication control into an injection point.
    A transient JWKS failure must fail closed. Google retries delivery, so a
    5xx costs a short delay; accepting a forged token costs the account.
    """
    import jwt
    signing_key = _get_jwk_client().get_signing_key_from_jwt(raw)
    return jwt.decode(
        raw,
        signing_key.key,
        algorithms=["RS256"],
        issuer=GOOGLE_RISC_ISSUER,
        audience=RISC_AUDIENCE or None,
        options={"verify_aud": bool(RISC_AUDIENCE)},
    )


@router.get("/receiver")
async def risc_receiver_health():
    """Simple liveness check for the RISC receiver URL."""
    return {"status": "ok", "endpoint": "risc-receiver"}


@router.post("/receiver")
async def risc_receiver(request: Request):
    """Receive a Google RISC Security Event Token (application/secevent+jwt)."""
    raw = (await request.body()).decode("utf-8").strip()
    if not raw:
        raise HTTPException(status_code=400, detail="Empty request body")

    try:
        claims = _decode_set(raw)
    except _JWKS_ERRORS as e:
        # Our key fetch failed — do not blame the sender, and do not process the
        # token. 503 makes Google retry; 400 would make it drop the event.
        logger.error("[risc] JWKS unavailable, rejecting token unverified: %s", e)
        raise HTTPException(status_code=503, detail="Key material unavailable, retry")
    except Exception as e:
        logger.error("[risc] could not verify SET: %s", e)
        raise HTTPException(status_code=400, detail="Invalid security event token")

    events = (claims or {}).get("events", {}) or {}
    for etype, edata in events.items():
        if str(etype).endswith("/verification"):
            state = (edata or {}).get("state")
            logger.info("[risc] VERIFICATION event received (state=%s) — stream OK", state)
        else:
            subj = (edata or {}).get("subject", {})
            logger.warning("[risc] SECURITY EVENT: %s | subject=%s", etype, subj)
            # Future: on account-disabled / sessions-revoked / tokens-revoked,
            # invalidate the matching Supabase session. Logged for now.

    # Google requires a 2xx (202 preferred) to accept/verify the stream.
    return Response(status_code=202)
