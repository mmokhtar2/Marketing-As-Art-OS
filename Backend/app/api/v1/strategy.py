import logging
import os
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException
from openai import OpenAI

from app.core.config import settings

import os as _os
# meta/llama-3.3-70b-instruct was retired upstream on 2026-08-26 (HTTP 410).
# Model ids are environment-driven so the next retirement needs no deploy.
_MODEL_MAIN = _os.getenv("MODEL_MAIN", "nvidia/nemotron-3-ultra-550b-a55b")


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


# ── Authentication dependency ──────────────────────────────────────────────
# Moved to app/core/auth.py (2026-09-07). This module kept its own copy that
# decoded the bearer token against SUPABASE_JWT_SECRET and raised
# 500 {"error": "auth_not_configured"} when that variable was unset. It has
# never been set — app/core/auth.py's docstring records the decision not to
# introduce it — so every route below returned 500 in every environment.
# GET /api/entitlements/me failing this way is what rendered Vision Lab as
# {"message": "Internal server error"}. The shared version keeps the HS256
# fast path for deployments that do set the secret and otherwise verifies via
# the same Supabase call the rest of the API already uses.
from app.core.auth import get_authenticated_user_id  # noqa: F401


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
        # BACKUP COVERAGE FIX (2026-09-16). This called the NVIDIA SDK client
        # directly, bypassing both call_nvidia_async and nvidia_call — the two
        # helpers the universal backup was wired under — so a NVIDIA outage
        # turned this route into a 500 with no fallback.
        _messages = [{"role": "user", "content": (
            "Generate a 30-day blitzscaling roadmap to 25k users using "
            "Production by Math protocol."
        )}]
        from app.services.llm_router import generate as _router_generate
        try:
            completion = ai_client.chat.completions.create(
                model=_MODEL_MAIN, messages=_messages,
                temperature=0.2, max_tokens=1024,
            )
            _content = completion.choices[0].message.content
            _served_by = f"nvidia/{_MODEL_MAIN}"
        except Exception as _nv_err:
            logger.warning("[strategy] NVIDIA failed (%s) — trying backup providers", _nv_err)
            _r = await _router_generate(_messages, temperature=0.2, max_tokens=1024)
            if not _r.get("ok"):
                # No invented roadmap on total failure.
                raise HTTPException(
                    status_code=503,
                    detail=("Strategy generation unavailable — every provider failed. "
                            + "; ".join(f"{a.get('provider')}/{a.get('model')}: {a.get('reason')}"
                                        for a in _r.get("attempts", []))),
                )
            _content = _r["content"]
            _served_by = f"{_r.get('provider')}/{_r.get('model')}"
        # Named rather than silent: silent substitution is how retired models
        # stayed hidden in this codebase for weeks.
        return {"roadmap": _content, "served_by": _served_by}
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