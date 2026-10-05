"""
Review-mode onboarding (T03): the founder approves each new account.

Account states (user_profiles.account_status, migration 018):
  onboarding      signed up, still going through onboarding
  pending_review  finished onboarding, waiting for the founder
  active          approved (or existed before review mode)

While an account is `onboarding` or `pending_review` the access middleware
lets it call only its own account, onboarding and connection routes
(access.review_refusal). This module holds the actions around that state,
shared by the admin routes and (T38) the Telegram bot:

  approve(user_id, by)        pending_review -> active, records who and when,
                              emails the customer once
  ask(user_id, question, by)  stores a question, emails the customer
  reply(user_id, qid, text)   the customer's answer, notifies the founder once
  queue()                     the waiting list for the admin screen
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, Optional

from app.services import access, customer_emails, founder_notify

logger = logging.getLogger("maa.review")

QUESTIONS = "review_questions"
MAX_QUESTION = 2000
MAX_ANSWER = 4000
ANSWER_FIELDS = ("brand_name", "industry", "target_market", "product_service", "tone",
                 "slogan", "website", "social_media_links")


class ReviewError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status, self.code, self.message = status, code, message

    def detail(self) -> dict:
        return {"error": self.code, "message": self.message}


async def _sb(method: str, path: str, **kw):
    from app.services.supabase_rest import sb_rest  # late import: test seam
    return await sb_rest(method, path, **kw)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


async def _profile(user_id: str) -> Optional[dict]:
    rows = await _sb("GET", "user_profiles", params={"user_id": f"eq.{user_id}", "select": "*"})
    return rows[0] if rows else None


# ── approve ─────────────────────────────────────────────────────────────────
async def approve(user_id: str, by: str) -> dict:
    """Open a waiting account. The status filter makes it a compare-and-set:
    a second approval changes nothing and sends nothing."""
    now = _now()
    try:
        rows = await _sb("PATCH", "user_profiles",
                         json={"account_status": "active", "approved_at": now,
                               "approved_by": (by or "").strip().lower() or None},
                         params={"user_id": f"eq.{user_id}", "account_status": "eq.pending_review"},
                         prefer="return=representation")
    except Exception as e:  # noqa: BLE001
        logger.error("[review] approve update failed (%s)", type(e).__name__)
        raise ReviewError(502, "update_failed", "Could not update the account.")
    if not rows:
        raise ReviewError(409, "not_waiting", "This account is not waiting for approval.")
    access.invalidate_profile(user_id)
    profile = rows[0]
    email = await customer_emails.send("workspace_ready", profile.get("email") or "",
                                       {"name": await founder_notify._customer_name(user_id)})
    logger.info("[review] %s approved by %s (email %s)", user_id, by, email["status"])
    return {"user_id": user_id, "account_status": "active", "approved_at": now,
            "approved_by": (by or "").strip().lower() or None, "email": email["status"]}


# ── questions ───────────────────────────────────────────────────────────────
async def ask(user_id: str, question: str, by: str) -> dict:
    question = (question or "").strip()
    if not question:
        raise ReviewError(400, "empty_question", "Write the question first.")
    if len(question) > MAX_QUESTION:
        raise ReviewError(400, "question_too_long", f"Keep the question under {MAX_QUESTION} characters.")
    try:
        profile = await _profile(user_id)
    except Exception as e:  # noqa: BLE001
        logger.error("[review] ask could not read profile (%s)", type(e).__name__)
        raise ReviewError(502, "profile_unavailable", "Could not read the account.")
    if not profile:
        raise ReviewError(404, "not_found", "No such account.")
    if access.account_status(profile) != "pending_review":
        raise ReviewError(409, "not_waiting", "This account is not waiting for approval.")
    try:
        rows = await _sb("POST", QUESTIONS,
                         json={"user_id": user_id, "question": question,
                               "asked_by": (by or "").strip().lower() or "founder"},
                         prefer="return=representation")
    except Exception as e:  # noqa: BLE001
        logger.error("[review] could not store question (%s)", type(e).__name__)
        raise ReviewError(502, "store_failed", "Could not store the question.")
    row = rows[0] if rows else {}
    email = await customer_emails.send("information_needed", profile.get("email") or "",
                                       {"name": await founder_notify._customer_name(user_id),
                                        "question": question})
    return {"question": _public_question(row), "email": email["status"]}


def _public_question(row: dict) -> dict:
    return {"id": str(row.get("id") or ""), "question": row.get("question"),
            "asked_at": row.get("asked_at"), "answer": row.get("answer"),
            "answered_at": row.get("answered_at")}


async def questions_for(user_id: str) -> Optional[list[dict]]:
    """The account's questions, oldest first. None when they cannot be read."""
    try:
        rows = await _sb("GET", QUESTIONS, params={
            "user_id": f"eq.{user_id}", "select": "id,question,asked_at,answer,answered_at",
            "order": "asked_at.asc", "limit": "50"})
    except Exception as e:  # noqa: BLE001
        logger.warning("[review] questions unavailable (%s)", type(e).__name__)
        return None
    return [_public_question(r) for r in rows or []]


async def reply(user_id: str, question_id: str, answer: str, email: str = "") -> dict:
    """Store the customer's answer once and tell the founder once."""
    answer = (answer or "").strip()
    if not answer:
        raise ReviewError(400, "empty_answer", "Write your answer first.")
    if len(answer) > MAX_ANSWER:
        raise ReviewError(400, "answer_too_long", f"Keep the answer under {MAX_ANSWER} characters.")
    try:
        rows = await _sb("PATCH", QUESTIONS,
                         json={"answer": answer, "answered_at": _now()},
                         params={"id": f"eq.{question_id}", "user_id": f"eq.{user_id}",
                                 "answer": "is.null"},
                         prefer="return=representation")
    except Exception as e:  # noqa: BLE001
        logger.error("[review] could not store answer (%s)", type(e).__name__)
        raise ReviewError(502, "store_failed", "Could not save your answer. Please try again.")
    if not rows:
        raise ReviewError(409, "already_answered", "This question is already answered.")
    row = rows[0]
    subject, text = founder_notify.build_message(
        founder_notify.EVENT_REPLY, {"user_id": user_id, "email": email},
        {"question": row.get("question"), "answer": answer})
    sent = await founder_notify.notify(founder_notify.EVENT_REPLY, user_id, subject, text,
                                       bucket=str(question_id))
    return {"question": _public_question(row),
            "founder_notified": any(r.get("status") == "sent" for r in sent)}


# ── the waiting list ────────────────────────────────────────────────────────
def _hours_since(value: Any, now: datetime) -> Optional[float]:
    ts = access._parse_ts(value)
    return round((now - ts).total_seconds() / 3600, 1) if ts else None


async def queue(now: Optional[datetime] = None) -> Optional[list[dict]]:
    """Accounts waiting for approval, longest wait first. None when the
    profiles cannot be read. Missing details are null, never invented."""
    now = now or datetime.now(timezone.utc)
    try:
        rows = await _sb("GET", "user_profiles", params={
            "account_status": "eq.pending_review", "select": "*",
            "order": "review_requested_at.asc", "limit": "200"}) or []
    except Exception as e:  # noqa: BLE001
        logger.warning("[review] queue unavailable (%s)", type(e).__name__)
        return None
    out = []
    for p in rows:
        uid = str(p.get("user_id") or "")
        if access.is_admin_email(p.get("email")):
            continue
        connected = await access.connected_providers(uid)
        out.append({
            "user_id": uid,
            "email": p.get("email"),
            "plan": p.get("plan_tier"),
            "signed_up_at": p.get("created_at"),
            "review_requested_at": p.get("review_requested_at"),
            "hours_waited": _hours_since(p.get("review_requested_at"), now),
            "answers": {k: p.get(k) for k in ANSWER_FIELDS if p.get(k) not in (None, "", {}, [])},
            "connected": sorted(connected) if connected is not None else None,
            "questions": await questions_for(uid),
        })
    return out
