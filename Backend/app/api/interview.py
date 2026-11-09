"""
Guided profile interview API.

  GET  /api/onboarding/interview          questions + the caller's answers + completeness
  POST /api/onboarding/interview/answer   save one validated answer
  POST /api/onboarding/interview/skip     skip one question (counted as skipped, not answered)

No model is called, so these routes cost no ATU and are not plan-gated: every
account, including Early Access, must be able to finish its own profile.

Answers live in `onboarding_answers` (one row per user and question). A few are
also written through to existing columns (see interview.Question.sink) so the
screens that already read them fill in without changes.
"""
from __future__ import annotations

import logging
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.core.auth import get_current_user
from app.services import interview as iv

logger = logging.getLogger("maa.interview")
router = APIRouter()


async def _sb(method: str, path: str, **kw):
    from app.services.supabase_rest import sb_rest  # late import: test seam
    return await sb_rest(method, path, **kw)


async def load_rows(user_id: str) -> dict[str, dict]:
    rows = await _sb("GET", "onboarding_answers",
                     params={"user_id": f"eq.{user_id}",
                             "select": "key,value,skipped,source,updated_at", "limit": "200"})
    return {r["key"]: r for r in rows if r.get("key") in iv.BY_KEY}


def _view(rows: dict[str, dict]) -> dict:
    prog = iv.progress(rows)
    questions = []
    for q in iv.QUESTIONS:
        item = iv.public_question(q)
        r = rows.get(q.key)
        item["answer"] = None if not r or r.get("skipped") else r.get("value")
        item["skipped"] = bool(r and r.get("skipped"))
        item["source"] = r.get("source") if r else None
        questions.append(item)
    return {
        "questions": questions,
        "progress": {"percent": prog.percent, "answered": prog.answered,
                     "skipped": prog.skipped, "required_total": prog.required_total,
                     "required_answered": prog.required_answered,
                     "next_key": prog.next_key, "missing_required": prog.missing_required},
        "complete": prog.percent >= 100,
    }


@router.get("/api/onboarding/interview")
async def get_interview(user: dict = Depends(get_current_user)):
    try:
        rows = await load_rows(str(user["id"]))
    except Exception as e:  # noqa: BLE001
        logger.error("[interview] load failed: %s", e)
        raise HTTPException(503, detail={"error": "interview_unavailable"})
    return _view(rows)


class AnswerBody(BaseModel):
    key: str
    value: Any


class SkipBody(BaseModel):
    key: str


async def _sync_brand_profile(user_id: str, rows: dict[str, dict]) -> None:
    """Fold this user's full current interview answers into the shared
    cross-module BrandProfile (`brands.ai_context`, main.py's
    `_load_brand_profile`/`_save_brand_profile`) — see
    app/services/brand_profile.py for why this happens on write rather than
    on every generator read. Best-effort and swallows all errors: a profile
    sync failure must never turn a successful interview answer save into a
    500, since the answer is already durably persisted in
    onboarding_answers above regardless of this step's outcome."""
    try:
        from app.services.brand_profile import sync_interview_to_brand_profile
        await sync_interview_to_brand_profile(_sb, user_id, rows)
    except Exception as e:  # noqa: BLE001
        logger.warning("[interview] brand profile sync failed: %s", e)


async def _write_through(user_id: str, q: iv.Question, value: Any) -> bool:
    """Best effort. Returns True when the existing column was updated."""
    sink = iv.sink_payload(q, value)
    if not sink:
        return True
    table, col, db_value = sink
    try:
        brands = await _sb("GET", table, params={"user_id": f"eq.{user_id}", "select": "id",
                                                 "order": "created_at.desc", "limit": "1"})
        if not brands:
            return False       # no brand yet: the answer is still kept in onboarding_answers
        await _sb("PATCH", table, params={"id": f"eq.{brands[0]['id']}"},
                  json={col: db_value})
        return True
    except Exception as e:  # noqa: BLE001
        logger.warning("[interview] write-through %s.%s failed: %s", table, col, e)
        return False


@router.post("/api/onboarding/interview/answer")
async def save_answer(body: AnswerBody, user: dict = Depends(get_current_user)):
    q = iv.BY_KEY.get(body.key)
    if not q:
        raise HTTPException(404, detail={"error": "unknown_question"})
    try:
        value = iv.validate(q, body.value)
    except iv.AnswerError as e:
        raise HTTPException(422, detail={"error": "invalid_answer", "message": str(e), "key": q.key})
    uid = str(user["id"])
    try:
        await _sb("POST", "onboarding_answers",
                  params={"on_conflict": "user_id,key"},
                  json={"user_id": uid, "key": q.key, "value": value, "skipped": False,
                        "source": "stated"},
                  prefer="resolution=merge-duplicates,return=minimal")
        rows = await load_rows(uid)
    except Exception as e:  # noqa: BLE001
        logger.error("[interview] save failed: %s", e)
        raise HTTPException(503, detail={"error": "interview_unavailable"})
    synced = await _write_through(uid, q, value)
    await _sync_brand_profile(uid, rows)
    out = _view(rows)
    out.update({"saved": q.key, "value": value, "synced": synced})
    return out


@router.post("/api/onboarding/interview/skip")
async def skip_question(body: SkipBody, user: dict = Depends(get_current_user)):
    q = iv.BY_KEY.get(body.key)
    if not q:
        raise HTTPException(404, detail={"error": "unknown_question"})
    uid = str(user["id"])
    try:
        # Never overwrite a real answer with a skip.
        existing = await _sb("GET", "onboarding_answers",
                             params={"user_id": f"eq.{uid}", "key": f"eq.{q.key}",
                                     "select": "skipped,value"})
        if not (existing and not existing[0].get("skipped") and existing[0].get("value") is not None):
            await _sb("POST", "onboarding_answers", params={"on_conflict": "user_id,key"},
                      json={"user_id": uid, "key": q.key, "value": None, "skipped": True,
                            "source": "stated"},
                      prefer="resolution=merge-duplicates,return=minimal")
        rows = await load_rows(uid)
    except Exception as e:  # noqa: BLE001
        logger.error("[interview] skip failed: %s", e)
        raise HTTPException(503, detail={"error": "interview_unavailable"})
    await _sync_brand_profile(uid, rows)
    out = _view(rows)
    out["skipped_key"] = q.key
    return out


async def stated_kpi_targets(user_id: str) -> Optional[dict]:
    """KPI targets the user stated in the interview, or None when there are none.
    Used by /api/kpi-matrix so it never has to invent defaults."""
    try:
        rows = await load_rows(user_id)
    except Exception as e:  # noqa: BLE001
        logger.warning("[interview] kpi targets unavailable: %s", e)
        return None
    out = {field: rows[key]["value"] for key, field in iv.KPI_FIELDS.items()
           if key in rows and not rows[key].get("skipped") and rows[key].get("value") is not None}
    return out or None
