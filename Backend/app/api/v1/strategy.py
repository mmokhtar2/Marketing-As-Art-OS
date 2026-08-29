import logging
import os
from typing import Optional

import jwt
from fastapi import APIRouter, Depends, Header, HTTPException
from openai import OpenAI

from app.core.config import settings

import os as _os
# meta/llama-3.3-70b-instruct was retired upstream on 2026-08-26 (HTTP 410).
# Model ids are environment-driven so the next retirement needs no deploy.
_MODEL_MAIN = _os.getenv("MODEL_MAIN", "nvidia/nemotron-3-super-120b-a12b")


logger = logging.getLogger("maa.strategy")

router = APIRouter()

# Setup NVIDIA Client using the Pinned Key
ai_client = OpenAI(
    base_url=settings.NVIDIA_URL,
    api_key=settings.NVIDIA_API_KEY
)

# Auth configuration (mirrors the same pattern used in payments.py / vision.py;
# if this codebase already has a shared `get_authenticated_user_id`
# dependency, import that instead of duplicating it here).
SUPABASE_JWT_SECRET = os.environ.get("SUPABASE_JWT_SECRET")
SUPABASE_JWT_AUDIENCE = os.environ.get("SUPABASE_JWT_AUDIENCE", "authenticated")
SUPABASE_JWT_ALGORITHMS = ["HS256"]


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
        logger.error("[strategy] SUPABASE_JWT_SECRET is not configured")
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


@router.post("/")
async def get_dashboard_strategy(
    payload: dict,
    uid: str = Depends(get_authenticated_user_id),
):
    # NOTE: this handler currently returns a fixed/static response
    # regardless of the supplied brand_id — it does not look up or verify
    # that the caller has access to that brand. If this is meant to return
    # per-brand data in the future, add a brand-ownership check here (same
    # tenant-scoping pattern as the /api/payments/webhook fix) before it
    # does anything beyond returning static placeholder text.
    return {
        "status": "DNA Mapped. Zero Variance.",
        "brand_id": payload.get("brand_id", "MAA-ALPHA"),
        "velocity": "Blitzscale Active"
    }


@router.post("/execute")
async def execute_strategy(uid: str = Depends(get_authenticated_user_id)):
    try:
        logger.info(f"[strategy] execute_strategy user={uid}")
        completion = ai_client.chat.completions.create(
            model=_MODEL_MAIN,
            messages=[{"role": "user", "content": "Generate a 30-day blitzscaling roadmap to 25k users using Production by Math protocol."}],
            temperature=0.2,
            max_tokens=1024
        )
        return {"roadmap": completion.choices[0].message.content}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# NOTE — beyond the scope of the reported issue but worth flagging:
# authentication alone stops anonymous callers from burning NVIDIA credits,
# but any authenticated user can still call /execute unlimited times with
# no per-user rate limit or entitlement/quota check, and the prompt itself
# is currently hardcoded (not tenant-specific), so every authenticated
# caller gets the same generic roadmap. If this is meant to be a metered,
# paid feature (as with vision.py), consider gating it through the same
# entitlements/ATU system before invoking the model.