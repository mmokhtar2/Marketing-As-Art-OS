"""T03 review mode: the server holds new accounts until the founder approves them."""
import asyncio
import sys
import types
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.api import founder_notify as fn_api
from app.api import review as review_api
from app.api.access_middleware import AccessControlMiddleware
from app.core import auth
from app.services import access, customer_emails, founder_notify, plans, review

NOW = datetime.now(timezone.utc)
ADMIN = "founder@example.com"


def run(coro):
    loop = asyncio.new_event_loop()  # fresh loop: other modules close the default one
    try:
        return loop.run_until_complete(coro)
    finally:
        loop.close()


class Store:
    """In-memory PostgREST: just the tables review mode touches."""

    def __init__(self):
        self.profiles: dict[str, dict] = {}
        self.questions: list[dict] = []
        self.notifications: dict[str, dict] = {}
        self.usage: list[dict] = []

    @staticmethod
    def _eq(params, key):
        v = params.get(key)
        return v[3:] if isinstance(v, str) and v.startswith("eq.") else None

    async def sb_rest(self, method, path, json=None, params=None, prefer=None, timeout=10.0):
        params = params or {}
        if path == "user_profiles":
            uid = self._eq(params, "user_id")
            if method == "GET":
                rows = [p for p in self.profiles.values() if uid is None or p["user_id"] == uid]
                want = self._eq(params, "account_status")
                if want:
                    rows = [p for p in rows if p.get("account_status") == want]
                return [dict(r) for r in rows]
            if method == "POST":
                row = self.profiles.setdefault(json["user_id"], {"account_status": "onboarding", **json})
                return [dict(row)]
            row = self.profiles.get(uid)
            want = self._eq(params, "account_status")
            if not row or (want and row.get("account_status") != want):
                return []
            row.update(json)
            return [dict(row)]
        if path == review.QUESTIONS:
            if method == "POST":
                row = {"id": str(uuid.uuid4()), "asked_at": datetime.now(timezone.utc).isoformat(),
                       "answer": None, "answered_at": None, **json}
                self.questions.append(row)
                return [dict(row)]
            uid = self._eq(params, "user_id")
            if method == "GET":
                return [dict(q) for q in self.questions if q["user_id"] == uid]
            qid = self._eq(params, "id")
            hit = [q for q in self.questions
                   if q["id"] == qid and q["user_id"] == uid and q["answer"] is None]
            for q in hit:
                q.update(json)
            return [dict(q) for q in hit]
        if path == founder_notify.TABLE:
            if method == "POST":
                if json["dedupe_key"] in self.notifications:
                    return []
                self.notifications[json["dedupe_key"]] = dict(json)
                return [json]
            if method == "PATCH":
                key = self._eq(params, "dedupe_key")
                if key in self.notifications:
                    self.notifications[key].update(json)
                return []
            return []
        if path in ("oauth_tokens", "integration_keys"):
            return [{"provider": "meta"}] if path == "oauth_tokens" else []
        if path == access.USAGE_TABLE:
            if method == "POST":
                row = {"id": str(len(self.usage) + 1), "created_at": datetime.now(timezone.utc).isoformat(), **json}
                self.usage.append(row)
                return [row]
            if method == "GET":
                return list(self.usage)
            return []
        if path == "brands":
            return []
        raise AssertionError(f"unexpected table {path}")


@pytest.fixture
def env(monkeypatch):
    store = Store()
    mod = types.ModuleType("app.services.supabase_rest")
    mod.sb_rest = store.sb_rest
    monkeypatch.setitem(sys.modules, "app.services.supabase_rest", mod)
    access._profile_cache.clear()
    access._rate_reset()
    founder_notify._local_seen.clear()

    customer_mail, founder_mail = [], []

    async def customer_post(url, *, json, headers, timeout=15.0):
        customer_mail.append(json)
        return 200, "ok"

    async def founder_post(url, *, json, headers=None, timeout=10.0):
        founder_mail.append(json)
        return 200, "ok"

    monkeypatch.setattr(customer_emails, "_post", customer_post)
    monkeypatch.setattr(founder_notify, "_post", founder_post)
    for name in ("MAA_NOTIFY_EMAILS", "TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID", "ALERT_WEBHOOK_URL",
                 "WHATSAPP_TOKEN", "TWILIO_ACCOUNT_SID"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("RESEND_API_KEY", "re_test")
    monkeypatch.setenv("MAA_ADMIN_EMAILS", ADMIN)
    monkeypatch.setenv("MAA_NOTIFY_EMAILS", ADMIN)    # one founder recipient, email only

    users = {
        "tok-pending": {"id": "u-pending", "email": "pending@example.com"},
        "tok-onboarding": {"id": "u-onboarding", "email": "new@example.com"},
        "tok-active": {"id": "u-active", "email": "active@example.com"},
        "tok-admin": {"id": "u-admin", "email": ADMIN},
    }

    def verify(token):
        if token not in users:
            raise HTTPException(401, "Invalid or expired session token.")
        return {**users[token], "created_at": (NOW - timedelta(days=5)).isoformat()}

    monkeypatch.setattr(auth, "_verify_token", verify)

    def profile(uid, email, status, **kw):
        store.profiles[uid] = {"user_id": uid, "email": email, "plan_tier": "free_trial",
                               "account_status": status, "created_at": (NOW - timedelta(days=5)).isoformat(),
                               **kw}

    profile("u-pending", "pending@example.com", "pending_review",
            review_requested_at=(NOW - timedelta(hours=3)).isoformat(), brand_name="Acme",
            industry="Retail")
    profile("u-onboarding", "new@example.com", "onboarding")
    profile("u-active", "active@example.com", "active", plan_tier="growth")
    profile("u-admin", ADMIN, "onboarding")

    app = FastAPI()
    app.add_middleware(AccessControlMiddleware)
    app.include_router(review_api.router)
    app.include_router(fn_api.router)

    @app.post("/api/content/generate")
    async def generate():
        return {"status": "SUCCESS"}

    @app.get("/api/campaigns")
    async def campaigns():
        return {"campaigns": []}

    c = TestClient(app)
    c.store, c.customer_mail, c.founder_mail = store, customer_mail, founder_mail
    return c


def H(token):
    return {"Authorization": f"Bearer {token}"}


# ── 1. the server enforces review mode ──────────────────────────────────────
def test_pending_account_gets_403_on_generation_and_200_on_its_account(env):
    r = env.post("/api/content/generate", headers=H("tok-pending"))
    assert r.status_code == 403
    assert r.json()["detail"]["error"] == "account_in_review"
    assert r.json()["detail"]["account_status"] == "pending_review"
    assert env.store.usage == []                      # refused before any metering
    r = env.get("/api/account/review", headers=H("tok-pending"))
    assert r.status_code == 200
    assert r.json()["account_status"] == "pending_review"


def test_onboarding_account_is_held_too_but_may_finish_onboarding(env):
    assert env.get("/api/campaigns", headers=H("tok-onboarding")).status_code == 403
    r = env.post("/api/account/onboarding-complete", headers=H("tok-onboarding"))
    assert r.status_code == 200 and r.json()["account_status"] == "pending_review"


def test_active_account_is_not_held(env):
    assert env.post("/api/content/generate", headers=H("tok-active")).status_code == 200
    assert env.get("/api/campaigns", headers=H("tok-active")).status_code == 200


def test_admin_accounts_are_never_held_in_review(env):
    # The admin's own profile row says 'onboarding'; it must not matter.
    assert env.get("/api/campaigns", headers=H("tok-admin")).status_code == 200


def test_a_profile_without_the_status_column_is_not_held(env):
    del env.store.profiles["u-active"]["account_status"]
    access._profile_cache.clear()
    assert env.get("/api/campaigns", headers=H("tok-active")).status_code == 200


def test_allowed_routes_cover_onboarding_and_connections_only():
    allowed = ["/api/account/review", "/api/account/onboarding-complete", "/api/entitlements/me",
               "/api/brand/analyze", "/api/audience/personas", "/api/swot/analyze",
               "/api/oauth/meta/auth-url", "/api/oauth/google/status", "/api/integrations/api-key",
               "/api/payments/checkout", "/api/user/delete-account", "/api/posts/platforms"]
    held = ["/api/content/generate", "/api/strategy/generate", "/api/campaigns", "/api/posts/schedule",
            "/api/brands", "/v1/chat/completions", "/api/admin/review-queue", "/api/zone/leads"]
    assert all(access.review_route_allowed(p) for p in allowed)
    assert not any(access.review_route_allowed(p) for p in held)


# ── 2. approval ─────────────────────────────────────────────────────────────
def test_approve_by_a_non_admin_is_refused_and_changes_nothing(env):
    # Admin routes answer 404 to non-admins (founder decision 6 Oct 2026: the
    # 403 in the task file was a mistake; an ordinary user does not learn that
    # an admin API exists). The account must stay pending and nothing is sent.
    r = env.post("/api/admin/accounts/u-pending/approve", headers=H("tok-active"))
    assert r.status_code == 404
    assert env.store.profiles["u-pending"]["account_status"] == "pending_review"
    assert env.customer_mail == []


def test_approve_by_an_admin_opens_the_account_and_sends_one_email(env):
    r = env.post("/api/admin/accounts/u-pending/approve", headers=H("tok-admin"))
    assert r.status_code == 200, r.text
    row = env.store.profiles["u-pending"]
    assert row["account_status"] == "active"
    assert row["approved_by"] == ADMIN and row["approved_at"]
    assert len(env.customer_mail) == 1
    mail = env.customer_mail[0]
    assert mail["to"] == ["pending@example.com"]
    assert mail["subject"] == "Your BIAA AI OS workspace is ready"
    assert mail["text"] and mail["html"]
    # A second approval changes nothing and sends nothing.
    assert env.post("/api/admin/accounts/u-pending/approve", headers=H("tok-admin")).status_code == 409
    assert len(env.customer_mail) == 1
    # And the account now reaches the product.
    access._profile_cache.clear()
    assert env.post("/api/content/generate", headers=H("tok-pending")).status_code == 200


# ── 3 and 4. the early-access clock ─────────────────────────────────────────
def test_early_access_for_an_account_approved_today_starts_today(monkeypatch):
    monkeypatch.setattr(plans, "early_access_enabled", lambda: True)
    approved = NOW - timedelta(hours=1)
    user = {"id": "u", "email": "c@example.com", "created_at": (NOW - timedelta(days=5)).isoformat()}
    profile = {"plan_tier": "free_trial", "account_status": "active", "approved_at": approved.isoformat()}
    state = access.resolve_state(user, profile, NOW)
    assert state.active is True
    assert state.started_at == approved
    assert state.expires_at == approved + timedelta(days=plans.EARLY_ACCESS_DAYS)


def test_an_existing_active_account_keeps_its_signup_clock(monkeypatch):
    monkeypatch.setattr(plans, "early_access_enabled", lambda: True)
    signup = NOW - timedelta(days=5)
    user = {"id": "u", "email": "c@example.com", "created_at": signup.isoformat()}
    profile = {"plan_tier": "free_trial", "account_status": "active"}     # no approved_at
    state = access.resolve_state(user, profile, NOW)
    assert state.started_at == signup
    assert state.expires_at == signup + timedelta(days=plans.EARLY_ACCESS_DAYS)
    assert state.active is False and state.reason == "early_access_expired"


def test_a_waiting_account_has_not_started_its_clock(monkeypatch):
    monkeypatch.setattr(plans, "early_access_enabled", lambda: True)
    user = {"id": "u", "email": "c@example.com", "created_at": (NOW - timedelta(days=5)).isoformat()}
    state = access.resolve_state(user, {"plan_tier": "free_trial", "account_status": "pending_review"}, NOW)
    assert state.active is True and state.started_at is None and state.expires_at is None


# ── 4 (Do). questions and answers ───────────────────────────────────────────
def test_admin_question_is_stored_and_emailed_and_shown_on_the_waiting_screen(env):
    r = env.post("/api/admin/accounts/u-pending/ask", headers=H("tok-admin"),
                 json={"question": "Which markets do you sell in?"})
    assert r.status_code == 200, r.text
    assert len(env.customer_mail) == 1
    assert "Which markets do you sell in?" in env.customer_mail[0]["text"]
    mine = env.get("/api/account/review", headers=H("tok-pending")).json()
    assert [q["question"] for q in mine["questions"]] == ["Which markets do you sell in?"]


def test_asking_an_account_that_is_not_waiting_is_refused(env):
    r = env.post("/api/admin/accounts/u-active/ask", headers=H("tok-admin"), json={"question": "?"})
    assert r.status_code == 409 and env.customer_mail == []
    assert env.post("/api/admin/accounts/u-pending/ask", headers=H("tok-active"),
                    json={"question": "?"}).status_code == 404


def test_the_reply_to_a_founder_question_triggers_one_founder_notification(env):
    env.post("/api/admin/accounts/u-pending/ask", headers=H("tok-admin"),
             json={"question": "Which markets do you sell in?"})
    qid = env.store.questions[0]["id"]
    r = env.post(f"/api/account/review/questions/{qid}/reply", headers=H("tok-pending"),
                 json={"answer": "UAE and Saudi Arabia"})
    assert r.status_code == 200, r.text
    assert r.json()["founder_notified"] is True
    replies = [m for m in env.founder_mail if "answered your question" in m["subject"]]
    assert len(replies) == 1
    assert "UAE and Saudi Arabia" in replies[0]["text"]
    # Answering again is refused and notifies nobody.
    again = env.post(f"/api/account/review/questions/{qid}/reply", headers=H("tok-pending"),
                     json={"answer": "changed my mind"})
    assert again.status_code == 409
    assert len([m for m in env.founder_mail if "answered your question" in m["subject"]]) == 1


def test_a_customer_cannot_answer_someone_elses_question(env):
    env.post("/api/admin/accounts/u-pending/ask", headers=H("tok-admin"), json={"question": "Q?"})
    qid = env.store.questions[0]["id"]
    r = env.post(f"/api/account/review/questions/{qid}/reply", headers=H("tok-onboarding"),
                 json={"answer": "not mine"})
    assert r.status_code == 409
    assert env.store.questions[0]["answer"] is None and env.founder_mail == []


# ── 3 (Do). the admin waiting list ──────────────────────────────────────────
def test_review_queue_lists_waiting_accounts_with_what_the_founder_needs(env):
    body = env.get("/api/admin/review-queue", headers=H("tok-admin")).json()
    assert body["available"] is True
    [acct] = body["accounts"]
    assert acct["email"] == "pending@example.com"
    assert 2.9 <= acct["hours_waited"] <= 3.1
    assert acct["answers"] == {"brand_name": "Acme", "industry": "Retail"}
    assert acct["connected"] == ["meta"]
    assert env.get("/api/admin/review-queue", headers=H("tok-active")).status_code == 404


def test_customer_emails_render_with_no_unresolved_placeholder():
    for kind, data in (("workspace_ready", {"name": "Test Customer"}),
                       ("information_needed", {"name": None, "question": "Q?"})):
        subject, text, html = customer_emails.render(kind, data)
        for part in (subject, text, html):
            assert "{" not in part and "}" not in part.replace("{}", "")
        assert text.strip() and "<p" in html
