"""
MAA OS — Payments + Entitlements API (Day 1, steps 1.5/1.6 | WS1).

Routes (absolute paths — include with no prefix):
  POST /api/payments/webhook        alias of /api/webhooks/dodo (plan 1.2 URL)
  GET  /api/entitlements/config     full (tier x feature) matrix for gated UI
  GET  /api/entitlements/me         caller tier + allowed features (+ ATU usage)
  POST /api/payments/change-plan    prorated immediate upgrade /
                                    next-cycle downgrade with resource selection
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Request, HTTPException, Header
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


# ── Webhook alias (plan 1.2: DODO dashboard URL = /api/payments/webhook) ──────
@router.post("/api/payments/webhook")
async def payments_webhook(
    request: Request,
    webhook_signature: Optional[str] = Header(None, alias="webhook-signature"),
):
    body = await request.body()
    return await process_dodo_event(body, webhook_signature)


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
async def entitlements_me(request: Request, user_id: Optional[str] = None):
    uid = user_id or request.headers.get("x-user-id")
    if not uid:
        raise HTTPException(401, detail={"error": "unauthenticated"})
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
    user_id: str
    target_tier: str
    resource_selection: Optional[dict] = None  # required info for downgrades


def _tier_rank(tier: str) -> int:
    return TIER_ORDER.index(tier) if tier in TIER_ORDER else 0


@router.post("/api/payments/change-plan")
async def change_plan(req: ChangePlanRequest):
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

    current_tier = await get_user_tier(req.user_id)
    if req.target_tier == current_tier:
        return {"status": "noop", "tier": current_tier}

    now = datetime.now(timezone.utc)
    rows = await sb_rest("GET", "subscriptions",
                         params={"user_id": f"eq.{req.user_id}",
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
                      params={"user_id": f"eq.{req.user_id}"},
                      json={"plan_tier": req.target_tier,
                            "tier_updated_at": now.isoformat()},
                      prefer="return=minimal")
        await sb_rest("POST", "subscriptions",
                      json={"user_id": req.user_id, "plan_tier": req.target_tier,
                            "status": "active", "updated_at": now.isoformat()},
                      params={"on_conflict": "user_id"},
                      prefer="resolution=merge-duplicates,return=minimal")
        invalidate_user_tier(req.user_id)
        logger.info(f"[payments] UPGRADE {current_tier}->{req.target_tier} "
                    f"user={req.user_id} prorated=${prorated_charge}")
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
        "user_id": req.user_id, "from_tier": current_tier,
        "to_tier": req.target_tier, "effective_at": effective_at,
        "resource_selection": req.resource_selection,
    }, prefer="return=minimal")
    logger.info(f"[payments] DOWNGRADE scheduled {current_tier}->{req.target_tier} "
                f"user={req.user_id} effective={effective_at}")
    return {"status": "downgrade_scheduled", "from_tier": current_tier,
            "to_tier": req.target_tier, "effective_at": effective_at,
            "note": "Access continues until the end of the current cycle."}
