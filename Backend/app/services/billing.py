"""
MAA OS — billing: tier activation and plan-change bookkeeping (provider-neutral).

No payment provider is wired in here. Checkout and plan changes go through
app/services/payment_provider.py; a provider's webhook handler calls
activate_plan / end_paid_access / schedule_downgrade below after it has verified
the provider's signature. Nothing in this module trusts the browser.

Payload keys activate_plan reads: subscription_id, product_id (or plan_id),
customer{customer_id, email}, payment_id, current_period_end (or next_billing_date).
The `dodo_*` column names in `subscriptions` are historical (renaming needs a
migration); they now hold the active provider's ids.
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Optional

from app.services import plans

logger = logging.getLogger("maa.billing")


# ── Payer + tier resolution ─────────────────────────────────────────────────
async def _sb(method: str, path: str, **kw):
    from app.services.supabase_rest import sb_rest  # late import: test seam
    return await sb_rest(method, path, **kw)




# ── Tier writes (service role only) ─────────────────────────────────────────
def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _invalidate(user_id: str) -> None:
    for mod, fn in (("app.services.entitlements", "invalidate_user_tier"),
                    ("app.services.access", "invalidate_profile")):
        try:
            getattr(__import__(mod, fromlist=[fn]), fn)(user_id)
        except Exception:  # noqa: BLE001
            pass


async def _write_profile_tier(user_id: str, db_tier: str, email: Optional[str] = None) -> None:
    """UPSERT, not PATCH: a PATCH on a missing row updates nothing and reports
    success, which is how a paid tier used to vanish."""
    # `email` is accepted for compatibility and deliberately not written: the
    # address typed at checkout is not proof of who owns the account.
    row = {"user_id": user_id, "plan_tier": db_tier, "tier_updated_at": _now()}
    try:
        await _sb("POST", "user_profiles", json=row, params={"on_conflict": "user_id"},
                  prefer="resolution=merge-duplicates,return=minimal")
    except Exception as e:  # noqa: BLE001
        # `tier_updated_at` is added by migration 017; before it runs the column
        # does not exist. The tier itself must still be written.
        if "tier_updated_at" not in str(e) and "PGRST204" not in str(e) and "400" not in str(e):
            raise
        row.pop("tier_updated_at", None)
        await _sb("POST", "user_profiles", json=row, params={"on_conflict": "user_id"},
                  prefer="resolution=merge-duplicates,return=minimal")


class SubscriptionConflict(Exception):
    """The account is already billed through a different live subscription."""


async def activate_plan(user_id: str, plan: str, data: dict, *, status: str = "active") -> None:
    now = _now()
    customer = data.get("customer") if isinstance(data.get("customer"), dict) else {}
    incoming_sub = data.get("subscription_id")

    # Never let a second subscription take over an account that is already
    # being billed through another one: that is how a stranger's checkout
    # (started with someone else's id or email) displaced a real subscription.
    try:
        existing = await _sb("GET", "subscriptions", params={
            "user_id": f"eq.{user_id}", "select": "dodo_sub_id,status", "limit": "1"})
    except Exception:  # noqa: BLE001
        existing = []
    if (existing and incoming_sub and existing[0].get("dodo_sub_id")
            and existing[0]["dodo_sub_id"] != incoming_sub
            and existing[0].get("status") in ("active", "trialing")):
        raise SubscriptionConflict(
            f"user {user_id} already has live subscription {existing[0]['dodo_sub_id']}")

    sub_row = {
        "user_id": user_id,
        "plan_tier": plans.PLAN_TO_DB_TIER[plan],
        "status": status,
        "dodo_sub_id": incoming_sub,
        "dodo_product_id": data.get("product_id") or data.get("plan_id"),
        "dodo_customer_id": customer.get("customer_id"),
        "last_payment_id": data.get("payment_id"),
        "current_period_end": data.get("current_period_end") or data.get("next_billing_date"),
        "updated_at": now,
    }
    # An event that omits a field must not erase what an earlier event stored
    # (a payment event has no billing date; it used to null the period end).
    sub_row = {k: v for k, v in sub_row.items() if v is not None}
    sub_row["cancelled_at"] = None
    await _sb("POST", "subscriptions", json=sub_row, params={"on_conflict": "user_id"},
              prefer="resolution=merge-duplicates,return=minimal")
    await _write_profile_tier(user_id, plans.PLAN_TO_DB_TIER[plan], customer.get("email"))
    # A cancellation that was waiting to take effect no longer applies: the
    # account is paying again.
    try:
        await _sb("PATCH", "scheduled_plan_changes",
                  params={"user_id": f"eq.{user_id}", "to_tier": "eq.free_trial",
                          "applied_at": "is.null"},
                  json={"applied_at": now}, prefer="return=minimal")
    except Exception as e:  # noqa: BLE001
        logger.warning("[billing] could not clear pending cancellation for %s: %s", user_id, e)
    _invalidate(user_id)
    logger.info("[billing] ACTIVATED plan=%s status=%s user=%s", plan, status, user_id)


async def end_paid_access(user_id: str, *, reason: str) -> None:
    """Return an account to the unpaid state now (failed payment, expiry, or a
    cancellation whose period has ended). Its early-access window is measured
    from signup, so a returning ex-customer lands on the upgrade wall rather
    than on a fresh free allowance."""
    now = _now()
    try:
        await _sb("PATCH", "subscriptions", params={"user_id": f"eq.{user_id}"},
                  json={"status": reason, "updated_at": now}, prefer="return=minimal")
    except Exception as e:  # noqa: BLE001
        logger.warning("[billing] subscription status write failed: %s", e)
    await _write_profile_tier(user_id, "free_trial")
    _invalidate(user_id)
    logger.info("[billing] ENDED paid access user=%s reason=%s", user_id, reason)


async def schedule_downgrade(user_id: str, from_tier: str, effective_at: str) -> None:
    await _sb("POST", "scheduled_plan_changes", json={
        "user_id": user_id, "from_tier": from_tier,
        "to_tier": "free_trial", "effective_at": effective_at,
    }, prefer="return=minimal")


async def apply_due_plan_changes() -> int:
    """Apply scheduled downgrades whose date has passed. Run hourly.

    Nothing ever applied these rows before: a cancelled subscription kept its
    paid tier indefinitely.
    """
    now = _now()
    try:
        rows = await _sb("GET", "scheduled_plan_changes", params={
            "effective_at": f"lte.{now}", "applied_at": "is.null",
            "select": "id,user_id,to_tier", "limit": "200"})
    except Exception as e:  # noqa: BLE001
        logger.error("[billing] could not read scheduled plan changes: %s", e)
        return 0
    applied = 0
    for row in rows or []:
        try:
            to_plan = plans.plan_for_db_tier(row.get("to_tier"))
            if to_plan == "early_access":
                await end_paid_access(row["user_id"], reason="ended")
            else:
                await _write_profile_tier(row["user_id"], plans.PLAN_TO_DB_TIER[to_plan])
                _invalidate(row["user_id"])
            await _sb("PATCH", "scheduled_plan_changes", params={"id": f"eq.{row['id']}"},
                      json={"applied_at": now}, prefer="return=minimal")
            applied += 1
        except Exception as e:  # noqa: BLE001
            logger.error("[billing] plan change %s failed: %s", row.get("id"), e)
    if applied:
        logger.info("[billing] applied %d scheduled plan change(s)", applied)
    return applied


async def record_orphan_payment(event_id: str, event_type: str, data: dict, why: str) -> None:
    """A payment we could not attribute. Stored and alerted so a human can
    grant the tier — a paying customer must never be silently dropped."""
    customer = data.get("customer") if isinstance(data.get("customer"), dict) else {}
    try:
        await _sb("POST", "payment_orphans", json={
            "event_id": event_id, "event_type": event_type, "reason": why,
            "customer_email": customer.get("email"),
            "product_id": data.get("product_id"),
            "payload": data,
        }, params={"on_conflict": "event_id"},
            prefer="resolution=ignore-duplicates,return=minimal")
    except Exception as e:  # noqa: BLE001
        logger.warning("[billing] payment_orphans write skipped: %s", e)
    try:
        from app.services.alerts import record_error
        await record_error("payment_unattributed",
                           f"{event_type}: {why} (customer={customer.get('email')})",
                           severity="critical", context={"event_id": event_id},
                           dedupe_key=f"orphan:{event_id}")
    except Exception as e:  # noqa: BLE001
        logger.warning("[billing] orphan alert skipped: %s", e)


