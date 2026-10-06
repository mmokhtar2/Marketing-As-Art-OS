"""T04: workspace build, customer emails, once-only lifecycle emails."""
import asyncio
import pathlib
import re
import sys
import types
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api import workspace as workspace_api
from app.core.auth import get_current_user
from app.services import access, customer_emails, workspace_build as wb

ADMIN = "founder@example.com"
NOW = datetime(2026, 10, 6, 12, 0, tzinfo=timezone.utc)


def run(coro):
    return asyncio.get_event_loop().run_until_complete(coro)


class Store:
    def __init__(self):
        self.emails: dict[str, dict] = {}
        self.subs: list[dict] = []
        self.down = False

    async def sb_rest(self, method, path, json=None, params=None, prefer=None, timeout=10.0):
        params = params or {}
        if path == "user_profiles":
            uid = params.get("user_id", "").replace("eq.", "")
            return [{"user_id": uid, "email": f"{uid}@example.com", "plan_tier": "growth",
                     "brand_name": "Acme", "industry": "Retail"}]
        if path in ("oauth_tokens", "integration_keys"):
            return []
        if path == "subscriptions":
            return list(self.subs)
        if path == customer_emails.ONCE_TABLE:
            if self.down:
                raise RuntimeError("store down")
            if method == "POST":
                if json["dedupe_key"] in self.emails:
                    return []
                self.emails[json["dedupe_key"]] = dict(json)
                return [json]
            key = params["dedupe_key"].replace("eq.", "")
            self.emails[key].update(json)
            return []
        raise AssertionError(path)


@pytest.fixture
def env(monkeypatch):
    store = Store()
    mod = types.ModuleType("app.services.supabase_rest")
    mod.sb_rest = store.sb_rest
    monkeypatch.setitem(sys.modules, "app.services.supabase_rest", mod)
    sent = []

    async def post(url, *, json, headers, timeout=15.0):
        sent.append(json)
        return 200, "ok"

    monkeypatch.setattr(customer_emails, "_post", post)
    monkeypatch.setenv("RESEND_API_KEY", "re_test")
    monkeypatch.setenv("MAA_ADMIN_EMAILS", ADMIN)
    customer_emails._local_sent.clear()
    saved = (dict(wb._steps), dict(wb._pullers))
    yield types.SimpleNamespace(store=store, sent=sent)
    wb.configure(steps=saved[0], pullers=saved[1])


# ── 1. the build runs all five steps, and one failure does not stop the rest ─
def test_build_runs_all_five_steps_in_order_and_reports_each(env, monkeypatch):
    calls = []

    def step(name):
        async def fn(ctx):
            calls.append(name)
            return {"status": "done", "detail": f"{name} ok"}
        return fn

    async def connected(_uid):
        return {"meta", "pinterest"}
    monkeypatch.setattr(access, "connected_providers", connected)

    async def pull_meta(ctx):
        calls.append("pull:meta")
        return {"status": "done", "detail": "2 ad accounts"}

    wb.configure(steps={s: step(s) for s in ("brand_dna", "competitor_scan", "swot", "strategy")},
                 pullers={"meta": pull_meta})
    job = run(wb.run("u1", ADMIN))
    assert [s["step"] for s in job["steps"]] == list(wb.STEPS)
    assert calls == ["brand_dna", "competitor_scan", "swot", "strategy", "pull:meta"]
    assert all(s["status"] == "done" for s in job["steps"])
    pull = job["steps"][-1]
    assert {s["provider"]: s["status"] for s in pull["sources"]} == {"meta": "done", "pinterest": "skipped"}
    assert job["status"] == "finished"


def test_a_step_that_raises_does_not_stop_the_others(env, monkeypatch):
    calls = []

    async def ok(ctx):
        calls.append("ok")
        return {"status": "done", "detail": "fine"}

    async def boom(ctx):
        calls.append("boom")
        raise RuntimeError("model provider unavailable")

    async def none(_uid):
        return set()
    monkeypatch.setattr(access, "connected_providers", none)
    wb.configure(steps={"brand_dna": ok, "competitor_scan": boom, "swot": ok, "strategy": ok}, pullers={})
    job = run(wb.run("u1", ADMIN))
    by = {s["step"]: s for s in job["steps"]}
    assert calls == ["ok", "boom", "ok", "ok"]
    assert by["competitor_scan"]["status"] == "failed"
    assert "model provider unavailable" in by["competitor_scan"]["detail"]
    assert by["swot"]["status"] == "done" and by["strategy"]["status"] == "done"
    # Nothing connected: the pull is skipped and says why.
    assert by["data_pull"]["status"] == "skipped" and by["data_pull"]["detail"] == "no source is connected"


def test_a_step_with_no_implementation_reports_failed_not_done(env, monkeypatch):
    async def none(_uid):
        return None                          # connections unreadable
    monkeypatch.setattr(access, "connected_providers", none)
    wb.configure(steps={}, pullers={})
    job = run(wb.run("u1", ADMIN))
    assert {s["status"] for s in job["steps"]} == {"failed"}


# ── 2. only an admin can build ──────────────────────────────────────────────
def test_a_non_admin_cannot_trigger_a_build(env):
    app = FastAPI()
    app.include_router(workspace_api.router)
    app.dependency_overrides[get_current_user] = lambda: {"id": "u2", "email": "customer@example.com"}
    c = TestClient(app)
    before = dict(wb._jobs)
    r = c.post("/api/admin/accounts/u1/build")
    assert r.status_code == 404          # admin routes answer 404 to non-admins (founder decision)
    assert wb._jobs == before


def test_an_admin_can_start_a_build_and_read_its_report(env, monkeypatch):
    async def none(_uid):
        return set()
    monkeypatch.setattr(access, "connected_providers", none)

    async def ok(ctx):
        return {"status": "done", "detail": "fine"}
    wb.configure(steps={s: ok for s in ("brand_dna", "competitor_scan", "swot", "strategy")}, pullers={})
    app = FastAPI()
    app.include_router(workspace_api.router)
    app.dependency_overrides[get_current_user] = lambda: {"id": "a", "email": ADMIN}
    with TestClient(app) as c:
        job = c.post("/api/admin/accounts/u1/build").json()
        assert [s["step"] for s in job["steps"]] == list(wb.STEPS)
        report = c.get(f"/api/admin/builds/{job['job_id']}")
        assert report.status_code == 200


# ── 4. every customer email renders with fake data and no hole ──────────────
FAKE = {
    "workspace_ready": {"name": "Test Customer"},
    "information_needed": {"name": "Test Customer", "question": "Which markets do you sell in?"},
    "trial_ending": {"name": "Test Customer", "plan_label": "Growth", "trial_end_date": "8 October 2026"},
    "payment_failed": {"name": "Test Customer", "plan_label": "Growth"},
    "cancellation_confirmed": {"name": "Test Customer", "plan_label": "Pro", "access_until": "31 October 2026"},
}


@pytest.mark.parametrize("kind", sorted(FAKE))
def test_each_customer_email_renders_with_no_unresolved_placeholder(kind):
    subject, text, html = customer_emails.render(kind, FAKE[kind])
    for part in (subject, text, html):
        assert not re.search(r"\{[a-z_]+\}", part), part
        assert "None" not in part
    assert text.strip() and "<p" in html and subject
    # No credential and no per-customer link: only the product's own pages.
    for url in re.findall(r"https?://\S+", text):
        assert url.rstrip(".") in {customer_emails.app_url() + p for p in
                                   ("/login", "/pending-review", "/settings", "/upgrade")}
    assert not re.search(r"password|token|api key", text, re.I)


def test_the_five_emails_are_exactly_the_t03_and_t04_set():
    assert set(customer_emails.TEMPLATES) == set(FAKE)


def test_a_missing_value_is_an_error_not_a_blank():
    with pytest.raises(customer_emails.MissingValue):
        customer_emails.render("trial_ending", {"plan_label": "Growth"})


# ── 5. the trial-ending email is sent once per trial ────────────────────────
def test_the_trial_ending_email_is_not_sent_twice_for_the_same_trial(env):
    end = (NOW + timedelta(days=1, hours=6)).isoformat()
    env.store.subs = [{"user_id": "u1", "dodo_sub_id": "sub_1", "plan_tier": "growth",
                       "current_period_end": end}]
    first = run(customer_emails.trial_ending_sweep(NOW))
    second = run(customer_emails.trial_ending_sweep(NOW + timedelta(hours=6)))
    assert first["sent"] == 1 and second["sent"] == 0
    assert len(env.sent) == 1
    assert env.sent[0]["to"] == ["u1@example.com"]
    assert "trial ends" in env.sent[0]["subject"].lower()


def test_no_trial_email_more_than_two_days_out(env):
    env.store.subs = [{"user_id": "u1", "dodo_sub_id": "sub_1", "plan_tier": "growth",
                       "current_period_end": (NOW + timedelta(days=5)).isoformat()}]
    assert run(customer_emails.trial_ending_sweep(NOW))["sent"] == 0 and env.sent == []


def test_the_payment_failed_email_is_sent_once_per_event(env):
    run(customer_emails.payment_failed("u1", "pay_1"))
    run(customer_emails.payment_failed("u1", "pay_1"))
    assert len(env.sent) == 1 and "did not go through" in env.sent[0]["subject"]


def test_with_the_store_down_an_email_is_still_sent_once_per_process(env):
    env.store.down = True
    run(customer_emails.payment_failed("u1", "pay_2"))
    run(customer_emails.payment_failed("u1", "pay_2"))
    assert len(env.sent) == 1


def test_proof_html_matches_the_templates():
    """docs/proof/T04/*.html are generated from these templates (see T04.md)."""
    root = pathlib.Path(__file__).resolve().parents[2] / "docs" / "proof" / "T04"
    if not root.exists():
        pytest.skip("proof files are written on the task branch")
    for kind in FAKE:
        assert (root / f"{kind}.html").read_text(encoding="utf-8") == customer_emails.render(kind, FAKE[kind])[2]
