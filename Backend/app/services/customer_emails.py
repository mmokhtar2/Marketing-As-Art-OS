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

import html
import logging
import os
import string
from typing import Any, Optional

import httpx

logger = logging.getLogger("maa.customer_emails")

SIGN_OFF = "The Marketing As Art team"


def app_url() -> str:
    return (os.getenv("FRONTEND_URL") or "https://www.marketingasart.art").rstrip("/")


def _from_address() -> str:
    return (os.getenv("MAA_CUSTOMER_EMAIL_FROM")
            or "Marketing As Art <onboarding@marketingasart.art>").strip()


def _reply_to() -> str:
    return (os.getenv("MAA_CUSTOMER_EMAIL_REPLY_TO") or "contact@marketingasart.art").strip()


# ── templates ───────────────────────────────────────────────────────────────
# `text` is the plain-text body. `html_paragraphs` is the same content as a
# list of paragraphs; values are HTML-escaped before they are inserted.
TEMPLATES: dict[str, dict[str, Any]] = {
    "workspace_ready": {
        "subject": "Your MAA OS workspace is ready",
        "paragraphs": [
            "Hello {greeting_name},",
            "We have reviewed your account and built your workspace. It is open now.",
            "Sign in to start: {login_url}",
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
}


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
