"""
MAA OS — POST /webhooks/stripe (signature-verified).

Stripe is the source of truth for payment. After the signature checks out this
handler records the paid plan and trial state through billing.* and nothing else.
It NEVER touches account_status: accounts are still approved by hand
(POST /api/admin/accounts/{id}/approve or the Telegram bot).

Events handled:
  checkout.session.completed       activate the plan (trialing when no payment was due)
  customer.subscription.created/updated   sync status + period end; schedule the
                                   downgrade when the customer cancels at period end;
                                   end paid access when Stripe marks it unpaid
  customer.subscription.deleted    end paid access
  invoice.payment_failed           logged and alerted; Stripe's own retries decide the rest
Anything else is acknowledged and ignored. A payment that cannot be tied to a user
goes to payment_orphans + an alert, never silently dropped.
"""
from __future__ import annotations

import json
import logging
import os
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, HTTPException, Request

from app.services import billing, plans, stripe_provider

logger = logging.getLogger("maa.stripe.webhook")
router = APIRouter()


async def _sb(method: str, path: str, **kw):
    from app.services.supabase_rest import sb_rest
    return await sb_rest(method, path, **kw)


def _iso(ts) -> Optional[str]:
    try:
        return datetime.fromtimestamp(int(ts), tz=timezone.utc).isoformat()
    except (TypeError, ValueError, OSError):
        return None


async def _seen(event_id: str) -> bool:
    try:
        rows = await _sb("GET", "webhook_events", params={
            "provider": "eq.stripe", "event_id": f"eq.{event_id}", "select": "event_id", "limit": "1"})
        return bool(rows)
    except Exception as e:  # noqa: BLE001
        logger.warning("[stripe] idempotency read failed (processing anyway): %s", e)
        return False


async def _remember(event: dict) -> None:
    try:
        await _sb("POST", "webhook_events", json={
            "provider": "stripe", "event_id": event["id"], "event_type": event.get("type"),
            "payload": {"id": event["id"], "type": event.get("type")},
        }, params={"on_conflict": "provider,event_id"},
            prefer="resolution=ignore-duplicates,return=minimal")
    except Exception as e:  # noqa: BLE001
        logger.warning("[stripe] idempotency write failed: %s", e)


def _sub_plan(sub: dict) -> Optional[str]:
    meta_plan = (sub.get("metadata") or {}).get("plan")
    if meta_plan in plans.PAID_PLANS:
        return meta_plan
    try:
        return stripe_provider.plan_for_price(sub["items"]["data"][0]["price"]["id"])
    except (KeyError, IndexError, TypeError):
        return None


def _period_end(sub: dict) -> Optional[str]:
    ts = sub.get("current_period_end")
    if ts is None:
        try:
            ts = sub["items"]["data"][0]["current_period_end"]
        except (KeyError, IndexError, TypeError):
            ts = None
    return _iso(ts)


def _data_from_subscription(sub: dict, email: Optional[str] = None) -> dict:
    try:
        price = sub["items"]["data"][0]["price"]["id"]
    except (KeyError, IndexError, TypeError):
        price = None
    return {"subscription_id": sub.get("id"), "product_id": price,
            "customer": {"customer_id": sub.get("customer"), "email": email},
            "payment_id": sub.get("latest_invoice") if isinstance(sub.get("latest_invoice"), str) else None,
            "current_period_end": _period_end(sub)}


async def _orphan(event: dict, data: dict, why: str) -> None:
    await billing.record_orphan_payment(event["id"], event.get("type", ""), data, why)


async def _activate(event: dict, user_id: str, plan: str, data: dict, status: str) -> None:
    try:
        await billing.activate_plan(user_id, plan, data, status=status)
    except billing.SubscriptionConflict as e:
        await _orphan(event, data, f"subscription conflict: {e}")


async def handle_event(event: dict) -> str:
    etype = event.get("type", "")
    obj = (event.get("data") or {}).get("object") or {}

    if etype == "checkout.session.completed":
        if obj.get("mode") != "subscription":
            return "ignored"
        meta = obj.get("metadata") or {}
        user_id = obj.get("client_reference_id") or meta.get("user_id")
        plan = meta.get("plan")
        email = (obj.get("customer_details") or {}).get("email") or obj.get("customer_email")
        data = {"subscription_id": obj.get("subscription"),
                "customer": {"customer_id": obj.get("customer"), "email": email},
                "payment_id": obj.get("payment_intent")}
        if not user_id or plan not in plans.PAID_PLANS:
            await _orphan(event, data, "checkout session without a usable user_id/plan")
            return "orphaned"
        trialing = obj.get("payment_status") == "no_payment_required"
        await _activate(event, user_id, plan, data, "trialing" if trialing else "active")
        return "activated"

    if etype in ("customer.subscription.created", "customer.subscription.updated"):
        meta = obj.get("metadata") or {}
        user_id = meta.get("user_id")
        plan = _sub_plan(obj)
        data = _data_from_subscription(obj)
        if not user_id or not plan:
            await _orphan(event, data, "subscription without user_id/plan metadata")
            return "orphaned"
        status = obj.get("status")
        if status in ("active", "trialing"):
            await _activate(event, user_id, plan, data, status)
            if obj.get("cancel_at_period_end") and data["current_period_end"]:
                await billing.schedule_downgrade(
                    user_id, plans.PLAN_TO_DB_TIER[plan], data["current_period_end"])
            return "synced"
        if status in ("unpaid", "incomplete_expired", "canceled"):
            await billing.end_paid_access(user_id, reason="ended")
            return "ended"
        return "ignored"  # incomplete / past_due: Stripe is still retrying

    if etype == "customer.subscription.deleted":
        user_id = (obj.get("metadata") or {}).get("user_id")
        if not user_id:
            await _orphan(event, _data_from_subscription(obj), "cancelled subscription without user_id")
            return "orphaned"
        await billing.end_paid_access(user_id, reason="cancelled")
        return "ended"

    if etype == "invoice.payment_failed":
        try:
            from app.services.alerts import record_error
            await record_error("payment_failed", f"stripe invoice {obj.get('id')} failed",
                               severity="warning", context={"event_id": event.get("id")},
                               dedupe_key=f"stripe-fail:{obj.get('id')}")
        except Exception as e:  # noqa: BLE001
            logger.warning("[stripe] payment_failed alert skipped: %s", e)
        return "alerted"

    return "ignored"


# The second path is the one registered on the Stripe dashboard.
@router.post("/api/payments/webhook")
@router.post("/webhooks/stripe")
async def stripe_webhook(request: Request):
    secret = os.getenv("STRIPE_WEBHOOK_SECRET", "").strip()
    if not secret:
        raise HTTPException(503, detail={"error": "stripe_webhook_not_configured"})
    body = await request.body()
    if not stripe_provider.verify_signature(body, request.headers.get("stripe-signature"), secret):
        raise HTTPException(400, detail={"error": "invalid_signature"})
    try:
        event = json.loads(body)
        event_id = event["id"]
    except (ValueError, KeyError, TypeError):
        raise HTTPException(400, detail={"error": "invalid_payload"})
    if await _seen(event_id):
        return {"received": True, "duplicate": True}
    try:
        outcome = await handle_event(event)
    except Exception as e:  # noqa: BLE001
        logger.error("[stripe] event %s failed: %s", event_id, e)
        raise HTTPException(500, detail={"error": "processing_failed"})  # Stripe retries
    await _remember(event)
    return {"received": True, "outcome": outcome}
