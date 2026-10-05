"""
Review-mode routes (T03).

  GET  /api/account/review                                the caller's review state and questions
  POST /api/account/review/questions/{question_id}/reply  the caller answers a founder question
  GET  /api/admin/review-queue                            accounts waiting for approval
  POST /api/admin/accounts/{user_id}/ask                  ask a waiting customer for information

Approval itself is POST /api/admin/accounts/{user_id}/approve (app/api/founder_notify.py),
which calls review.approve. Admin routes answer 404 to anyone else (app/api/ops.py).
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.api.ops import require_admin
from app.core.auth import get_current_user
from app.services import access, review

router = APIRouter()


def _uid(user: dict) -> str:
    uid = str(user.get("id") or "")
    if not uid:
        raise HTTPException(status_code=401, detail="Unauthorized")
    return uid


@router.get("/api/account/review")
async def my_review(user: dict = Depends(get_current_user)):
    uid = _uid(user)
    if access.is_admin_email(user.get("email")):
        return {"account_status": "active", "is_admin": True, "questions": []}
    try:
        profile = await access.ensure_profile(uid, user.get("email") or "")
    except Exception:  # noqa: BLE001
        raise HTTPException(status_code=503, detail={"error": "profile_unavailable",
                                                     "message": "Your account could not be read. Please retry."})
    return {
        "account_status": access.account_status(profile),
        "is_admin": False,
        "review_requested_at": profile.get("review_requested_at"),
        "approved_at": profile.get("approved_at"),
        "questions": await review.questions_for(uid),
    }


class Reply(BaseModel):
    answer: str


@router.post("/api/account/review/questions/{question_id}/reply")
async def reply_to_question(question_id: str, body: Reply, user: dict = Depends(get_current_user)):
    try:
        return await review.reply(_uid(user), question_id, body.answer, user.get("email") or "")
    except review.ReviewError as e:
        raise HTTPException(status_code=e.status, detail=e.detail())


@router.get("/api/admin/review-queue")
async def review_queue(_: dict = Depends(require_admin)):
    rows = await review.queue()
    return {"available": rows is not None, "accounts": rows or []}


class Ask(BaseModel):
    question: str


@router.post("/api/admin/accounts/{user_id}/ask")
async def ask_customer(user_id: str, body: Ask, admin: dict = Depends(require_admin)):
    try:
        return await review.ask(user_id, body.question, admin.get("email") or "")
    except review.ReviewError as e:
        raise HTTPException(status_code=e.status, detail=e.detail())
