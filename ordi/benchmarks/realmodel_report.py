"""Run jobs through the real worker loop inside the worker image and record what they cost.

    python -m ordi.benchmarks.realmodel_report <image> [scenario ...]        (on the host; needs Docker)

The host keeps a throwaway PostgreSQL with the queue migration behind the test suite's REST stand-in. Each
scenario starts one container from <image>, which runs `Worker.run_forever` against that queue. The container
reaches nothing else: no real project, URL or key. ORDI_ENABLED is never set: the driver builds the worker's
settings and switches them on in memory only. Writes ordi/fixtures/realmodel_measurements.json (merged by scenario).

Memory figures, all from Linux inside the container:
    supervisor peak  the largest resident size the worker saw for the job's processes (what its limit acts on)
    job peak         the kernel's high-water mark (VmHWM) of the job process, sampled by the worker
    container peak   cgroup memory.peak: worker, job processes and file cache together
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import threading
import time
import uuid
from dataclasses import replace
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
OUT = REPO / "ordi" / "fixtures" / "realmodel_measurements.json"
MARK = "REALMODEL "


# ── inside the container ──
def _kib(path: str, field: str) -> float:
    try:
        with open(path, encoding="ascii") as handle:
            for line in handle:
                if line.startswith(field + ":"):
                    return int(line.split()[1]) / 1024
    except OSError:
        pass
    return 0.0


def _cgroup(name: str):
    try:
        text = Path(f"/sys/fs/cgroup/{name}").read_text(encoding="ascii")
    except OSError:
        return None
    return int(text) / 1024 ** 2 if text.strip().isdigit() else dict(line.split() for line in text.splitlines())


def worker_side(expected: int) -> None:
    import logging

    from ordi.worker.main import Settings, Worker
    from ordi.worker.queue import SupabaseQueue

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    settings = replace(Settings.from_env(), enabled=True)       # in memory only; the variable stays unset
    stop = threading.Event()
    done = []

    class Measured(Worker):
        seen: dict = {}

        def _start(self, job):
            super()._start(job)
            for running in self._running:
                if running.job_id == str(job["id"]):
                    self.seen[running.job_id] = {"pid": running.process.pid, "supervisor_peak_mb": 0.0,
                                                 "job_peak_mb": 0.0}

        def _memory_mb(self, pid):
            now = Worker._memory_mb(pid)
            for record in self.seen.values():
                if record["pid"] == pid:
                    record["supervisor_peak_mb"] = max(record["supervisor_peak_mb"], now)
                    record["job_peak_mb"] = max(record["job_peak_mb"], _kib(f"/proc/{pid}/status", "VmHWM"))
            return now

        def _retire(self, running):
            record = self.seen[running.job_id]
            record["job_peak_mb"] = max(record["job_peak_mb"], _kib(f"/proc/{record['pid']}/status", "VmHWM"))
            record["seconds"] = time.monotonic() - running.started
            super()._retire(running)

        def _save(self, call, job_id, *args):
            super()._save(call, job_id, *args)
            if call.__name__ == "finish":
                done.append(job_id)
                if len(done) >= expected:
                    stop.set()

    queue = SupabaseQueue(os.environ["NEXT_PUBLIC_SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"])
    worker = Measured(queue, settings, "realmodel-worker")
    # A job released after a crash comes back once; give up if the queue stays silent.
    threading.Timer(float(os.getenv("REALMODEL_GIVE_UP_S", "1500")), stop.set).start()
    worker.run_forever(stop)
    jobs = {job: {k: (round(v, 1) if isinstance(v, float) else v) for k, v in record.items() if k != "pid"}
            for job, record in worker.seen.items()}
    summary = {"jobs": jobs, "worker_parent_mb": round(_kib("/proc/self/status", "VmRSS"), 1),
               "container_peak_mb": _cgroup("memory.peak"), "container_events": _cgroup("memory.events"),
               "limits": {"job_timeout_s": settings.job_timeout_s, "max_memory_mb": settings.max_memory_mb,
                          "max_concurrent": settings.max_concurrent}}
    print(MARK + json.dumps(summary), flush=True)
    os._exit(0)                                                  # do not wait for the give-up timer


# ── on the host ──
def long_series(periods: int, horizon: int) -> dict:
    import datetime as dt
    import math
    import random

    rng = random.Random(f"long/{periods}")
    start = dt.datetime(2022, 1, 1)
    rows = [{"date": (start + dt.timedelta(hours=i)).isoformat(),
             "value": round(500 + 120 * math.sin(2 * math.pi * i / 24) + rng.gauss(0, 15), 3)} for i in range(periods)]
    return {"capability": "forecast", "industry": "benchmark", "dataset": rows,
            "params": {"frequency": "hourly", "horizon": horizon, "series": "value", "synthetic": True}}


def sampled(industry: str, model: str) -> dict:
    from ordi.datasets.synthetic import sample

    made = sample(industry, model, seed=0)
    return {"capability": made["capability"], "industry": industry, "params": made["params"],
            "dataset": made["dataset"]}


def table(shape: str) -> dict:
    from ordi.tests.tabular import signal_244

    return {"capability": "predict", "industry": "benchmark", "dataset": signal_244(shape),
            "params": {"target": "churned", "time_field": "date", "synthetic": True}}


def big_causal(rows: int, covariates: int) -> dict:
    from ordi.benchmarks.phase4_report import big_case

    return {**big_case(rows, covariates), "industry": "benchmark"}


def forecasts():
    from ordi.datasets.synthetic import SAMPLES, sample

    return [(f"{i}/{m}", sampled(i, m)) for i, m in SAMPLES if sample(i, m, seed=0)["capability"] == "forecast"]


def by_capability(capability: str):
    from ordi.datasets.synthetic import SAMPLES, sample

    return [(f"{i}/{m}", sampled(i, m)) for i, m in SAMPLES if sample(i, m, seed=0)["capability"] == capability]


ONE_THREAD = {name: "1" for name in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS",
                                    "NUMEXPR_NUM_THREADS")}
RAISED = {"ORDI_MAX_MEMORY_MB": "3500", "ORDI_JOB_TIMEOUT_S": "900"}
MAIN = "ecommerce_retail/demand_forecast"
SCENARIOS = {
    # name: (jobs, worker environment, container memory)
    "chronos_one_default_limits": (lambda: [(MAIN, sampled(*MAIN.split("/")))], {}, "2g"),
    "chronos_one_raised_limits": (lambda: [(MAIN, sampled(*MAIN.split("/")))], RAISED, "4g"),
    "chronos_all_samples": (forecasts, RAISED, "4g"),
    "chronos_two_at_once_2gb": (lambda: [(f"{MAIN} #{n}", sampled(*MAIN.split("/"))) for n in (1, 2)],
                                {**RAISED, "ORDI_MAX_CONCURRENT": "2"}, "2g"),
    "chronos_long_series": (lambda: [("hourly 20000 periods, horizon 168", long_series(20_000, 168))], RAISED, "4g"),
    # The setting recommended for a 2 GB worker: one job at a time with room for the model, default timeout.
    "chronos_samples_one_job_2gb": (forecasts, {"ORDI_MAX_MEMORY_MB": "1536", "ORDI_MAX_CONCURRENT": "1"}, "2g"),
    "forecast_long_series_without_chronos_fixed": (
        lambda: [("hourly 20000 periods, horizon 168", long_series(20_000, 168))], RAISED, "4g"),
    "causal_samples_default_limits": (lambda: by_capability("causal"), {}, "2g"),
    "causal_largest_default_limits": (lambda: [("50000 rows x 12 covariates", big_causal(50_000, 12))], {}, "2g"),
    "causal_largest_raised_limits": (lambda: [("50000 rows x 12 covariates", big_causal(50_000, 12)),
                                              ("30000 rows x 20 covariates", big_causal(30_000, 20))], RAISED, "4g"),
    "causal_samples_one_thread": (lambda: by_capability("causal"), ONE_THREAD, "2g"),
    # "_fixed": the repository's ordi/worker is mounted over the image's, to measure a worker change without a rebuild.
    "causal_samples_default_limits_fixed": (lambda: by_capability("causal"), {}, "2g"),
    "causal_largest_default_limits_fixed": (lambda: [("50000 rows x 12 covariates", big_causal(50_000, 12))], {}, "2g"),
    "causal_largest_raised_limits_fixed": (lambda: [("50000 rows x 12 covariates", big_causal(50_000, 12)),
                                                    ("30000 rows x 20 covariates", big_causal(30_000, 20))],
                                           RAISED, "4g"),
    "causal_two_at_once_fixed": (lambda: [(f"50000 rows x 12 covariates #{n}", big_causal(50_000, 12)) for n in (1, 2)],
                                 {**RAISED, "ORDI_MAX_CONCURRENT": "2"}, "2g"),
    "forecast_without_chronos_fixed": (forecasts, {}, "2g"),          # an image with no model: the baseline path
    "predict_default_limits": (lambda: by_capability("predict") + [
        ("900 rows, 244 positives, linear signal", table("linear")),
        ("900 rows, 244 positives, non-linear signal", table("nonlinear"))], {}, "2g"),
}


def keep(result: dict) -> dict:
    """The parts of a result that this report is about."""
    outputs = result.get("outputs") or {}
    wanted = ("model_used", "chronos", "fallback_reason", "comparison", "selection", "metrics", "selection_metric",
              "claim", "estimate")
    return {"status": result["status"], "fallback_used": result["fallback_used"], "method": result["method"],
            "observations": outputs.get("observations"), **{k: outputs[k] for k in wanted if k in outputs}}


def host(image: str, names: list[str]) -> None:
    import psycopg
    from psycopg.rows import dict_row
    from psycopg.types.json import Jsonb

    import pgserver
    import tempfile

    from ordi.core.schema import ResultContract
    from ordi.tests.conftest import MIGRATION, SUPABASE_LIKE
    from ordi.tests.fake_postgrest import FakePostgrest

    docker = os.environ.get("DOCKER", "docker")
    records = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    with tempfile.TemporaryDirectory(prefix="ordi_rm_pg_", ignore_cleanup_errors=True) as folder:
        server = pgserver.get_server(folder, cleanup_mode="stop")
        try:
            dsn = server.get_uri()
            with psycopg.connect(dsn, autocommit=True) as conn:
                conn.execute(SUPABASE_LIKE)
                conn.execute(MIGRATION.read_text(encoding="utf-8"))
            with FakePostgrest(dsn) as rest:
                for name in names or list(SCENARIOS):
                    make, environment, memory = SCENARIOS[name]
                    jobs = make()
                    ids = {}
                    with psycopg.connect(dsn, autocommit=True, row_factory=dict_row) as conn:
                        conn.execute("truncate public.ordi_results, public.ordi_jobs, auth.users cascade")
                        for label, job in jobs:
                            user = str(uuid.uuid4())
                            conn.execute("insert into auth.users (id) values (%s)", (user,))
                            row = conn.execute(
                                "select * from public.ordi_enqueue_job(%s, %s, %s, %s, %s, 3)",
                                (user, job["capability"], job["industry"], Jsonb(job["params"]),
                                 Jsonb(job["dataset"]))).fetchone()
                            ids[str(row["id"])] = (label, len(job["dataset"]))
                    url = rest.url.replace("127.0.0.1", "host.docker.internal")
                    command = [docker, "run", "--rm", "--name", f"ordi-rm-{name}", "--cpus", "1",
                               "--memory", memory, "--memory-swap", memory,
                               "-v", f"{REPO / 'ordi' / 'benchmarks'}:/app/ordi/benchmarks:ro",
                               "-e", f"NEXT_PUBLIC_SUPABASE_URL={url}", "-e", "SUPABASE_SECRET_KEY"]
                    if name.endswith("_fixed"):
                        command += ["-v", f"{REPO / 'ordi' / 'worker'}:/app/ordi/worker:ro"]
                    for key, value in environment.items():
                        command += ["-e", f"{key}={value}"]
                    command += [image, "python", "-m", "ordi.benchmarks.realmodel_report", "--worker", str(len(jobs))]
                    began = time.monotonic()
                    try:
                        child = subprocess.run(command, capture_output=True, text=True, encoding="utf-8",
                                               errors="replace", timeout=1800,
                                               env={**os.environ, "SUPABASE_SECRET_KEY": rest.key})
                        code, out, err = child.returncode, child.stdout, child.stderr
                    except subprocess.TimeoutExpired:
                        subprocess.run([docker, "rm", "-f", f"ordi-rm-{name}"], capture_output=True)
                        code, out, err = "timeout", "", "the container did not finish in 1800 s"
                    summary = next((json.loads(line[len(MARK):]) for line in out.splitlines()
                                    if line.startswith(MARK)), None)
                    found = []
                    with psycopg.connect(dsn, autocommit=True, row_factory=dict_row) as conn:
                        for job_id, (label, rows) in ids.items():
                            row = conn.execute(
                                "select j.status, j.error, j.attempts, r.result, "
                                "extract(epoch from j.finished_at - j.started_at) as queue_seconds "
                                "from public.ordi_jobs j left join public.ordi_results r on r.job_id = j.id "
                                "where j.id = %s", (job_id,)).fetchone()
                            entry = {"job": label, "rows": rows, "status": row["status"], "error": row["error"],
                                     "attempts": row["attempts"],
                                     "seconds": None if row["queue_seconds"] is None
                                     else round(float(row["queue_seconds"]), 1),
                                     **((summary or {}).get("jobs", {}).get(job_id, {}))}
                            if row["result"]:
                                ResultContract.model_validate(row["result"])
                                entry["result"] = keep(row["result"])
                            found.append(entry)
                    records[name] = {
                        "when": time.strftime("%Y-%m-%d %H:%M"), "image": image, "container_memory": memory,
                        "cpus": 1, "environment": environment, "exit": code,
                        "wall_seconds": round(time.monotonic() - began, 1), "jobs": found,
                        **{k: v for k, v in (summary or {}).items() if k != "jobs"},
                        **({} if summary else {"log_tail": (err or out)[-1500:]})}
                    OUT.write_text(json.dumps(records, indent=1, ensure_ascii=False) + "\n", encoding="utf-8",
                                   newline="\n")
                    print(f"== {name}: exit {code}, {records[name]['wall_seconds']} s, "
                          f"container peak {records[name].get('container_peak_mb')} MB", flush=True)
                    for entry in found:
                        used = entry.get("result", {})
                        print(f"   {entry['job']}: {entry['status']} {entry['error'] or ''} "
                              f"{entry.get('seconds')} s, job peak {entry.get('job_peak_mb')} MB, "
                              f"supervisor {entry.get('supervisor_peak_mb')} MB, used {used.get('model_used')}, "
                              f"fallback {used.get('fallback_used')}, "
                              f"{(used.get('chronos') or {}).get('status', '')}", flush=True)
        finally:
            server.cleanup()


if __name__ == "__main__":
    if len(sys.argv) >= 3 and sys.argv[1] == "--worker":
        worker_side(int(sys.argv[2]))
    else:
        host(sys.argv[1], sys.argv[2:])
