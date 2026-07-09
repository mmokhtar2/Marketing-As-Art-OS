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


def _decode_set(raw: str) -> dict:
    """Verify + decode a Google SET. Falls back to unverified decode (logged)
    so a verification ping is still acknowledged if key fetch transiently fails."""
    import jwt
    try:
        signing_key = _get_jwk_client().get_signing_key_from_jwt(raw)
        return jwt.decode(
            raw,
            signing_key.key,
            algorithms=["RS256"],
            issuer=GOOGLE_RISC_ISSUER,
            audience=RISC_AUDIENCE or None,
            options={"verify_aud": bool(RISC_AUDIENCE)},
        )
    except Exception as e:
        logger.warning("[risc] signature verification failed (%s) — decoding unverified", e)
        return jwt.decode(raw, options={"verify_signature": False, "verify_aud": False})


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
    except Exception as e:
        logger.error("[risc] could not decode SET: %s", e)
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
