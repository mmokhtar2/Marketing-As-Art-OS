"""
One runner per scheduled job.

The scheduled jobs run inside the web process (APScheduler). That is fine with
one process, and wrong with two: every instance would fire every job, so a
nurture message would be sent twice and a plan change applied twice. This lock
makes each job run on at most one instance per interval, using a row in
public.scheduler_locks as the mutex.

Acquire = a conditional UPDATE ("set me as holder WHERE the lease has expired").
PostgREST executes that as one statement, so two instances cannot both win.

If the lock table is unreachable the job RUNS (and says so): with a single
instance that is correct, and skipping every job because a lock table is
missing would be the worse failure.
"""
from __future__ import annotations

import functools
import logging
import os
import socket
import uuid
from datetime import datetime, timedelta, timezone
from typing import Awaitable, Callable

logger = logging.getLogger("maa.scheduler")

INSTANCE_ID = f"{os.getenv('RENDER_INSTANCE_ID') or socket.gethostname()}:{uuid.uuid4().hex[:6]}"
_warned_unavailable = False


async def _sb(method: str, path: str, **kw):
    from app.services.supabase_rest import sb_rest  # late import: test seam
    return await sb_rest(method, path, **kw)


async def acquire(job_id: str, lease_seconds: int) -> bool:
    """True when this instance may run the job now."""
    global _warned_unavailable
    now = datetime.now(timezone.utc)
    lease = {"locked_by": INSTANCE_ID,
             "locked_until": (now + timedelta(seconds=lease_seconds)).isoformat()}
    try:
        taken = await _sb("PATCH", "scheduler_locks",
                          params={"job_id": f"eq.{job_id}", "locked_until": f"lt.{now.isoformat()}"},
                          json=lease, prefer="return=representation")
        if taken:
            return True
        created = await _sb("POST", "scheduler_locks", json={"job_id": job_id, **lease},
                            params={"on_conflict": "job_id"},
                            prefer="resolution=ignore-duplicates,return=representation")
        return bool(created)
    except Exception as e:  # noqa: BLE001
        if not _warned_unavailable:
            logger.warning("[scheduler] lock table unavailable — jobs run unlocked "
                           "(safe with one instance only): %s", e)
            _warned_unavailable = True
        return True


async def finish(job_id: str, status: str) -> None:
    try:
        await _sb("PATCH", "scheduler_locks",
                  params={"job_id": f"eq.{job_id}", "locked_by": f"eq.{INSTANCE_ID}"},
                  json={"last_run_at": datetime.now(timezone.utc).isoformat(),
                        "last_status": status[:200]},
                  prefer="return=minimal")
    except Exception:  # noqa: BLE001
        pass


def with_lock(job_id: str, fn: Callable[[], Awaitable], lease_seconds: int = 600):
    """Wrap a job so it runs only when this instance holds the job's lease.

    The lease is NOT released on completion: it simply expires. Releasing early
    would let a second instance run the same interval's job moments later.
    Keep `lease_seconds` shorter than the job's interval.
    """
    @functools.wraps(fn)
    async def runner(*args, **kwargs):
        if not await acquire(job_id, lease_seconds):
            logger.info("[scheduler] %s skipped — another instance holds the lease", job_id)
            return None
        try:
            result = await fn(*args, **kwargs)
            await finish(job_id, "ok")
            return result
        except Exception as e:  # noqa: BLE001
            await finish(job_id, f"error: {type(e).__name__}: {e}")
            try:
                from app.services.alerts import record_error
                await record_error("scheduled_job_failed", f"{job_id}: {type(e).__name__}: {e}",
                                   severity="critical", exc=e, dedupe_key=f"job:{job_id}")
            except Exception:  # noqa: BLE001
                pass
            raise
    return runner
