"""maa-ordi-worker: claim a job, run it in its own process, store the result.

    python -m ordi.worker.main

Environment (defaults in brackets)
    ORDI_ENABLED          only "true" lets the worker claim anything [false]
    ORDI_KILL_SWITCH      set to stop claiming; running jobs finish [unset]
    ORDI_MAX_CONCURRENT   jobs at once [2]
    ORDI_JOB_TIMEOUT_S    seconds per job [120]
    ORDI_MAX_ROWS         dataset rows per job [50000]
    ORDI_MAX_MEMORY_MB    resident memory per job process [768]
    ORDI_POLL_INTERVAL_S  seconds between looks at an empty queue [2]
    NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY   the only credential it holds
    OMP_NUM_THREADS, OPENBLAS_NUM_THREADS, MKL_NUM_THREADS, NUMEXPR_NUM_THREADS
                          threads each maths library may use inside a job [1]

The worker has no public ingress and calls no LLM. One process per job is what makes the time and memory limits
enforceable, and keeps a crashing solver from taking the worker down.
"""
from __future__ import annotations

import logging
import multiprocessing
import os
import signal
import socket
import sys
import threading
import time
import uuid
from dataclasses import dataclass
from typing import Any, Callable, Mapping, Optional

import psutil

logger = logging.getLogger("ordi.worker")

SUPERVISE_INTERVAL_S = 0.2
LEASE_MARGIN_S = 60          # the lease outlasts the timeout, so only a dead worker's job is ever taken over
SAVE_ATTEMPTS = 3
# A container limited to one CPU still shows every CPU of its host, and the maths libraries then start a thread for
# each: causal jobs were several times slower that way (docs/ordi/worker_sizing.md).
THREAD_SETTINGS = ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS", "NUMEXPR_NUM_THREADS")


def kill_switch_on(environ: Optional[Mapping[str, str]] = None) -> bool:
    value = (environ or os.environ).get("ORDI_KILL_SWITCH", "")
    return value.strip().lower() not in {"", "0", "false", "no", "off"}


@dataclass(frozen=True)
class Settings:
    enabled: bool = False
    max_concurrent: int = 2
    job_timeout_s: float = 120
    max_rows: int = 50_000
    max_memory_mb: int = 768
    poll_s: float = 2.0
    shutdown_grace_s: float = 20.0      # Render kills the process 30 s after SIGTERM
    retry_delay_s: float = 1.0

    @classmethod
    def from_env(cls, environ: Optional[Mapping[str, str]] = None) -> "Settings":
        env = os.environ if environ is None else environ

        def number(name: str, default, cast):
            value = cast(env.get(name) or default)
            if value <= 0:
                raise ValueError(f"{name} must be greater than zero")
            return value

        return cls(
            enabled=env.get("ORDI_ENABLED", "false").strip().lower() == "true",
            max_concurrent=number("ORDI_MAX_CONCURRENT", cls.max_concurrent, int),
            job_timeout_s=number("ORDI_JOB_TIMEOUT_S", cls.job_timeout_s, float),
            max_rows=number("ORDI_MAX_ROWS", cls.max_rows, int),
            max_memory_mb=number("ORDI_MAX_MEMORY_MB", cls.max_memory_mb, int),
            poll_s=number("ORDI_POLL_INTERVAL_S", cls.poll_s, float),
        )


def execute_job(job: dict[str, Any], max_rows: int, conn) -> None:
    """Runs in the job's own process and sends back exactly one message."""
    try:
        rows = len(job.get("dataset") or [])
        if rows > max_rows:
            conn.send({"error": f"dataset_too_large: {rows} rows, limit {max_rows}"})
            return
        for name in THREAD_SETTINGS:
            os.environ.setdefault(name, "1")          # read by the libraries when registry first loads them
        from ordi.core import registry

        result = registry.run(job)
        # A capability that could not produce a plan says why on the job itself, too.
        why = result["method"]["solver_status"] if result["status"] == "failed" else None
        conn.send({"status": result["status"], "result": result, "error": why})
    except Exception as error:  # noqa: BLE001 - a job's failure is its result, not the worker's
        conn.send({"error": f"{type(error).__name__}: {error}"[:500]})
    finally:
        conn.close()


@dataclass
class _Running:
    job_id: str
    process: Any
    conn: Any
    started: float


class Worker:
    def __init__(self, queue, settings: Settings, worker_id: str, target: Callable = execute_job):
        self.queue = queue
        self.settings = settings
        self.worker_id = worker_id
        self.target = target
        self._context = multiprocessing.get_context("spawn")
        self._running: list[_Running] = []
        self._next_claim = 0.0

    @property
    def active_count(self) -> int:
        return len(self._running)

    @property
    def processes(self) -> list:
        return [r.process for r in self._running]

    def may_claim(self) -> bool:
        return self.settings.enabled and not kill_switch_on()

    def tick(self) -> None:
        """One pass: settle the running jobs, then take new ones if there is room."""
        self._supervise()
        if not self.may_claim() or time.monotonic() < self._next_claim:
            return
        while self.active_count < self.settings.max_concurrent:
            try:
                job = self.queue.claim(self.worker_id, int(self.settings.job_timeout_s) + LEASE_MARGIN_S)
            except Exception as error:  # noqa: BLE001
                logger.warning("could not claim a job: %s", error)
                job = None
            if job is None:
                self._next_claim = time.monotonic() + self.settings.poll_s
                return
            self._start(job)

    def _start(self, job: dict[str, Any]) -> None:
        job_id = str(job["id"])
        receiver, sender = self._context.Pipe(duplex=False)
        process = self._context.Process(target=self.target, args=(job, self.settings.max_rows, sender), daemon=True)
        try:
            process.start()
        except Exception as error:  # noqa: BLE001
            receiver.close()
            self._save(self.queue.release, job_id, self.worker_id, f"could_not_start: {type(error).__name__}")
            return
        finally:
            sender.close()          # so a dead child reads as end-of-file
        logger.info("job %s started (%s)", job_id, job.get("capability"))
        self._running.append(_Running(job_id, process, receiver, time.monotonic()))

    def _supervise(self) -> None:
        for running in list(self._running):
            alive = running.process.is_alive()          # read before polling: a message sent before exit is seen
            try:
                # A child that died without replying reads as ready (Linux) or raises here (Windows).
                message = running.conn.recv() if running.conn.poll() else None
            except (EOFError, OSError):
                self._crashed(running)
                continue
            if message is not None:
                self._finish(running, message.get("status", "failed"), message.get("result"), message.get("error"))
            elif not alive:
                self._crashed(running)
            elif time.monotonic() - running.started > self.settings.job_timeout_s:
                self._finish(running, "failed", None, "timeout")
            elif self._memory_mb(running.process.pid) > self.settings.max_memory_mb:
                self._finish(running, "failed", None, "memory_limit_exceeded")

    @staticmethod
    def _memory_mb(pid: int) -> float:
        try:
            parent = psutil.Process(pid)
            family = [parent, *parent.children(recursive=True)]
            return sum(p.memory_info().rss for p in family) / (1024 * 1024)
        except psutil.Error:
            return 0.0

    def _retire(self, running: _Running) -> None:
        self._running.remove(running)
        running.process.join(timeout=2)
        if running.process.is_alive():
            running.process.kill()
            running.process.join(timeout=10)
        running.conn.close()

    def _finish(self, running: _Running, status: str, result, error: Optional[str]) -> None:
        if error in ("timeout", "memory_limit_exceeded"):
            running.process.kill()
        self._retire(running)
        logger.info("job %s %s%s", running.job_id, status, f" ({error.split(':')[0]})" if error else "")
        self._save(self.queue.finish, running.job_id, self.worker_id, status, result, error)

    def _crashed(self, running: _Running) -> None:
        self._retire(running)
        error = f"worker_crashed: exit code {running.process.exitcode}"
        logger.warning("job %s %s", running.job_id, error)
        self._save(self.queue.release, running.job_id, self.worker_id, error)

    def _save(self, call: Callable, job_id: str, *args) -> None:
        for attempt in range(1, SAVE_ATTEMPTS + 1):
            try:
                if not call(job_id, *args):
                    logger.warning("job %s is no longer held by this worker; nothing saved", job_id)
                return
            except Exception as error:  # noqa: BLE001
                logger.warning("job %s: save attempt %d failed: %s", job_id, attempt, error)
                if attempt < SAVE_ATTEMPTS:
                    time.sleep(self.settings.retry_delay_s * attempt)
        logger.error("job %s not saved; it returns to the queue when its lease expires", job_id)

    def run_forever(self, stop: threading.Event) -> None:
        while not stop.is_set():
            self.tick()
            idle = SUPERVISE_INTERVAL_S if self._running else min(self.settings.poll_s, 1.0)
            stop.wait(idle)
        self.shutdown()

    def shutdown(self, grace_s: Optional[float] = None) -> None:
        """Stop claiming, give running jobs a moment, then hand the rest back to the queue."""
        deadline = time.monotonic() + (self.settings.shutdown_grace_s if grace_s is None else grace_s)
        while self._running and time.monotonic() < deadline:
            self._supervise()
            time.sleep(0.05)
        for running in list(self._running):
            running.process.kill()
            self._retire(running)
            self._save(self.queue.release, running.job_id, self.worker_id, "worker_shutdown")


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    settings = Settings.from_env()
    stop = threading.Event()
    for signum in (signal.SIGTERM, signal.SIGINT):
        signal.signal(signum, lambda *_: stop.set())

    if not settings.enabled:
        # Stay up: exiting would only make the platform restart the process again and again.
        logger.info("ORDI_ENABLED is not 'true'; idle")
        while not stop.wait(1.0):
            pass
        return 0

    from ordi.worker.queue import SupabaseQueue

    try:
        queue = SupabaseQueue(os.getenv("NEXT_PUBLIC_SUPABASE_URL", ""), os.getenv("SUPABASE_SECRET_KEY", ""))
    except ValueError as error:
        logger.error("%s", error)
        return 1
    worker_id = f"{socket.gethostname()}-{os.getpid()}-{uuid.uuid4().hex[:8]}"
    logger.info("worker %s ready: %d at once, %gs and %d MB per job", worker_id, settings.max_concurrent,
                settings.job_timeout_s, settings.max_memory_mb)
    Worker(queue, settings, worker_id).run_forever(stop)
    return 0


if __name__ == "__main__":
    sys.exit(main())
