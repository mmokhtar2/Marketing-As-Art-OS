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
import time
import logging
from datetime import datetime

from fastapi import APIRouter, Request, HTTPException, Header
from typing import Optional

logger = logging.getLogger(__name__)

router = APIRouter()

DODO_WEBHOOK_SECRET = os.getenv("DODO_PAYMENTS_WEBHOOK_SECRET", "")
DODO_API_KEY = os.getenv("DODO_PAYMENTS_API_KEY", "")
DODO_ENVIRONMENT = os.getenv("DODO_PAYMENTS_ENVIRONMENT", "test_mode")

# Prices come from the single plan catalogue (app/services/plans.py). Kept
# under this name because app/api/payments.py imports it.
from app.services import plans as _plans
from app.services import billing as _billing

TIER_PRICES_USD = dict(_plans.PRICES_USD)


def _product_tier_map() -> dict:
    """Optional env JSON: DODO_PRODUCT_TIER_MAP={"prod_x":"creator", ...}"""
    try:
        return json.loads(os.getenv("DODO_PRODUCT_TIER_MAP", "") or "{}")
    except json.JSONDecodeError:
        logger.error("[dodo_webhook] DODO_PRODUCT_TIER_MAP is not valid JSON — ignored")
        return {}


# Standard Webhooks replay window. The spec requires rejecting stale
# timestamps so a captured-and-replayed request cannot be accepted forever.
# Standard Webhooks recommends 5 minutes. Made configurable because replaying
# an old message from the provider dashboard re-sends the ORIGINAL timestamp,
# which a strict window rejects before the signature is ever compared -- an
# indistinguishable 401. Replay *damage* is prevented by the idempotency store
# (see _already_processed), not by this window, so widening it for a debugging
# session is safe.
WEBHOOK_TOLERANCE_SECONDS = int(os.getenv("DODO_WEBHOOK_TOLERANCE_SECONDS", str(5 * 60)))



def _secret_key_candidates(secret: str) -> list:
    """Every plausible HMAC key derivable from a configured webhook secret.

    Order is most-likely-first; all are tried, so order only affects nothing
    but readability. Duplicates are removed so the digest loop stays cheap.
    """
    raw = (secret or "").strip()
    if not raw:
        return []
    body = raw[6:] if raw.startswith("whsec_") else raw
    candidates = []
    try:
        decoded = base64.b64decode(body, validate=True)
        if decoded:
            candidates.append(decoded)
    except Exception:
        pass
    candidates.append(body.encode())
    candidates.append(raw.encode())
    seen = set()
    unique = []
    for c in candidates:
        if c not in seen:
            seen.add(c)
            unique.append(c)
    return unique


def _verify_dodo_signature(
    payload_bytes: bytes,
    signature_header: str,
    webhook_id: str = "",
    webhook_timestamp: str = "",
) -> bool:
    """Verify a DodoPay webhook using the Standard Webhooks specification.

    ROOT CAUSE THIS FIXES (diagnosed live, 24 Aug 2026)
    ---------------------------------------------------
    Every delivery to this endpoint returned 401 even with the correct secret
    configured, because this function implemented a Stripe-style scheme while
    DodoPay implements Standard Webhooks (https://standardwebhooks.com/).
    Four concrete mismatches, any one of which alone makes verification
    impossible:

      | aspect        | was (Stripe-style)        | actual (Standard Webhooks)        |
      |---------------|---------------------------|-----------------------------------|
      | headers read  | webhook-signature only    | webhook-id, webhook-timestamp,    |
      |               |                           | webhook-signature                 |
      | timestamp     | parsed from "t=" in the   | separate `webhook-timestamp`      |
      |               | signature header          | header                            |
      | signed string | "{timestamp}.{payload}"   | "{id}.{timestamp}.{payload}"      |
      | encoding      | hex                       | base64                            |

    The header value is a space-separated list of `v{version},{signature}`
    pairs, so a secret rotation can publish two valid signatures at once. Any
    one matching pair is sufficient.
    """
    if not DODO_WEBHOOK_SECRET:
        return False
    try:
        # Which byte-string the HMAC key is derived from is NOT uniform across
        # Standard Webhooks implementations. Svix-style senders base64-decode
        # the body after `whsec_`; others HMAC the literal string, with or
        # without the prefix. Guessing wrong yields a valid-looking but always
        # non-matching digest -- the exact symptom seen in production (a warm
        # instance returning 401 in <800ms on a genuine delivery). So derive
        # every plausible key and accept a match on any of them. This is not a
        # weakening: each candidate is still an HMAC under the operator's own
        # configured secret.
        secret_candidates = _secret_key_candidates(DODO_WEBHOOK_SECRET)
        if not secret_candidates:
            logger.error("[dodo_webhook] secret present but no usable key form")
            return False

        if not signature_header:
            logger.error("[dodo_webhook] empty webhook-signature header")
            return False

        # Reject stale deliveries (replay protection, required by the spec).
        if webhook_timestamp:
            try:
                age = abs(int(time.time()) - int(webhook_timestamp))
                if age > WEBHOOK_TOLERANCE_SECONDS:
                    logger.error(
                        "[dodo_webhook] timestamp outside tolerance (%ss old) — rejected",
                        age,
                    )
                    return False
            except (TypeError, ValueError):
                logger.error("[dodo_webhook] non-numeric webhook-timestamp — rejected")
                return False

        signed = f"{webhook_id}.{webhook_timestamp}.".encode() + payload_bytes
        expected_set = [
            base64.b64encode(
                hmac.new(key, signed, hashlib.sha256).digest()
            ).decode()
            for key in secret_candidates
        ]

        for token in signature_header.split():
            version, _, sig = token.partition(",")
            if version != "v1" or not sig:
                continue
            for expected in expected_set:
                if hmac.compare_digest(expected, sig):
                    return True

        logger.warning(
            "[dodo_webhook] no signature matched (%d key form(s) tried, "
            "%d signature(s) offered) -- the configured secret does not belong "
            "to this endpoint",
            len(secret_candidates),
            len(signature_header.split()),
        )
        return False
    except Exception as e:
        logger.error(f"[dodo_webhook] Signature verification error: {e}")
        return False


class IdempotencyUnavailable(Exception):
    """The idempotency store could not confirm whether this event is new."""


async def _already_processed(event_id: str, event_type: str, payload: dict) -> bool:
    """Record event id; True when this id was already handled (idempotency).

    Insert-and-catch-conflict is the correct primitive here: the unique index
    on `event_id` does the deduplication atomically, so two concurrent
    deliveries of the same event cannot both win the race.

    FAIL-CLOSED (pre-launch fix, P0). This previously logged a warning and
    returned False when the store was unreachable — i.e. it PROCESSED the
    event without ever confirming it was new. A retry storm during a store
    outage would then re-activate/re-renew a subscription repeatedly, which is
    precisely the "double-charge on DODO retry" risk the register lists as
    Critical and launch-blocking.

    A payment webhook must never guess. If we cannot prove the event is new we
    raise, the caller returns 503, and DodoPay retries later — which is exactly
    what provider retry semantics exist for. Losing a few minutes on a retry is
    strictly better than double-applying a billing event.
    """
    if not event_id:
        # No usable id means we cannot dedupe this delivery at all. Refuse
        # rather than process an event we could never recognise on replay.
        raise IdempotencyUnavailable("event has no usable id for idempotency")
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
        logger.error(
            "[dodo_webhook] idempotency store unavailable (%s) — REFUSING to "
            "process %s so DodoPay retries; processing blind risks a double "
            "billing side-effect", e, event_id,
        )
        raise IdempotencyUnavailable(str(e)) from e


def _extract(data: dict, *keys, default=None):
    for k in keys:
        if data.get(k) is not None:
            return data[k]
    return default


async def _resolve_user_id(data: dict) -> Optional[str]:
    """Payer: metadata.user_id (set on every checkout link we build), else the
    profile whose email matches the Dodo customer. See app/services/billing.py."""
    return await _billing.resolve_user_id(data)


def _resolve_tier(data: dict) -> Optional[str]:
    """Plan: metadata.plan_tier > product id > amount heuristic."""
    return _billing.resolve_plan(data)


async def _activate_tier(user_id: str, tier: str, data: dict, status: str = "active") -> None:
    await _billing.activate_plan(user_id, tier, data, status=status)


async def _forget_event(event_id: str) -> None:
    """Remove the idempotency record so a retry of this event is processed.

    Used only when we are about to answer 5xx: the event was recorded as seen
    before it was handled, and a retry that found the record would be treated
    as a duplicate and dropped — turning 'please retry' into 'never processed'.
    """
    try:
        from app.services.supabase_rest import sb_rest
        await sb_rest("DELETE", "webhook_events",
                      params={"event_id": f"eq.{event_id}", "provider": "eq.dodo"},
                      prefer="return=minimal")
    except Exception as e:
        logger.error(f"[dodo_webhook] could not clear idempotency record {event_id}: {e}")


GRANT_EVENTS = ("payment.succeeded", "subscription.created",
                "subscription.active", "subscription.renewed",
                "subscription.plan_changed")
END_EVENTS = ("subscription.failed", "subscription.expired", "subscription.on_hold")


async def _tell_founder(event_type: str, event_id: str, data: dict, user_id) -> None:
    """T38: payment events reach the founder's Telegram, once per event. Never raises."""
    titles = {"payment.succeeded": "payment succeeded", "payment.failed": "payment FAILED",
              "subscription.cancelled": "subscription cancelled",
              "unattributed": "payment could NOT be attributed to an account"}
    try:
        from app.services import telegram_bot
        email = None
        if user_id:
            from app.services.supabase_rest import sb_rest
            rows = await sb_rest("GET", "user_profiles", params={"user_id": f"eq.{user_id}",
                                                                 "select": "email", "limit": "1"})
            email = rows[0].get("email") if rows else None
        lines = [f"Event: {event_type}", f"Account: {email or user_id or 'not identified'}",
                 f"Plan: {_resolve_tier(data) or 'not stated'}"]
        await telegram_bot.notify_event(
            f"dodo_{event_type}", f"MAA OS: {titles.get(event_type, event_type)}", "\n".join(lines),
            key=str(event_id), user_id=user_id or "")
    except Exception as e:  # noqa: BLE001
        logger.warning(f"[dodo_webhook] founder notification skipped: {type(e).__name__}")


async def _dispatch(event_type: str, event_id: str, data: dict) -> None:
    if event_type in GRANT_EVENTS:
        user_id = await _resolve_user_id(data)
        tier = _resolve_tier(data)
        if user_id and tier:
            trialing = str(data.get("status") or "").lower() in ("trialing", "on_trial")
            try:
                await _activate_tier(user_id, tier, data,
                                     status="trialing" if trialing else "active")
                if event_type == "payment.succeeded":
                    await _tell_founder(event_type, event_id, data, user_id)
            except _billing.SubscriptionConflict as e:
                # Not retried: a retry cannot change the answer. Recorded for a
                # person to look at.
                logger.error(f"[dodo_webhook] {event_type} refused: {e}")
                await _billing.record_orphan_payment(
                    event_id, event_type, data, "account already has a different live subscription")
        elif not tier and user_id:
            # A payment for a known customer that names no plan product (a
            # subscription's own events carry the product). Nothing to grant.
            logger.info(f"[dodo_webhook] {event_type} for user={user_id} names no plan product — ignored")
        elif not user_id:
            # A PAID event we cannot attribute. Never answer 2xx: record it,
            # alert a human, and ask for a retry (the profile may not exist yet).
            logger.error(f"[dodo_webhook] {event_type} UNATTRIBUTED (no matching user) tier={tier}")
            await _billing.record_orphan_payment(event_id, event_type, data, "no matching user")
            await _tell_founder("unattributed", event_id, data, None)
            raise HTTPException(status_code=503,
                                detail="Payment could not be attributed (no matching user) — will retry")
    elif event_type == "payment.failed":
        reason = _extract(data, "error_message", "failure_reason", default="Unknown")
        logger.warning(f"[dodo_webhook] PAYMENT FAILED | reason={reason}")
        # T04: tell the customer, once per payment event. Never fails the webhook.
        try:
            user_id = await _billing.resolve_user_id(data, new_customer_ok=False)
            await _tell_founder(event_type, event_id, data, user_id)
            if user_id:
                from app.services import customer_emails
                await customer_emails.payment_failed(
                    user_id, str(_extract(data, "payment_id", default=None) or event_id))
        except Exception as e:  # noqa: BLE001
            logger.error(f"[dodo_webhook] payment-failed email not sent: {type(e).__name__}")
    elif event_type in END_EVENTS:
        # Only the subscription we recorded can end an account's access.
        user_id = await _billing.resolve_user_id(data, new_customer_ok=False)
        if user_id:
            await _billing.end_paid_access(user_id, reason=event_type.split(".", 1)[1])
        else:
            logger.warning(f"[dodo_webhook] {event_type} for an unknown subscription — ignored")
    elif event_type == "subscription.cancelled":
        user_id = await _billing.resolve_user_id(data, new_customer_ok=False)
        if not user_id:
            logger.warning("[dodo_webhook] cancellation for an unknown subscription — ignored")
            return
        from app.services.supabase_rest import sb_rest
        now = datetime.utcnow().isoformat()
        rows = await sb_rest("GET", "subscriptions",
                             params={"user_id": f"eq.{user_id}",
                                     "select": "current_period_end,plan_tier"})
        stored_end = rows[0].get("current_period_end") if rows else None
        # Access runs to the end of the period already paid for. `cancelled_at`
        # is when they cancelled, not when the period ends; using it cut
        # customers off within the hour.
        effective = _extract(data, "next_billing_date", "expires_at", default=None) or stored_end or now
        await sb_rest("PATCH", "subscriptions",
                      params={"user_id": f"eq.{user_id}"},
                      json={"status": "cancelled", "cancelled_at": now, "updated_at": now},
                      prefer="return=minimal")
        from_tier = (rows[0].get("plan_tier") if rows else None) or "growth"
        await _billing.schedule_downgrade(user_id, from_tier, effective)
        logger.info(f"[dodo_webhook] CANCELLED user={user_id} effective={effective}")
        await _tell_founder(event_type, event_id, data, user_id)
        # T04: confirm the cancellation to the customer, once per subscription.
        try:
            from app.services import customer_emails
            await customer_emails.cancellation_confirmed(
                user_id, str(_billing._subscription_id(data) or event_id), effective, from_tier)
        except Exception as e:  # noqa: BLE001
            logger.error(f"[dodo_webhook] cancellation email not sent: {type(e).__name__}")
    else:
        logger.info(f"[dodo_webhook] Unhandled event type: {event_type}")


async def process_dodo_event(
    body: bytes,
    signature_header: Optional[str],
    webhook_id: Optional[str] = None,
    webhook_timestamp: Optional[str] = None,
) -> dict:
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

    if not _verify_dodo_signature(body, signature_header,
                                  webhook_id or "", webhook_timestamp or ""):
        logger.warning("[dodo_webhook] signature verification FAILED")
        raise HTTPException(status_code=401, detail="Invalid webhook signature")

    try:
        payload = json.loads(body)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid JSON payload")

    event_type = payload.get("type", payload.get("event_type", "unknown"))
    # The signed `webhook-id` header is unique per delivery and identical on a
    # retry. The old key (subscription id + event type) was the same for every
    # renewal, hold or failure of one subscription, so only the first of each
    # was ever processed.
    event_id = (webhook_id or "").strip() or (
        str(payload.get("id")
            or (payload.get("data") or {}).get("payment_id")
            or (payload.get("data") or {}).get("subscription_id")
            or "") + f":{event_type}")
    logger.info(f"[dodo_webhook] EVENT={event_type} id={event_id}")

    try:
        if await _already_processed(event_id, event_type, payload):
            return {"status": "duplicate", "event": event_type}
    except IdempotencyUnavailable as e:
        # 503 tells DodoPay to retry. Never fall through to processing.
        raise HTTPException(
            status_code=503,
            detail="Idempotency store unavailable — event not processed, please retry",
        ) from e

    data = payload.get("data", payload)

    try:
        await _dispatch(event_type, event_id, data)
    except HTTPException:
        # Every refusal asks the provider to retry, so the record of having
        # seen this delivery must go or the retry would be dropped as a duplicate.
        await _forget_event(event_id)
        raise
    except Exception as e:
        # A failure part-way through (the store blinked while writing the plan)
        # used to leave the event marked as handled: the retry was discarded
        # and a paying customer was never activated.
        await _forget_event(event_id)
        logger.error(f"[dodo_webhook] {event_type} failed while processing: {e}")
        raise HTTPException(status_code=503, detail="Event could not be processed, please retry") from e

    return {"status": "received", "event": event_type,
            "timestamp": datetime.utcnow().isoformat()}


@router.post("/dodo")
async def dodo_webhook(
    request: Request,
    webhook_signature: Optional[str] = Header(None, alias="webhook-signature"),
    webhook_id: Optional[str] = Header(None, alias="webhook-id"),
    webhook_timestamp: Optional[str] = Header(None, alias="webhook-timestamp"),
):
    """DodoPay webhook receiver — POST /api/webhooks/dodo.

    All three Standard Webhooks headers are required: the signature is computed
    over `{webhook-id}.{webhook-timestamp}.{body}`, so dropping either of the
    first two makes verification fail no matter how correct the secret is.
    """
    body = await request.body()
    return await process_dodo_event(body, webhook_signature, webhook_id, webhook_timestamp)


# NOTE for local/dev testing now that verification is unconditional: you
# must set DODO_PAYMENTS_WEBHOOK_SECRET (a real or dummy whsec_-style value)
# in every environment, including local dev and CI, and sign test payloads
# with it using the Standard Webhooks scheme _verify_dodo_signature expects:
#
#   signed    = f"{webhook_id}.{webhook_timestamp}.".encode() + raw_body
#   signature = base64.b64encode(hmac.new(secret, signed, sha256).digest())
#   headers   = {"webhook-id": ..., "webhook-timestamp": str(int(time.time())),
#                "webhook-signature": f"v1,{signature}"}
#
# There is no "unsigned test mode" shortcut — that shortcut was the
# vulnerability.