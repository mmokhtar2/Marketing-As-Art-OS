"""
MAA OS — Payments + Entitlements API (Day 1, steps 1.5/1.6 | WS1).

Routes (absolute paths — include with no prefix):
  POST /api/payments/webhook        alias of /api/webhooks/dodo (plan 1.2 URL)
  GET  /api/entitlements/config     full (tier x feature) matrix for gated UI
  GET  /api/entitlements/me         caller tier + allowed features (+ ATU usage)
  POST /api/payments/change-plan    prorated immediate upgrade /
                                    next-cycle downgrade with resource selection

SECURITY NOTE (fixed in this revision):
  Every endpoint that reads or mutates a specific user's entitlements/
  subscription now derives that user's identity from a verified Supabase
  JWT (`Authorization: Bearer <token>`), never from a client-supplied
  `user_id` body field, query param, or `X-User-Id` header. Trusting a
  caller-supplied identifier let any authenticated (or even unauthenticated)
  caller read or modify another user's plan tier and subscription records.
"""
from __future__ import annotations

import logging
import os
from datetime import datetime, timezone
from typing import Optional

import jwt
from fastapi import APIRouter, Request, HTTPException, Header, Depends
from pydantic import BaseModel

from app.api.webhooks.dodo import process_dodo_event, TIER_PRICES_USD
from app.services.entitlements import (
    TIER_ORDER,
    get_entitlements_config,
    get_user_tier,
    get_month_atu_used,
    invalidate_user_tier,
)

logger = logging.getLogger("maa.payments")

router = APIRouter()

SUPABASE_JWT_SECRET = os.environ.get("SUPABASE_JWT_SECRET")
SUPABASE_JWT_AUDIENCE = os.environ.get("SUPABASE_JWT_AUDIENCE", "authenticated")
SUPABASE_JWT_ALGORITHMS = ["HS256"]


# ── Authentication dependency ──────────────────────────────────────────────
async def get_authenticated_user_id(
    authorization: Optional[str] = Header(None, alias="authorization"),
) -> str:
    """
    Verifies a Supabase-issued access token and returns the caller's user id
    (the JWT `sub` claim). This is the ONLY accepted source of caller
    identity for entitlement/subscription reads and writes — a client
    cannot assert who it is via a body field or header value.
    """
    if not SUPABASE_JWT_SECRET:
        # Fail closed: an unconfigured secret must never be treated as
        # "auth not required".
        logger.error("[payments] SUPABASE_JWT_SECRET is not configured")
        raise HTTPException(500, detail={"error": "auth_not_configured"})

    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, detail={"error": "unauthenticated",
                                         "reason": "missing_bearer_token"})

    token = authorization.split(" ", 1)[1].strip()
    try:
        payload = jwt.decode(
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

    uid = payload.get("sub")
    if not uid:
        raise HTTPException(401, detail={"error": "unauthenticated",
                                         "reason": "token_missing_subject"})
    return uid


# ── Webhook alias (plan 1.2: DODO dashboard URL = /api/payments/webhook) ──────
@router.post("/api/payments/webhook")
async def payments_webhook(
    request: Request,
    webhook_signature: Optional[str] = Header(None, alias="webhook-signature"),
    webhook_id: Optional[str] = Header(None, alias="webhook-id"),
    webhook_timestamp: Optional[str] = Header(None, alias="webhook-timestamp"),
):
    # NOTE: signature verification itself happens inside process_dodo_event().
    # That function must reject the request (not silently accept it) when
    # DODO_WEBHOOK_SECRET is unset — see app/api/webhooks/dodo.py. This
    # route intentionally does not duplicate that logic; it forwards the
    # raw body and signature header unchanged so a single verification
    # path stays authoritative.
    body = await request.body()
    return await process_dodo_event(body, webhook_signature, webhook_id, webhook_timestamp)


# ── Entitlements read APIs (frontend middleware + gated UI states) ────────────
@router.get("/api/entitlements/config")
async def entitlements_config():
    cfg = await get_entitlements_config()
    matrix: dict = {}
    for (tier, feature), row in cfg.items():
        matrix.setdefault(feature, {})[tier] = {
            "enabled": row.get("enabled", False),
            "limit": row.get("limit_value"),
            "mode": row.get("mode", "standard"),
        }
    return {"tiers": TIER_ORDER, "features": matrix}


@router.get("/api/entitlements/me")
async def entitlements_me(uid: str = Depends(get_authenticated_user_id)):
    tier = await get_user_tier(uid)
    cfg = await get_entitlements_config()
    features = {
        fk: {"enabled": row.get("enabled", False),
             "limit": row.get("limit_value"),
             "mode": row.get("mode", "standard")}
        for (t, fk), row in cfg.items() if t == tier
    }
    atu_row = features.get("atu_quota") or {}
    used = await get_month_atu_used(uid) if atu_row.get("mode") == "metered" else 0.0
    return {"user_id": uid, "tier": tier, "features": features,
            "atu": {"used_this_month": used, "limit": atu_row.get("limit")}}


# ── Plan changes (Guide 13.5) ─────────────────────────────────────────────────
class ChangePlanRequest(BaseModel):
    target_tier: str
    resource_selection: Optional[dict] = None  # required info for downgrades
    # NOTE: user_id intentionally removed. The caller's identity is derived
    # solely from their verified JWT (see get_authenticated_user_id) so a
    # caller can never read or mutate another user's subscription by
    # supplying a different id in the request body.


def _tier_rank(tier: str) -> int:
    return TIER_ORDER.index(tier) if tier in TIER_ORDER else 0


@router.post("/api/payments/change-plan")
async def change_plan(
    req: ChangePlanRequest,
    uid: str = Depends(get_authenticated_user_id),
):
    """
    Upgrade  -> immediate: tier written now; prorated charge computed + returned
                (checkout/collection happens on the DODO-hosted page).
    Downgrade-> scheduled at current_period_end with resource-selection dialog
                payload; access continues until cycle end.
    """
    if req.target_tier not in TIER_ORDER:
        raise HTTPException(400, detail={"error": "unknown_tier",
                                         "valid": TIER_ORDER})
    from app.services.supabase_rest import sb_rest

    current_tier = await get_user_tier(uid)
    if req.target_tier == current_tier:
        return {"status": "noop", "tier": current_tier}

    now = datetime.now(timezone.utc)
    rows = await sb_rest("GET", "subscriptions",
                         params={"user_id": f"eq.{uid}",
                                 "select": "current_period_end,plan_tier,status"})
    period_end_raw = rows[0].get("current_period_end") if rows else None

    upgrading = _tier_rank(req.target_tier) > _tier_rank(current_tier)

    if upgrading:
        # ── prorated immediate upgrade ────────────────────────────────────────
        old_price = TIER_PRICES_USD.get(current_tier, 0)
        new_price = TIER_PRICES_USD.get(req.target_tier, 0)
        remaining_ratio = 0.0
        if period_end_raw:
            try:
                period_end = datetime.fromisoformat(str(period_end_raw).replace("Z", "+00:00"))
                remaining = max((period_end - now).total_seconds(), 0.0)
                remaining_ratio = min(remaining / (30 * 86400), 1.0)
            except ValueError:
                remaining_ratio = 0.0
        prorated_charge = round(max(new_price - old_price, 0) * remaining_ratio, 2)

        await sb_rest("PATCH", "user_profiles",
                      params={"user_id": f"eq.{uid}"},
                      json={"plan_tier": req.target_tier,
                            "tier_updated_at": now.isoformat()},
                      prefer="return=minimal")
        await sb_rest("POST", "subscriptions",
                      json={"user_id": uid, "plan_tier": req.target_tier,
                            "status": "active", "updated_at": now.isoformat()},
                      params={"on_conflict": "user_id"},
                      prefer="resolution=merge-duplicates,return=minimal")
        invalidate_user_tier(uid)
        logger.info(f"[payments] UPGRADE {current_tier}->{req.target_tier} "
                    f"user={uid} prorated=${prorated_charge}")
        return {"status": "upgraded", "effective": "immediate",
                "from_tier": current_tier, "to_tier": req.target_tier,
                "prorated_charge_usd": prorated_charge,
                "note": "Feature unlock is immediate — no re-login required."}

    # ── next-cycle downgrade with resource-selection dialog ───────────────────
    effective_at = period_end_raw or now.isoformat()
    if not req.resource_selection:
        cfg = await get_entitlements_config()
        losing = sorted(
            fk for (t, fk), row in cfg.items()
            if t == req.target_tier and not row.get("enabled")
            and (cfg.get((current_tier, fk)) or {}).get("enabled")
        )
        return {"status": "resource_selection_required",
                "from_tier": current_tier, "to_tier": req.target_tier,
                "effective_at": effective_at,
                "features_lost": losing,
                "note": "Re-submit with resource_selection to confirm which "
                        "resources to keep within the lower tier's limits."}

    await sb_rest("POST", "scheduled_plan_changes", json={
        "user_id": uid, "from_tier": current_tier,
        "to_tier": req.target_tier, "effective_at": effective_at,
        "resource_selection": req.resource_selection,
    }, prefer="return=minimal")
    logger.info(f"[payments] DOWNGRADE scheduled {current_tier}->{req.target_tier} "
                f"user={uid} effective={effective_at}")
    return {"status": "downgrade_scheduled", "from_tier": current_tier,
            "to_tier": req.target_tier, "effective_at": effective_at,
            "note": "Access continues until the end of the current cycle."}