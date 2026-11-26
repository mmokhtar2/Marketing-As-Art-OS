"""route and predict through the real worker process, including its time and memory limits."""
import pytest

from ordi.core.schema import ResultContract
from ordi.datasets.synthetic import sample
from ordi.tests import job_stubs
from ordi.tests.routing import random_instance
from ordi.tests.test_worker import MemoryQueue, drive, make_worker  # noqa: F401 (fixture)

SAMPLES = [("logistics_supply_chain", "delivery_routes"), ("ecommerce_retail", "customer_churn")]


def queued(industry, model, n=1, **params):
    made = sample(industry, model, seed=2)
    return {"id": f"00000000-0000-0000-0000-{n:012d}", "capability": made["capability"], "industry": industry,
            "params": {**made["params"], **params}, "dataset": made["dataset"]}


@pytest.mark.parametrize("industry,model", SAMPLES)
def test_the_worker_runs_each_new_capability(make_worker, industry, model):  # noqa: F811
    queue = MemoryQueue(queued(industry, model))
    drive(make_worker(queue), lambda: queue.finished, timeout=150)
    done = queue.finished[0]
    assert (done["status"], done["error"]) == ("succeeded", None), done
    result = ResultContract.model_validate(done["result"])
    assert result.explanation and result.provenance == "model_generated"


@pytest.mark.parametrize("industry,model", SAMPLES)
def test_the_memory_limit_stops_a_job(make_worker, industry, model):  # noqa: F811
    queue = MemoryQueue(queued(industry, model))
    drive(make_worker(queue, max_memory_mb=40), lambda: queue.finished, timeout=60)
    assert (queue.finished[0]["status"], queue.finished[0]["error"]) == ("failed", "memory_limit_exceeded")


@pytest.mark.parametrize("industry,model", SAMPLES)
def test_the_time_limit_stops_a_job(make_worker, industry, model):  # noqa: F811
    queue = MemoryQueue(queued(industry, model))
    drive(make_worker(queue, job_timeout_s=0.2), lambda: queue.finished, timeout=60)
    assert (queue.finished[0]["status"], queue.finished[0]["error"]) == ("failed", "timeout")
    assert queue.released == []


def test_the_worker_stops_a_long_routing_search_at_the_job_timeout(make_worker):  # noqa: F811
    rows, params = random_instance(1, stops=200, vehicles=80, windows=False)
    job = {"id": "00000000-0000-0000-0000-000000000009", "capability": "route", "industry": "logistics_supply_chain",
           "params": {**params, "time_limit_s": 60, "solution_limit": 1_000_000}, "dataset": rows}
    queue = MemoryQueue(job)
    worker = make_worker(queue, job_timeout_s=12)
    drive(worker, lambda: queue.finished, timeout=90)
    assert (queue.finished[0]["status"], queue.finished[0]["error"]) == ("failed", "timeout")
    assert worker.active_count == 0


def test_a_routing_solver_that_lies_is_stopped_inside_the_job_process(make_worker):  # noqa: F811
    queue = MemoryQueue(queued("logistics_supply_chain", "delivery_routes"))
    drive(make_worker(queue, target=job_stubs.tampered_router), lambda: queue.finished, timeout=150)
    done = queue.finished[0]
    assert done["status"] == "failed" and done["result"] is None
    assert done["error"].startswith("SolutionRejected"), done["error"]
