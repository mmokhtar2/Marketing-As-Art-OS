"""
Backend/app/api/v1/vision.py
Handles brand logo / image analysis for the Brand DNA page.
Uses NVIDIA Llama-3.2-90b-Vision model for vision analysis.

SECURITY NOTE (fixed in this revision):
  This endpoint invokes a paid, server-configured NVIDIA API key on behalf
  of whoever calls it. Previously it had no authentication at all, so it
  was a publicly callable, unmetered proxy to a paid inference API — any
  caller could drive arbitrary cost with arbitrary image payloads. It now
  requires a verified Supabase JWT (same pattern as the payments API) and
  applies a basic size cap on the incoming payload as a cheap first line
  of defense against abuse. This does not replace proper per-user rate
  limiting / quota enforcement — see the note near the end of this file.
"""

import binascii
import base64 as base64_lib
import logging
import os
from typing import Optional

import jwt
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, field_validator

logger = logging.getLogger("maa.vision")

router = APIRouter()

# NVIDIA configuration
NVIDIA_API_KEY = os.getenv("NVIDIA_API_KEY", "")
NVIDIA_INVOKE_URL = "https://integrate.api.nvidia.com/v1/chat/completions"

# Auth configuration (mirrors app/api/payments.py's auth dependency; if this
# codebase already has a shared `get_authenticated_user_id` dependency,
# import that instead of duplicating it here).
SUPABASE_JWT_SECRET = os.environ.get("SUPABASE_JWT_SECRET")
SUPABASE_JWT_AUDIENCE = os.environ.get("SUPABASE_JWT_AUDIENCE", "authenticated")
SUPABASE_JWT_ALGORITHMS = ["HS256"]

# Cheap abuse guardrail: reject absurdly large payloads before they're ever
# base64-decoded or sent to a paid external API. 8 MB of raw image data is
# generous for a logo/brand-asset upload; tune to your actual UI limits.
MAX_IMAGE_BYTES = 8 * 1024 * 1024
# base64 inflates size by ~4/3; use that as a fast pre-decode length check.
MAX_BASE64_CHARS = (MAX_IMAGE_BYTES * 4 // 3) + 16

VISION_PROMPT = (
    "This is a brand asset, logo, or product image. "
    "Extract: brand colors visible, design style (luxury/modern/playful etc), "
    "any text or slogans, overall brand feel and personality. "
    "Return a concise plain-text summary (2-3 sentences) of brand identity signals only. "
    "Do not use bullet points or markdown."
)


# ── Authentication dependency ──────────────────────────────────────────────
async def get_authenticated_user_id(
    authorization: Optional[str] = Header(None, alias="authorization"),
) -> str:
    """
    Verifies a Supabase-issued access token and returns the caller's user id
    (the JWT `sub` claim). This is the only accepted source of caller
    identity — there is no fallback to an unauthenticated path, and a
    missing/misconfigured secret fails closed rather than allowing access.
    """
    if not SUPABASE_JWT_SECRET:
        logger.error("[vision] SUPABASE_JWT_SECRET is not configured")
        raise HTTPException(500, detail={"error": "auth_not_configured"})

    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, detail={"error": "unauthenticated",
                                         "reason": "missing_bearer_token"})

    token = authorization.split(" ", 1)[1].strip()
    try:
        claims = jwt.decode(
            token,
            SUPABASE_JWT_SECRET,
            algorithms=SUPABASE_JWT_ALGORITHMS,
            audience=SUPABASE_JWT_AUDIENCE,
        )
    except jwt.ExpiredSignatureError:
        raise HTTPException(401, detail={"error": "unauthenticated",
                                         "reason": "token_expired"})
    except jwt.InvalidTokenError:
        raise HTTPException(401, detail={"error": "unauthenticated",
                                         "reason": "invalid_token"})

    uid = claims.get("sub")
    if not uid:
        raise HTTPException(401, detail={"error": "unauthenticated",
                                         "reason": "token_missing_subject"})
    return uid


class VisionRequest(BaseModel):
    base64: str                          # Raw base64 string (no data URI prefix)
    media_type: str = "image/jpeg"       # e.g. image/png, image/jpeg, image/webp

    @field_validator("base64")
    @classmethod
    def _validate_base64_payload(cls, v: str) -> str:
        if not v:
            raise ValueError("image data must not be empty")
        if len(v) > MAX_BASE64_CHARS:
            raise ValueError(
                f"image payload too large (max {MAX_IMAGE_BYTES // (1024 * 1024)}MB)"
            )
        try:
            # validate=True rejects non-alphabet characters outright rather
            # than silently discarding them, so this both catches malformed
            # input early and gives us the true decoded size.
            base64_lib.b64decode(v, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise ValueError("invalid base64 image data") from exc
        return v


class VisionResponse(BaseModel):
    analysis: str


@router.post("/vision", response_model=VisionResponse)
async def analyze_brand_image(
    payload: VisionRequest,
    uid: str = Depends(get_authenticated_user_id),
):
    """
    Accepts a base64-encoded image from an authenticated caller, runs it
    through NVIDIA Llama vision, and returns a plain-text brand identity
    analysis.
    """
    if not payload.base64:
        raise HTTPException(status_code=400, detail="No image data provided")

    mime = payload.media_type if (payload.media_type or "").startswith("image/") else "image/jpeg"

    # Build message with vision content for NVIDIA
    messages = [
        {
            "role": "user",
            "content": [
                {"type": "text", "text": VISION_PROMPT},
                {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{payload.base64}"}}
            ]
        }
    ]

    logger.info(f"[vision] analyze_brand_image user={uid} media_type={mime} "
                f"payload_chars={len(payload.base64)}")

    try:
        import httpx
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(
                NVIDIA_INVOKE_URL,
                headers={
                    "Authorization": f"Bearer {NVIDIA_API_KEY}",
                    "Content-Type": "application/json"
                },
                json={
                    "model": "meta/llama-3.2-90b-vision-instruct",
                    "messages": messages,
                    "max_tokens": 512,
                    "temperature": 0.4,
                    "top_p": 0.9
                }
            )

        if resp.status_code != 200:
            raise HTTPException(status_code=502, detail=f"NVIDIA vision error {resp.status_code}: {resp.text[:300]}")

        data = resp.json()
        text = data["choices"][0]["message"]["content"].strip()
        return VisionResponse(analysis=text or "Brand visual analysis complete.")

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Vision analysis failed: {str(e)}")


# NOTE — beyond the scope of "the reported issue" but worth flagging:
# authentication stops *anonymous* abuse, but a signed-in-but-malicious or
# compromised account can still hammer this endpoint since there's no
# per-user rate limit or quota check here. If this app already has an
# entitlements/ATU metering system (see app/services/entitlements.py in
# the payments API), consider gating this endpoint behind it the same way
# — e.g. checking a "vision_analysis" feature entry and metered usage
# before calling out to NVIDIA, rather than leaving cost control entirely
# to authentication alone.