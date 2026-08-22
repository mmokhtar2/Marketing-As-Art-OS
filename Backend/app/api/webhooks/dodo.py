"""
MAA OS — DodoPay Webhook Handler (completed Day 1, step 1.6 / WS1)
Handles: payment.succeeded, payment.failed, subscription.created,
         subscription.active, subscription.renewed, subscription.cancelled

Security: HMAC-SHA256 signature via whsec_ secret — ALWAYS ENFORCED.
          Missing/invalid signature = 401. Missing secret = 503 misconfig,
          in every environment (including test_mode). There is no
          "skip verification" path: an unconfigured secret must never be
          treated as "auth not required", since event payloads carry the
          user_id and tier used to activate or cancel a subscription.
Idempotency: webhook_events table — replayed event ids are no-ops.
Activation: subscription events write plan tier to user_profiles + subscriptions
            (Pricing Guide 13; entitlements unlock without re-login).
"""
from __future__ import annotations

import os
import hmac
import hashlib
import base64
import json
import logging
from datetime import datetime

from fastapi import APIRouter, Request, HTTPException, Header
from typing import Optional

logger = logging.getLogger(__name__)

router = APIRouter()

DODO_WEBHOOK_SECRET = os.getenv("DODO_PAYMENTS_WEBHOOK_SECRET", "")
DODO_API_KEY = os.getenv("DODO_PAYMENTS_API_KEY", "")
DODO_ENVIRONMENT = os.getenv("DODO_PAYMENTS_ENVIRONMENT", "test_mode")

# Pricing SSOT (Pricing & Packaging Guide v1.0): creator 399 / growth 799 /
# pro 1899 / enterprise 5000+. Product-id map wins when provided.
TIER_PRICES_USD = {"creator": 399, "growth": 799, "pro": 1899, "enterprise": 5000}


def _product_tier_map() -> dict:
    """Optional env JSON: DODO_PRODUCT_TIER_MAP={"prod_x":"creator", ...}"""
    try:
        return json.loads(os.getenv("DODO_PRODUCT_TIER_MAP", "") or "{}")
    except json.JSONDecodeError:
        logger.error("[dodo_webhook] DODO_PRODUCT_TIER_MAP is not valid JSON — ignored")
        return {}


def _verify_dodo_signature(payload_bytes: bytes, signature_header: str) -> bool:
    """Verify DodoPay webhook signature. Header: "t=TIMESTAMP,v1=HMAC_HEX"."""
    if not DODO_WEBHOOK_SECRET:
        return False
    try:
        secret = DODO_WEBHOOK_SECRET
        if secret.startswith("whsec_"):
            secret_bytes = base64.b64decode(secret[6:])
        else:
            secret_bytes = secret.encode()

        parts = {p.split("=", 1)[0]: p.split("=", 1)[1]
                 for p in signature_header.split(",") if "=" in p}
        timestamp = parts.get("t", "")
        sig_v1 = parts.get("v1", "")
        if not timestamp or not sig_v1:
            logger.error("[dodo_webhook] Missing t or v1 in signature header")
            return False

        signed = f"{timestamp}.".encode() + payload_bytes
        expected = hmac.new(secret_bytes, signed, hashlib.sha256).hexdigest()
        return hmac.compare_digest(expected, sig_v1)
    except Exception as e:
        logger.error(f"[dodo_webhook] Signature verification error: {e}")
        return False


async def _already_processed(event_id: str, event_type: str, payload: dict) -> bool:
    """Record event id; True when this id was already handled (idempotency)."""
    if not event_id:
        return False
    try:
        from app.services.supabase_rest import sb_rest
        await sb_rest("POST", "webhook_events", json={
            "event_id": event_id, "provider": "dodo",
            "event_type": event_type, "payload": payload,
        }, prefer="return=minimal")
        return False
    except Exception as e:
        text = str(e)
        if "409" in text or "duplicate" in text.lower() or "23505" in text:
            logger.info(f"[dodo_webhook] duplicate event {event_id} — no-op")
            return True
        logger.warning(f"[dodo_webhook] idempotency store unavailable ({e}) — proceeding")
        return False


def _extract(data: dict, *keys, default=None):
    for k in keys:
        if data.get(k) is not None:
            return data[k]
    return default


async def _resolve_user_id(data: dict) -> Optional[str]:
    """user_id from metadata, else user_profiles lookup by customer email."""
    meta = data.get("metadata") or {}
    uid = meta.get("user_id") or data.get("user_id")
    if uid:
        return str(uid)
    customer = data.get("customer") or {}
    email = customer.get("email") if isinstance(customer, dict) else None
    if not email:
        return None
    try:
        from app.services.supabase_rest import sb_rest
        rows = await sb_rest("GET", "user_profiles",
                             params={"email": f"eq.{email}", "select": "user_id"})
        return rows[0]["user_id"] if rows else None
    except Exception as e:
        logger.error(f"[dodo_webhook] user lookup failed for {email}: {e}")
        return None


def _resolve_tier(data: dict) -> Optional[str]:
    """Tier: metadata.plan_tier > product map > amount heuristic (USD or cents)."""
    meta = data.get("metadata") or {}
    tier = meta.get("plan_tier") or meta.get("tier")
    if tier in TIER_PRICES_USD or tier == "free_trial":
        return tier
    product_id = _extract(data, "product_id", "plan_id")
    if product_id:
        mapped = _product_tier_map().get(str(product_id))
        if mapped:
            return mapped
    amount = _extract(data, "total_amount", "amount", "recurring_pre_tax_amount")
    if amount is not None:
        try:
            usd = float(amount)
            if usd >= 10000:  # cents
                usd /= 100.0
            for t in ("enterprise", "pro", "growth", "creator"):
                if usd >= TIER_PRICES_USD[t] * 0.9:
                    return t
        except (TypeError, ValueError):
            pass
    return None


async def _activate_tier(user_id: str, tier: str, data: dict) -> None:
    """Write tier to subscriptions + user_profiles; unlock without re-login."""
    from app.services.supabase_rest import sb_rest
    now = datetime.utcnow().isoformat()
    sub_row = {
        "user_id": user_id,
        "plan_tier": tier,
        "status": "active",
        "dodo_sub_id": _extract(data, "subscription_id", "id"),
        "dodo_product_id": _extract(data, "product_id", "plan_id"),
        "dodo_customer_id": (data.get("customer") or {}).get("customer_id")
                            if isinstance(data.get("customer"), dict) else None,
        "last_payment_id": _extract(data, "payment_id"),
        "current_period_end": _extract(data, "current_period_end", "next_billing_date"),
        "cancelled_at": None,
        "updated_at": now,
    }
    await sb_rest("POST", "subscriptions", json=sub_row,
                  params={"on_conflict": "user_id"},
                  prefer="resolution=merge-duplicates,return=minimal")
    await sb_rest("PATCH", "user_profiles",
                  params={"user_id": f"eq.{user_id}"},
                  json={"plan_tier": tier, "tier_updated_at": now},
                  prefer="return=minimal")
    try:
        from app.services.entitlements import invalidate_user_tier
        invalidate_user_tier(user_id)
    except Exception:
        pass
    logger.info(f"[dodo_webhook] ACTIVATED tier={tier} user={user_id}")


async def process_dodo_event(body: bytes, signature_header: Optional[str]) -> dict:
    """Shared processing core — used by /api/webhooks/dodo AND /api/payments/webhook."""
    # ── Signature enforcement (fail closed, unconditionally) ─────────────────
    # A missing DODO_WEBHOOK_SECRET must NEVER be treated as "verification
    # not required" in any environment, including test_mode. Previously,
    # unset secret + non-"live_mode" environment silently skipped
    # verification and processed the body anyway — since event payloads
    # supply the user_id and tier used to activate/cancel a subscription,
    # that was a full authorization bypass, not just a missing nicety.
    if not DODO_WEBHOOK_SECRET:
        logger.error(
            "[dodo_webhook] DODO_PAYMENTS_WEBHOOK_SECRET is not configured "
            f"(environment={DODO_ENVIRONMENT}) — refusing to process webhook"
        )
        raise HTTPException(status_code=503, detail="Webhook secret not configured")

    if not signature_header:
        logger.warning("[dodo_webhook] missing webhook-signature header — rejected")
        raise HTTPException(status_code=401, detail="Missing webhook signature")

    if not _verify_dodo_signature(body, signature_header):
        logger.warning("[dodo_webhook] signature verification FAILED")
        raise HTTPException(status_code=401, detail="Invalid webhook signature")

    try:
        payload = json.loads(body)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    event_type = payload.get("type", payload.get("event_type", "unknown"))
    event_id = str(payload.get("id")
                   or (payload.get("data") or {}).get("payment_id")
                   or (payload.get("data") or {}).get("subscription_id")
                   or "") + f":{event_type}"
    logger.info(f"[dodo_webhook] EVENT={event_type} id={event_id}")

    if await _already_processed(event_id, event_type, payload):
        return {"status": "duplicate", "event": event_type}

    data = payload.get("data", payload)

    if event_type in ("payment.succeeded", "subscription.created",
                      "subscription.active", "subscription.renewed"):
        user_id = await _resolve_user_id(data)
        tier = _resolve_tier(data)
        if user_id and tier:
            await _activate_tier(user_id, tier, data)
        else:
            logger.warning(
                f"[dodo_webhook] {event_type} without resolvable user/tier "
                f"(user={user_id}, tier={tier}) — logged only")
    elif event_type == "payment.failed":
        reason = _extract(data, "error_message", "failure_reason", default="Unknown")
        logger.warning(f"[dodo_webhook] PAYMENT FAILED | reason={reason}")
    elif event_type == "subscription.cancelled":
        user_id = await _resolve_user_id(data)
        if user_id:
            from app.services.supabase_rest import sb_rest
            now = datetime.utcnow().isoformat()
            effective = _extract(data, "cancelled_at", "ends_at",
                                 "current_period_end", default=now)
            await sb_rest("PATCH", "subscriptions",
                          params={"user_id": f"eq.{user_id}"},
                          json={"status": "cancelled", "cancelled_at": now,
                                "updated_at": now},
                          prefer="return=minimal")
            # next-cycle downgrade (keeps access until period end)
            try:
                rows = await sb_rest("GET", "user_profiles",
                                     params={"user_id": f"eq.{user_id}",
                                             "select": "plan_tier"})
                from_tier = rows[0]["plan_tier"] if rows else "creator"
                await sb_rest("POST", "scheduled_plan_changes", json={
                    "user_id": user_id, "from_tier": from_tier,
                    "to_tier": "free_trial", "effective_at": effective,
                }, prefer="return=minimal")
            except Exception as e:
                logger.warning(f"[dodo_webhook] downgrade scheduling failed: {e}")
            logger.info(f"[dodo_webhook] CANCELLED user={user_id} effective={effective}")
    else:
        logger.info(f"[dodo_webhook] Unhandled event type: {event_type}")

    return {"status": "received", "event": event_type,
            "timestamp": datetime.utcnow().isoformat()}


@router.post("/dodo")
async def dodo_webhook(
    request: Request,
    webhook_signature: Optional[str] = Header(None, alias="webhook-signature"),
):
    """DodoPay webhook receiver — POST /api/webhooks/dodo."""
    body = await request.body()
    return await process_dodo_event(body, webhook_signature)


# NOTE for local/dev testing now that verification is unconditional: you
# must set DODO_PAYMENTS_WEBHOOK_SECRET (a real or dummy whsec_-style value)
# in every environment, including local dev and CI, and sign test payloads
# with it using the same "t=<ts>,v1=<hmac>" scheme _verify_dodo_signature
# expects. There is no longer an "unsigned test mode" shortcut — this is
# intentional, since that shortcut was the vulnerability.