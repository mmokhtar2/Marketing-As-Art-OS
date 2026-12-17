"""
Telegram as a two-way channel between the founder and the platform (T38).

Inbound: POST /webhooks/telegram (app/api/telegram.py) hands each update to
`process_update`, which
  * accepts only private chats whose id is listed in TELEGRAM_CHAT_ID; anything
    else gets no reply and one log line without the message text;
  * processes each update_id once (telegram_updates);
  * allows 30 commands per minute per chat;
  * answers read commands from tables (a source that cannot be read is
    reported as "not available", never as zero);
  * turns actions into a Confirm / Cancel prompt that expires after 5 minutes,
    runs at most once and writes an audit row.

Outbound notifications go through founder_notify (the T02 claim mechanism),
so each event is sent once. Critical alerts are never muted.

Identity lives in the environment only: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID,
TELEGRAM_WEBHOOK_SECRET. The token is never logged, stored or sent: errors keep
the exception type only, and `scrub` removes it from any outgoing text.
"""
from __future__ import annotations
from app.core.brand import PRODUCT_NAME

import logging
import os
import re
import time
from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Any, Awaitable, Callable, Optional

import httpx

from app.services import access

logger = logging.getLogger("maa.telegram")

API = "https://api.telegram.org"
CONFIRM_TTL = timedelta(minutes=5)
RATE_PER_MINUTE = 30
NOT_AVAILABLE = "not available"
_local_updates: set[str] = set()

HELP = (
    f"{PRODUCT_NAME} bot — commands\n"
    "Read:\n"
    "/status — service health, version, scheduled jobs, errors (24h)\n"
    "/signups — sign-ups in the last 24h and 7d, the last five\n"
    "/pending — accounts waiting for approval\n"
    "/account <email> — plan, status, 30-day usage, connections\n"
    "/payments — last five payment events, unattributed payments\n"
    "/errors — last five application errors\n"
    "/usage — generations in the last 24h by feature\n"
    "/test — test every notification channel\n"
    "Actions (each asks you to confirm):\n"
    "/approve <email> — open a waiting account\n"
    "/ask <email> <question> — ask a waiting customer\n"
    "/mute <hours> · /unmute — pause or resume non-critical alerts\n"
    "/digest on|off — the 09:00 daily summary"
)
COMMAND_LIST = [  # for setMyCommands (scripts/telegram_setup.py)
    ("help", "List the commands"), ("status", "Service health and jobs"),
    ("signups", "Recent sign-ups"), ("pending", "Accounts waiting for approval"),
    ("account", "One account: /account <email>"), ("payments", "Recent payment events"),
    ("errors", "Recent application errors"), ("usage", "Generations in the last 24h"),
    ("test", "Test every notification channel"), ("approve", "Open a waiting account"),
    ("ask", "Ask a waiting customer a question"), ("mute", "Pause non-critical alerts"),
    ("unmute", "Resume alerts"), ("digest", "Daily summary on or off"),
]
REFUSAL = ("That is not available through Telegram. Deleting accounts, changing plans or "
           "prices, refunds, reading or changing secrets, and messaging customers (other than "
           "approval and questions) are done in the admin screen or the provider dashboards.")
_REFUSED_COMMANDS = {
    "delete", "deleteaccount", "delete_account", "remove", "refund", "plan", "setplan",
    "changeplan", "price", "setprice", "prices", "secret", "secrets", "env", "token", "key",
    "keys", "setsecret", "broadcast", "send", "email", "sms", "whatsapp", "message", "notify",
}
_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


# ── configuration ───────────────────────────────────────────────────────────
def _token() -> str:
    return (os.getenv("TELEGRAM_BOT_TOKEN") or "").strip()


def allowed_chats() -> set[str]:
    return {c.strip() for c in (os.getenv("TELEGRAM_CHAT_ID") or "").split(",") if c.strip()}


def webhook_secret() -> str:
    return (os.getenv("TELEGRAM_WEBHOOK_SECRET") or "").strip()


_BOT_URL_TOKEN = re.compile(r"bot\d+:[A-Za-z0-9_-]{20,}")


def scrub(text: str) -> str:
    """Remove the bot token (and anything shaped like one) from text."""
    out = _BOT_URL_TOKEN.sub("bot<redacted>", text or "")
    tok = _token()
    return out.replace(tok, "<redacted>") if tok else out


_status_provider: Optional[Callable[[], dict]] = None


def configure(status: Optional[Callable[[], dict]] = None) -> None:
    """main.py supplies the version and the scheduler's job list."""
    global _status_provider
    _status_provider = status


# ── transport (one seam for tests) ───────────────────────────────────────────
async def _post(url: str, *, json: dict, timeout: float = 10.0) -> tuple[int, Any]:
    async with httpx.AsyncClient(timeout=timeout) as client:
        resp = await client.post(url, json=json)
        try:
            return resp.status_code, resp.json()
        except Exception:  # noqa: BLE001
            return resp.status_code, None


async def api(method: str, payload: dict) -> Optional[dict]:
    token = _token()
    if not token:
        return None
    try:
        status, body = await _post(f"{API}/bot{token}/{method}", json=payload)
    except Exception as e:  # noqa: BLE001
        # Only the type: an httpx message can contain the URL, which holds the token.
        logger.warning("[telegram] %s failed (%s)", method, type(e).__name__)
        return None
    if status >= 300:
        logger.warning("[telegram] %s answered HTTP %s", method, status)
        return None
    return body if isinstance(body, dict) else {}


async def reply(chat_id: str, text: str, buttons: Optional[list] = None) -> None:
    payload: dict = {"chat_id": chat_id, "text": scrub(text)[:4000], "disable_web_page_preview": True}
    if buttons:
        payload["reply_markup"] = {"inline_keyboard": [buttons]}
    await api("sendMessage", payload)


# ── store ───────────────────────────────────────────────────────────────────
async def _sb(method: str, path: str, **kw):
    from app.services.supabase_rest import sb_rest  # late import: test seam
    return await sb_rest(method, path, **kw)


def _now() -> datetime:
    return datetime.now(timezone.utc)


async def claim_update(update_id: Any) -> bool:
    """True the first time this update id is seen."""
    key = str(update_id)
    try:
        rows = await _sb("POST", "telegram_updates", json={"update_id": int(update_id)},
                         params={"on_conflict": "update_id"},
                         prefer="resolution=ignore-duplicates,return=representation")
        return bool(rows)
    except Exception as e:  # noqa: BLE001
        logger.warning("[telegram] update store unavailable (%s)", type(e).__name__)
        if key in _local_updates:
            return False
        _local_updates.add(key)
        return True


async def get_setting(key: str, default: Any = None) -> Any:
    try:
        rows = await _sb("GET", "telegram_settings", params={"key": f"eq.{key}", "select": "value"})
    except Exception:  # noqa: BLE001
        return default
    return rows[0].get("value") if rows else default


async def set_setting(key: str, value: Any) -> None:
    await _sb("POST", "telegram_settings", json={"key": key, "value": value,
                                                 "updated_at": _now().isoformat()},
              params={"on_conflict": "key"}, prefer="resolution=merge-duplicates,return=minimal")


async def muted_now(now: Optional[datetime] = None) -> bool:
    until = access._parse_ts(await get_setting("muted_until"))
    return bool(until and until > (now or _now()))


async def digest_enabled() -> bool:
    value = await get_setting("digest_enabled", True)
    return value is not False


# ── reading tables ──────────────────────────────────────────────────────────
async def _read(path: str, params: dict) -> list:
    """Rows, raising when the source cannot be read (the caller says so)."""
    rows = await _sb("GET", path, params=params)
    if rows is None:
        raise RuntimeError(f"{path} unavailable")
    return rows


def _ago(value: Any, now: datetime) -> str:
    ts = access._parse_ts(value)
    if not ts:
        return NOT_AVAILABLE
    hours = (now - ts).total_seconds() / 3600
    return f"{hours:.1f}h ago" if hours < 48 else f"{hours / 24:.1f}d ago"


async def _section(title: str, fn: Callable[[], Awaitable[str]]) -> str:
    try:
        return f"{title}: {await fn()}"
    except Exception as e:  # noqa: BLE001
        logger.info("[telegram] %s unavailable (%s)", title, type(e).__name__)
        return f"{title}: {NOT_AVAILABLE}"


async def cmd_status(now: datetime) -> str:
    info = {}
    try:
        info = _status_provider() if _status_provider else {}
    except Exception:  # noqa: BLE001
        info = {}

    async def jobs() -> str:
        rows = await _read("scheduler_locks", {"select": "job_id,last_run_at,last_status",
                                               "order": "job_id.asc", "limit": "50"})
        if not rows:
            return "no job has recorded a run yet"
        return "\n" + "\n".join(
            f"  {r.get('job_id')}: {_ago(r.get('last_run_at'), now)} · {r.get('last_status') or NOT_AVAILABLE}"
            for r in rows)

    async def errors() -> str:
        rows = await _read("app_errors", {"created_at": f"gte.{(now - timedelta(hours=24)).isoformat()}",
                                          "select": "severity", "limit": "5000"})
        critical = sum(1 for r in rows if r.get("severity") == "critical")
        return f"{len(rows)} ({critical} critical)"

    lines = ["Service: up (this reply came from it)",
             f"Version: {info.get('version') or NOT_AVAILABLE}",
             await _section("Scheduled jobs (last run · result)", jobs),
             await _section("Errors in the last 24h", errors)]
    return "\n".join(lines)


async def cmd_signups(now: datetime) -> str:
    async def counts() -> str:
        week = await _read("user_profiles", {"created_at": f"gte.{(now - timedelta(days=7)).isoformat()}",
                                             "select": "created_at", "limit": "10000"})
        day_cut = now - timedelta(hours=24)
        day = [r for r in week if (access._parse_ts(r.get("created_at")) or now) >= day_cut]
        return f"{len(day)} in 24h · {len(week)} in 7d"

    async def last_five() -> str:
        rows = await _read("user_profiles", {"select": "email,created_at,account_status",
                                             "order": "created_at.desc", "limit": "5"})
        if not rows:
            return "none yet"
        return "\n" + "\n".join(f"  {r.get('email') or NOT_AVAILABLE} · {_ago(r.get('created_at'), now)}"
                                f" · {r.get('account_status') or NOT_AVAILABLE}" for r in rows)

    return "\n".join([await _section("Sign-ups", counts), await _section("Last five", last_five)])


async def cmd_pending(now: datetime) -> str:
    async def waiting() -> str:
        rows = await _read("user_profiles", {"account_status": "eq.pending_review",
                                             "select": "email,review_requested_at",
                                             "order": "review_requested_at.asc", "limit": "50"})
        if not rows:
            return "none"
        return f"{len(rows)}\n" + "\n".join(
            f"  {r.get('email') or NOT_AVAILABLE} · waiting {_ago(r.get('review_requested_at'), now)}"
            for r in rows)
    return await _section("Waiting for approval", waiting)


async def _profile_by_email(email: str) -> Optional[dict]:
    rows = await _read("user_profiles", {"email": f"eq.{email.lower()}", "select": "*", "limit": "1"})
    return rows[0] if rows else None


async def cmd_account(email: str, now: datetime) -> str:
    if not _EMAIL.match(email or ""):
        return "Usage: /account <email>"
    try:
        profile = await _profile_by_email(email)
    except Exception:  # noqa: BLE001
        return f"Account: {NOT_AVAILABLE}"
    if not profile:
        return f"No account with the email {email.lower()}."
    uid = str(profile.get("user_id"))

    async def usage() -> str:
        rows = await _read("usage_events", {"user_id": f"eq.{uid}",
                                            "created_at": f"gte.{(now - timedelta(days=30)).isoformat()}",
                                            "select": "units", "limit": "50000"})
        return f"{len(rows)} generations · {round(sum(float(r.get('units') or 0) for r in rows), 2)} ATU"

    async def connections() -> str:
        have = await access.connected_providers(uid)
        if have is None:
            raise RuntimeError("connections unavailable")
        return ", ".join(sorted(have)) or "none"

    return "\n".join([f"Account: {profile.get('email')}",
                      f"Plan: {profile.get('plan_tier') or NOT_AVAILABLE}",
                      f"Status: {access.account_status(profile)}",
                      await _section("Usage, 30 days", usage),
                      await _section("Connected", connections)])


async def cmd_payments(now: datetime) -> str:
    async def last_five() -> str:
        rows = await _read("webhook_events", {"select": "event_type,created_at",
                                              "order": "created_at.desc", "limit": "5"})
        if not rows:
            return "none yet"
        return "\n" + "\n".join(f"  {r.get('event_type')} · {_ago(r.get('created_at'), now)}" for r in rows)

    async def unattributed() -> str:
        rows = await _read("payment_orphans", {"resolved_at": "is.null", "select": "event_id", "limit": "1000"})
        return str(len(rows))

    return "\n".join([await _section("Last five payment events", last_five),
                      await _section("Unattributed payments", unattributed)])


async def cmd_errors(now: datetime) -> str:
    async def last_five() -> str:
        rows = await _read("app_errors", {"select": "created_at,kind,severity,correlation_id,message",
                                          "order": "created_at.desc", "limit": "5"})
        if not rows:
            return "none recorded"
        return "\n" + "\n".join(
            f"  {_ago(r.get('created_at'), now)} · {r.get('severity')} · {r.get('kind')} · "
            f"ref {r.get('correlation_id') or NOT_AVAILABLE} · {(r.get('message') or '')[:120]}"
            for r in rows)
    return await _section("Last five errors", last_five)


async def cmd_usage(now: datetime) -> str:
    async def by_feature() -> str:
        rows = await _read("usage_events", {"created_at": f"gte.{(now - timedelta(hours=24)).isoformat()}",
                                            "select": "feature_key", "limit": "50000"})
        if not rows:
            return "0 generations"
        counts = Counter(r.get("feature_key") or "unknown" for r in rows)
        return f"{len(rows)}\n" + "\n".join(f"  {k}: {v}" for k, v in counts.most_common())
    return await _section("Generations in the last 24h", by_feature)


async def cmd_test() -> str:
    from app.services import founder_notify
    results = await founder_notify.send_test()
    if not results:
        return "No notification channel is configured."
    return "Test sent:\n" + "\n".join(
        f"  {r['channel']} → {r['recipient']}: {r['status']}" + (f" ({r['error']})" if r.get("error") else "")
        for r in results)


# ── actions (confirm first) ─────────────────────────────────────────────────
async def _propose(chat_id: str, action: str, prompt: str, *, target: Optional[str] = None,
                   label: Optional[str] = None, args: Optional[dict] = None,
                   now: Optional[datetime] = None) -> tuple[str, Optional[list]]:
    now = now or _now()
    try:
        rows = await _sb("POST", "telegram_actions", json={
            "chat_id": chat_id, "action": action, "target": target, "target_label": label,
            "args": args or {}, "status": "pending", "created_at": now.isoformat(),
            "expires_at": (now + CONFIRM_TTL).isoformat()}, prefer="return=representation")
    except Exception as e:  # noqa: BLE001
        logger.warning("[telegram] could not store action (%s)", type(e).__name__)
        return f"{prompt}\nCannot ask for confirmation right now: the action store is {NOT_AVAILABLE}.", None
    aid = str(rows[0]["id"])
    return (f"{prompt}\nConfirm within 5 minutes.",
            [{"text": "Confirm", "callback_data": f"c:{aid}"},
             {"text": "Cancel", "callback_data": f"x:{aid}"}])


async def _waiting_account(email: str) -> tuple[Optional[dict], Optional[str]]:
    if not _EMAIL.match(email or ""):
        return None, "Give the customer's email."
    try:
        profile = await _profile_by_email(email)
    except Exception:  # noqa: BLE001
        return None, f"The account is {NOT_AVAILABLE} right now."
    if not profile:
        return None, f"No account with the email {email.lower()}."
    if access.account_status(profile) != "pending_review":
        return None, f"{email.lower()} is not waiting for approval (status: {access.account_status(profile)})."
    return profile, None


async def _execute(row: dict) -> str:
    action, args = row.get("action"), row.get("args") or {}
    by = f"telegram:{row.get('chat_id')}"
    if action in ("approve", "ask"):
        from app.services import review
        try:
            if action == "approve":
                out = await review.approve(str(row.get("target")), by)
                return f"Approved {row.get('target_label')}. Customer email: {out.get('email')}."
            out = await review.ask(str(row.get("target")), str(args.get("question") or ""), by)
            return f"Question sent to {row.get('target_label')}. Customer email: {out.get('email')}."
        except review.ReviewError as e:
            return f"Not done: {e.message}"
    if action == "mute":
        hours = int(args.get("hours") or 0)
        await set_setting("muted_until", (_now() + timedelta(hours=hours)).isoformat())
        return f"Muted non-critical notifications for {hours}h. Critical alerts still arrive."
    if action == "unmute":
        await set_setting("muted_until", None)
        return "Notifications resumed."
    if action == "digest":
        await set_setting("digest_enabled", bool(args.get("on")))
        return f"Daily digest {'on' if args.get('on') else 'off'}."
    return "Unknown action."


async def handle_callback(chat_id: str, cb: dict, now: Optional[datetime] = None) -> str:
    now = now or _now()
    data = str(cb.get("data") or "")
    if cb.get("id"):
        await api("answerCallbackQuery", {"callback_query_id": cb["id"]})
    if not re.match(r"^[cx]:[0-9a-fA-F-]{8,64}$", data):
        return "Nothing to confirm."
    kind, aid = data.split(":", 1)
    base = {"id": f"eq.{aid}", "chat_id": f"eq.{chat_id}", "status": "eq.pending"}
    try:
        if kind == "x":
            rows = await _sb("PATCH", "telegram_actions", params=base,
                             json={"status": "cancelled", "done_at": now.isoformat()},
                             prefer="return=representation")
            return "Cancelled." if rows else "Nothing to cancel."
        rows = await _sb("PATCH", "telegram_actions",
                         params={**base, "expires_at": f"gt.{now.isoformat()}"},
                         json={"status": "running"}, prefer="return=representation")
        if not rows:
            current = await _sb("GET", "telegram_actions", params={"id": f"eq.{aid}", "chat_id": f"eq.{chat_id}",
                                                                   "select": "status,expires_at"})
            if current and current[0].get("status") == "pending":
                return "This confirmation has expired (5 minutes). Send the command again."
            return "This action was already handled."
    except Exception as e:  # noqa: BLE001
        logger.warning("[telegram] action store unavailable (%s)", type(e).__name__)
        return f"The action store is {NOT_AVAILABLE}; nothing was done."
    row = rows[0]
    try:
        result = await _execute(row)
        status = "done"
    except Exception as e:  # noqa: BLE001
        result, status = f"Failed: {type(e).__name__}", "failed"
    try:
        await _sb("PATCH", "telegram_actions", params={"id": f"eq.{aid}"},
                  json={"status": status, "result": result[:300], "done_at": _now().isoformat()},
                  prefer="return=minimal")
        await _sb("POST", "telegram_audit", json={"chat_id": chat_id, "action": row.get("action"),
                                                  "target": row.get("target_label") or row.get("target"),
                                                  "result": result[:300]},
                  prefer="return=minimal")
    except Exception as e:  # noqa: BLE001
        logger.error("[telegram] audit write failed (%s)", type(e).__name__)
    return result


# ── commands ────────────────────────────────────────────────────────────────
async def handle_command(chat_id: str, text: str, now: Optional[datetime] = None) -> tuple[str, Optional[list]]:
    now = now or _now()
    parts = (text or "").strip().split(maxsplit=2)
    if not parts or not parts[0].startswith("/"):
        return "Send /help for the list of commands.", None
    cmd = parts[0][1:].split("@", 1)[0].lower()
    arg1 = parts[1] if len(parts) > 1 else ""
    rest = parts[2] if len(parts) > 2 else ""
    if cmd in _REFUSED_COMMANDS:
        return REFUSAL, None
    if cmd in ("help", "start"):
        return HELP, None
    if cmd == "status":
        return await cmd_status(now), None
    if cmd == "signups":
        return await cmd_signups(now), None
    if cmd == "pending":
        return await cmd_pending(now), None
    if cmd == "account":
        return await cmd_account(arg1, now), None
    if cmd == "payments":
        return await cmd_payments(now), None
    if cmd == "errors":
        return await cmd_errors(now), None
    if cmd == "usage":
        return await cmd_usage(now), None
    if cmd == "test":
        return await cmd_test(), None
    if cmd == "approve":
        profile, why = await _waiting_account(arg1)
        if why:
            return why, None
        return await _propose(chat_id, "approve",
                              f"Approve {profile['email']}? This opens their workspace and emails them.",
                              target=str(profile["user_id"]), label=profile["email"], now=now)
    if cmd == "ask":
        if not rest.strip():
            return "Usage: /ask <email> <question>", None
        profile, why = await _waiting_account(arg1)
        if why:
            return why, None
        return await _propose(chat_id, "ask", f"Send this question to {profile['email']}?\n“{rest.strip()}”",
                              target=str(profile["user_id"]), label=profile["email"],
                              args={"question": rest.strip()}, now=now)
    if cmd == "mute":
        try:
            hours = int(arg1)
        except ValueError:
            hours = 0
        if not 1 <= hours <= 168:
            return "Usage: /mute <hours>, from 1 to 168.", None
        return await _propose(chat_id, "mute", f"Mute non-critical notifications for {hours}h?",
                              args={"hours": hours}, now=now)
    if cmd == "unmute":
        return await _propose(chat_id, "unmute", "Resume all notifications?", now=now)
    if cmd == "digest":
        if arg1.lower() not in ("on", "off"):
            return "Usage: /digest on|off", None
        return await _propose(chat_id, "digest", f"Turn the daily digest {arg1.lower()}?",
                              args={"on": arg1.lower() == "on"}, now=now)
    return "Unknown command. Send /help for the list.", None


async def process_update(update: dict) -> None:
    """Handle one webhook update. Never raises."""
    try:
        msg = update.get("message") or update.get("edited_message")
        cb = update.get("callback_query")
        chat = ((msg or {}).get("chat") or ((cb or {}).get("message") or {}).get("chat") or {})
        chat_id = str(chat.get("id") or "")
        if chat.get("type") != "private" or chat_id not in allowed_chats():
            # No reply, and never the message text in the log.
            logger.info("[telegram] ignored update from an unconfigured or non-private chat")
            return
        if update.get("update_id") is None or not await claim_update(update["update_id"]):
            return
        ok, _ = access.rate_check(f"tg:{chat_id}", RATE_PER_MINUTE)
        if not ok:
            await reply(chat_id, "Too many commands in the last minute. Try again shortly.")
            return
        if cb:
            await reply(chat_id, await handle_callback(chat_id, cb))
            return
        text, buttons = await handle_command(chat_id, (msg or {}).get("text") or "")
        await reply(chat_id, text, buttons)
    except Exception as e:  # noqa: BLE001
        logger.error("[telegram] update failed (%s)", type(e).__name__)


# ── notifications the bot sends on its own ──────────────────────────────────
async def notify_event(event: str, subject: str, text: str, *, key: str, user_id: str = "",
                       critical: bool = False) -> list:
    """Send one event to the founder's Telegram once (T02 claim mechanism)."""
    from app.services import founder_notify
    return await founder_notify.notify(event, user_id, subject, scrub(text), bucket=key,
                                       channels={"telegram"}, critical=critical)


async def notify_critical(kind: str, message: str, ref: str, dedupe_key: str) -> None:
    """Critical errors (from alerts.record_error). Never muted; at most one per
    error kind per 5 minutes, like the existing alert webhook."""
    bucket = f"{dedupe_key}:{int(time.time() // 300)}"
    await notify_event("critical_error", f"{PRODUCT_NAME}: CRITICAL — {kind}",
                       f"{message[:300]}\nRef: {ref}", key=bucket, critical=True)


async def daily_digest(now: Optional[datetime] = None) -> dict:
    """The 09:00 Asia/Dubai summary. Skipped when the founder turned it off."""
    now = now or _now()
    if not await digest_enabled():
        return {"sent": 0, "note": "digest off"}
    body = "\n\n".join([await cmd_signups(now), await cmd_pending(now), await cmd_payments(now),
                        (await cmd_status(now)).split("\n", 2)[-1]])
    day = (now + timedelta(hours=4)).date().isoformat()          # Dubai date
    out = await notify_event("daily_digest", f"{PRODUCT_NAME} daily digest — {day}", body, key=day)
    return {"sent": sum(1 for r in out if r.get("status") == "sent")}
