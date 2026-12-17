"""
Founder notifications: tell the founder the moment a customer signs up.

Three customer events, each sent once per channel per recipient:
  account_created       a profile row exists
  email_confirmed       the address was confirmed
  onboarding_finished   onboarding done, account is waiting for approval
plus a reminder for any account that has waited more than 12 hours.

Two entry points feed the same idempotent function, `process_profile`:
  * a Supabase database webhook on user_profiles (fast path), and
  * `sweep()`, a scheduled job (safety net: the webhook is not retried, and
    this service can be asleep when it fires).

Idempotency: every delivery first claims a row in `founder_notifications`
through a UNIQUE dedupe key. The second claim for the same key inserts
nothing, so a replayed webhook or an overlapping sweep sends nothing.

Channels are independent. One failing never stops another, and a failed
delivery is retried by the sweep up to MAX_ATTEMPTS times.

No recipient is written in code: addresses and chat ids come from the
environment only.
"""
from __future__ import annotations
from app.core.brand import PRODUCT_NAME

import hashlib
import logging
import os
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

import httpx

logger = logging.getLogger("maa.founder_notify")

EVENT_CREATED = "account_created"
EVENT_CONFIRMED = "email_confirmed"
EVENT_ONBOARDED = "onboarding_finished"
EVENT_REMINDER = "pending_reminder"
EVENT_TEST = "test"
EVENT_REPLY = "review_reply"       # T03: the customer answered a founder question

SWEEP_WINDOW_HOURS = 48
REMINDER_AFTER_HOURS = 12
MAX_ATTEMPTS = 3
TABLE = "founder_notifications"

# Used only when the notifications table cannot be reached (for example the
# migration has not been applied yet). A duplicate alert to the founder is
# harmless; a missing one is not, so we still send, de-duplicated per process.
_local_seen: set[str] = set()


# ── configuration ────────────────────────────────────────────────────────────
def _csv(name: str) -> list[str]:
    return [p.strip() for p in (os.getenv(name) or "").split(",") if p.strip()]


def email_recipients() -> list[str]:
    return [a.lower() for a in (_csv("MAA_NOTIFY_EMAILS") or _csv("MAA_ADMIN_EMAILS"))]


def _whatsapp_recipients() -> list[str]:
    return _csv("MAA_NOTIFY_WHATSAPP")


def _sms_recipients() -> list[str]:
    return _csv("MAA_NOTIFY_SMS")


def configured_channels() -> dict[str, list[str]]:
    """channel -> recipients. A channel that is not fully configured is absent.

    WhatsApp and SMS are optional adapters that stay off until every one of
    their variables is set (launch channels are email and Telegram only)."""
    out: dict[str, list[str]] = {}
    if (os.getenv("RESEND_API_KEY") or "").strip() and email_recipients():
        out["email"] = email_recipients()
    if (os.getenv("TELEGRAM_BOT_TOKEN") or "").strip() and _csv("TELEGRAM_CHAT_ID"):
        out["telegram"] = _csv("TELEGRAM_CHAT_ID")
    if (os.getenv("ALERT_WEBHOOK_URL") or "").strip():
        out["webhook"] = ["webhook"]
    if ((os.getenv("WHATSAPP_TOKEN") or "").strip()
            and (os.getenv("WHATSAPP_PHONE_ID") or "").strip()
            and (os.getenv("MAA_NOTIFY_WHATSAPP_TEMPLATE") or "").strip()
            and _whatsapp_recipients()):
        out["whatsapp"] = _whatsapp_recipients()
    if ((os.getenv("TWILIO_ACCOUNT_SID") or "").strip()
            and (os.getenv("TWILIO_AUTH_TOKEN") or "").strip()
            and (os.getenv("TWILIO_FROM_NUMBER") or "").strip()
            and _sms_recipients()):
        out["sms"] = _sms_recipients()
    return out


def _from_address() -> str:
    return (os.getenv("MAA_NOTIFY_FROM") or f"{PRODUCT_NAME} <onboarding@biaaai.com>").strip()


def _admin_url(user_id: str = "") -> str:
    """The admin page, opened on one account when a user id is given."""
    base = (os.getenv("FRONTEND_URL") or "https://www.biaaai.com").rstrip("/")
    return f"{base}/admin?account={user_id}" if user_id else f"{base}/admin"


def _mask(recipient: str) -> str:
    if "@" in recipient:
        name, _, domain = recipient.partition("@")
        return f"{name[:1]}***@{domain}"
    return f"***{recipient[-3:]}" if len(recipient) > 3 else "***"


def dedupe_key(event: str, user_id: str, channel: str, recipient: str, bucket: str = "") -> str:
    who = hashlib.sha256(recipient.encode()).hexdigest()[:10]
    return ":".join(p for p in (event, user_id, bucket, channel, who) if p)


# ── transport (one seam for tests) ───────────────────────────────────────────
async def _post(url: str, *, json: dict, headers: Optional[dict] = None,
                timeout: float = 10.0) -> tuple[int, str]:
    async with httpx.AsyncClient(timeout=timeout) as client:
        resp = await client.post(url, json=json, headers=headers or {})
        return resp.status_code, (resp.text or "")[:200]


async def _get(url: str, *, timeout: float = 10.0) -> tuple[int, Any]:
    async with httpx.AsyncClient(timeout=timeout) as client:
        resp = await client.get(url)
        try:
            return resp.status_code, resp.json()
        except Exception:  # noqa: BLE001
            return resp.status_code, None


async def _post_form(url: str, *, data: dict, auth: tuple[str, str],
                     timeout: float = 10.0) -> tuple[int, str]:
    async with httpx.AsyncClient(timeout=timeout) as client:
        resp = await client.post(url, data=data, auth=auth)
        return resp.status_code, (resp.text or "")[:200]


async def _send_email(to: str, subject: str, text: str) -> tuple[bool, str]:
    status, body = await _post(
        "https://api.resend.com/emails",
        json={"from": _from_address(), "to": [to], "subject": subject, "text": text},
        headers={"Authorization": f"Bearer {os.getenv('RESEND_API_KEY', '').strip()}",
                 "Content-Type": "application/json"})
    return status < 300, "" if status < 300 else f"resend {status}: {body}"


async def _send_telegram(chat_id: str, subject: str, text: str) -> tuple[bool, str]:
    token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    status, _ = await _post(
        f"https://api.telegram.org/bot{token}/sendMessage",
        json={"chat_id": chat_id, "text": f"{subject}\n\n{text}"[:4000],
              "disable_web_page_preview": True})
    # The response body is not kept: it never needs to be, and the URL that
    # produced it contains the bot token.
    return status < 300, "" if status < 300 else f"telegram {status}"


async def _send_webhook(_: str, subject: str, text: str) -> tuple[bool, str]:
    # Reuses the existing Slack/Discord alert channel rather than posting to
    # ALERT_WEBHOOK_URL a second way.
    from app.services import alerts
    ok = await alerts.send_alert(f"{subject}\n{text}", dedupe_key=f"founder_notify:{subject}"[:80])
    return ok, "" if ok else "alerts.send_alert returned false"


async def _send_whatsapp(to: str, _subject: str, _text: str) -> tuple[bool, str]:
    # Template message only: WhatsApp Business API refuses free-form text
    # outside the 24-hour customer service window, and the spec forbids it
    # anyway. The template itself (its copy and parameters) is created and
    # approved by the founder in Meta Business Manager; this call only
    # supplies its name and language code.
    token = os.getenv("WHATSAPP_TOKEN", "").strip()
    phone_id = os.getenv("WHATSAPP_PHONE_ID", "").strip()
    template = os.getenv("MAA_NOTIFY_WHATSAPP_TEMPLATE", "").strip()
    lang = (os.getenv("MAA_NOTIFY_WHATSAPP_LANG") or "en_US").strip()
    to_number = to.strip().replace(" ", "").replace("-", "")
    if not to_number.startswith("+"):
        to_number = f"+{to_number}"
    status, body = await _post(
        f"https://graph.facebook.com/v20.0/{phone_id}/messages",
        json={"messaging_product": "whatsapp", "to": to_number, "type": "template",
              "template": {"name": template, "language": {"code": lang}}},
        headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    return status < 300, "" if status < 300 else f"whatsapp {status}: {body}"


async def _send_sms(to: str, subject: str, text: str) -> tuple[bool, str]:
    sid = os.getenv("TWILIO_ACCOUNT_SID", "").strip()
    token = os.getenv("TWILIO_AUTH_TOKEN", "").strip()
    from_number = os.getenv("TWILIO_FROM_NUMBER", "").strip()
    status, body = await _post_form(
        f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json",
        data={"To": to, "From": from_number, "Body": f"{subject}\n{text}"[:300]},
        auth=(sid, token))
    # The response body can echo the account SID back; never keep it.
    return status < 300, "" if status < 300 else f"sms {status}"


_SENDERS = {"email": _send_email, "telegram": _send_telegram, "webhook": _send_webhook,
           "whatsapp": _send_whatsapp, "sms": _send_sms}


# ── delivery log / idempotency store ─────────────────────────────────────────
async def _sb(method: str, path: str, **kw):
    from app.services.supabase_rest import sb_rest  # late import: test seam
    return await sb_rest(method, path, **kw)


async def _claim(row: dict) -> Optional[bool]:
    """True = this call owns the delivery. False = already claimed.
    None = the store is unavailable."""
    try:
        res = await _sb("POST", TABLE, json=row, params={"on_conflict": "dedupe_key"},
                        prefer="resolution=ignore-duplicates,return=representation")
        return bool(res)
    except Exception as e:  # noqa: BLE001
        logger.warning("[founder_notify] store unavailable (%s)", type(e).__name__)
        return None


async def _reclaim_failed(key: str, attempts: int) -> bool:
    """Take over a failed delivery for one more attempt. The status filter makes
    the update a compare-and-set, so two sweeps cannot both retry it."""
    try:
        res = await _sb("PATCH", TABLE,
                        json={"status": "claimed", "attempts": attempts + 1},
                        params={"dedupe_key": f"eq.{key}", "status": "eq.failed",
                                "attempts": f"eq.{attempts}"},
                        prefer="return=representation")
        return bool(res)
    except Exception:  # noqa: BLE001
        return False


async def _finish(key: str, ok: bool, error: str) -> None:
    try:
        await _sb("PATCH", TABLE,
                  json={"status": "sent" if ok else "failed", "error": error[:300] or None,
                        "updated_at": datetime.now(timezone.utc).isoformat()},
                  params={"dedupe_key": f"eq.{key}"}, prefer="return=minimal")
    except Exception as e:  # noqa: BLE001
        logger.warning("[founder_notify] could not record result (%s)", type(e).__name__)


async def _deliver(event: str, user_id: str, channel: str, recipient: str,
                   subject: str, text: str, *, bucket: str = "",
                   known: Optional[dict] = None, muted: bool = False) -> dict:
    key = dedupe_key(event, user_id, channel, recipient, bucket)
    result = {"channel": channel, "recipient": _mask(recipient), "event": event}
    prior = (known or {}).get(key)
    if prior is not None:
        if prior.get("status") != "failed" or int(prior.get("attempts") or 1) >= MAX_ATTEMPTS:
            return {**result, "status": "duplicate"}
        if not await _reclaim_failed(key, int(prior.get("attempts") or 1)):
            return {**result, "status": "duplicate"}
    else:
        claimed = await _claim({"dedupe_key": key, "event": event, "user_id": user_id or None,
                                "channel": channel, "recipient": _mask(recipient),
                                "status": "claimed", "attempts": 1})
        if claimed is False:
            return {**result, "status": "duplicate"}
        if claimed is None:
            if key in _local_seen:
                return {**result, "status": "duplicate"}
            _local_seen.add(key)
    if muted:
        # T38: the founder muted this channel. The event is claimed (so it is
        # not sent later in a burst) and recorded as muted, not sent.
        try:
            await _sb("PATCH", TABLE, json={"status": "muted"}, params={"dedupe_key": f"eq.{key}"},
                      prefer="return=minimal")
        except Exception:  # noqa: BLE001
            pass
        return {**result, "status": "muted"}
    try:
        ok, error = await _SENDERS[channel](recipient, subject, text)
    except Exception as e:  # noqa: BLE001
        # Only the exception type: httpx messages can contain the request URL.
        ok, error = False, f"{channel} {type(e).__name__}"
    await _finish(key, ok, error)
    if not ok:
        logger.error("[founder_notify] %s via %s failed: %s", event, channel, error)
    return {**result, "status": "sent" if ok else "failed", **({"error": error} if error else {})}


async def notify(event: str, user_id: str, subject: str, text: str, *, bucket: str = "",
                 known: Optional[dict] = None, channels: Optional[set] = None,
                 critical: bool = False) -> list[dict]:
    """Send one event on every configured channel (or only `channels`). Never raises.

    T38: while the founder has muted Telegram (/mute), non-critical events are
    not sent there. `critical=True` (critical errors) is never muted."""
    results: list[dict] = []
    configured = {c: r for c, r in configured_channels().items() if channels is None or c in channels}
    telegram_muted = False
    if "telegram" in configured and not critical:
        try:
            from app.services import telegram_bot
            telegram_muted = await telegram_bot.muted_now()
        except Exception:  # noqa: BLE001
            telegram_muted = False
    for channel, recipients in configured.items():
        for recipient in recipients:
            try:
                results.append(await _deliver(event, user_id, channel, recipient, subject, text,
                                              bucket=bucket, known=known,
                                              muted=(channel == "telegram" and telegram_muted)))
            except Exception as e:  # noqa: BLE001
                logger.error("[founder_notify] %s/%s crashed: %s", event, channel, type(e).__name__)
                results.append({"channel": channel, "recipient": _mask(recipient),
                                "event": event, "status": "failed", "error": type(e).__name__})
    return results


# ── messages ─────────────────────────────────────────────────────────────────
def _parse_ts(value: Any) -> Optional[datetime]:
    if not value:
        return None
    try:
        ts = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return ts if ts.tzinfo else ts.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _line(label: str, value: Any) -> str:
    return f"{label}: {value if value not in (None, '', [], ()) else 'not available'}"


def build_message(event: str, profile: dict, details: Optional[dict] = None) -> tuple[str, str]:
    email = profile.get("email") or "not available"
    details = details or {}
    lines = [_line("Customer", email), _line("Plan", profile.get("plan_tier"))]
    if event == EVENT_CREATED:
        subject = f"{PRODUCT_NAME}: new sign-up — {email}"
        lines.append(_line("Signed up", profile.get("created_at")))
    elif event == EVENT_CONFIRMED:
        subject = f"{PRODUCT_NAME}: email confirmed — {email}"
        lines.append(_line("Confirmed", profile.get("email_confirmed_at")))
    elif event == EVENT_ONBOARDED:
        subject = f"{PRODUCT_NAME}: ACTION NEEDED — {email} finished onboarding"
        lines += [_line("Name", details.get("name")), _line("Brand", details.get("brand")),
                  _line("Website", details.get("website")),
                  _line("Connected", ", ".join(details.get("connected") or [])),
                  "This account is waiting for you to build and approve its workspace."]
    elif event == EVENT_REPLY:
        subject = f"{PRODUCT_NAME}: {email} answered your question"
        lines += [_line("Question", details.get("question")), _line("Answer", details.get("answer"))]
    elif event == EVENT_REMINDER:
        subject = f"{PRODUCT_NAME}: REMINDER — {email} waiting {details.get('hours', '?')}h for approval"
        lines.append(_line("Waiting since", profile.get("review_requested_at")))
    else:
        subject = f"{PRODUCT_NAME}: test notification"
        lines = ["This is a test of the founder notification channels."]
    lines.append(f"Admin: {_admin_url(str(profile.get('user_id') or ''))}")
    return subject, "\n".join(lines)


_USER_ID = re.compile(r"^[0-9A-Fa-f-]{8,64}$")


async def _auth_get(path: str) -> Any:
    """GET on the Supabase Auth admin API with the service key (test seam)."""
    from app.services import supabase_rest as sr
    url = getattr(sr, "SUPABASE_URL", "") or ""
    key = getattr(sr, "_SERVICE_KEY", "") or ""
    if not url or not key:
        raise RuntimeError("Supabase auth admin API not configured")
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(f"{url}/auth/v1/{path}",
                                headers={"apikey": key, "Authorization": f"Bearer {key}"})
        resp.raise_for_status()
        return resp.json()


async def _customer_name(user_id: str) -> Optional[str]:
    """The name the customer gave at sign-up (Google and LinkedIn provide one;
    the email form does not). None when it is not known."""
    if not _USER_ID.match(user_id or ""):
        return None
    try:
        user = await _auth_get(f"admin/users/{user_id}")
    except Exception as e:  # noqa: BLE001
        logger.info("[founder_notify] customer name unavailable (%s)", type(e).__name__)
        return None
    meta = (user or {}).get("user_metadata") or {}
    name = meta.get("full_name") or meta.get("name")
    name = str(name or "").strip()
    return name or None


async def _onboarding_details(user_id: str) -> dict:
    """Best effort. Anything that cannot be read is reported as not available."""
    details: dict[str, Any] = {}
    name = await _customer_name(user_id)
    if name:
        details["name"] = name
    try:
        rows = await _sb("GET", "brands", params={"user_id": f"eq.{user_id}", "select": "*",
                                                  "order": "created_at.asc", "limit": "1"})
        if rows:
            details["brand"] = rows[0].get("name")
            details["website"] = rows[0].get("website") or rows[0].get("website_url")
    except Exception:  # noqa: BLE001
        pass
    try:
        from app.services import access
        connected = await access.connected_providers(user_id)
        if connected is not None:
            details["connected"] = sorted(connected)
    except Exception:  # noqa: BLE001
        pass
    return details


def events_for(profile: dict) -> list[str]:
    events = [EVENT_CREATED]
    if profile.get("email_confirmed_at"):
        events.append(EVENT_CONFIRMED)
    if profile.get("account_status") == "pending_review":
        events.append(EVENT_ONBOARDED)
    return events


async def process_profile(profile: dict, *, known: Optional[dict] = None) -> list[dict]:
    """Send whatever this profile row calls for. Safe to call any number of times."""
    user_id = str(profile.get("user_id") or "")
    if not user_id:
        return []
    try:
        from app.services import access
        if access.is_admin_email(profile.get("email")):
            return []          # the founder's own accounts are not news
    except Exception:  # noqa: BLE001
        pass
    results: list[dict] = []
    for event in events_for(profile):
        details = await _onboarding_details(user_id) if event == EVENT_ONBOARDED else None
        subject, text = build_message(event, profile, details)
        results += await notify(event, user_id, subject, text, known=known)
    return results


# ── scheduled safety net ─────────────────────────────────────────────────────
async def _known_for(user_ids: list[str]) -> dict:
    if not user_ids:
        return {}
    try:
        rows = await _sb("GET", TABLE, params={
            "user_id": f"in.({','.join(user_ids)})", "select": "dedupe_key,status,attempts",
            "limit": "5000"})
        return {r["dedupe_key"]: r for r in rows or []}
    except Exception:  # noqa: BLE001
        return {}


async def sweep(now: Optional[datetime] = None) -> dict:
    """Catch every event the webhook missed, retry failures, send reminders."""
    now = now or datetime.now(timezone.utc)
    if not configured_channels():
        return {"profiles": 0, "sent": 0, "note": "no channel configured"}
    since = (now - timedelta(hours=SWEEP_WINDOW_HOURS)).isoformat()
    try:
        recent = await _sb("GET", "user_profiles", params={
            "created_at": f"gte.{since}", "select": "*", "limit": "500"}) or []
    except Exception as e:  # noqa: BLE001
        logger.warning("[founder_notify] sweep could not read profiles (%s)", type(e).__name__)
        return {"profiles": 0, "sent": 0, "note": "profiles unavailable"}
    try:
        pending = await _sb("GET", "user_profiles", params={
            "account_status": "eq.pending_review", "select": "*", "limit": "500"}) or []
    except Exception:  # noqa: BLE001
        pending = []           # column absent until the migration is applied

    profiles = {str(p.get("user_id")): p for p in [*recent, *pending] if p.get("user_id")}
    known = await _known_for(list(profiles))
    results: list[dict] = []
    for profile in profiles.values():
        results += await process_profile(profile, known=known)

    for profile in pending:
        waited_since = _parse_ts(profile.get("review_requested_at"))
        if not waited_since:
            continue
        hours = (now - waited_since).total_seconds() / 3600
        if hours < REMINDER_AFTER_HOURS:
            continue
        try:
            from app.services import access
            if access.is_admin_email(profile.get("email")):
                continue
        except Exception:  # noqa: BLE001
            pass
        subject, text = build_message(EVENT_REMINDER, profile, {"hours": int(hours)})
        results += await notify(EVENT_REMINDER, str(profile["user_id"]), subject, text,
                                bucket=str(int(hours // REMINDER_AFTER_HOURS)), known=known)
    return {"profiles": len(profiles),
            "sent": sum(1 for r in results if r["status"] == "sent"),
            "failed": sum(1 for r in results if r["status"] == "failed")}


# ── operator tools ───────────────────────────────────────────────────────────
async def send_test() -> list[dict]:
    """Deliberately not de-duplicated: the operator pressed a button."""
    subject, text = build_message(EVENT_TEST, {})
    results: list[dict] = []
    for channel, recipients in configured_channels().items():
        for recipient in recipients:
            try:
                ok, error = await _SENDERS[channel](recipient, subject, text)
            except Exception as e:  # noqa: BLE001
                ok, error = False, f"{channel} {type(e).__name__}"
            results.append({"channel": channel, "recipient": _mask(recipient),
                            "status": "sent" if ok else "failed",
                            **({"error": error} if error else {})})
    return results


async def telegram_chat_candidates() -> Optional[list[dict]]:
    """People who pressed Start on the bot, so the operator can pick the chat id.
    None when no bot token is set. Only private chats are listed."""
    token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    if not token:
        return None
    try:
        status, body = await _get(f"https://api.telegram.org/bot{token}/getUpdates")
    except Exception as e:  # noqa: BLE001
        logger.warning("[founder_notify] getUpdates failed (%s)", type(e).__name__)
        return []
    if status >= 300 or not isinstance(body, dict):
        return []
    seen: dict[str, dict] = {}
    for update in body.get("result") or []:
        chat = ((update.get("message") or {}).get("chat")) or {}
        if chat.get("type") == "private" and chat.get("id") is not None:
            seen[str(chat["id"])] = {"chat_id": str(chat["id"]),
                                     "username": chat.get("username"),
                                     "first_name": chat.get("first_name")}
    return list(seen.values())
