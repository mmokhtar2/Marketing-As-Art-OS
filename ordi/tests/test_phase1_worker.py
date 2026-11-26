"""The two optimization capabilities through the real worker: success, limits, rejection, and the real queue."""
import os
import subprocess
import sys
import time

import pytest

from ordi.core.schema import ResultContract
from ordi.datasets.synthetic import SAMPLES, sample
from ordi.tests import job_stubs
from ordi.tests.conftest import REPO
from ordi.tests.problems import alloc, con, hard_job_shop, textbook_lp
from ordi.tests.test_worker import MemoryQueue, drive, make_worker  # noqa: F401 (fixture)


def queued(industry, model, n=1):
    made = sample(industry, model, seed=2)
    return {"id": f"00000000-0000-0000-0000-{n:012d}", **{k: made[k] for k in
            ("capability", "industry", "params", "dataset")}}


@pytest.mark.parametrize("industry,model", [("ecommerce_retail", "stock_budget"),
                                            ("healthcare_operations", "nurse_roster")])
def test_the_worker_runs_each_capability(make_worker, industry, model):  # noqa: F811
    queue = MemoryQueue(queued(industry, model))
    drive(make_worker(queue), lambda: queue.finished, timeout=120)
    done = queue.finished[0]
    assert (done["status"], done["error"]) == ("succeeded", None), done
    assert ResultContract.model_validate(done["result"]).explanation


def test_an_infeasible_job_is_stored_as_infeasible(make_worker):  # noqa: F811
    items, _ = textbook_lp()
    job = {"id": "00000000-0000-0000-0000-000000000009", "capability": "allocate", "industry": "unit_test",
           "dataset": items, "params": {"objective": {"sense": "maximize", "field": "value"},
                                        "constraints": [con("a", "<=", 1), con("b", ">=", 2)]}}
    queue = MemoryQueue(job)
    drive(make_worker(queue), lambda: queue.finished, timeout=120)
    assert queue.finished[0]["status"] == "infeasible"
    assert queue.finished[0]["result"]["outputs"]["conflicting_constraints"]


def test_a_solve_that_fails_records_why_on_the_job(make_worker):  # noqa: F811
    job = {"id": "00000000-0000-0000-0000-000000000008", "capability": "allocate", "industry": "unit_test",
           "dataset": [{"id": "x", "value": 1}],
           "params": {"objective": {"sense": "maximize", "field": "value"}, "constraints": [con("f", ">=", 1)]}}
    queue = MemoryQueue(job)
    drive(make_worker(queue), lambda: queue.finished, timeout=120)
    assert (queue.finished[0]["status"], queue.finished[0]["error"]) == ("failed", "unbounded")


def test_a_long_solve_is_killed_at_the_job_timeout(make_worker):  # noqa: F811
    rows, params = hard_job_shop(tasks=600, machines=12)       # far more than 8 s of work
    job = {"id": "00000000-0000-0000-0000-000000000007", "capability": "schedule", "industry": "unit_test",
           "dataset": rows, "params": {"problem": "intervals", "time_limit_s": 25, **params}}
    queue = MemoryQueue(job)
    drive(make_worker(queue, job_timeout_s=8), lambda: queue.finished, timeout=60)
    assert (queue.finished[0]["status"], queue.finished[0]["error"]) == ("failed", "timeout")
    assert queue.released == []


def test_a_solve_over_the_memory_limit_is_killed(make_worker):  # noqa: F811
    queue = MemoryQueue(queued("ecommerce_retail", "stock_budget"))
    drive(make_worker(queue, max_memory_mb=40), lambda: queue.finished, timeout=60)
    assert (queue.finished[0]["status"], queue.finished[0]["error"]) == ("failed", "memory_limit_exceeded")


def test_a_rejected_solution_fails_the_job_without_a_retry(make_worker):  # noqa: F811
    queue = MemoryQueue(queued("ecommerce_retail", "stock_budget"))
    drive(make_worker(queue, target=job_stubs.tampered_solver), lambda: queue.finished, timeout=120)
    done = queue.finished[0]
    assert done["status"] == "failed" and done["result"] is None
    assert done["error"].startswith("SolutionRejected")
    assert queue.released == []


def test_every_sample_goes_through_the_real_queue_and_worker_process(db, postgrest, new_user, tmp_path):
    user = new_user()
    jobs = {}
    for industry, model in sorted(SAMPLES):
        made = sample(industry, model, seed=3)
        row = postgrest.run("POST", "rpc/ordi_enqueue_job", {}, {
            "p_user_id": user, "p_capability": made["capability"], "p_industry": industry,
            "p_params": made["params"], "p_dataset": made["dataset"], "p_max_queued": 50})[0]
        jobs[str(row["id"])] = (industry, model)
    environment = {k: v for k, v in os.environ.items() if not k.startswith("ORDI_")}
    environment.update(NEXT_PUBLIC_SUPABASE_URL=postgrest.url, SUPABASE_SECRET_KEY=postgrest.key,
                       ORDI_ENABLED="true", ORDI_POLL_INTERVAL_S="0.2")
    log = tmp_path / "worker.log"
    with log.open("w") as handle:
        process = subprocess.Popen([sys.executable, "-m", "ordi.worker.main"], cwd=REPO, env=environment,
                                   stdout=handle, stderr=subprocess.STDOUT)
        try:
            deadline = time.monotonic() + 180
            while db.execute("select count(*) as n from public.ordi_results").fetchone()["n"] < len(jobs):
                assert time.monotonic() < deadline, log.read_text(errors="replace")[-2000:]
                time.sleep(0.5)
        finally:
            process.kill()
            process.wait(30)
    for row in db.execute("select j.id, j.status, j.attempts, r.result from public.ordi_jobs j "
                          "join public.ordi_results r on r.job_id = j.id"):
        assert (row["status"], row["attempts"]) == ("succeeded", 1), jobs[str(row["id"])]
        assert ResultContract.model_validate(row["result"]).job_id == str(row["id"])
    assert postgrest.key not in log.read_text(errors="replace")
