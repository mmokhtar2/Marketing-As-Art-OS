"""
POST /webhooks/telegram — the Telegram Bot API webhook (T38).

Telegram sends the secret registered with setWebhook in the header
X-Telegram-Bot-Api-Secret-Token. It is compared in constant time with
TELEGRAM_WEBHOOK_SECRET; with no secret configured the route is closed (503).
The route answers at once and does the work in a background task, so Telegram
gets its reply well within 2 seconds.

The path is under /webhooks/, which the access middleware already exempts
from the per-IP limit.
"""
from __future__ import annotations

import hmac
import logging

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request

from app.services import telegram_bot

logger = logging.getLogger("maa.telegram.api")
router = APIRouter()

SECRET_HEADER = "x-telegram-bot-api-secret-token"


@router.post("/webhooks/telegram", include_in_schema=False)
async def telegram_webhook(request: Request, background: BackgroundTasks):
    expected = telegram_bot.webhook_secret()
    if not expected:
        raise HTTPException(status_code=503, detail="Telegram webhook is not configured")
    given = (request.headers.get(SECRET_HEADER) or "").strip()
    if not hmac.compare_digest(given.encode(), expected.encode()):
        raise HTTPException(status_code=401, detail="Unauthorized")
    try:
        update = await request.json()
    except Exception:  # noqa: BLE001
        return {"ok": True}
    if isinstance(update, dict):
        background.add_task(telegram_bot.process_update, update)
    return {"ok": True}
