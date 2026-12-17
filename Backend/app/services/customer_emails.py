"""
Emails to customers.

One sender for every customer email: Resend over HTTPS, the provider and key
(`RESEND_API_KEY`) the product already uses. Each email has an HTML and a
plain-text version, rendered from the templates below.

Rules (task file T03/T04):
  * no credential is ever put in an email;
  * no per-customer URL is built: links go to the product's normal pages;
  * a value a template needs and does not get is an error, never a blank
    (`render` raises), so an email cannot go out with a hole in it.
"""
from __future__ import annotations
from app.core.brand import PRODUCT_NAME

import html
import logging
import os
import string
from typing import Any, Optional

import httpx

logger = logging.getLogger("maa.customer_emails")

SIGN_OFF = f"The {PRODUCT_NAME} team"


def app_url() -> str:
    return (os.getenv("FRONTEND_URL") or "https://www.biaaai.com").rstrip("/")


def _from_address() -> str:
    return (os.getenv("MAA_CUSTOMER_EMAIL_FROM")
            or f"{PRODUCT_NAME} <onboarding@biaaai.com>").strip()


def _reply_to() -> str:
    return (os.getenv("MAA_CUSTOMER_EMAIL_REPLY_TO") or "contact@biaaai.com").strip()


# ── templates ───────────────────────────────────────────────────────────────
# `text` is the plain-text body. `html_paragraphs` is the same content as a
# list of paragraphs; values are HTML-escaped before they are inserted.
TEMPLATES: dict[str, dict[str, Any]] = {
    "workspace_ready": {
        "subject": f"Your {PRODUCT_NAME} workspace is ready",
        "paragraphs": [
            "Hello {greeting_name},",
            "We have reviewed your account and built your workspace. It is open now.",
            "Sign in: {login_url}",
            "Your workspace: {workspace_url}",
            "If anything looks wrong, reply to this email and we will help.",
        ],
    },
    "information_needed": {
        "subject": "One question before we finish your workspace",
        "paragraphs": [
            "Hello {greeting_name},",
            "We are building your workspace and need one more piece of information:",
            "“{question}”",
            "Please answer it on your waiting page: {waiting_url}",
            "We will finish your workspace as soon as we have your answer.",
        ],
    },
    # T04 lifecycle emails.
    "trial_ending": {
        "subject": f"Your {PRODUCT_NAME} trial ends on {{trial_end_date}}",
        "paragraphs": [
            "Hello {greeting_name},",
            "Your {plan_label} trial ends on {trial_end_date}. Your plan continues after that "
            "and is billed by our payment provider, as agreed at checkout.",
            "To change or cancel your plan before then, open your billing settings: {billing_url}",
        ],
    },
    "payment_failed": {
        "subject": f"Your {PRODUCT_NAME} payment did not go through",
        "paragraphs": [
            "Hello {greeting_name},",
            "We could not take the payment for your {plan_label} plan.",
            "Please update your payment method from your billing settings: {billing_url}",
            "If the payment keeps failing, your account moves to early access when the paid "
            "period ends. Reply to this email if you need help.",
        ],
    },
    "cancellation_confirmed": {
        "subject": f"Your {PRODUCT_NAME} plan is cancelled",
        "paragraphs": [
            "Hello {greeting_name},",
            "Your {plan_label} plan is cancelled. You keep full access until {access_until}.",
            "If you change your mind, you can choose a plan again at any time: {pricing_url}",
        ],
    },
}

# Events that may fire more than once (a scheduled check, a provider retry)
# and must reach the customer at most once.
ONCE_TABLE = "customer_emails"
_local_sent: set[str] = set()


class MissingValue(KeyError):
    """A template placeholder had no value."""


class _Strict(dict):
    def __missing__(self, key):
        raise MissingValue(key)


def placeholders(kind: str) -> set[str]:
    """Every placeholder a template uses (for tests and callers)."""
    spec = TEMPLATES[kind]
    names: set[str] = set()
    for part in [spec["subject"], *spec["paragraphs"]]:
        names.update(n for _, n, _, _ in string.Formatter().parse(part) if n)
    return names


def _defaults(data: dict) -> dict:
    out = {"login_url": f"{app_url()}/login",
           "workspace_url": f"{app_url()}/dashboard",
           "waiting_url": f"{app_url()}/pending-review",
           "billing_url": f"{app_url()}/settings",
           "pricing_url": f"{app_url()}/upgrade",
           **data}
    name = str(out.get("name") or "").strip()
    out.setdefault("greeting_name", name or "there")
    return out


def render(kind: str, data: Optional[dict] = None) -> tuple[str, str, str]:
    """(subject, plain text, html). Raises MissingValue when a placeholder has
    no value and KeyError for an unknown template."""
    spec = TEMPLATES[kind]
    values = _Strict(_defaults(dict(data or {})))
    subject = spec["subject"].format_map(values)
    paragraphs = [p.format_map(values) for p in spec["paragraphs"]]
    text = "\n\n".join([*paragraphs, f"— {SIGN_OFF}"]) + "\n"
    escaped = _Strict({k: html.escape(str(v)) for k, v in values.items()})
    body = "".join(
        f'<p style="margin:0 0 14px">{p.format_map(escaped)}</p>' for p in spec["paragraphs"])
    page = (
        '<!doctype html><html><body style="margin:0;padding:24px;background:#f6f5f2;'
        'font-family:Arial,Helvetica,sans-serif;color:#1c1b19;font-size:15px;line-height:1.55">'
        '<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:8px;padding:28px">'
        f'{body}<p style="margin:18px 0 0;color:#6b675f">— {html.escape(SIGN_OFF)}</p>'
        '</div></body></html>'
    )
    return subject, text, page


# ── transport (one seam for tests) ───────────────────────────────────────────
async def _post(url: str, *, json: dict, headers: dict, timeout: float = 15.0) -> tuple[int, str]:
    async with httpx.AsyncClient(timeout=timeout) as client:
        resp = await client.post(url, json=json, headers=headers)
        return resp.status_code, (resp.text or "")[:200]


async def send(kind: str, to: str, data: Optional[dict] = None) -> dict:
    """Render and send one email. Never raises for a delivery problem: the
    result says what happened ("sent", "failed", "not_configured", "no_recipient")."""
    subject, text, page = render(kind, data)
    if not (to or "").strip() or "@" not in to:
        return {"kind": kind, "status": "no_recipient"}
    key = (os.getenv("RESEND_API_KEY") or "").strip()
    if not key:
        logger.warning("[customer_emails] %s not sent: RESEND_API_KEY is not set", kind)
        return {"kind": kind, "status": "not_configured"}
    try:
        status, body = await _post(
            "https://api.resend.com/emails",
            json={"from": _from_address(), "to": [to.strip()], "reply_to": _reply_to(),
                  "subject": subject, "text": text, "html": page},
            headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"})
    except Exception as e:  # noqa: BLE001
        logger.error("[customer_emails] %s failed: %s", kind, type(e).__name__)
        return {"kind": kind, "status": "failed", "error": type(e).__name__}
    if status >= 300:
        logger.error("[customer_emails] %s failed: resend %s", kind, status)
        return {"kind": kind, "status": "failed", "error": f"resend {status}: {body}"}
    return {"kind": kind, "status": "sent"}


# ── at most once per event (T04) ─────────────────────────────────────────────
async def _sb(method: str, path: str, **kw):
    from app.services.supabase_rest import sb_rest  # late import: test seam
    return await sb_rest(method, path, **kw)


async def send_once(kind: str, to: str, data: Optional[dict], *, dedupe_key: str,
                    user_id: Optional[str] = None) -> dict:
    """Send `kind` unless an email with this dedupe key was already claimed.

    The claim is an insert on a UNIQUE key, so two workers racing on the same
    event cannot both send. When the table cannot be reached the email is
    still sent, de-duplicated within this process: a payment-failed notice
    that never arrives is worse than a rare second copy.
    """
    try:
        claimed = await _sb("POST", ONCE_TABLE,
                            json={"dedupe_key": dedupe_key, "kind": kind, "user_id": user_id,
                                  "status": "claimed"},
                            params={"on_conflict": "dedupe_key"},
                            prefer="resolution=ignore-duplicates,return=representation")
        store_ok = True
    except Exception as e:  # noqa: BLE001
        logger.warning("[customer_emails] dedupe store unavailable (%s)", type(e).__name__)
        claimed, store_ok = None, False
    if store_ok and not claimed:
        return {"kind": kind, "status": "duplicate"}
    if not store_ok:
        if dedupe_key in _local_sent:
            return {"kind": kind, "status": "duplicate"}
        _local_sent.add(dedupe_key)
    result = await send(kind, to, data)
    if store_ok:
        try:
            await _sb("PATCH", ONCE_TABLE, params={"dedupe_key": f"eq.{dedupe_key}"},
                      json={"status": result["status"], "error": (result.get("error") or None)},
                      prefer="return=minimal")
        except Exception as e:  # noqa: BLE001
            logger.warning("[customer_emails] could not record result (%s)", type(e).__name__)
    return result


async def _recipient(user_id: str) -> tuple[str, Optional[str]]:
    rows = await _sb("GET", "user_profiles", params={
        "user_id": f"eq.{user_id}", "select": "email,plan_tier", "limit": "1"})
    row = rows[0] if rows else {}
    return (row.get("email") or ""), row.get("plan_tier")


def _plan_label(plan_or_tier: Optional[str]) -> str:
    from app.services import plans
    plan = plans.plan_for_db_tier(plan_or_tier) if plan_or_tier else ""
    return plans.PLAN_LABELS.get(plan, "") or "paid"


def _day(value: Any) -> str:
    """'6 October 2026' from an ISO timestamp; the raw value if it is not one."""
    from datetime import datetime
    try:
        ts = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return f"{ts.day} {ts.strftime('%B %Y')}"
    except (TypeError, ValueError):
        return str(value)


async def payment_failed(user_id: str, event_key: str, plan_tier: Optional[str] = None) -> dict:
    to, tier = await _recipient(user_id)
    return await send_once("payment_failed", to, {"plan_label": _plan_label(plan_tier or tier)},
                           dedupe_key=f"payment_failed:{event_key}", user_id=user_id)


async def cancellation_confirmed(user_id: str, subscription_key: str, access_until: Any,
                                 plan_tier: Optional[str] = None) -> dict:
    to, tier = await _recipient(user_id)
    return await send_once("cancellation_confirmed", to,
                           {"plan_label": _plan_label(plan_tier or tier), "access_until": _day(access_until)},
                           dedupe_key=f"cancellation:{subscription_key}", user_id=user_id)


TRIAL_WARNING_DAYS = 2


async def trial_ending_sweep(now: Any = None) -> dict:
    """Email every trialing subscription whose trial ends within two days,
    once per subscription and trial end date. Run on a schedule."""
    from datetime import datetime, timedelta, timezone
    now = now or datetime.now(timezone.utc)
    try:
        subs = await _sb("GET", "subscriptions", params={
            "status": "eq.trialing", "select": "user_id,dodo_sub_id,plan_tier,current_period_end",
            "current_period_end": f"lte.{(now + timedelta(days=TRIAL_WARNING_DAYS)).isoformat()}",
            "limit": "500"}) or []
    except Exception as e:  # noqa: BLE001
        logger.warning("[customer_emails] trial sweep could not read subscriptions (%s)", type(e).__name__)
        return {"checked": 0, "sent": 0, "note": "subscriptions unavailable"}
    sent = 0
    for sub in subs:
        end = sub.get("current_period_end")
        try:
            end_ts = datetime.fromisoformat(str(end).replace("Z", "+00:00"))
        except (TypeError, ValueError):
            continue
        if end_ts.tzinfo is None:
            end_ts = end_ts.replace(tzinfo=timezone.utc)
        if not (now < end_ts <= now + timedelta(days=TRIAL_WARNING_DAYS)):
            continue
        uid = str(sub.get("user_id") or "")
        if not uid:
            continue
        to, _ = await _recipient(uid)
        key = f"trial_ending:{sub.get('dodo_sub_id') or uid}:{end_ts.date().isoformat()}"
        r = await send_once("trial_ending", to,
                            {"plan_label": _plan_label(sub.get("plan_tier")), "trial_end_date": _day(end)},
                            dedupe_key=key, user_id=uid)
        sent += r["status"] == "sent"
    return {"checked": len(subs), "sent": sent}
