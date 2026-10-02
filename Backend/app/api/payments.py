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


# ── Entitlements read APIs ────────────────────────────────────────────────────
# GET /api/entitlements/me and /api/entitlements/config moved to
# app/api/account.py (2026-10-02). They are now generated from the single plan
# catalogue (app/services/plans.py) instead of a database table that no
# migration created.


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
    request: Request,
    uid: str = Depends(get_authenticated_user_id),
):
    """
    Upgrade  -> immediate: tier written now; prorated charge computed + returned
                (checkout/collection happens on the DODO-hosted page).
    Downgrade-> scheduled at current_period_end with resource-selection dialog
                payload; access continues until cycle end.
    """
    from app.services import plans as _plans
    req.target_tier = (req.target_tier or "").strip().lower()
    if req.target_tier not in ("growth", "pro", "enterprise"):
        raise HTTPException(400, detail={"error": "unknown_tier",
                                         "valid": ["growth", "pro", "enterprise"]})
    from app.services.supabase_rest import sb_rest

    current_tier = _plans.plan_for_db_tier(await get_user_tier(uid))
    if req.target_tier == current_tier:
        return {"status": "noop", "tier": current_tier}

    now = datetime.now(timezone.utc)
    rows = await sb_rest("GET", "subscriptions",
                         params={"user_id": f"eq.{uid}",
                                 "select": "current_period_end,plan_tier,status,dodo_sub_id"})
    period_end_raw = rows[0].get("current_period_end") if rows else None
    # A subscription the provider still bills. Changing its plan there, rather
    # than starting a second one, is what keeps the customer on one invoice.
    live_sub_id = (rows[0].get("dodo_sub_id") if rows and rows[0].get("status") in ("active", "trialing") else None)

    upgrading = _plans.plan_rank(req.target_tier) > _plans.plan_rank(current_tier)

    if upgrading:
        # SECURITY FIX (2026-10-02). This branch used to write the higher tier
        # to user_profiles and subscriptions immediately and return a "prorated
        # charge" figure that nothing ever collected — any signed-in user could
        # POST {"target_tier": "pro"} and receive Pro without paying.
        #
        # An upgrade is a purchase. It now returns a hosted-checkout URL, and
        # the tier changes only when the signed payment webhook confirms it.
        if req.target_tier == "enterprise":
            return {"status": "contact_sales", "to_tier": "enterprise",
                    "email": "enterprise@marketingasart.art"}
        from app.core.auth import _extract_bearer_token, _verify_token
        from app.services import billing
        if live_sub_id:
            try:
                await billing.change_subscription_plan(live_sub_id, req.target_tier, at_period_end=False)
            except billing.PlanChangeError as e:
                raise HTTPException(502, detail={"error": "plan_change_failed", "message": str(e)})
            logger.info(f"[payments] UPGRADE requested {current_tier}->{req.target_tier} user={uid}")
            return {"status": "upgrade_requested", "effective": "on_payment",
                    "from_tier": current_tier, "to_tier": req.target_tier,
                    "note": "The prorated difference is charged to the card on file. "
                            "The new plan activates when that payment is confirmed."}
        user = _verify_token(_extract_bearer_token(request.headers.get("authorization")))
        try:
            url = billing.build_checkout_url(plan=req.target_tier, trial=False,
                                             user_id=uid, email=user.get("email") or "")
        except ValueError as e:
            raise HTTPException(503, detail={"error": "checkout_unavailable", "reason": str(e)})
        logger.info(f"[payments] UPGRADE checkout {current_tier}->{req.target_tier} user={uid}")
        return {"status": "checkout_required", "effective": "on_payment",
                "from_tier": current_tier, "to_tier": req.target_tier,
                "checkout_url": url,
                "note": "The new plan activates when payment is confirmed."}

    # ── next-cycle downgrade with resource-selection dialog ───────────────────
    effective_at = period_end_raw or now.isoformat()
    if not req.resource_selection:
        losing = sorted(
            key for key in _plans.FEATURES
            if _plans.feature_limit(req.target_tier, key) == 0
            and _plans.feature_limit(current_tier, key) != 0
        )
        return {"status": "resource_selection_required",
                "from_tier": current_tier, "to_tier": req.target_tier,
                "effective_at": effective_at,
                "features_lost": losing,
                "note": "Re-submit with resource_selection to confirm which "
                        "resources to keep within the lower tier's limits."}

    if live_sub_id:
        # Billing first: if the provider does not accept the lower plan, nothing
        # is scheduled here, so access and price can never disagree.
        from app.services import billing
        try:
            await billing.change_subscription_plan(live_sub_id, req.target_tier, at_period_end=True)
        except billing.PlanChangeError as e:
            raise HTTPException(502, detail={"error": "plan_change_failed", "message": str(e)})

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