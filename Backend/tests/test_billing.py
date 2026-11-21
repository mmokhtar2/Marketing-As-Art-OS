"""
Billing bookkeeping (tier activation, cancellation, downgrades) and the payment-provider seam.

Provider-neutral: no payment provider is connected (Dodo Payments was removed, Stripe is next),
so these tests drive app.services.billing directly, the way a provider's webhook handler will.
"""
import asyncio
import sys
import types

import pytest
from fastapi import HTTPException

from app.services import billing


def run(coro):
    return asyncio.run(coro)


class DB:
    def __init__(self):
        self.tables = {"user_profiles": {}, "subscriptions": {}, "scheduled_plan_changes": [],
                       "payment_orphans": {}, "app_errors": []}

    async def sb_rest(self, method, path, json=None, params=None, prefer=None, timeout=10.0):
        params = params or {}
        t = self.tables
        if path == "user_profiles":
            if method == "GET":
                uid = params["user_id"].replace("eq.", "")
                return [t[path][uid]] if uid in t[path] else []
            if method == "POST":
                t[path].setdefault(json["user_id"], {}).update(json)
                return []
        if path == "subscriptions":
            if method == "GET":
                uid = params["user_id"].replace("eq.", "")
                return [t[path][uid]] if uid in t[path] else []
            if method == "POST":
                t[path].setdefault(json["user_id"], {}).update(json)
                return []
            if method == "PATCH":
                uid = params["user_id"].replace("eq.", "")
                t[path].setdefault(uid, {}).update(json)
                return []
        if path == "scheduled_plan_changes":
            if method == "POST":
                t[path].append({"id": str(len(t[path]) + 1), "applied_at": None, **json})
                return []
            if method == "GET":
                return [r for r in t[path] if r["applied_at"] is None]
            if method == "PATCH":
                for r in t[path]:
                    if "id" in params and r["id"] != params["id"].replace("eq.", ""):
                        continue
                    if "user_id" in params and r["user_id"] != params["user_id"].replace("eq.", ""):
                        continue
                    if "to_tier" in params and r["to_tier"] != params["to_tier"].replace("eq.", ""):
                        continue
                    if params.get("applied_at") == "is.null" and r["applied_at"] is not None:
                        continue
                    r.update(json)
                return []
        if path == "payment_orphans":
            t[path][json["event_id"]] = json
            return []
        if path == "app_errors":
            t[path].append(json)
            return []
        raise AssertionError(f"unexpected {method} {path}")


@pytest.fixture
def db(monkeypatch):
    d = DB()
    mod = types.ModuleType("app.services.supabase_rest")
    mod.sb_rest = d.sb_rest
    monkeypatch.setitem(sys.modules, "app.services.supabase_rest", mod)
    monkeypatch.delenv("ALERT_WEBHOOK_URL", raising=False)
    return d


def _data(sub_id="sub_1", **extra):
    return {"subscription_id": sub_id, "product_id": "prod_x", "customer": {"email": "payer@example.test"}, **extra}


# ── activation ──────────────────────────────────────────────────────────────
def test_activation_writes_tier_and_subscription(db):
    run(billing.activate_plan("u1", "pro", _data(next_billing_date="2026-12-01T00:00:00+00:00")))
    assert db.tables["user_profiles"]["u1"]["plan_tier"] == "pro"
    assert db.tables["subscriptions"]["u1"]["status"] == "active"
    assert db.tables["subscriptions"]["u1"]["current_period_end"] == "2026-12-01T00:00:00+00:00"


def test_trial_subscription_is_recorded_as_trialing(db):
    run(billing.activate_plan("u1", "growth", _data(), status="trialing"))
    assert db.tables["subscriptions"]["u1"]["status"] == "trialing"


def test_payment_event_does_not_erase_the_billing_date(db):
    run(billing.activate_plan("u1", "growth", _data(next_billing_date="2026-11-01T00:00:00+00:00")))
    run(billing.activate_plan("u1", "growth", _data(payment_id="pay_9")))
    assert db.tables["subscriptions"]["u1"]["current_period_end"] == "2026-11-01T00:00:00+00:00"
    assert db.tables["subscriptions"]["u1"]["last_payment_id"] == "pay_9"


def test_a_second_subscription_cannot_displace_a_live_one(db):
    run(billing.activate_plan("victim", "pro", _data()))
    with pytest.raises(billing.SubscriptionConflict):
        run(billing.activate_plan("victim", "growth", _data(sub_id="sub_attacker"), status="trialing"))
    assert db.tables["subscriptions"]["victim"]["dodo_sub_id"] == "sub_1"   # historical column name
    assert db.tables["user_profiles"]["victim"]["plan_tier"] == "pro"


def test_tier_write_survives_a_missing_tier_updated_at_column(db):
    """Before migration 017 runs the column does not exist; the tier must still land."""
    real = db.sb_rest

    async def strict(method, path, json=None, **kw):
        if path == "user_profiles" and method == "POST" and "tier_updated_at" in (json or {}):
            raise Exception("400 PGRST204 Could not find the 'tier_updated_at' column")
        return await real(method, path, json=json, **kw)

    sys.modules["app.services.supabase_rest"].sb_rest = strict
    run(billing.activate_plan("u1", "growth", {}))
    assert db.tables["user_profiles"]["u1"]["plan_tier"] == "growth"


# ── cancellation and re-subscription ───────────────────────────────────────
def test_cancellation_keeps_access_until_period_end_then_downgrades(db):
    run(billing.activate_plan("u1", "growth", _data(next_billing_date="2020-01-01T00:00:00+00:00")))
    run(billing.schedule_downgrade("u1", "growth", "2020-01-01T00:00:00+00:00"))
    assert db.tables["user_profiles"]["u1"]["plan_tier"] == "growth"   # still paid
    assert run(billing.apply_due_plan_changes()) == 1
    assert db.tables["user_profiles"]["u1"]["plan_tier"] == "free_trial"
    assert run(billing.apply_due_plan_changes()) == 0                  # applied once


def test_resubscribing_cancels_the_pending_downgrade(db):
    run(billing.activate_plan("u1", "growth", _data(next_billing_date="2020-01-01T00:00:00+00:00")))
    run(billing.schedule_downgrade("u1", "growth", "2020-01-01T00:00:00+00:00"))
    db.tables["subscriptions"]["u1"]["status"] = "cancelled"       # what the provider's cancel event records
    run(billing.activate_plan("u1", "pro", _data(sub_id="sub_2")))
    assert run(billing.apply_due_plan_changes()) == 0
    assert db.tables["user_profiles"]["u1"]["plan_tier"] == "pro"


# ── the payment-provider seam ───────────────────────────────────────────────
def test_with_no_provider_checkout_and_plan_change_fail_clearly():
    from app.services import payment_provider as pp
    assert not pp.is_configured()
    with pytest.raises(pp.PaymentsNotConfigured):
        pp.get_provider().create_checkout_url(plan="pro", trial=False, user_id="u", email="payer@example.test")
    with pytest.raises(pp.PaymentsNotConfigured):
        run(pp.get_provider().change_plan("sub_1", "pro", at_period_end=False))


def test_a_registered_provider_is_the_one_used(monkeypatch):
    from app.services import payment_provider as pp

    class Fake:
        name = "fake"

        def create_checkout_url(self, *, plan, trial, user_id, email):
            return f"https://pay.example/{plan}?u={user_id}"

        async def change_plan(self, subscription_id, plan, *, at_period_end):
            return None

    monkeypatch.setattr(pp, "_provider", Fake())
    assert pp.is_configured()
    assert pp.get_provider().create_checkout_url(plan="pro", trial=False, user_id="u1", email="x") == "https://pay.example/pro?u=u1"


def test_checkout_route_answers_503_payments_not_configured_without_a_provider(monkeypatch):
    from app.api import account
    from app.services import access

    async def _profile(*a, **k):
        return {}

    async def _none(*a, **k):
        return []

    monkeypatch.setattr(access, "ensure_profile", _profile)
    mod = types.ModuleType("app.services.supabase_rest")
    mod.sb_rest = _none
    monkeypatch.setitem(sys.modules, "app.services.supabase_rest", mod)
    with pytest.raises(HTTPException) as e:
        run(account.create_checkout(account.CheckoutRequest(plan="pro"), {"id": "u1", "email": "payer@example.test"}))
    assert e.value.status_code == 503 and e.value.detail["error"] == "payments_not_configured"


def test_no_dodo_left_in_the_backend_code():
    import pathlib
    root = pathlib.Path(__file__).resolve().parents[1]
    hits = []
    for p in list((root / "app").rglob("*.py")) + [root / "main.py"]:
        t = p.read_text(encoding="utf-8", errors="ignore").lower()
        if "dodopayments" in t or "dodo_payments" in t or "process_dodo" in t:
            hits.append(str(p.relative_to(root)))
    assert hits == []
