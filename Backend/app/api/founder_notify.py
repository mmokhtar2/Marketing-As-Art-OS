"""
Founder notification routes.

  POST /internal/founder-notify              Supabase database webhook on user_profiles
  POST /api/account/onboarding-complete      the customer finished onboarding
  POST /api/admin/notify-test                send a test on every configured channel
  POST /api/admin/accounts/{user_id}/approve open a waiting account

The webhook route is authenticated by a shared secret, not a user session:
Supabase calls it, a browser never does.
"""
from __future__ import annotations

import hmac
import logging
import os
from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request

from app.api.ops import require_admin
from app.core.auth import get_current_user
from app.services import access, founder_notify

logger = logging.getLogger("maa.founder_notify.api")
router = APIRouter()

SECRET_HEADER = "x-maa-webhook-secret"


async def _sb(method: str, path: str, **kw):
    from app.services.supabase_rest import sb_rest  # late import: test seam
    return await sb_rest(method, path, **kw)


def _check_secret(request: Request) -> None:
    expected = (os.getenv("MAA_INTERNAL_WEBHOOK_SECRET") or "").strip()
    if not expected:
        # Closed by default: without a secret nobody may trigger messages.
        raise HTTPException(status_code=503, detail="Webhook is not configured")
    given = (request.headers.get(SECRET_HEADER) or "").strip()
    if not hmac.compare_digest(given.encode(), expected.encode()):
        raise HTTPException(status_code=401, detail="Unauthorized")


@router.post("/internal/founder-notify", include_in_schema=False)
async def founder_notify_webhook(request: Request, background: BackgroundTasks):
    _check_secret(request)
    try:
        body = await request.json()
    except Exception:  # noqa: BLE001
        raise HTTPException(status_code=400, detail="Invalid JSON")
    if not isinstance(body, dict) or body.get("table") != "user_profiles":
        return {"ok": True, "ignored": True}
    record = body.get("record")
    if not isinstance(record, dict) or not record.get("user_id"):
        return {"ok": True, "ignored": True}
    # Answer at once (the database's HTTP client has a short timeout) and send
    # afterwards. process_profile is idempotent, so a replay sends nothing.
    background.add_task(founder_notify.process_profile, record)
    return {"ok": True}


@router.post("/api/account/onboarding-complete")
async def onboarding_complete(background: BackgroundTasks, user: dict = Depends(get_current_user)):
    """Move the caller from `onboarding` to `pending_review` and tell the founder.

    The status filter makes the update a compare-and-set: a second call, or a
    call from an account that is already active, changes nothing.
    """
    user_id = str(user.get("id") or user.get("user_id") or user.get("sub") or "")
    if not user_id:
        raise HTTPException(status_code=401, detail="Unauthorized")
    if access.is_admin_email(user.get("email")):
        return {"account_status": "active", "changed": False}
    try:
        rows = await _sb("PATCH", "user_profiles",
                         json={"account_status": "pending_review",
                               "review_requested_at": datetime.now(timezone.utc).isoformat()},
                         params={"user_id": f"eq.{user_id}", "account_status": "eq.onboarding"},
                         prefer="return=representation")
    except Exception as e:  # noqa: BLE001
        # Never block the customer's onboarding on our own bookkeeping.
        logger.error("[onboarding-complete] could not update status (%s)", type(e).__name__)
        return {"account_status": None, "changed": False}
    if rows:
        access.invalidate_profile(user_id)
        background.add_task(founder_notify.process_profile, rows[0])
        return {"account_status": "pending_review", "changed": True}
    try:
        current = await _sb("GET", "user_profiles",
                            params={"user_id": f"eq.{user_id}", "select": "account_status"})
    except Exception:  # noqa: BLE001
        current = []
    return {"account_status": (current[0].get("account_status") if current else None),
            "changed": False}


@router.post("/api/admin/notify-test")
async def notify_test(_: dict = Depends(require_admin)):
    channels = founder_notify.configured_channels()
    out: dict = {
        "configured": {name: len(recipients) for name, recipients in channels.items()},
        "results": await founder_notify.send_test(),
    }
    if "telegram" not in channels:
        # Token set but no chat id yet: show who pressed Start so it can be set.
        out["telegram_chat_candidates"] = await founder_notify.telegram_chat_candidates()
    return out


@router.post("/api/admin/accounts/{user_id}/approve")
async def approve_account(user_id: str, admin: dict = Depends(require_admin)):
    now = datetime.now(timezone.utc).isoformat()
    try:
        rows = await _sb("PATCH", "user_profiles",
                         json={"account_status": "active", "approved_at": now,
                               "approved_by": (admin.get("email") or "").lower()},
                         params={"user_id": f"eq.{user_id}", "account_status": "eq.pending_review"},
                         prefer="return=representation")
    except Exception as e:  # noqa: BLE001
        logger.error("[approve] update failed (%s)", type(e).__name__)
        raise HTTPException(status_code=502, detail="Could not update the account")
    if not rows:
        raise HTTPException(status_code=409, detail="Account is not waiting for approval")
    access.invalidate_profile(user_id)
    return {"user_id": user_id, "account_status": "active", "approved_at": now}
