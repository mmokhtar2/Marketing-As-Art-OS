"""
MAA OS — error log + operator alerts (no third-party error tracker).

Two sinks, both best-effort and both incapable of breaking a request:
  * `app_errors` table  — every recorded error, queryable from /admin
  * ALERT_WEBHOOK_URL   — Slack- or Discord-compatible incoming webhook for
                          anything at severity "critical" (payments, auth,
                          metering). Unset = table only.

Alerts are de-duplicated per (kind, key) for ALERT_DEDUPE_SECS so a failing
dependency produces one message, not one per request.
"""
from __future__ import annotations

import logging
import os
import time
import traceback
import uuid
from typing import Any, Optional

import httpx

logger = logging.getLogger("maa.alerts")

ALERT_DEDUPE_SECS = 300.0
_last_sent: dict[str, float] = {}


def _webhook_url() -> str:
    return (os.getenv("ALERT_WEBHOOK_URL") or "").strip()


def _payload(text: str, url: str) -> dict:
    # Discord expects {"content"}, Slack expects {"text"}.
    return {"content": text[:1900]} if "discord" in url else {"text": text[:2900]}


async def record_error(kind: str, message: str, *, severity: str = "error",
                       user_id: Optional[str] = None, path: Optional[str] = None,
                       context: Optional[dict] = None, exc: Optional[BaseException] = None,
                       dedupe_key: Optional[str] = None) -> str:
    """Persist one error and, when critical, alert. Returns a correlation id
    that is safe to show the user. Never raises."""
    correlation_id = uuid.uuid4().hex[:12]
    row: dict[str, Any] = {
        "correlation_id": correlation_id,
        "kind": kind[:80],
        "severity": severity,
        "message": (message or "")[:2000],
        "user_id": user_id,
        "path": (path or "")[:300] or None,
        "context": context or {},
        "stack": ("".join(traceback.format_exception(type(exc), exc, exc.__traceback__))[-6000:]
                  if exc else None),
        "environment": os.getenv("RENDER_SERVICE_NAME") or os.getenv("MAA_ENV") or "local",
    }
    try:
        from app.services.supabase_rest import sb_rest  # late import: test seam
        await sb_rest("POST", "app_errors", json=row, prefer="return=minimal")
    except Exception as e:  # noqa: BLE001
        logger.warning("[alerts] app_errors write skipped: %s", e)

    if severity == "critical":
        await send_alert(f"[{kind}] {message} (ref {correlation_id})",
                         dedupe_key=dedupe_key or kind)
        # T38: critical errors also reach the founder on Telegram, never muted.
        try:
            from app.services import telegram_bot
            await telegram_bot.notify_critical(kind, message or "", correlation_id, dedupe_key or kind)
        except Exception as e:  # noqa: BLE001
            logger.warning("[alerts] telegram alert skipped: %s", type(e).__name__)
    return correlation_id


async def send_alert(text: str, *, dedupe_key: Optional[str] = None) -> bool:
    url = _webhook_url()
    if not url:
        logger.error("[alerts] CRITICAL (no ALERT_WEBHOOK_URL configured): %s", text)
        return False
    key = dedupe_key or text[:80]
    now = time.monotonic()
    if now - _last_sent.get(key, -1e9) < ALERT_DEDUPE_SECS:
        return False
    _last_sent[key] = now
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(url, json=_payload(f"MAA OS alert: {text}", url))
            return resp.status_code < 300
    except Exception as e:  # noqa: BLE001
        logger.warning("[alerts] webhook delivery failed: %s", e)
        return False
