"""T38: Telegram as a two-way channel between the founder and the platform."""
import asyncio
import json
import logging
import sys
import types
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api import telegram as telegram_api
from app.services import access, customer_emails, founder_notify, telegram_bot as tg

NOW = datetime.now(timezone.utc)
CHAT = "424242"                      # a fake chat id
OTHER_CHAT = "999"
MARKER_TOKEN = "123456789:MARKER-bot-token-abcdefghijklmnopqrstuvwxyz"
SECRET = "test-webhook-secret"


def run(coro):
    loop = asyncio.new_event_loop()  # fresh loop: other modules close the default one
    try:
        return loop.run_until_complete(coro)
    finally:
        loop.close()


def _match(row, params):
    for k, v in params.items():
        if k in ("select", "order", "limit", "offset", "on_conflict"):
            continue
        val = row.get(k)
        if v.startswith("eq."):
            if str(val) != v[3:]:
                return False
        elif v.startswith("gte."):
            if val is None or str(val) < v[4:]:
                return False
        elif v.startswith("gt."):
            if val is None or str(val) <= v[3:]:
                return False
        elif v == "is.null":
            if val is not None:
                return False
    return True


class Store:
    """A small in-memory PostgREST with the tables T38 reads and writes."""

    def __init__(self):
        self.t: dict[str, list] = {name: [] for name in (
            "telegram_updates", "telegram_actions", "telegram_audit", "telegram_settings",
            "user_profiles", "usage_events", "app_errors", "webhook_events", "payment_orphans",
            "scheduler_locks", founder_notify.TABLE, "review_questions", "oauth_tokens",
            "integration_keys", customer_emails.ONCE_TABLE, "brands")}
        self.fail: set[str] = set()
        self.writes: list[tuple] = []

    async def sb_rest(self, method, path, json=None, params=None, prefer=None, timeout=10.0):
        params = params or {}
        if path in self.fail:
            raise RuntimeError(f"{path} unavailable")
        rows = self.t[path]
        if method == "GET":
            hit = [dict(r) for r in rows if _match(r, params)]
            order = params.get("order", "")
            if order:
                col, _, direction = order.split(",")[0].partition(".")
                hit.sort(key=lambda r: str(r.get(col) or ""), reverse=direction == "desc")
            if "limit" in params:
                hit = hit[: int(params["limit"])]
            return hit
        self.writes.append((method, path))
        if method == "POST":
            conflict = params.get("on_conflict")
            if conflict and any(str(r.get(conflict)) == str(json.get(conflict)) for r in rows):
                if "merge-duplicates" in (prefer or ""):
                    for r in rows:
                        if str(r.get(conflict)) == str(json.get(conflict)):
                            r.update(json)
                    return []
                return []
            row = {"id": str(uuid.uuid4()), "created_at": datetime.now(timezone.utc).isoformat(), **json}
            rows.append(row)
            return [dict(row)]
        if method == "PATCH":
            hit = [r for r in rows if _match(r, params)]
            for r in hit:
                r.update(json)
            return [dict(r) for r in hit]
        return []


@pytest.fixture
def env(monkeypatch, caplog):
    store = Store()
    mod = types.ModuleType("app.services.supabase_rest")
    mod.sb_rest = store.sb_rest
    monkeypatch.setitem(sys.modules, "app.services.supabase_rest", mod)
    access._profile_cache.clear()
    access._rate_reset()
    founder_notify._local_seen.clear()
    tg._local_updates.clear()
    customer_emails._local_sent.clear()

    bot_out, founder_out, customer_out = [], [], []

    async def bot_post(url, *, json, timeout=10.0):
        bot_out.append((url.rsplit("/", 1)[-1], json))
        return 200, {"ok": True, "result": {}}

    async def founder_post(url, *, json, headers=None, timeout=10.0):
        founder_out.append(json)
        return 200, "ok"

    async def customer_post(url, *, json, headers, timeout=15.0):
        customer_out.append(json)
        return 200, "ok"

    monkeypatch.setattr(tg, "_post", bot_post)
    monkeypatch.setattr(founder_notify, "_post", founder_post)
    monkeypatch.setattr(customer_emails, "_post", customer_post)
    for name in ("MAA_NOTIFY_EMAILS", "MAA_ADMIN_EMAILS", "ALERT_WEBHOOK_URL", "WHATSAPP_TOKEN",
                 "TWILIO_ACCOUNT_SID", "FRONTEND_URL"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", MARKER_TOKEN)
    monkeypatch.setenv("TELEGRAM_CHAT_ID", CHAT)
    monkeypatch.setenv("TELEGRAM_WEBHOOK_SECRET", SECRET)
    monkeypatch.setenv("RESEND_API_KEY", "re_test")
    tg.configure(status=lambda: {"version": "8.2.0"})

    p = store.t["user_profiles"]
    p += [
        {"user_id": "u-wait", "email": "waiting@example.com", "plan_tier": "free_trial",
         "account_status": "pending_review", "created_at": (NOW - timedelta(hours=20)).isoformat(),
         "review_requested_at": (NOW - timedelta(hours=13)).isoformat()},
        {"user_id": "u-act", "email": "active@example.com", "plan_tier": "growth",
         "account_status": "active", "created_at": (NOW - timedelta(days=3)).isoformat()},
    ]
    store.t["usage_events"] += [
        {"user_id": "u-act", "feature_key": "content", "units": 2, "created_at": (NOW - timedelta(hours=2)).isoformat()},
        {"user_id": "u-act", "feature_key": "strategy", "units": 5, "created_at": (NOW - timedelta(hours=3)).isoformat()},
        {"user_id": "u-act", "feature_key": "content", "units": 2, "created_at": (NOW - timedelta(days=10)).isoformat()},
    ]
    store.t["app_errors"] += [
        {"created_at": (NOW - timedelta(hours=1)).isoformat(), "kind": "publish_failed", "severity": "error",
         "correlation_id": "ref123abc456", "message": "LinkedIn answered 500"},
    ]
    store.t["webhook_events"] += [
        {"provider": "stripe", "event_type": "payment.succeeded", "created_at": (NOW - timedelta(hours=5)).isoformat()},
    ]
    store.t["payment_orphans"] += [{"event_id": "evt_1", "resolved_at": None}]
    store.t["scheduler_locks"] += [{"job_id": "founder_notify_sweep",
                                    "last_run_at": (NOW - timedelta(minutes=20)).isoformat(),
                                    "last_status": "ok"}]
    store.t["oauth_tokens"] += [{"user_id": "u-act", "provider": "meta"}]
    caplog.set_level(logging.DEBUG)
    return types.SimpleNamespace(store=store, bot=bot_out, founder=founder_out, customer=customer_out,
                                 caplog=caplog)


_next_id = iter(range(1000, 100000))


def msg(text, chat=CHAT, chat_type="private", update_id=None):
    return {"update_id": update_id if update_id is not None else next(_next_id),
            "message": {"message_id": 1, "chat": {"id": int(chat), "type": chat_type}, "text": text}}


def click(data, chat=CHAT, update_id=None):
    return {"update_id": update_id if update_id is not None else next(_next_id),
            "callback_query": {"id": "cb1", "data": data,
                               "message": {"message_id": 2, "chat": {"id": int(chat), "type": "private"}}}}


def replies(env):
    return [j for m, j in env.bot if m == "sendMessage"]


def last_reply(env):
    return replies(env)[-1]["text"]


@pytest.fixture
def client(env):
    app = FastAPI()
    app.include_router(telegram_api.router)
    return TestClient(app)


# ── 1. the secret ───────────────────────────────────────────────────────────
def test_no_secret_configured_gives_503_and_sends_nothing(client, env, monkeypatch):
    monkeypatch.delenv("TELEGRAM_WEBHOOK_SECRET")
    r = client.post("/webhooks/telegram", json=msg("/help"),
                    headers={"X-Telegram-Bot-Api-Secret-Token": SECRET})
    assert r.status_code == 503 and env.bot == []


def test_missing_or_wrong_secret_gives_401_and_sends_nothing(client, env):
    assert client.post("/webhooks/telegram", json=msg("/help")).status_code == 401
    r = client.post("/webhooks/telegram", json=msg("/help"),
                    headers={"X-Telegram-Bot-Api-Secret-Token": "wrong"})
    assert r.status_code == 401 and env.bot == []


def test_with_the_secret_the_command_is_answered(client, env):
    r = client.post("/webhooks/telegram", json=msg("/help"),
                    headers={"X-Telegram-Bot-Api-Secret-Token": SECRET})
    assert r.status_code == 200 and r.json() == {"ok": True}
    assert "/approve <email>" in last_reply(env)


# ── 2. only the configured private chat ─────────────────────────────────────
def test_a_message_from_another_chat_gets_no_reply_and_no_text_in_the_log(env):
    run(tg.process_update(msg("/status secret-looking-text", chat=OTHER_CHAT)))
    run(tg.process_update(msg("/status", chat=CHAT, chat_type="group")))
    assert env.bot == []
    assert "secret-looking-text" not in env.caplog.text
    assert "ignored update" in env.caplog.text


# ── 3. idempotency ──────────────────────────────────────────────────────────
def test_the_same_update_id_twice_runs_the_command_once(env):
    run(tg.process_update(msg("/help", update_id=77)))
    run(tg.process_update(msg("/help", update_id=77)))
    assert len(replies(env)) == 1


# ── 4. read commands ────────────────────────────────────────────────────────
READS = {
    "/status": ("Version: 8.2.0", "founder_notify_sweep", "Errors in the last 24h: 1 (0 critical)"),
    "/signups": ("1 in 24h · 2 in 7d", "waiting@example.com"),
    "/pending": ("waiting@example.com", "waiting 13.0h ago"),
    "/account active@example.com": ("Plan: growth", "Status: active", "3 generations", "9.0 ATU", "Connected: meta"),
    "/payments": ("payment.succeeded", "Unattributed payments: 1"),
    "/errors": ("ref ref123abc456", "publish_failed"),
    "/usage": ("content: 1", "strategy: 1"),
}
SOURCES = {"/status": "scheduler_locks", "/signups": "user_profiles", "/pending": "user_profiles",
           "/account active@example.com": "usage_events", "/payments": "payment_orphans",
           "/errors": "app_errors", "/usage": "usage_events"}


@pytest.mark.parametrize("command", sorted(READS))
def test_each_read_command_answers_from_the_tables(env, command):
    text, buttons = run(tg.handle_command(CHAT, command, NOW))
    assert buttons is None
    for expected in READS[command]:
        assert expected in text, (command, text)


@pytest.mark.parametrize("command", sorted(SOURCES))
def test_each_read_command_says_not_available_when_its_source_fails(env, command):
    env.store.fail.add(SOURCES[command])
    text, _ = run(tg.handle_command(CHAT, command, NOW))
    assert "not available" in text
    assert ": 0" not in text.replace("0 critical", "")


def test_signups_counts_are_not_invented_when_empty(env):
    env.store.t["user_profiles"].clear()
    text, _ = run(tg.handle_command(CHAT, "/signups", NOW))
    assert "0 in 24h · 0 in 7d" in text and "none yet" in text


def test_test_command_reports_each_channel(env):
    text, _ = run(tg.handle_command(CHAT, "/test", NOW))
    assert "telegram" in text and "sent" in text


# ── 5. actions need confirmation, run once, expire, and are audited ─────────
def _status(env, uid="u-wait"):
    return next(p for p in env.store.t["user_profiles"] if p["user_id"] == uid)["account_status"]


def test_approve_needs_confirmation_runs_once_and_writes_one_audit_row(env):
    run(tg.process_update(msg("/approve waiting@example.com")))
    prompt = replies(env)[-1]
    assert "Approve waiting@example.com?" in prompt["text"]
    buttons = prompt["reply_markup"]["inline_keyboard"][0]
    assert [b["text"] for b in buttons] == ["Confirm", "Cancel"]
    assert _status(env) == "pending_review"                  # nothing changed yet
    confirm = buttons[0]["callback_data"]

    run(tg.process_update(click(confirm)))
    assert _status(env) == "active"
    assert "Approved waiting@example.com" in last_reply(env)
    assert len(env.store.t["telegram_audit"]) == 1
    audit = env.store.t["telegram_audit"][0]
    assert audit["action"] == "approve" and audit["target"] == "waiting@example.com" and audit["chat_id"] == CHAT
    assert len(env.customer) == 1                            # the T03 approval email

    run(tg.process_update(click(confirm)))                   # a second Confirm on the same message
    assert "already handled" in last_reply(env)
    assert len(env.store.t["telegram_audit"]) == 1 and len(env.customer) == 1


def test_confirm_after_five_minutes_is_refused(env):
    reply, buttons = run(tg.handle_command(CHAT, "/approve waiting@example.com",
                                           NOW - timedelta(minutes=6)))
    run(tg.process_update(click(buttons[0]["callback_data"])))
    assert "expired" in last_reply(env)
    assert _status(env) == "pending_review" and env.store.t["telegram_audit"] == []


def test_cancel_does_nothing(env):
    _, buttons = run(tg.handle_command(CHAT, "/approve waiting@example.com", NOW))
    run(tg.process_update(click(buttons[1]["callback_data"])))
    assert last_reply(env) == "Cancelled."
    run(tg.process_update(click(buttons[0]["callback_data"])))
    assert _status(env) == "pending_review"


def test_ask_sends_the_question_to_the_waiting_customer_after_confirm(env):
    _, buttons = run(tg.handle_command(CHAT, "/ask waiting@example.com Which markets do you sell in?", NOW))
    run(tg.process_update(click(buttons[0]["callback_data"])))
    assert "Question sent to waiting@example.com" in last_reply(env)
    assert env.store.t["review_questions"][0]["question"] == "Which markets do you sell in?"
    assert len(env.customer) == 1


def test_another_chat_cannot_confirm_an_action(env):
    _, buttons = run(tg.handle_command(CHAT, "/approve waiting@example.com", NOW))
    run(tg.handle_callback(OTHER_CHAT, {"data": buttons[0]["callback_data"]}))
    assert _status(env) == "pending_review"


# ── 6. mute: critical still arrives ─────────────────────────────────────────
def _confirm(env, command):
    _, buttons = run(tg.handle_command(CHAT, command, NOW))
    run(tg.process_update(click(buttons[0]["callback_data"])))


def test_muted_founder_gets_critical_alerts_but_not_sign_up_alerts(env):
    _confirm(env, "/mute 2")
    assert "Muted" in last_reply(env)
    signup = {"user_id": "u-new", "email": "new@example.com", "created_at": NOW.isoformat()}
    run(founder_notify.process_profile(signup))
    assert not [j for j in env.founder if "new sign-up" in j.get("text", "")]
    run(tg.notify_critical("scheduled_job_failed", "publish_due_posts: RuntimeError", "refabc", "job:x"))
    assert [j for j in env.founder if "CRITICAL" in j.get("text", "")]

    _confirm(env, "/unmute")
    run(founder_notify.process_profile({**signup, "user_id": "u-new2", "email": "new2@example.com"}))
    assert [j for j in env.founder if "new sign-up" in j.get("text", "")]


def test_digest_off_then_the_daily_digest_is_not_sent(env):
    _confirm(env, "/digest off")
    assert run(tg.daily_digest(NOW))["note"] == "digest off"
    _confirm(env, "/digest on")
    assert run(tg.daily_digest(NOW))["sent"] == 1
    assert run(tg.daily_digest(NOW))["sent"] == 0            # once per day


# ── 7. refused actions ──────────────────────────────────────────────────────
@pytest.mark.parametrize("command", ["/delete active@example.com", "/refund evt_1", "/plan active@example.com pro",
                                     "/price growth 1", "/secrets", "/broadcast hello everyone",
                                     "/email active@example.com hi"])
def test_refused_actions_answer_with_the_refusal_and_write_nothing(env, command):
    before = list(env.store.writes)
    text, buttons = run(tg.handle_command(CHAT, command, NOW))
    assert text == tg.REFUSAL and buttons is None
    assert env.store.writes == before


# ── 8. rate limit ───────────────────────────────────────────────────────────
def test_the_31st_command_in_a_minute_is_refused(env):
    for _ in range(30):
        run(tg.process_update(msg("/help")))
    assert all("commands" in r["text"].lower() for r in replies(env))
    run(tg.process_update(msg("/help")))
    assert "Too many commands" in last_reply(env)
    assert len(replies(env)) == 31


# ── 9. the token never leaks ────────────────────────────────────────────────
def test_the_bot_token_is_never_in_a_message_log_or_stored_row(env, monkeypatch):
    async def failing_post(url, *, json, timeout=10.0):
        raise RuntimeError(f"connection failed for {url}")       # the URL holds the token
    for text in ("/help", "/status", "/errors", "/approve waiting@example.com", "/delete x"):
        run(tg.process_update(msg(text)))
    run(tg.notify_critical("x", f"leak attempt {MARKER_TOKEN}", "ref", "k"))
    monkeypatch.setattr(tg, "_post", failing_post)
    run(tg.process_update(msg("/help")))
    sent = json.dumps([j for _, j in env.bot]) + json.dumps(env.founder)
    rows = json.dumps(env.store.t, default=str)
    assert MARKER_TOKEN not in sent
    assert MARKER_TOKEN not in env.caplog.text
    assert MARKER_TOKEN not in rows
    assert "<redacted>" in json.dumps(env.founder)             # scrubbed, not just absent


# ── proof extra: a transcript of every command, from these fixtures ─────────
TRANSCRIPT = ["/help", "/status", "/signups", "/pending", "/account active@example.com", "/payments",
              "/errors", "/usage", "/test", "/approve waiting@example.com", "/ask waiting@example.com Which markets?",
              "/mute 2", "/unmute", "/digest off", "/refund evt_1"]


def test_transcript(env, tmp_path):
    out = []
    for command in TRANSCRIPT:
        text, buttons = run(tg.handle_command(CHAT, command, NOW))
        out.append(f"> {command}\n{text}" + (f"\n[{' | '.join(b['text'] for b in buttons)}]" if buttons else ""))
    assert len(out) == len(TRANSCRIPT)
    import os
    path = os.getenv("MAA_T38_TRANSCRIPT")
    if path:
        with open(path, "w", encoding="utf-8") as f:
            f.write("\n\n".join(out) + "\n")
