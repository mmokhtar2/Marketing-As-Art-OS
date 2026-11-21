"""Founder notifications: once per event, channels independent, closed by default."""
import asyncio
import sys
import types
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api import founder_notify as fn_api
from app.core.auth import get_current_user
from app.services import access, founder_notify as fn

NOW = datetime(2026, 10, 4, 12, 0, tzinfo=timezone.utc)


def run(coro):
    # A fresh loop each call: other test modules close the thread's default loop.
    loop = asyncio.new_event_loop()
    try:
        return loop.run_until_complete(coro)
    finally:
        loop.close()


class Store:
    """In-memory stand-in for PostgREST: user_profiles + founder_notifications."""

    def __init__(self):
        self.rows, self.profiles, self.down = {}, {}, False

    async def sb_rest(self, method, path, json=None, params=None, prefer=None, timeout=10.0):
        params = params or {}
        if path == "brands":
            return [{"name": "Acme", "website": "https://acme.example"}]
        if path == "user_profiles":
            if method == "GET":
                rows = list(self.profiles.values())
                if "account_status" in params:
                    want = params["account_status"].replace("eq.", "")
                    rows = [r for r in rows if r.get("account_status") == want]
                if "created_at" in params:
                    since = params["created_at"].replace("gte.", "")
                    rows = [r for r in rows if r.get("created_at", "") >= since]
                if "user_id" in params:
                    uid = params["user_id"].replace("eq.", "")
                    rows = [r for r in rows if r["user_id"] == uid]
                return rows
            uid = params["user_id"].replace("eq.", "")
            row = self.profiles.get(uid)
            want = params.get("account_status", "").replace("eq.", "")
            if not row or (want and row.get("account_status") != want):
                return []
            row.update(json)
            return [dict(row)]
        assert path == fn.TABLE
        if self.down:
            raise RuntimeError("store down")
        if method == "POST":
            if json["dedupe_key"] in self.rows:
                return []                      # ON CONFLICT DO NOTHING
            self.rows[json["dedupe_key"]] = dict(json)
            return [json]
        if method == "PATCH":
            key = params["dedupe_key"].replace("eq.", "")
            row = self.rows.get(key)
            if not row:
                return []
            if "status" in params and row["status"] != params["status"].replace("eq.", ""):
                return []
            if "attempts" in params and str(row["attempts"]) != params["attempts"].replace("eq.", ""):
                return []
            row.update(json)
            return [row]
        return list(self.rows.values())


@pytest.fixture
def env(monkeypatch):
    store, sent, fail = Store(), [], set()
    mod = types.ModuleType("app.services.supabase_rest")
    mod.sb_rest = store.sb_rest
    monkeypatch.setitem(sys.modules, "app.services.supabase_rest", mod)

    async def post(url, *, json, headers=None, timeout=10.0):
        channel = "telegram" if "telegram" in url else "email" if "resend" in url else "webhook"
        if channel in fail:
            raise RuntimeError("https://api.telegram.org/botSECRET-TOKEN/sendMessage unreachable")
        sent.append((channel, json))
        return 200, "ok"

    async def no_providers(_user_id):
        return {"meta", "google"}

    monkeypatch.setattr(fn, "_post", post)
    monkeypatch.setattr(access, "connected_providers", no_providers)

    async def customer_post(url, *, json, headers, timeout=15.0):
        sent.append(("customer_email", json))     # T03: approval emails the customer
        return 200, "ok"

    from app.services import customer_emails
    monkeypatch.setattr(customer_emails, "_post", customer_post)
    for name in ("MAA_NOTIFY_EMAILS", "MAA_ADMIN_EMAILS", "RESEND_API_KEY", "TELEGRAM_BOT_TOKEN",
                 "TELEGRAM_CHAT_ID", "ALERT_WEBHOOK_URL", "MAA_INTERNAL_WEBHOOK_SECRET"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("RESEND_API_KEY", "re_test")
    monkeypatch.setenv("MAA_NOTIFY_EMAILS", "one@example.com, two@example.com")
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "SECRET-TOKEN")
    monkeypatch.setenv("TELEGRAM_CHAT_ID", "42")
    fn._local_seen.clear()
    access._profile_cache.clear()
    return types.SimpleNamespace(store=store, sent=sent, fail=fail)


def profile(**kw):
    base = {"user_id": "u1", "email": "customer@example.com", "plan_tier": "free_trial",
            "created_at": (NOW - timedelta(hours=1)).isoformat(), "account_status": "onboarding"}
    return {**base, **kw}


def channels(sent):
    return sorted(c for c, _ in sent)


# ── once per event ───────────────────────────────────────────────────────────
def test_account_created_sends_once_per_recipient_per_channel(env):
    results = run(fn.process_profile(profile()))
    assert channels(env.sent) == ["email", "email", "telegram"]
    assert {r["status"] for r in results} == {"sent"}
    assert {r["event"] for r in results} == {fn.EVENT_CREATED}


def test_same_payload_twice_sends_nothing_the_second_time(env):
    run(fn.process_profile(profile()))
    first = len(env.sent)
    results = run(fn.process_profile(profile()))
    assert len(env.sent) == first
    assert {r["status"] for r in results} == {"duplicate"}


def test_each_of_the_three_events_is_sent_exactly_once(env):
    run(fn.process_profile(profile()))
    run(fn.process_profile(profile(email_confirmed_at=NOW.isoformat())))
    done = profile(email_confirmed_at=NOW.isoformat(), account_status="pending_review")
    run(fn.process_profile(done))
    run(fn.process_profile(done))                       # replay
    events = sorted(r["event"] for r in env.store.rows.values() if r["channel"] == "telegram")
    assert events == [fn.EVENT_CREATED, fn.EVENT_CONFIRMED, fn.EVENT_ONBOARDED]
    assert len(env.sent) == 9                           # 3 events x (2 emails + telegram)


def test_onboarding_message_carries_the_customer_details_and_admin_link(env):
    run(fn.process_profile(profile(account_status="pending_review")))
    body = next(j["text"] for c, j in env.sent
                if c == "telegram" and "finished onboarding" in j["text"])
    for expected in ("customer@example.com", "Acme", "https://acme.example", "google, meta", "/admin"):
        assert expected in body


def test_missing_details_are_reported_as_not_available_not_blank():
    _, text = fn.build_message(fn.EVENT_ONBOARDED, {"email": "c@example.com"}, {})
    assert "Brand: not available" in text and "Website: not available" in text


def test_admin_accounts_do_not_notify(env, monkeypatch):
    monkeypatch.setenv("MAA_ADMIN_EMAILS", "customer@example.com")
    assert run(fn.process_profile(profile())) == []
    assert env.sent == []


# ── channels are independent ────────────────────────────────────────────────
def test_telegram_failing_still_delivers_email_and_records_the_failure(env):
    env.fail.add("telegram")
    results = run(fn.process_profile(profile()))
    assert channels(env.sent) == ["email", "email"]
    failed = [r for r in results if r["status"] == "failed"]
    assert len(failed) == 1 and failed[0]["channel"] == "telegram"
    stored = [r for r in env.store.rows.values() if r["channel"] == "telegram"]
    assert stored[0]["status"] == "failed"


def test_a_failure_never_records_the_bot_token(env):
    env.fail.add("telegram")
    results = run(fn.process_profile(profile()))
    assert "SECRET-TOKEN" not in str(results) and "SECRET-TOKEN" not in str(env.store.rows)


def test_only_email_is_attempted_when_nothing_else_is_configured(env, monkeypatch):
    monkeypatch.delenv("TELEGRAM_BOT_TOKEN")
    monkeypatch.delenv("TELEGRAM_CHAT_ID")
    run(fn.process_profile(profile()))
    assert channels(env.sent) == ["email", "email"]


def test_telegram_needs_both_token_and_chat_id(env, monkeypatch):
    monkeypatch.delenv("TELEGRAM_CHAT_ID")
    assert "telegram" not in fn.configured_channels()


def test_recipients_fall_back_to_admin_emails(env, monkeypatch):
    monkeypatch.delenv("MAA_NOTIFY_EMAILS")
    monkeypatch.setenv("MAA_ADMIN_EMAILS", "Boss@Example.com")
    assert fn.email_recipients() == ["boss@example.com"]


def test_no_channel_configured_sends_nothing_and_does_not_raise(env, monkeypatch):
    for name in ("RESEND_API_KEY", "TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"):
        monkeypatch.delenv(name)
    assert run(fn.process_profile(profile())) == []
    assert run(fn.sweep(NOW))["note"] == "no channel configured"


def test_recipient_is_stored_masked(env):
    run(fn.process_profile(profile()))
    stored = " ".join(str(r["recipient"]) for r in env.store.rows.values())
    assert "one@example.com" not in stored and "o***@example.com" in stored


# ── store unavailable ───────────────────────────────────────────────────────
def test_store_down_still_sends_once_per_process(env):
    env.store.down = True
    run(fn.process_profile(profile()))
    run(fn.process_profile(profile()))
    assert channels(env.sent) == ["email", "email", "telegram"]


# ── sweep: the safety net ───────────────────────────────────────────────────
def test_sweep_sends_what_the_webhook_missed_and_only_once(env):
    env.store.profiles["u1"] = profile()
    assert run(fn.sweep(NOW))["sent"] == 3
    assert run(fn.sweep(NOW))["sent"] == 0
    assert len(env.sent) == 3


def test_sweep_ignores_accounts_older_than_the_window(env):
    env.store.profiles["u1"] = profile(created_at=(NOW - timedelta(days=5)).isoformat(),
                                       account_status="active")
    assert run(fn.sweep(NOW))["sent"] == 0


def test_sweep_retries_a_failed_delivery_up_to_the_limit(env):
    env.store.profiles["u1"] = profile()
    env.fail.add("telegram")
    for _ in range(6):
        run(fn.sweep(NOW))
    tg = next(r for r in env.store.rows.values() if r["channel"] == "telegram")
    assert tg["status"] == "failed" and tg["attempts"] == fn.MAX_ATTEMPTS
    env.fail.clear()
    run(fn.sweep(NOW))
    assert channels(env.sent) == ["email", "email"], "no retry after the limit"


def test_sweep_retry_succeeds_when_the_channel_recovers(env):
    env.store.profiles["u1"] = profile()
    env.fail.add("telegram")
    run(fn.sweep(NOW))
    env.fail.clear()
    run(fn.sweep(NOW))
    assert channels(env.sent) == ["email", "email", "telegram"]
    tg = next(r for r in env.store.rows.values() if r["channel"] == "telegram")
    assert tg["status"] == "sent" and tg["attempts"] == 2


def test_reminder_once_after_12_hours_and_not_again_within_12(env):
    env.store.profiles["u1"] = profile(
        account_status="pending_review", created_at=(NOW - timedelta(days=4)).isoformat(),
        review_requested_at=(NOW - timedelta(hours=13)).isoformat())
    run(fn.sweep(NOW))
    reminders = lambda: [j for c, j in env.sent if c == "telegram" and "REMINDER" in j["text"]]
    assert len(reminders()) == 1
    run(fn.sweep(NOW + timedelta(hours=5)))             # 18h waited: same 12h bucket
    assert len(reminders()) == 1
    run(fn.sweep(NOW + timedelta(hours=12)))            # 25h waited: next bucket
    assert len(reminders()) == 2


def test_no_reminder_before_12_hours(env):
    env.store.profiles["u1"] = profile(
        account_status="pending_review",
        review_requested_at=(NOW - timedelta(hours=11)).isoformat())
    run(fn.sweep(NOW))
    assert not [j for c, j in env.sent if "REMINDER" in str(j)]


# ── routes ──────────────────────────────────────────────────────────────────
@pytest.fixture
def client(env, monkeypatch):
    app = FastAPI()
    app.include_router(fn_api.router)
    who = {"id": "u1", "email": "customer@example.com"}
    app.dependency_overrides[get_current_user] = lambda: dict(who)
    c = TestClient(app)
    c.env, c.who = env, who
    return c


HOOK = {"type": "INSERT", "table": "user_profiles", "record": profile()}


def test_webhook_is_closed_when_no_secret_is_configured(client):
    assert client.post("/internal/founder-notify", json=HOOK).status_code == 503
    assert client.env.sent == []


def test_webhook_refuses_a_missing_or_wrong_secret(client, monkeypatch):
    monkeypatch.setenv("MAA_INTERNAL_WEBHOOK_SECRET", "s3cret")
    assert client.post("/internal/founder-notify", json=HOOK).status_code == 401
    r = client.post("/internal/founder-notify", json=HOOK, headers={"x-maa-webhook-secret": "nope"})
    assert r.status_code == 401 and client.env.sent == []


def test_webhook_with_the_secret_sends_and_a_replay_does_not(client, monkeypatch):
    monkeypatch.setenv("MAA_INTERNAL_WEBHOOK_SECRET", "s3cret")
    h = {"x-maa-webhook-secret": "s3cret"}
    assert client.post("/internal/founder-notify", json=HOOK, headers=h).status_code == 200
    assert len(client.env.sent) == 3
    assert client.post("/internal/founder-notify", json=HOOK, headers=h).status_code == 200
    assert len(client.env.sent) == 3


def test_webhook_ignores_other_tables(client, monkeypatch):
    monkeypatch.setenv("MAA_INTERNAL_WEBHOOK_SECRET", "s3cret")
    r = client.post("/internal/founder-notify", json={**HOOK, "table": "brands"},
                    headers={"x-maa-webhook-secret": "s3cret"})
    assert r.json().get("ignored") is True and client.env.sent == []


def test_onboarding_complete_moves_to_pending_review_once(client):
    client.env.store.profiles["u1"] = profile()
    r = client.post("/api/account/onboarding-complete").json()
    assert r == {"account_status": "pending_review", "changed": True}
    assert client.env.store.profiles["u1"]["review_requested_at"]
    onboarded = [j for c, j in client.env.sent if c == "telegram" and "finished onboarding" in j["text"]]
    assert len(onboarded) == 1
    again = client.post("/api/account/onboarding-complete").json()
    assert again == {"account_status": "pending_review", "changed": False}
    assert len([j for c, j in client.env.sent if c == "telegram" and "finished onboarding" in j["text"]]) == 1


def test_onboarding_complete_never_reopens_an_active_account(client):
    client.env.store.profiles["u1"] = profile(account_status="active")
    r = client.post("/api/account/onboarding-complete").json()
    assert r == {"account_status": "active", "changed": False}


def test_notify_test_and_approve_are_hidden_from_non_admins(client):
    assert client.post("/api/admin/notify-test").status_code == 404
    assert client.post("/api/admin/accounts/u1/approve").status_code == 404
    assert client.env.sent == []


def test_notify_test_reports_each_channel(client, monkeypatch):
    monkeypatch.setenv("MAA_ADMIN_EMAILS", "customer@example.com")
    body = client.post("/api/admin/notify-test").json()
    assert body["configured"] == {"email": 2, "telegram": 1}
    assert [r["status"] for r in body["results"]] == ["sent", "sent", "sent"]


def test_approve_opens_a_waiting_account_and_only_a_waiting_one(client, monkeypatch):
    monkeypatch.setenv("MAA_ADMIN_EMAILS", "customer@example.com")
    client.env.store.profiles["u2"] = profile(user_id="u2", account_status="pending_review")
    r = client.post("/api/admin/accounts/u2/approve")
    assert r.status_code == 200 and client.env.store.profiles["u2"]["account_status"] == "active"
    assert client.env.store.profiles["u2"]["approved_by"] == "customer@example.com"
    assert client.post("/api/admin/accounts/u2/approve").status_code == 409


# ── WhatsApp and SMS: optional, off until fully configured ─────────────────
def test_whatsapp_and_sms_are_absent_without_their_variables(env):
    channels = fn.configured_channels()
    assert "whatsapp" not in channels and "sms" not in channels


def test_nothing_raises_and_only_email_runs_with_no_telegram_whatsapp_or_sms(env, monkeypatch):
    for name in ("TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"):
        monkeypatch.delenv(name)
    # WhatsApp/SMS variables were never set by the `env` fixture.
    results = run(fn.process_profile(profile()))
    assert channels(env.sent) == ["email", "email"]
    assert {r["status"] for r in results} == {"sent"}


def test_whatsapp_sends_a_template_only_never_free_text(env, monkeypatch):
    monkeypatch.setenv("WHATSAPP_TOKEN", "wa-token")
    monkeypatch.setenv("WHATSAPP_PHONE_ID", "1234567890")
    monkeypatch.setenv("MAA_NOTIFY_WHATSAPP_TEMPLATE", "founder_alert")
    monkeypatch.setenv("MAA_NOTIFY_WHATSAPP", "+15551234567")

    async def post(url, *, json, headers=None, timeout=10.0):
        assert "graph.facebook.com" in url
        assert json["type"] == "template"
        assert json["template"]["name"] == "founder_alert"
        assert "text" not in json and "body" not in json  # never free-form
        env.sent.append(("whatsapp", json))
        return 200, "ok"

    monkeypatch.setattr(fn, "_post", post)
    results = run(fn.process_profile(profile()))
    assert any(r["channel"] == "whatsapp" and r["status"] == "sent" for r in results)


def test_whatsapp_needs_every_variable(env, monkeypatch):
    monkeypatch.setenv("WHATSAPP_TOKEN", "wa-token")
    monkeypatch.setenv("WHATSAPP_PHONE_ID", "1234567890")
    monkeypatch.setenv("MAA_NOTIFY_WHATSAPP", "+15551234567")
    # MAA_NOTIFY_WHATSAPP_TEMPLATE intentionally left unset.
    assert "whatsapp" not in fn.configured_channels()


def test_sms_sends_via_twilio_when_fully_configured(env, monkeypatch):
    monkeypatch.setenv("TWILIO_ACCOUNT_SID", "ACxxx")
    monkeypatch.setenv("TWILIO_AUTH_TOKEN", "secret-token")
    monkeypatch.setenv("TWILIO_FROM_NUMBER", "+15550000000")
    monkeypatch.setenv("MAA_NOTIFY_SMS", "+15559998888")
    posted = []

    async def post_form(url, *, data, auth, timeout=10.0):
        assert "api.twilio.com" in url
        assert auth == ("ACxxx", "secret-token")
        posted.append(data)
        return 201, "ok"

    monkeypatch.setattr(fn, "_post_form", post_form)
    results = run(fn.process_profile(profile()))
    assert any(r["channel"] == "sms" and r["status"] == "sent" for r in results)
    assert posted and posted[0]["To"] == "+15559998888"


def test_sms_skipped_silently_without_full_twilio_config(env, monkeypatch):
    monkeypatch.setenv("MAA_NOTIFY_SMS", "+15559998888")
    # Twilio credentials intentionally left unset.
    assert "sms" not in fn.configured_channels()
    results = run(fn.process_profile(profile()))
    assert {r["channel"] for r in results} == {"email", "telegram"}


# ── webhook reuses alerts.send_alert ────────────────────────────────────────
def test_webhook_channel_reuses_alerts_send_alert(env, monkeypatch):
    from app.services import alerts
    calls = []

    async def fake_send_alert(text, *, dedupe_key=None):
        calls.append((text, dedupe_key))
        return True

    monkeypatch.setenv("ALERT_WEBHOOK_URL", "https://hooks.example.com/incoming")
    monkeypatch.setattr(alerts, "send_alert", fake_send_alert)
    results = run(fn.process_profile(profile()))
    assert any(r["channel"] == "webhook" and r["status"] == "sent" for r in results)
    assert calls, "alerts.send_alert was not called"


def test_webhook_failure_does_not_stop_other_channels(env, monkeypatch):
    from app.services import alerts

    async def failing_send_alert(text, *, dedupe_key=None):
        return False

    monkeypatch.setenv("ALERT_WEBHOOK_URL", "https://hooks.example.com/incoming")
    monkeypatch.setattr(alerts, "send_alert", failing_send_alert)
    results = run(fn.process_profile(profile()))
    assert channels(env.sent) == ["email", "email", "telegram"]
    webhook_result = next(r for r in results if r["channel"] == "webhook")
    assert webhook_result["status"] == "failed"


def test_telegram_candidates_lists_private_chats_only(env, monkeypatch):
    async def get(url, *, timeout=10.0):
        return 200, {"result": [
            {"message": {"chat": {"id": 7, "type": "private", "username": "founder"}}},
            {"message": {"chat": {"id": -9, "type": "group", "title": "x"}}}]}
    monkeypatch.setattr(fn, "_get", get)
    assert run(fn.telegram_chat_candidates()) == [
        {"chat_id": "7", "username": "founder", "first_name": None}]


# ── onboarding message: customer name and a link to that account ──────────
def test_onboarding_message_links_to_that_account_in_admin(env):
    run(fn.process_profile(profile(account_status="pending_review")))
    body = next(j["text"] for c, j in env.sent
                if c == "telegram" and "finished onboarding" in j["text"])
    assert "/admin?account=u1" in body


def test_onboarding_message_carries_the_name_given_at_sign_up(env, monkeypatch):
    async def auth_get(path):
        assert path == "admin/users/0b6e1f9a-0000-4000-8000-000000000001"
        return {"user_metadata": {"full_name": "Test Customer"}}
    monkeypatch.setattr(fn, "_auth_get", auth_get, raising=False)
    run(fn.process_profile(profile(user_id="0b6e1f9a-0000-4000-8000-000000000001",
                                   account_status="pending_review")))
    body = next(j["text"] for c, j in env.sent
                if c == "telegram" and "finished onboarding" in j["text"])
    assert "Name: Test Customer" in body


def test_name_is_not_available_when_auth_cannot_be_read(env, monkeypatch):
    async def auth_get(_path):
        raise RuntimeError("auth down")
    monkeypatch.setattr(fn, "_auth_get", auth_get, raising=False)
    run(fn.process_profile(profile(account_status="pending_review")))
    body = next(j["text"] for c, j in env.sent
                if c == "telegram" and "finished onboarding" in j["text"])
    assert "Name: not available" in body
