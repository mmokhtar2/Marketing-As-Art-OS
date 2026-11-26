"""forecast and simulate through the real worker process, including its time and memory limits."""
import pytest

from ordi.core.schema import ResultContract
from ordi.datasets.synthetic import sample
from ordi.tests.test_worker import MemoryQueue, drive, make_worker  # noqa: F401 (fixture)


def queued(industry, model, n=1, **params):
    made = sample(industry, model, seed=2)
    return {"id": f"00000000-0000-0000-0000-{n:012d}", "capability": made["capability"], "industry": industry,
            "params": {**made["params"], **params}, "dataset": made["dataset"]}


@pytest.mark.parametrize("industry,model", [("ecommerce_retail", "demand_forecast"),
                                            ("financial_services", "liquidity_stress")])
def test_the_worker_runs_each_capability_without_any_model_installed(make_worker, industry, model):  # noqa: F811
    queue = MemoryQueue(queued(industry, model))
    drive(make_worker(queue), lambda: queue.finished, timeout=150)
    done = queue.finished[0]
    assert (done["status"], done["error"]) == ("succeeded", None), done
    result = ResultContract.model_validate(done["result"])
    assert result.explanation and result.provenance == "model_generated"
    if result.capability == "forecast":
        assert result.outputs["chronos"]["status"] == "unavailable"


@pytest.mark.parametrize("industry,model", [("ecommerce_retail", "demand_forecast"),
                                            ("financial_services", "liquidity_stress")])
def test_the_memory_limit_stops_a_job(make_worker, industry, model):  # noqa: F811
    queue = MemoryQueue(queued(industry, model))
    drive(make_worker(queue, max_memory_mb=40), lambda: queue.finished, timeout=60)
    assert (queue.finished[0]["status"], queue.finished[0]["error"]) == ("failed", "memory_limit_exceeded")


@pytest.mark.parametrize("industry,model", [("ecommerce_retail", "demand_forecast"),
                                            ("financial_services", "liquidity_stress")])
def test_the_time_limit_stops_a_job(make_worker, industry, model):  # noqa: F811
    queue = MemoryQueue(queued(industry, model))
    drive(make_worker(queue, job_timeout_s=0.2), lambda: queue.finished, timeout=60)
    assert (queue.finished[0]["status"], queue.finished[0]["error"]) == ("failed", "timeout")
    assert queue.released == []
