"""BIAA OR/DI: the thin web side (docs/ORDI_CLAUDE_CODE_PLAN.md).

  POST /api/ordi/jobs            queue a job
  GET  /api/ordi/jobs/{job_id}   its status and, when finished, its result

Mounted by main.py only when ORDI_ENABLED=true. Admin only until Phase 5. The work happens in a separate worker
service; this file checks who is asking, enforces the limits, and reads and writes rows. It deliberately does not
import the `ordi` package, so the web service starts and runs the same whether or not that package is present.

The service role bypasses row level security, so every read here filters by the signed-in user's id.
"""
from __future__ import annotations

import logging
import os
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from app.core.auth import get_current_user
from app.services import access, supabase_rest

logger = logging.getLogger("maa.ordi")
router = APIRouter()

# Must equal ordi.core.registry.names(); ordi/tests/test_api.py checks it.
CAPABILITIES = frozenset({"allocate", "causal", "forecast", "hello", "predict", "route", "schedule", "simulate"})
FINISHED = frozenset({"succeeded", "failed", "infeasible", "insufficient_data", "cancelled"})
_PUBLIC_COLUMNS = ("capability", "industry", "status", "attempts", "error", "created_at", "updated_at")


class JobRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    capability: str
    industry: str = Field(pattern=r"^[a-z][a-z0-9_]{0,63}$")
    params: dict[str, Any] = Field(default_factory=dict)
    dataset: list[dict[str, Any]] = Field(default_factory=list)


def _limit(name: str, default: int) -> int:
    return int(os.getenv(name) or default)


async def require_ordi_admin(user: dict = Depends(get_current_user)) -> dict:
    # resolve_state ignores the email of an API key, so a key never confers admin.
    if not access.resolve_state(user, None).is_admin:
        raise HTTPException(status_code=404, detail="Not Found")
    return user


async def _database(method: str, path: str, **kwargs) -> list:
    try:
        return await supabase_rest.sb_rest(method, path, **kwargs)
    except Exception as e:  # noqa: BLE001
        # The type only: a database error message can quote the customer's data.
        logger.error("[ordi] %s %s failed: %s", method, path, type(e).__name__)
        raise HTTPException(status_code=503, detail={"error": "ordi_unavailable"}) from None


@router.post("/api/ordi/jobs", status_code=202)
async def create_job(body: JobRequest, user: dict = Depends(require_ordi_admin)):
    if body.capability not in CAPABILITIES:
        raise HTTPException(status_code=422, detail={"error": "unknown_capability",
                                                     "available": sorted(CAPABILITIES)})
    max_rows = _limit("ORDI_MAX_ROWS", 50_000)
    if len(body.dataset) > max_rows:
        raise HTTPException(status_code=413, detail={"error": "dataset_too_large",
                                                     "rows": len(body.dataset), "limit": max_rows})
    max_queued = _limit("ORDI_MAX_QUEUED_PER_USER", 3)
    rows = await _database("POST", "rpc/ordi_enqueue_job", json={
        "p_user_id": str(user["id"]), "p_capability": body.capability, "p_industry": body.industry,
        "p_params": body.params, "p_dataset": body.dataset, "p_max_queued": max_queued})
    if not rows:
        raise HTTPException(status_code=429, detail={"error": "ordi_queue_full", "limit": max_queued})
    job = rows[0]
    return {"job_id": job["id"], "status": job["status"], "capability": job["capability"],
            "industry": job["industry"], "created_at": job["created_at"]}


@router.get("/api/ordi/jobs/{job_id}")
async def get_job(job_id: UUID, user: dict = Depends(require_ordi_admin)):
    owner = {"user_id": f"eq.{user['id']}"}
    jobs = await _database("GET", "ordi_jobs", params={
        "id": f"eq.{job_id}", **owner, "select": ",".join(("id", *_PUBLIC_COLUMNS))})
    if not jobs:
        raise HTTPException(status_code=404, detail="Not Found")
    job = jobs[0]
    result = None
    if job["status"] in FINISHED:
        stored = await _database("GET", "ordi_results",
                                 params={"job_id": f"eq.{job_id}", **owner, "select": "result"})
        result = stored[0]["result"] if stored else None
    return {"job_id": job["id"], **{c: job[c] for c in _PUBLIC_COLUMNS}, "result": result}
