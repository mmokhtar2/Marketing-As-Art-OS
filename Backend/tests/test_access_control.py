"""
Access control — plans, early access, quotas, rate limits (launch blocker P0-3).

Network-free: `sb_rest` is replaced by an in-memory store, so these pin the
DECISION logic. Boundaries are tested at the exact edge, per the pre-launch
verification standard: day 3 minus a second / day 3; call N / call N+1.
"""
import asyncio
import re
import sys
import types
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from app.services import access, plans

NOW = datetime(2026, 10, 10, 12, 0, tzinfo=timezone.utc)


def run(coro):
    return asyncio.get_event_loop().run_until_complete(coro)


class Store:
    """Just enough PostgREST for the access module."""

    def __init__(self):
        self.profiles = {}
        self.usage = []
        self.fail_usage = False
        self._n = 0

    async def sb_rest(self, method, path, json=None, params=None, prefer=None, timeout=10.0):
        params = params or {}
        if path == "user_profiles":
            uid = (params.get("user_id") or "").replace("eq.", "")
            if method == "GET":
                return [self.profiles[uid]] if uid in self.profiles else []
            if method == "POST":
                self.profiles.setdefault(json["user_id"], dict(json))
                return [self.profiles[json["user_id"]]]
            if method == "PATCH":
                self.profiles[uid].update(json)
                return []
        if path == access.USAGE_TABLE:
            if self.fail_usage:
                raise RuntimeError("usage store down")
            if method == "POST":
                self._n += 1
                row = {"id": str(self._n), "created_at": NOW.isoformat(), **json}
                self.usage.append(row)
                return [row]
            if method == "GET":
                uid = params["user_id"].replace("eq.", "")
                return [r for r in self.usage if r["user_id"] == uid]
            if method == "DELETE":
                rid = params["id"].replace("eq.", "")
                self.usage = [r for r in self.usage if r["id"] != rid]
                return []
        raise AssertionError(f"unexpected call {method} {path}")


@pytest.fixture
def store(monkeypatch):
    s = Store()
    mod = types.ModuleType("app.services.supabase_rest")
    mod.sb_rest = s.sb_rest
    monkeypatch.setitem(sys.modules, "app.services.supabase_rest", mod)
    access._profile_cache.clear()
    access._rate_reset()
    monkeypatch.delenv("MAA_ADMIN_EMAILS", raising=False)
    monkeypatch.delenv("MAA_EARLY_ACCESS_ENABLED", raising=False)
    return s


def user(uid="u1", signed_up_days_ago=1.0, email="a@example.com"):
    return {"id": uid, "email": email,
            "created_at": (NOW - timedelta(days=signed_up_days_ago)).isoformat()}


# ── the plan catalogue ──────────────────────────────────────────────────────
def test_prices_are_the_decided_ladder():
    assert plans.PRICES_USD == {"growth": 799, "pro": 1899, "enterprise": 5000}
    assert plans.ENTERPRISE_PRICE_RANGE_USD == (5000, 15000)
    assert "creator" not in plans.PLAN_ORDER


def test_retired_creator_tier_maps_to_growth_and_unknown_to_early_access():
    assert plans.plan_for_db_tier("creator") == "growth"
    assert plans.plan_for_db_tier("free_trial") == "early_access"
    assert plans.plan_for_db_tier("nonsense") == "early_access"
    assert plans.plan_for_db_tier(None) == "early_access"


def test_unknown_feature_is_denied():
    assert plans.feature_limit("enterprise", "does_not_exist") == 0


def test_early_access_gets_exactly_one_of_each_primary_output():
    for key in ("strategy", "content", "campaign", "brand_dna", "personas", "swot",
                "intelligence", "landing_page", "image", "deep_research", "forecast"):
        assert plans.feature_limit("early_access", key) == 1, key


# ── early access window: 3 days from signup ─────────────────────────────────
def test_early_access_active_one_second_before_day_three(store):
    u = {"id": "u1", "email": "a@example.com",
         "created_at": (NOW - timedelta(days=3) + timedelta(seconds=1)).isoformat()}
    assert run(access.authorize(u, "strategy", now=NOW)).allowed


def test_early_access_expires_at_exactly_day_three(store):
    u = {"id": "u1", "email": "a@example.com",
         "created_at": (NOW - timedelta(days=3)).isoformat()}
    d = run(access.authorize(u, "strategy", now=NOW))
    assert not d.allowed and d.status == 402
    assert d.body["detail"]["error"] == "early_access_expired"
    assert store.usage == []            # an expired account reserves nothing


def test_clock_runs_from_signup_not_from_a_client_writable_profile_field(store):
    """A user may delete and re-create their own profile row. That must not
    restart the 3-day window."""
    store.profiles["u1"] = {"user_id": "u1", "plan_tier": "free_trial",
                            "access_started_at": NOW.isoformat()}
    d = run(access.authorize(user(signed_up_days_ago=10), "strategy", now=NOW))
    assert not d.allowed and d.body["detail"]["error"] == "early_access_expired"


def test_account_with_no_signup_time_is_not_open_ended(store):
    d = run(access.authorize({"id": "u1", "email": "a@example.com"}, "strategy", now=NOW))
    assert not d.allowed


def test_closing_the_offer_stops_new_early_access(store, monkeypatch):
    monkeypatch.setenv("MAA_EARLY_ACCESS_ENABLED", "0")
    d = run(access.authorize(user(), "strategy", now=NOW))
    assert not d.allowed and d.body["detail"]["error"] == "early_access_closed"


# ── one generation per output type ──────────────────────────────────────────
def test_first_strategy_allowed_second_denied(store):
    first = run(access.authorize(user(), "strategy", now=NOW))
    assert first.allowed and first.reservation_id
    second = run(access.authorize(user(), "strategy", now=NOW))
    assert not second.allowed and second.status == 402
    assert second.body["detail"]["error"] == "early_access_limit"
    assert second.body["detail"]["limit"] == 1 and second.body["detail"]["used"] == 1
    assert len(store.usage) == 1        # the refused call's reservation was released


def test_each_output_type_has_its_own_allowance(store):
    assert run(access.authorize(user(), "strategy", now=NOW)).allowed
    assert run(access.authorize(user(), "content", now=NOW)).allowed
    assert not run(access.authorize(user(), "content", now=NOW)).allowed


def test_failed_call_gives_the_allowance_back(store):
    d = run(access.authorize(user(), "strategy", now=NOW))
    run(access.release_usage(d.reservation_id))      # what the middleware does on a 5xx
    assert run(access.authorize(user(), "strategy", now=NOW)).allowed


def test_one_users_usage_does_not_count_against_another(store):
    assert run(access.authorize(user("u1"), "strategy", now=NOW)).allowed
    assert run(access.authorize(user("u2", email="b@example.com"), "strategy", now=NOW)).allowed


# ── paid plans ──────────────────────────────────────────────────────────────
def paid(store, tier, uid="u1"):
    store.profiles[uid] = {"user_id": uid, "plan_tier": tier, "email": "a@example.com"}
    return user(uid, signed_up_days_ago=400)        # long past any early-access window


def test_paid_plan_is_not_subject_to_the_early_access_clock(store):
    assert run(access.authorize(paid(store, "growth"), "content", now=NOW)).allowed


def test_growth_strategy_limit_is_two_per_month(store):
    u = paid(store, "growth")
    assert run(access.authorize(u, "strategy", now=NOW)).allowed
    assert run(access.authorize(u, "strategy", now=NOW)).allowed
    d = run(access.authorize(u, "strategy", now=NOW))
    assert not d.allowed and d.body["detail"]["error"] == "quota_exceeded"
    assert d.body["detail"]["required_plan"] == "pro"


def test_feature_outside_the_plan_is_403_with_the_plan_that_has_it(store):
    d = run(access.authorize(paid(store, "growth"), "deep_research", now=NOW))
    assert not d.allowed and d.status == 403
    assert d.body["detail"]["error"] == "feature_not_in_plan"
    assert d.body["detail"]["required_plan"] == "pro"
    assert store.usage == []


def test_pro_has_deep_research(store):
    assert run(access.authorize(paid(store, "pro"), "deep_research", now=NOW)).allowed


def test_last_months_usage_does_not_count(store):
    u = paid(store, "growth")
    last_month = (NOW.replace(day=1) - timedelta(days=2)).isoformat()
    store.usage = [{"id": f"old{i}", "user_id": "u1", "feature_key": "strategy",
                    "units": 40, "created_at": last_month} for i in range(5)]
    assert run(access.authorize(u, "strategy", now=NOW)).allowed


def test_monthly_atu_budget_is_enforced(store):
    u = paid(store, "growth")
    budget = plans.ATU_BUDGET["growth"]
    store.usage = [{"id": "big", "user_id": "u1", "feature_key": "content",
                    "units": budget, "created_at": NOW.isoformat()}]
    d = run(access.authorize(u, "content", now=NOW))
    assert not d.allowed and d.body["detail"]["error"] == "atu_budget_exceeded"


def test_budget_boundary_exactly_at_limit_is_allowed(store):
    u = paid(store, "growth")
    cost = plans.FEATURES["content"]["atu"]
    store.usage = [{"id": "big", "user_id": "u1", "feature_key": "campaign",
                    "units": plans.ATU_BUDGET["growth"] - cost, "created_at": NOW.isoformat()}]
    assert run(access.authorize(u, "content", now=NOW)).allowed


# ── failure direction ───────────────────────────────────────────────────────
def test_metering_outage_denies_early_access(store):
    store.fail_usage = True
    d = run(access.authorize(user(), "strategy", now=NOW))
    assert not d.allowed and d.status == 503


def test_metering_outage_does_not_block_a_paying_customer(store):
    u = paid(store, "pro")
    store.fail_usage = True
    assert run(access.authorize(u, "strategy", now=NOW)).allowed


# ── rate limit ──────────────────────────────────────────────────────────────
def test_rate_limit_boundary():
    access._rate_reset()
    for _ in range(10):
        assert access.rate_check("k", 10, now=100.0)[0]
    ok, retry = access.rate_check("k", 10, now=100.0)
    assert not ok and retry >= 1
    assert access.rate_check("k", 10, now=100.0 + access.RATE_WINDOW_SECS)[0]


def test_per_user_rate_limit_applies(store):
    u = paid(store, "growth")
    limit = plans.RATE_PER_MINUTE["growth"]
    results = [run(access.authorize(u, "content", now=NOW)) for _ in range(limit + 1)]
    assert all(r.allowed for r in results[:limit])
    assert results[-1].status == 429


# ── admin ───────────────────────────────────────────────────────────────────
def test_admin_email_bypasses_limits(store, monkeypatch):
    monkeypatch.setenv("MAA_ADMIN_EMAILS", "boss@example.com")
    u = user(email="Boss@Example.com", signed_up_days_ago=900)
    for _ in range(3):
        assert run(access.authorize(u, "strategy", now=NOW)).allowed


# ── profile bootstrap (payment activation depends on it) ────────────────────
def test_profile_is_created_on_first_authenticated_call(store):
    run(access.ensure_profile("u9", "New@Example.com"))
    assert store.profiles["u9"]["plan_tier"] == "free_trial"
    assert store.profiles["u9"]["email"] == "New@Example.com"


def test_entitlements_report_usage_and_window(store):
    run(access.authorize(user(), "strategy", now=NOW))
    ent = run(access.entitlements_for(user(), now=NOW))
    assert ent["tier"] == "early_access" and ent["access"]["active"]
    assert ent["features"]["strategy"]["remaining"] == 0
    assert ent["features"]["content"]["remaining"] == 1
    assert ent["access"]["seconds_left"] == 2 * 86400
    assert ent["features"]["landing_pages"] == ent["features"]["landing_page"]


# ── every model-calling route is metered ────────────────────────────────────
def test_every_route_that_calls_a_model_is_in_the_route_table():
    """A new endpoint must not ship unmetered by omission. Any POST route in
    main.py whose body calls a model has to resolve to a feature, or be listed
    here with the reason it is exempt."""
    exempt = {
        "/api/intelligence/save": "persists a result the caller already paid for",
        "/api/storage/upload": "file upload; model call is optional tagging",
        "/api/campaigns/create": "no model call; launch is the metered step",
    }
    src = (Path(__file__).resolve().parents[1] / "main.py").read_text(encoding="utf-8").split("\n")
    model_call = re.compile(r"call_nvidia|run_governed|_enforce_inspection_inference_budget")
    unmetered = []
    for i, line in enumerate(src):
        m = re.match(r'^@app\.post\(\s*["\']([^"\']+)', line)
        if not m:
            continue
        body = []
        for nxt in src[i + 1:i + 120]:
            if nxt.startswith("@app."):
                break
            body.append(nxt)
        if not model_call.search("\n".join(body)):
            continue
        path = re.sub(r"\{[^}]+\}", "x", m.group(1))
        if path in exempt or m.group(1) in exempt:
            continue
        if access.feature_for_route("POST", path) is None:
            unmetered.append(m.group(1))
    assert unmetered == [], f"model-calling routes with no feature mapping: {unmetered}"


@pytest.mark.parametrize("path,feature", [
    ("/api/strategy/generate", "strategy"),
    ("/api/content/generate", "content"),
    ("/api/campaigns/abc-123/launch", "campaign"),
    ("/api/zone/leads/42/score", "lead_scoring"),
    ("/api/chat/message", "chat"),
    ("/v1/chat/completions", "neural_api"),
    ("/api/google/gemini/generate", "google_ai"),
])
def test_route_mapping(path, feature):
    assert access.feature_for_route("POST", path) == feature


def test_reads_and_webhooks_are_not_gated():
    assert access.feature_for_route("GET", "/api/strategy/generate") is None
    assert access.feature_for_route("POST", "/api/webhooks/dodo") is None
    assert access.feature_for_route("GET", "/health") is None
