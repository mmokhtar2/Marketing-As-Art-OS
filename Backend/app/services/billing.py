"""
MAA OS — billing: checkout links, payer resolution, tier activation.

WHY THIS EXISTS (launch blocker P0-1, 2026-10-02). A normal signup paid and was
never granted the tier:
  1. checkout links were static strings carrying neither the user id nor the
     email, so the webhook could not tell who paid;
  2. the webhook's fallback looked the payer up in `user_profiles`, whose row
     was only created on the Brand DNA page — after checkout;
  3. an unresolvable payment was logged and answered 200, so Dodo never retried;
  4. the tier write was a PATCH, which silently updates nothing when no row exists.

Every one of those is closed here. The tier is granted ONLY by the signature-
verified webhook; nothing in this module trusts the browser.
"""
from __future__ import annotations

import json
import logging
import os
from datetime import datetime, timezone
from typing import Optional
from urllib.parse import urlencode

from app.services import plans

logger = logging.getLogger("maa.billing")

# Dodo product ids are not secrets (they appear in every checkout URL). These
# are the live products created July 2026; override with DODO_PRODUCT_IDS, a
# JSON object with the same keys, when products change.
_DEFAULT_PRODUCT_IDS = {
    "growth":       "pdt_0NdrgOCxzXIjzhM0DIQcA",
    "growth_trial": "pdt_0NgqO89tecGAWcPvn5jdE",
    "pro":          "pdt_0NdzV1wa8C08626kQ108Q",
    "pro_trial":    "pdt_0NgqO3L8FgfX5S8mHFJ7E",
}


def product_ids() -> dict:
    ids = dict(_DEFAULT_PRODUCT_IDS)
    raw = os.getenv("DODO_PRODUCT_IDS", "") or ""
    if raw.strip():
        try:
            ids.update({str(k): str(v) for k, v in json.loads(raw).items() if v})
        except json.JSONDecodeError:
            logger.error("[billing] DODO_PRODUCT_IDS is not valid JSON — using defaults")
    return ids


def product_tier_map() -> dict:
    """product id -> plan. Built from the checkout products, plus the legacy
    DODO_PRODUCT_TIER_MAP override."""
    out = {pid: key.replace("_trial", "") for key, pid in product_ids().items()}
    raw = os.getenv("DODO_PRODUCT_TIER_MAP", "") or ""
    if raw.strip():
        try:
            for pid, tier in json.loads(raw).items():
                out[str(pid)] = plans.plan_for_db_tier(str(tier))
        except json.JSONDecodeError:
            logger.error("[billing] DODO_PRODUCT_TIER_MAP is not valid JSON — ignored")
    return out


def checkout_base() -> str:
    # The configured products are live-mode products, so the live host is the
    # default (it is what the pricing pages linked to before this module). Set
    # DODO_CHECKOUT_BASE=https://test.checkout.dodopayments.com together with
    # test-mode product ids in DODO_PRODUCT_IDS to exercise the flow in test mode.
    return ((os.getenv("DODO_CHECKOUT_BASE") or "").strip().rstrip("/")
            or "https://checkout.dodopayments.com")


def build_checkout_url(*, plan: str, trial: bool, user_id: str, email: str) -> str:
    """Hosted-checkout link that identifies the payer.

    `metadata_user_id` is what the webhook resolves the customer from; `email`
    pre-fills the form and is the fallback. A 7-day trial uses the *_trial
    product, which collects card details up front — there is no card-less trial.
    """
    if plan not in ("growth", "pro"):
        raise ValueError(f"plan {plan!r} is not self-serve")
    key = f"{plan}_trial" if trial else plan
    pid = product_ids().get(key)
    if not pid:
        raise ValueError(f"no Dodo product configured for {key}")
    frontend = (os.getenv("FRONTEND_URL") or "https://www.marketingasart.art").rstrip("/")
    query = {
        "quantity": 1,
        "redirect_url": os.getenv("DODO_PAYMENTS_RETURN_URL") or f"{frontend}/payment-confirm",
        "email": email,
        "metadata_user_id": user_id,
        "metadata_plan_tier": plan,
        "metadata_trial": "1" if trial else "0",
    }
    return f"{checkout_base()}/buy/{pid}?{urlencode({k: v for k, v in query.items() if v != ''})}"


# ── Payer + tier resolution ─────────────────────────────────────────────────
async def _sb(method: str, path: str, **kw):
    from app.services.supabase_rest import sb_rest  # late import: test seam
    return await sb_rest(method, path, **kw)


async def resolve_user_id(data: dict) -> Optional[str]:
    """metadata.user_id, else the profile whose email matches the customer's."""
    meta = data.get("metadata") or {}
    uid = meta.get("user_id") or data.get("user_id")
    if uid:
        return str(uid)
    customer = data.get("customer") or {}
    email = (customer.get("email") if isinstance(customer, dict) else None) or data.get("email")
    if not email:
        return None
    for candidate in dict.fromkeys([email.strip().lower(), email.strip()]):
        try:
            rows = await _sb("GET", "user_profiles",
                             params={"email": f"eq.{candidate}", "select": "user_id"})
        except Exception as e:  # noqa: BLE001
            logger.error("[billing] profile lookup failed: %s", e)
            raise
        if rows:
            return str(rows[0]["user_id"])
    return None


def resolve_plan(data: dict) -> Optional[str]:
    """Plan: metadata.plan_tier > product id > amount heuristic."""
    meta = data.get("metadata") or {}
    tier = (meta.get("plan_tier") or meta.get("tier") or "").strip().lower()
    if tier in ("growth", "pro", "enterprise", "creator"):
        return plans.plan_for_db_tier(tier)
    product_id = data.get("product_id") or data.get("plan_id")
    if product_id:
        mapped = product_tier_map().get(str(product_id))
        if mapped:
            return mapped
    for key in ("total_amount", "amount", "recurring_pre_tax_amount"):
        amount = data.get(key)
        if amount is None:
            continue
        try:
            minor = float(amount)
        except (TypeError, ValueError):
            continue
        # Dodo reports amounts in the currency's minor unit (cents). The
        # previous rule — "treat it as cents only when >= 10000" — read a $50
        # charge (5000 cents) as $5,000 and would have granted Enterprise.
        currency = str(data.get("currency") or "USD").upper()
        if currency != "USD":
            return None      # prices are USD; never guess a plan across currencies
        return plans.tier_from_amount_usd(minor / 100.0)
    return None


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
    row = {"user_id": user_id, "plan_tier": db_tier, "tier_updated_at": _now()}
    if email:
        row["email"] = email.strip().lower()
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


async def activate_plan(user_id: str, plan: str, data: dict, *, status: str = "active") -> None:
    now = _now()
    customer = data.get("customer") if isinstance(data.get("customer"), dict) else {}
    sub_row = {
        "user_id": user_id,
        "plan_tier": plans.PLAN_TO_DB_TIER[plan],
        "status": status,
        "dodo_sub_id": data.get("subscription_id") or data.get("id"),
        "dodo_product_id": data.get("product_id") or data.get("plan_id"),
        "dodo_customer_id": customer.get("customer_id"),
        "last_payment_id": data.get("payment_id"),
        "current_period_end": data.get("current_period_end") or data.get("next_billing_date"),
        "cancelled_at": None,
        "updated_at": now,
    }
    await _sb("POST", "subscriptions", json=sub_row, params={"on_conflict": "user_id"},
              prefer="resolution=merge-duplicates,return=minimal")
    await _write_profile_tier(user_id, plans.PLAN_TO_DB_TIER[plan], customer.get("email"))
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


# ── changing the plan of an existing subscription ────────────────────────────

class PlanChangeError(Exception):
    """The payment provider did not accept the plan change."""


def _dodo_api_base() -> str:
    env = (os.getenv("DODO_PAYMENTS_ENVIRONMENT") or "test_mode").strip().lower()
    return "https://live.dodopayments.com" if env == "live_mode" else "https://test.dodopayments.com"


async def change_subscription_plan(subscription_id: str, plan: str, *, at_period_end: bool,
                                   client=None) -> None:
    """Move an existing subscription to another plan at the payment provider.

    Without this, an upgrade opened a second subscription beside the first
    (two charges a month), and a downgrade lowered the tier here while the
    provider went on charging the old price.

    Raises PlanChangeError on any failure, so the caller changes nothing
    locally unless the provider has accepted the change.
    """
    import httpx

    product_id = product_ids().get(plan)
    api_key = (os.getenv("DODO_PAYMENTS_API_KEY") or "").strip()
    if not product_id or not api_key:
        raise PlanChangeError("Plan changes are not configured.")
    body = {
        "product_id": product_id,
        "quantity": 1,
        "proration_billing_mode": "prorated_immediately",
        "effective_at": "next_billing_date" if at_period_end else "immediately",
        # A declined card must not leave the customer on a plan they did not pay for.
        "on_payment_failure": "prevent_change",
    }
    own = client is None
    client = client or httpx.AsyncClient(timeout=20)
    try:
        r = await client.post(f"{_dodo_api_base()}/subscriptions/{subscription_id}/change-plan",
                              json=body, headers={"Authorization": f"Bearer {api_key}"})
    except Exception as e:  # noqa: BLE001
        raise PlanChangeError("The payment provider could not be reached.") from e
    finally:
        if own:
            await client.aclose()
    if r.status_code >= 300:
        logger.error("[billing] change-plan refused: HTTP %s", r.status_code)
        raise PlanChangeError(f"The payment provider refused the plan change (HTTP {r.status_code}).")
