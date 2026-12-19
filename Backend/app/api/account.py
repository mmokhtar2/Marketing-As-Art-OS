"""
Account, plans and checkout routes.

  GET  /api/plans                 public plan catalogue (prices, limits)
  POST /api/account/bootstrap     ensure the caller's profile exists; returns entitlements
  GET  /api/entitlements/me       plan, access window, per-feature limits + usage
  GET  /api/entitlements/config   legacy matrix shape, generated from the catalogue
  POST /api/payments/checkout     hosted-checkout URL that identifies the payer
  GET  /api/user/notification-prefs, PUT /api/user/notification-prefs
"""
from __future__ import annotations

import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.core.auth import get_current_user
from app.services import access, payment_provider, plans
from app.services import engine_timing, provider_cooldown

logger = logging.getLogger("maa.account")
router = APIRouter()


@router.get("/api/plans")
async def plan_catalogue():
    return plans.public_catalogue()


@router.post("/api/account/bootstrap")
async def account_bootstrap(user: dict = Depends(get_current_user)):
    """Called by the frontend right after sign-in. Creates the profile row
    (plan `free_trial` = early access) if this is the account's first request,
    so that a later payment webhook can always find the payer."""
    return await access.entitlements_for(user)


@router.get("/api/entitlements/me")
async def entitlements_me(user: dict = Depends(get_current_user)):
    return await access.entitlements_for(user)


@router.get("/api/engines/eta")
async def engine_eta(feature: str, user: dict = Depends(get_current_user)):
    return engine_timing.estimate(feature)


@router.get("/api/engines/capacity")
async def engine_capacity(user: dict = Depends(get_current_user)):
    return provider_cooldown.STATE.capacity()


@router.get("/api/entitlements/config")
async def entitlements_config():
    matrix: dict = {}
    for key, spec in plans.FEATURES.items():
        matrix[key] = {
            plan: {"enabled": limit != 0, "limit": limit,
                   "mode": "unlimited" if limit is None else "metered"}
            for plan, limit in spec["limits"].items()
        }
    for cap, by_plan in plans.CAPABILITIES.items():
        matrix[cap] = {plan: {"enabled": bool(on), "limit": None, "mode": "standard"}
                       for plan, on in by_plan.items()}
    return {"tiers": plans.PLAN_ORDER, "features": matrix}


class CheckoutRequest(BaseModel):
    plan: str
    trial: bool = False


@router.post("/api/payments/checkout")
async def create_checkout(req: CheckoutRequest, user: dict = Depends(get_current_user)):
    """Return the hosted-checkout URL for the caller.

    The URL is built on the server so it always carries the verified user id.
    The tier is NOT granted here or on the redirect back — only the signed
    payment webhook grants it.
    """
    plan = (req.plan or "").strip().lower()
    if plan == "enterprise":
        return {"contact_sales": True, "email": "enterprise@biaaai.com"}
    if plan not in ("growth", "pro"):
        raise HTTPException(400, detail={"error": "unknown_plan", "valid": ["growth", "pro", "enterprise"]})
    if not user.get("email"):
        raise HTTPException(400, detail={"error": "email_required"})
    # Make sure the payer's profile exists BEFORE they pay (webhook fallback).
    profile = await access.ensure_profile(str(user["id"]), user["email"])
    # Never sell an account the plan it already has, with or without a subscription row
    # (live 2026-12-19: a Pro account was offered a second $1,899 Pro checkout).
    if access.resolve_state(user, profile).db_tier == plan:
        raise HTTPException(409, detail={
            "error": "already_on_plan", "message": "You are already on this plan. Nothing was charged."})
    # An account that is already being billed must change its plan, not buy a
    # second subscription alongside the first.
    from app.services.supabase_rest import sb_rest
    try:
        subs = await sb_rest("GET", "subscriptions", params={
            "user_id": f"eq.{user['id']}", "select": "status,dodo_sub_id", "limit": "1"})
    except Exception as e:  # noqa: BLE001
        # Not knowing is not "no subscription": guessing could bill the account twice.
        logger.error("[checkout] subscription lookup failed: %s", type(e).__name__)
        raise HTTPException(503, detail={
            "error": "account_lookup_failed", "retry": True,
            "message": "We couldn't check your current subscription. Nothing was charged. Try again in a minute."})
    # One free trial per account. Without this, cancel-and-restart gave an
    # unlimited run of 3-day trials.
    if req.trial and subs:
        raise HTTPException(409, detail={
            "error": "trial_used",
            "message": "This account has already had a trial. Subscribe to continue."})
    if subs and subs[0].get("dodo_sub_id") and subs[0].get("status") in ("active", "trialing"):
        raise HTTPException(409, detail={
            "error": "already_subscribed",
            "message": "This account already has a subscription. Change its plan instead."})
    try:
        url = payment_provider.get_provider().create_checkout_url(
            plan=plan, trial=req.trial, user_id=str(user["id"]), email=user["email"])
    except payment_provider.PaymentsNotConfigured as e:
        # No provider connected yet: a clear 503 the pages show as "payments are being set up".
        raise HTTPException(503, detail={"error": "payments_not_configured", "message": str(e)})
    except payment_provider.PaymentRefused as e:
        raise HTTPException(502, detail={
            "error": "payment_provider_refused", "code": e.code,
            "message": "Stripe did not open the checkout. Nothing was charged. "
                       f"Try again, or email support and quote code {e.code}."})
    return {"url": url, "plan": plan, "trial": req.trial,
            "trial_days": plans.TRIAL_DAYS if req.trial else 0, "card_required": True}


# ── Notification preferences ────────────────────────────────────────────────
# The settings page called these routes; they did not exist (launch review P1).
# Contract matches the page and app/services/notification_prefs.py: a FLAT
# object of booleans, one column per key in public.notification_prefs.
_PREF_KEYS = ("hot_lead_alerts", "campaign_alerts", "weekly_summary",
              "channel_email", "channel_whatsapp")
_PREF_DEFAULTS = {k: True for k in _PREF_KEYS}


@router.get("/api/user/notification-prefs")
async def get_notification_prefs(user: dict = Depends(get_current_user)):
    from app.services.supabase_rest import sb_rest
    try:
        rows = await sb_rest("GET", "notification_prefs",
                             params={"user_id": f"eq.{user['id']}",
                                     "select": ",".join(_PREF_KEYS)})
    except Exception as e:  # noqa: BLE001
        logger.warning("[account] notification_prefs read failed: %s", e)
        rows = []
    stored = {k: v for k, v in (rows[0] if rows else {}).items() if v is not None}
    return {**_PREF_DEFAULTS, **stored}


@router.put("/api/user/notification-prefs")
async def put_notification_prefs(body: dict, user: dict = Depends(get_current_user)):
    """Identity comes from the token. A `user_id` in the body is ignored — the
    page used to send one, and trusting it would let a caller edit another
    user's preferences."""
    from app.services.supabase_rest import sb_rest
    clean = {k: bool(v) for k, v in (body or {}).items() if k in _PREF_KEYS}
    if not clean:
        raise HTTPException(400, detail={"error": "no_valid_preferences", "valid": list(_PREF_KEYS)})
    try:
        await sb_rest("POST", "notification_prefs",
                      json={"user_id": user["id"], **clean},
                      params={"on_conflict": "user_id"},
                      prefer="resolution=merge-duplicates,return=minimal")
    except Exception as e:  # noqa: BLE001
        logger.error("[account] notification_prefs write failed: %s", e)
        raise HTTPException(503, detail={"error": "preferences_unavailable"})
    return {"saved": True, **clean}
