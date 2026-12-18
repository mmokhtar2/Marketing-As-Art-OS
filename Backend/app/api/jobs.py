"""Long engine runs as jobs: start, poll, and survive a page reload.

A job replays the request against the existing engine route inside this process,
with the caller's own token, so plan limits, usage charging and refunds are the
same as for a direct call. The job id comes from (user, client key): asking again
with the same key returns the same job, so a retry cannot start or charge twice.
A failed job may be run again under its key, because its charge was released.
"""
from __future__ import annotations

import asyncio
import hashlib
import logging
import time
import uuid
from typing import Optional

import httpx
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, Field

from app.core.auth import get_current_user
from app.services import cache

router = APIRouter()
logger = logging.getLogger(__name__)

ENGINE_PATHS = {
    "strategy": "/api/strategy/generate",
    "campaigns": "/api/campaigns/create",
    "forecast": "/api/forecast/scenario",
    "intelligence": "/api/intelligence/analyze",
}
JOB_CAP_SECS = 89.0
JOB_TTL = 3600
_jobs: dict[str, dict] = {}
_tasks: set = set()
_by_job: dict[str, asyncio.Task] = {}


class JobRequest(BaseModel):
    engine: str
    payload: dict
    key: str = Field(min_length=8, max_length=80)


NAME_MAX = 200      # brand name, industry, competitor, market ...
LONG_MAX = 2000     # goals, descriptions, notes
_NAME_KEYS = ("name", "industry", "market", "competitor", "sector", "category", "country", "city", "url", "domain")


def check_input_lengths(value, key: str = "", depth: int = 0) -> None:
    """Reject over-long free text with a typed 422 BEFORE any task starts, so a
    rejected input never reserves or charges ATU (the charge happens on the
    replayed engine call, which is never made)."""
    if depth > 6:
        return
    if isinstance(value, str):
        cap = NAME_MAX if any(k in key.lower() for k in _NAME_KEYS) else LONG_MAX
        if len(value) > cap:
            raise HTTPException(422, detail={
                "error": "input_too_long",
                "message": f"That entry is too long ({len(value)} characters). Please keep it under {cap} characters.",
                "field": key or None, "max_length": cap, "retry": False})
    elif isinstance(value, dict):
        for k, v in value.items():
            check_input_lengths(v, str(k), depth + 1)
    elif isinstance(value, list):
        for v in value[:200]:
            check_input_lengths(v, key, depth + 1)


def _typed(message: str, error: str) -> dict:
    cid = uuid.uuid4().hex[:12]
    logger.error("[%s] engine job failed: %s", cid, error)
    return {"detail": {"error": error, "message": message, "retry": True, "correlation_id": cid}}


async def _save(job_id: str, job: dict) -> None:
    _jobs[job_id] = job
    await cache.set_json(f"engine_job:{job_id}", job, ttl=JOB_TTL)


async def _load(job_id: str) -> Optional[dict]:
    return _jobs.get(job_id) or await cache.get_json(f"engine_job:{job_id}")


def _failed(status: int, body) -> bool:
    return status >= 400 or (isinstance(body, dict) and str(body.get("status", "")).lower() in ("error", "failed"))


async def _run(app, job_id: str, job: dict, path: str, payload: dict, headers: dict) -> None:
    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://jobs") as client:
            res = await asyncio.wait_for(client.post(path, json=payload, headers=headers), JOB_CAP_SECS)
        try:
            body = res.json()
        except ValueError:
            body = _typed("The engine returned an unreadable answer. Please try again.", "bad_response")
        status = res.status_code
    except asyncio.CancelledError:
        # Cancelled by the owner: the cancelled request releases its own usage
        # reservation (access_middleware), so the charge is gone. Record it and stop.
        await _save(job_id, {**job, "status": "FAILED", "http_status": 499,
                             "result": _typed("The run was cancelled. You were not charged.", "cancelled")})
        return
    except asyncio.TimeoutError:
        status, body = 504, _typed("The run took too long and was stopped. Please try again.", "provider_timeout")
    except Exception as exc:  # noqa: BLE001
        logger.exception("engine job %s crashed", job_id)
        status, body = 500, _typed("The run failed. Please try again.", type(exc).__name__)
    await _save(job_id, {**job, "status": "FAILED" if _failed(status, body) else "DONE",
                         "http_status": status, "result": body})


def _view(job_id: str, job: dict) -> dict:
    # A job still "running" long past its cap lost its process (restart or deploy).
    if job["status"] == "RUNNING" and time.time() - job["started"] > JOB_CAP_SECS + 15:
        job = {**job, "status": "FAILED", "http_status": 503,
               "result": _typed("The run was interrupted. Please try again.", "interrupted")}
    return {"job_id": job_id, **{k: v for k, v in job.items() if k not in ("user_id", "started")}}


@router.post("/api/jobs")
async def start_job(req: JobRequest, request: Request, authorization: str = Header(...),
                    user: dict = Depends(get_current_user)):
    path = ENGINE_PATHS.get(req.engine)
    if not path:
        raise HTTPException(400, "Unknown engine.")
    check_input_lengths(req.payload)
    job_id = hashlib.sha256(f"{user['id']}:{req.engine}:{req.key}".encode()).hexdigest()[:32]
    existing = await _load(job_id)
    if existing and _view(job_id, existing)["status"] != "FAILED":
        return _view(job_id, existing)
    job = {"engine": req.engine, "status": "RUNNING", "user_id": user["id"], "started": time.time()}
    await _save(job_id, job)
    headers = {"authorization": authorization}
    if request.headers.get("x-forwarded-for"):
        headers["x-forwarded-for"] = request.headers["x-forwarded-for"]
    task = asyncio.create_task(_run(request.app, job_id, job, path, req.payload, headers))
    _tasks.add(task)
    _by_job[job_id] = task
    task.add_done_callback(_tasks.discard)
    task.add_done_callback(lambda _t, j=job_id: _by_job.pop(j, None))
    return _view(job_id, job)


@router.delete("/api/jobs/{job_id}")
async def cancel_job(job_id: str, user: dict = Depends(get_current_user)):
    """Cancel a run that is still going. Idempotent. A run that already finished
    (DONE or FAILED) is returned unchanged: nothing is refunded for work delivered."""
    job = await _load(job_id)
    if not job or job.get("user_id") != user["id"]:
        raise HTTPException(404, "Job not found.")
    task = _by_job.get(job_id)
    if job["status"] == "RUNNING" and task is not None and not task.done():
        task.cancel()
        try:
            await asyncio.wait_for(asyncio.shield(task), 5)
        except (asyncio.CancelledError, asyncio.TimeoutError, Exception):  # noqa: BLE001
            pass
        job = await _load(job_id) or job
    return _view(job_id, job)


@router.get("/api/jobs/{job_id}")
async def get_job(job_id: str, user: dict = Depends(get_current_user)):
    job = await _load(job_id)
    if not job or job.get("user_id") != user["id"]:
        raise HTTPException(404, "Job not found.")
    return _view(job_id, job)
