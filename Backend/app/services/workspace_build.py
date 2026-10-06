"""
Workspace build (T04): the founder builds an approved customer's workspace
from the admin screen, in five steps, in this order:

  brand_dna        Brand DNA from the onboarding answers
  competitor_scan  the competitors the customer named during onboarding
  swot             SWOT against those competitors
  strategy         a first strategy draft
  data_pull        one pull from each connected source

Each step reports `done`, `failed` (with the reason) or `skipped` (with the
reason, e.g. the source is not connected). A step that fails or raises never
stops the ones after it.

The step bodies need main.py's model pipeline, so main.py registers them with
`configure()` at start-up (the same pattern as app/api/posts.py). Tests
register fakes. A step with nothing registered reports `failed`, never `done`.

Builds run in the background; their reports are kept in this process only
(a restart forgets them; the outputs themselves are stored by each step).
"""
from __future__ import annotations

import asyncio
import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable, Optional

from app.services import access

logger = logging.getLogger("maa.workspace_build")

STEPS: tuple[str, ...] = ("brand_dna", "competitor_scan", "swot", "strategy", "data_pull")
LABELS = {
    "brand_dna": "Brand DNA",
    "competitor_scan": "Competitor scan",
    "swot": "SWOT",
    "strategy": "First strategy draft",
    "data_pull": "Data pull from connected sources",
}
STEP_TIMEOUT_SECS = 240.0

Step = Callable[[dict], Awaitable[dict]]
_steps: dict[str, Step] = {}
# provider -> puller(context) for the data_pull step
_pullers: dict[str, Step] = {}
_jobs: dict[str, dict] = {}


def configure(steps: Optional[dict[str, Step]] = None, pullers: Optional[dict[str, Step]] = None) -> None:
    if steps is not None:
        _steps.clear()
        _steps.update(steps)
    if pullers is not None:
        _pullers.clear()
        _pullers.update(pullers)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _short(e: BaseException) -> str:
    text = str(e).strip().splitlines()[0][:200] if str(e).strip() else ""
    return f"{type(e).__name__}: {text}" if text else type(e).__name__


def _normalise(out: Any) -> dict:
    if not isinstance(out, dict) or out.get("status") not in ("done", "failed", "skipped"):
        return {"status": "failed", "detail": "the step returned no result"}
    return {"status": out["status"], "detail": str(out.get("detail") or ""),
            **({"sources": out["sources"]} if "sources" in out else {})}


async def _sb(method: str, path: str, **kw):
    from app.services.supabase_rest import sb_rest  # late import: test seam
    return await sb_rest(method, path, **kw)


async def _context(user_id: str) -> dict:
    try:
        rows = await _sb("GET", "user_profiles", params={"user_id": f"eq.{user_id}", "select": "*"})
    except Exception as e:  # noqa: BLE001
        logger.warning("[build] profile unavailable (%s)", type(e).__name__)
        rows = None
    connected = await access.connected_providers(user_id)
    return {"user_id": user_id, "profile": (rows or [{}])[0] if rows is not None else None,
            "connected": sorted(connected) if connected is not None else None, "results": {}}


async def data_pull(ctx: dict) -> dict:
    """The fifth step: one pull per connected source."""
    connected = ctx.get("connected")
    if connected is None:
        return {"status": "failed", "detail": "the account's connections could not be read"}
    if not connected:
        return {"status": "skipped", "detail": "no source is connected", "sources": []}
    sources = []
    for provider in connected:
        puller = _pullers.get(provider)
        if puller is None:
            sources.append({"provider": provider, "status": "skipped",
                            "detail": "no data pull exists for this source yet"})
            continue
        try:
            out = _normalise(await asyncio.wait_for(puller(ctx), timeout=STEP_TIMEOUT_SECS))
        except Exception as e:  # noqa: BLE001
            out = {"status": "failed", "detail": _short(e)}
        sources.append({"provider": provider, **out})
    states = {s["status"] for s in sources}
    status = "done" if "done" in states else ("failed" if "failed" in states else "skipped")
    done = sum(1 for s in sources if s["status"] == "done")
    return {"status": status, "detail": f"{done} of {len(sources)} connected sources pulled",
            "sources": sources}


async def run(user_id: str, by: str = "", job: Optional[dict] = None) -> dict:
    """Run every step in order. Never raises."""
    job = job if job is not None else {}
    job.update({"user_id": user_id, "requested_by": by, "status": "running", "started_at": _now(),
                "steps": [{"step": s, "label": LABELS[s], "status": "pending", "detail": ""} for s in STEPS]})
    ctx = await _context(user_id)
    for entry in job["steps"]:
        name = entry["step"]
        entry["status"] = "running"
        fn: Optional[Step] = data_pull if name == "data_pull" else _steps.get(name)
        if fn is None:
            out = {"status": "failed", "detail": "this step is not available on this server"}
        else:
            try:
                out = _normalise(await asyncio.wait_for(fn(ctx), timeout=STEP_TIMEOUT_SECS))
            except asyncio.TimeoutError:
                out = {"status": "failed", "detail": f"timed out after {STEP_TIMEOUT_SECS:.0f}s"}
            except Exception as e:  # noqa: BLE001
                logger.error("[build] %s failed for %s: %s", name, user_id, type(e).__name__)
                out = {"status": "failed", "detail": _short(e)}
        ctx["results"][name] = out
        entry.update(out)
    job["status"] = "finished"
    job["finished_at"] = _now()
    logger.info("[build] %s by %s: %s", user_id, by,
                ", ".join(f"{s['step']}={s['status']}" for s in job["steps"]))
    return job


def start(user_id: str, by: str) -> dict:
    """Start a build in the background and return its job record."""
    job_id = uuid.uuid4().hex
    job: dict = {"job_id": job_id}
    _jobs[job_id] = job
    job.update({"user_id": user_id, "requested_by": by, "status": "queued",
                "steps": [{"step": s, "label": LABELS[s], "status": "pending", "detail": ""} for s in STEPS]})
    asyncio.get_running_loop().create_task(run(user_id, by, job))
    return job


def get(job_id: str) -> Optional[dict]:
    return _jobs.get(job_id)


def latest_for(user_id: str) -> Optional[dict]:
    jobs = [j for j in _jobs.values() if j.get("user_id") == user_id]
    return jobs[-1] if jobs else None
