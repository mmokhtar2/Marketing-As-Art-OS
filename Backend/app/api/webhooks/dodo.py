"""
MAA OS — DodoPay Webhook Handler
Handles: payment.succeeded, payment.failed, subscription.created, subscription.cancelled

Signature verification: HMAC-SHA256 via whsec_ secret (DodoPay standard)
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


def _verify_dodo_signature(payload_bytes: bytes, signature_header: str) -> bool:
    """
    Verify DodoPay webhook signature.
    Header format: "t=TIMESTAMP,v1=HMAC_HEX"
    """
    if not DODO_WEBHOOK_SECRET:
        logger.warning("[dodo_webhook] DODO_PAYMENTS_WEBHOOK_SECRET not set — skipping verification")
        return True  # Skip in dev if not configured

    try:
        secret = DODO_WEBHOOK_SECRET
        # Strip whsec_ prefix if present, then base64-decode
        if secret.startswith("whsec_"):
            secret_bytes = base64.b64decode(secret[6:])
        else:
            secret_bytes = secret.encode()

        # Parse header: t=TIMESTAMP,v1=SIG
        parts = {p.split("=", 1)[0]: p.split("=", 1)[1] for p in signature_header.split(",") if "=" in p}
        timestamp = parts.get("t", "")
        sig_v1 = parts.get("v1", "")

        if not timestamp or not sig_v1:
            logger.error("[dodo_webhook] Missing t or v1 in signature header")
            return False

        # Signed payload = timestamp + "." + body
        signed = f"{timestamp}.".encode() + payload_bytes
        expected = hmac.new(secret_bytes, signed, hashlib.sha256).hexdigest()
        return hmac.compare_digest(expected, sig_v1)

    except Exception as e:
        logger.error(f"[dodo_webhook] Signature verification error: {e}")
        return False


def _log_event(event_type: str, payload: dict) -> None:
    """Log webhook event for debugging."""
    logger.info(f"[dodo_webhook] EVENT={event_type} | payload_id={payload.get('id', 'unknown')}")


@router.post("/dodo")
async def dodo_webhook(
    request: Request,
    webhook_signature: Optional[str] = Header(None, alias="webhook-signature"),
):
    """
    DodoPay webhook receiver.
    Endpoint: POST /api/webhooks/dodo
    Events handled: payment.succeeded, payment.failed, subscription.created, subscription.cancelled
    """
    body = await request.body()

    # Verify signature if provided
    if webhook_signature:
        if not _verify_dodo_signature(body, webhook_signature):
            logger.warning("[dodo_webhook] Signature verification FAILED")
            raise HTTPException(status_code=401, detail="Invalid webhook signature")
    else:
        logger.warning("[dodo_webhook] No webhook-signature header — proceeding without verification")

    try:
        payload = json.loads(body)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    event_type = payload.get("type", payload.get("event_type", "unknown"))
    _log_event(event_type, payload)

    # ── Event Handlers ────────────────────────────────────────────────────────

    if event_type == "payment.succeeded":
        await _handle_payment_succeeded(payload)

    elif event_type == "payment.failed":
        await _handle_payment_failed(payload)

    elif event_type == "subscription.created":
        await _handle_subscription_created(payload)

    elif event_type == "subscription.cancelled":
        await _handle_subscription_cancelled(payload)

    else:
        logger.info(f"[dodo_webhook] Unhandled event type: {event_type}")

    return {"status": "received", "event": event_type, "timestamp": datetime.utcnow().isoformat()}


# ── Individual Event Handlers ─────────────────────────────────────────────────

async def _handle_payment_succeeded(payload: dict) -> None:
    """
    Payment succeeded — activate subscription, send confirmation.
    """
    data = payload.get("data", payload)
    payment_id = data.get("payment_id") or data.get("id")
    amount = data.get("total_amount") or data.get("amount")
    currency = data.get("currency", "USD")
    customer = data.get("customer", {})
    customer_email = customer.get("email") if isinstance(customer, dict) else str(customer)

    logger.info(
        f"[dodo_webhook] PAYMENT SUCCESS | id={payment_id} | "
        f"amount={amount} {currency} | customer={customer_email}"
    )

    # TODO: Update Supabase subscription status, trigger onboarding flow
    # supabase.table("subscriptions").upsert({...}).execute()


async def _handle_payment_failed(payload: dict) -> None:
    """
    Payment failed — log, optionally alert customer.
    """
    data = payload.get("data", payload)
    payment_id = data.get("payment_id") or data.get("id")
    reason = data.get("error_message") or data.get("failure_reason", "Unknown")
    customer = data.get("customer", {})
    customer_email = customer.get("email") if isinstance(customer, dict) else str(customer)

    logger.warning(
        f"[dodo_webhook] PAYMENT FAILED | id={payment_id} | "
        f"reason={reason} | customer={customer_email}"
    )

    # TODO: Send payment failure notification email via Resend/SendGrid


async def _handle_subscription_created(payload: dict) -> None:
    """
    New subscription created — provision MAA OS access.
    """
    data = payload.get("data", payload)
    sub_id = data.get("subscription_id") or data.get("id")
    plan_id = data.get("product_id") or data.get("plan_id")
    customer = data.get("customer", {})
    customer_email = customer.get("email") if isinstance(customer, dict) else str(customer)

    logger.info(
        f"[dodo_webhook] SUBSCRIPTION CREATED | id={sub_id} | "
        f"plan={plan_id} | customer={customer_email}"
    )

    # TODO: Create user record in Supabase, assign MAA OS tier, send welcome email


async def _handle_subscription_cancelled(payload: dict) -> None:
    """
    Subscription cancelled — update access, preserve data.
    """
    data = payload.get("data", payload)
    sub_id = data.get("subscription_id") or data.get("id")
    customer = data.get("customer", {})
    customer_email = customer.get("email") if isinstance(customer, dict) else str(customer)
    cancelled_at = data.get("cancelled_at") or data.get("ends_at", "")

    logger.info(
        f"[dodo_webhook] SUBSCRIPTION CANCELLED | id={sub_id} | "
        f"customer={customer_email} | effective={cancelled_at}"
    )

    # TODO: Downgrade to free tier, flag for win-back sequence
