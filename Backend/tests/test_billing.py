"""
Payment activation (launch blocker P0-1) and tier self-assignment (P0-2).

The scenario these pin: a new account signs up, pays, and must end up on the
plan it paid for — identified by the user id the checkout link carried, with an
unattributable payment retried rather than silently dropped.
"""
import asyncio
import json
import sys
import types

import pytest
from fastapi import HTTPException

from app.api.webhooks import dodo
from app.services import billing


def run(coro):
    return asyncio.get_event_loop().run_until_complete(coro)


class DB:
    def __init__(self):
        self.tables = {"user_profiles": {}, "subscriptions": {}, "webhook_events": {},
                       "scheduled_plan_changes": [], "payment_orphans": {}, "app_errors": []}
        self.calls = []

    async def sb_rest(self, method, path, json=None, params=None, prefer=None, timeout=10.0):
        params = params or {}
        self.calls.append((method, path))
        t = self.tables
        if path == "webhook_events":
            if method == "POST":
                if json["event_id"] in t[path]:
                    raise Exception("duplicate key value (23505)")
                t[path][json["event_id"]] = json
                return []
            if method == "DELETE":
                t[path].pop(params["event_id"].replace("eq.", ""), None)
                return []
        if path == "user_profiles":
            if method == "GET":
                if "email" in params:
                    e = params["email"].replace("eq.", "")
                    return [r for r in t[path].values() if r.get("email") == e]
                uid = params["user_id"].replace("eq.", "")
                return [t[path][uid]] if uid in t[path] else []
            if method == "POST":
                t[path].setdefault(json["user_id"], {}).update(json)
                return []
        if path == "subscriptions":
            if method == "GET":
                if "dodo_sub_id" in params:
                    sid = params["dodo_sub_id"].replace("eq.", "")
                    return [r for r in t[path].values() if r.get("dodo_sub_id") == sid]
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
    monkeypatch.setattr(dodo, "DODO_WEBHOOK_SECRET", "whsec_test")
    monkeypatch.setattr(dodo, "_verify_dodo_signature", lambda *a, **k: True)
    monkeypatch.delenv("ALERT_WEBHOOK_URL", raising=False)
    return d


def deliver(event_type, data, event_id="evt_1"):
    body = json.dumps({"id": event_id, "type": event_type, "data": data}).encode()
    # The signed webhook-id is the idempotency key: same on a retry, new per delivery.
    return run(dodo.process_dodo_event(body, "v1,sig", event_id, "1"))


# ── checkout link identifies the payer ──────────────────────────────────────
def test_checkout_url_carries_user_id_email_and_plan():
    url = billing.build_checkout_url(plan="pro", trial=False, user_id="user-123", email="a@b.co")
    assert "metadata_user_id=user-123" in url
    assert "metadata_plan_tier=pro" in url
    assert "email=a%40b.co" in url
    assert billing.product_ids()["pro"] in url


def test_trial_uses_the_card_collecting_trial_product():
    url = billing.build_checkout_url(plan="growth", trial=True, user_id="u", email="a@b.co")
    assert billing.product_ids()["growth_trial"] in url
    assert "metadata_trial=1" in url


@pytest.mark.parametrize("plan", ["enterprise", "creator", "free_trial", ""])
def test_only_growth_and_pro_are_self_serve(plan):
    with pytest.raises(ValueError):
        billing.build_checkout_url(plan=plan, trial=False, user_id="u", email="a@b.co")


def test_product_ids_can_be_overridden(monkeypatch):
    monkeypatch.setenv("DODO_PRODUCT_IDS", '{"pro": "pdt_new"}')
    assert billing.product_ids()["pro"] == "pdt_new"
    assert billing.product_tier_map()["pdt_new"] == "pro"


# ── plan resolution: the product that was paid for, nothing else ───────────
def test_plan_comes_from_the_product_id():
    assert billing.resolve_plan({"product_id": billing.product_ids()["growth_trial"]}) == "growth"
    assert billing.resolve_plan({"product_cart": [{"product_id": billing.product_ids()["pro"]}]}) == "pro"


def test_editing_the_checkout_link_cannot_buy_a_higher_plan():
    """`metadata_plan_tier` is a query parameter on a URL the payer controls."""
    data = {"metadata": {"plan_tier": "enterprise"}, "product_id": billing.product_ids()["growth_trial"]}
    assert billing.resolve_plan(data) == "growth"


def test_no_recognised_product_grants_nothing():
    assert billing.resolve_plan({"metadata": {"plan_tier": "pro"}}) is None
    assert billing.resolve_plan({"total_amount": 500000}) is None
    assert billing.resolve_plan({"product_id": "pdt_someone_elses"}) is None


def test_stale_metadata_does_not_regrant_the_old_plan_after_a_downgrade(db):
    deliver("subscription.active", _sub("u1", "pro"), "e1")
    renewed = {**_sub("u1", "growth"), "metadata": {"user_id": "u1", "plan_tier": "pro"}}
    deliver("subscription.renewed", renewed, "e2")
    assert db.tables["user_profiles"]["u1"]["plan_tier"] == "growth"


def _sub(user_id, plan, sub_id="sub_1", **extra):
    return {"metadata": {"user_id": user_id}, "subscription_id": sub_id,
            "product_id": billing.product_ids()[plan], **extra}


# ── THE scenario: pay before any profile exists ─────────────────────────────
def test_payment_activates_the_plan_when_no_profile_row_existed(db):
    """The original defect: the tier write was a PATCH on a row that did not
    exist yet, which updates nothing and reports success."""
    deliver("subscription.active", _sub("u1", "growth", customer={"email": "A@B.co", "customer_id": "c1"}))
    assert db.tables["user_profiles"]["u1"]["plan_tier"] == "growth"
    assert db.tables["subscriptions"]["u1"]["status"] == "active"
    # The address typed at checkout is not written onto the account.
    assert "email" not in db.tables["user_profiles"]["u1"]


def test_payer_resolved_by_email_when_metadata_is_missing(db):
    db.tables["user_profiles"]["u7"] = {"user_id": "u7", "email": "a@b.co", "plan_tier": "free_trial"}
    deliver("payment.succeeded", {"customer": {"email": "A@B.co"},
                                  "product_id": billing.product_ids()["pro"]})
    assert db.tables["user_profiles"]["u7"]["plan_tier"] == "pro"


def test_trial_subscription_is_recorded_as_trialing(db):
    deliver("subscription.active", _sub("u1", "pro", status="trialing"))
    assert db.tables["subscriptions"]["u1"]["status"] == "trialing"
    assert db.tables["user_profiles"]["u1"]["plan_tier"] == "pro"


def test_unattributable_payment_is_retried_recorded_and_alerted(db):
    """Previously: a warning in the log and HTTP 200, so Dodo never retried and
    the customer paid for nothing."""
    with pytest.raises(HTTPException) as e:
        deliver("payment.succeeded", {"customer": {"email": "nobody@nowhere.co"},
                                      "product_id": billing.product_ids()["pro"]})
    assert e.value.status_code == 503
    assert "evt_1" in db.tables["payment_orphans"]
    assert db.tables["app_errors"][0]["severity"] == "critical"
    # the retry must be processed, not swallowed as a duplicate:
    assert "evt_1" not in db.tables["webhook_events"]


def test_retry_succeeds_once_the_customer_exists(db):
    data = {"customer": {"email": "late@b.co"}, "product_id": billing.product_ids()["growth"]}
    with pytest.raises(HTTPException):
        deliver("payment.succeeded", data)
    db.tables["user_profiles"]["u3"] = {"user_id": "u3", "email": "late@b.co",
                                        "plan_tier": "free_trial"}
    deliver("payment.succeeded", data)
    assert db.tables["user_profiles"]["u3"]["plan_tier"] == "growth"


def test_replayed_delivery_is_a_noop(db):
    deliver("subscription.active", _sub("u1", "growth"))
    db.tables["user_profiles"]["u1"]["plan_tier"] = "pro"     # later change
    assert deliver("subscription.active", _sub("u1", "growth"))["status"] == "duplicate"
    assert db.tables["user_profiles"]["u1"]["plan_tier"] == "pro"


def test_second_event_of_the_same_type_for_a_subscription_is_processed(db):
    """The idempotency key used to be subscription id + event type, so the
    second hold or failure of a subscription was dropped as a duplicate."""
    deliver("subscription.active", _sub("u1", "growth"), "e1")
    deliver("subscription.on_hold", {"subscription_id": "sub_1"}, "e2")
    assert db.tables["user_profiles"]["u1"]["plan_tier"] == "free_trial"
    deliver("subscription.active", _sub("u1", "growth"), "e3")       # reactivated
    assert db.tables["user_profiles"]["u1"]["plan_tier"] == "growth"
    deliver("subscription.on_hold", {"subscription_id": "sub_1"}, "e4")
    assert db.tables["user_profiles"]["u1"]["plan_tier"] == "free_trial"


def test_event_that_fails_part_way_is_retried_not_dropped(db):
    real = db.sb_rest
    state = {"fail": True}

    async def flaky(method, path, json=None, **kw):
        if state["fail"] and path == "subscriptions" and method == "POST":
            raise Exception("connection reset")
        return await real(method, path, json=json, **kw)
    sys.modules["app.services.supabase_rest"].sb_rest = flaky
    with pytest.raises(HTTPException) as e:
        deliver("subscription.active", _sub("u1", "growth"))
    assert e.value.status_code == 503 and "evt_1" not in db.tables["webhook_events"]
    state["fail"] = False
    deliver("subscription.active", _sub("u1", "growth"))
    assert db.tables["user_profiles"]["u1"]["plan_tier"] == "growth"


def test_failed_payment_grants_nothing(db):
    deliver("payment.failed", {"metadata": {"user_id": "u1", "plan_tier": "pro"}})
    assert "u1" not in db.tables["user_profiles"]


def test_declined_trial_card_ends_paid_access_immediately(db):
    deliver("subscription.active", _sub("u1", "pro", status="trialing"), "e1")
    deliver("subscription.failed", {"subscription_id": "sub_1"}, "e2")
    assert db.tables["user_profiles"]["u1"]["plan_tier"] == "free_trial"


# ── nobody can end or take over someone else's subscription ────────────────
def test_a_strangers_failed_checkout_cannot_end_your_plan(db):
    deliver("subscription.active", _sub("victim", "pro"), "e1")
    deliver("subscription.failed", {"subscription_id": "sub_attacker",
                                    "metadata": {"user_id": "victim"},
                                    "customer": {"email": "victim@x.co"}}, "e2")
    deliver("subscription.cancelled", {"subscription_id": "sub_attacker",
                                       "metadata": {"user_id": "victim"}}, "e3")
    assert db.tables["user_profiles"]["victim"]["plan_tier"] == "pro"
    assert db.tables["subscriptions"]["victim"]["status"] == "active"
    assert db.tables["scheduled_plan_changes"] == []


def test_a_second_subscription_cannot_displace_a_live_one(db):
    deliver("subscription.active", _sub("victim", "pro"), "e1")
    deliver("subscription.active", _sub("victim", "growth", sub_id="sub_attacker", status="trialing"), "e2")
    assert db.tables["subscriptions"]["victim"]["dodo_sub_id"] == "sub_1"
    assert db.tables["user_profiles"]["victim"]["plan_tier"] == "pro"
    assert "e2" in db.tables["payment_orphans"]


# ── cancellation and re-subscription ───────────────────────────────────────
def test_cancellation_keeps_access_until_period_end_then_downgrades(db):
    deliver("subscription.active", _sub("u1", "growth", next_billing_date="2020-01-01T00:00:00+00:00"), "e1")
    deliver("subscription.cancelled", {"subscription_id": "sub_1",
                                       "cancelled_at": "2019-12-10T00:00:00+00:00"}, "e2")
    assert db.tables["user_profiles"]["u1"]["plan_tier"] == "growth"   # still paid
    # effective at the END of the paid period, not at the moment of cancelling
    assert db.tables["scheduled_plan_changes"][0]["effective_at"] == "2020-01-01T00:00:00+00:00"
    assert run(billing.apply_due_plan_changes()) == 1
    assert db.tables["user_profiles"]["u1"]["plan_tier"] == "free_trial"
    assert run(billing.apply_due_plan_changes()) == 0                  # applied once


def test_resubscribing_cancels_the_pending_downgrade(db):
    deliver("subscription.active", _sub("u1", "growth", next_billing_date="2020-01-01T00:00:00+00:00"), "e1")
    deliver("subscription.cancelled", {"subscription_id": "sub_1"}, "e2")
    deliver("subscription.active", _sub("u1", "pro", sub_id="sub_2"), "e3")
    assert run(billing.apply_due_plan_changes()) == 0
    assert db.tables["user_profiles"]["u1"]["plan_tier"] == "pro"


def test_payment_event_does_not_erase_the_billing_date(db):
    deliver("subscription.active", _sub("u1", "growth", next_billing_date="2026-11-01T00:00:00+00:00"), "e1")
    deliver("payment.succeeded", {"subscription_id": "sub_1", "payment_id": "pay_9",
                                  "product_cart": [{"product_id": billing.product_ids()["growth"]}]}, "e2")
    assert db.tables["subscriptions"]["u1"]["current_period_end"] == "2026-11-01T00:00:00+00:00"
    assert db.tables["subscriptions"]["u1"]["last_payment_id"] == "pay_9"


def test_tier_write_survives_a_missing_tier_updated_at_column(db, monkeypatch):
    """Before migration 017 runs the column does not exist; the tier must still land."""
    real = db.sb_rest

    async def strict(method, path, json=None, **kw):
        if path == "user_profiles" and method == "POST" and "tier_updated_at" in (json or {}):
            raise Exception("400 PGRST204 Could not find the 'tier_updated_at' column")
        return await real(method, path, json=json, **kw)

    sys.modules["app.services.supabase_rest"].sb_rest = strict
    run(billing.activate_plan("u1", "growth", {}))
    assert db.tables["user_profiles"]["u1"]["plan_tier"] == "growth"


# ── upgrades are purchases, not writes ──────────────────────────────────────
def test_change_plan_upgrade_no_longer_writes_the_tier():
    src = open(__import__("app.api.payments", fromlist=["x"]).__file__, encoding="utf-8").read()
    upgrade = src.split("if upgrading:")[1].split("next-cycle downgrade")[0]
    assert "checkout_required" in upgrade
    assert 'sb_rest("PATCH", "user_profiles"' not in upgrade
    assert 'sb_rest("POST", "subscriptions"' not in upgrade


# ── plan changes go through the payment provider ────────────────────────────
def _dodo(monkeypatch, status):
    import httpx
    monkeypatch.setenv("DODO_PAYMENTS_API_KEY", "k")
    monkeypatch.setenv("DODO_CHECKOUT_BASE", "https://test.checkout.dodopayments.com")
    seen = {}

    def handler(request):
        seen["url"] = str(request.url)
        seen["body"] = json.loads(request.content)
        return httpx.Response(status, json={})
    return httpx.AsyncClient(transport=httpx.MockTransport(handler)), seen


def test_upgrade_changes_the_existing_subscription_instead_of_opening_a_second(monkeypatch):
    client, seen = _dodo(monkeypatch, 200)
    run(billing.change_subscription_plan("sub_1", "pro", at_period_end=False, client=client))
    assert seen["url"] == "https://test.dodopayments.com/subscriptions/sub_1/change-plan"
    assert seen["body"]["product_id"] == billing.product_ids()["pro"]
    assert seen["body"]["effective_at"] == "immediately"
    assert seen["body"]["on_payment_failure"] == "prevent_change"


def test_downgrade_takes_effect_at_the_next_billing_date(monkeypatch):
    client, seen = _dodo(monkeypatch, 200)
    run(billing.change_subscription_plan("sub_1", "growth", at_period_end=True, client=client))
    assert seen["body"]["effective_at"] == "next_billing_date"
    # Never the trial product: that would restart a free trial.
    assert seen["body"]["product_id"] != billing.product_ids()["growth_trial"]


def test_refused_plan_change_raises_so_nothing_changes_locally(monkeypatch):
    client, _ = _dodo(monkeypatch, 422)
    with pytest.raises(billing.PlanChangeError):
        run(billing.change_subscription_plan("sub_1", "pro", at_period_end=False, client=client))


def test_change_plan_route_bills_before_it_schedules():
    src = open(__import__("app.api.payments", fromlist=["x"]).__file__, encoding="utf-8").read()
    downgrade = src.rsplit("next-cycle downgrade", 1)[1]
    assert downgrade.index("change_subscription_plan") < downgrade.index('"scheduled_plan_changes"')
