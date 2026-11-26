"""causal through the real worker process, including its time and memory limits."""
import pytest

from ordi.core.schema import ResultContract
from ordi.datasets.synthetic import sample
from ordi.tests.test_worker import MemoryQueue, drive, make_worker  # noqa: F401 (fixture)


def queued(n=1):
    made = sample("ecommerce_retail", "promotion_lift", seed=2)
    return {"id": f"00000000-0000-0000-0000-{n:012d}", "capability": "causal", "industry": "ecommerce_retail",
            "params": made["params"], "dataset": made["dataset"]}


def test_the_worker_runs_a_causal_job_inside_its_default_limits(make_worker):  # noqa: F811
    queue = MemoryQueue(queued())
    drive(make_worker(queue), lambda: queue.finished, timeout=150)
    done = queue.finished[0]
    assert (done["status"], done["error"]) == ("succeeded", None), done
    result = ResultContract.model_validate(done["result"])
    assert result.outputs["claim"] == "causal" and result.explanation


def test_the_memory_limit_stops_a_causal_job(make_worker):  # noqa: F811
    queue = MemoryQueue(queued())
    drive(make_worker(queue, max_memory_mb=100), lambda: queue.finished, timeout=90)
    assert (queue.finished[0]["status"], queue.finished[0]["error"]) == ("failed", "memory_limit_exceeded")


@pytest.mark.parametrize("timeout_s", [0.2, 3])
def test_the_time_limit_stops_a_causal_job(make_worker, timeout_s):  # noqa: F811
    job = queued()
    job["dataset"] = job["dataset"] * 20                      # 30,000 rows: far more than 3 s of work
    for i, row in enumerate(job["dataset"]):
        job["dataset"][i] = {**row, "id": str(i)}
    queue = MemoryQueue(job)
    worker = make_worker(queue, job_timeout_s=timeout_s)
    drive(worker, lambda: queue.finished, timeout=90)
    assert (queue.finished[0]["status"], queue.finished[0]["error"]) == ("failed", "timeout")
    assert queue.released == [] and worker.active_count == 0
