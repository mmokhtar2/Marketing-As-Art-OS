"""Schema contract test run against every registered capability (plan section 8)."""
import pytest

from ordi.core import explain_guard, registry
from ordi.core.audit import dataset_hash
from ordi.core.schema import ResultContract


def job(capability="hello", **overrides) -> dict:
    base = {"id": "22222222-2222-2222-2222-222222222222", "capability": capability,
            "industry": "logistics_supply_chain", "params": {}, "dataset": []}
    base.update(overrides)
    return base


@pytest.mark.parametrize("capability", registry.names())
def test_every_capability_returns_the_contract_for_its_job(capability):
    result = ResultContract.model_validate(registry.run(job(capability)))
    assert result.job_id == "22222222-2222-2222-2222-222222222222"
    assert result.capability == capability
    assert result.industry == "logistics_supply_chain"
    assert result.method.version
    if capability == "hello":
        assert result.explanation is None
    else:                                      # templated from solver facts; no LLM in the worker
        assert explain_guard.problems(result.explanation, result.model_dump(mode="json")) == []


def test_exactly_the_phase_4_capabilities_are_registered():
    assert registry.names() == ["allocate", "causal", "forecast", "hello", "predict", "route", "schedule",
                                "simulate"]


def test_hello_reports_what_it_received():
    rows = [{"v": 1}, {"v": 2}, {"v": 3}]
    result = registry.run(job(dataset=rows, params={"seed": 7}))
    assert result["status"] == "succeeded"
    assert result["outputs"] == {"message": "hello from ordi", "rows_received": 3}
    assert result["inputs"]["row_count"] == 3
    assert result["inputs"]["dataset_hash"] == dataset_hash(rows)
    assert result["uncertainty"]["seed"] == 7
    assert result["provenance"] == "measured"


def test_a_job_with_null_params_and_dataset_still_runs():
    assert registry.run(job(params=None, dataset=None))["outputs"]["rows_received"] == 0


def test_unknown_capability_is_refused():
    with pytest.raises(registry.UnknownCapability):
        registry.run(job("optimise_everything"))


def test_a_result_for_another_job_is_refused(monkeypatch):
    real = registry.REGISTRY["hello"]

    def wrong_job(context):
        result = real.run(context)
        return result.model_copy(update={"job_id": "someone-else"})

    monkeypatch.setitem(registry.REGISTRY, "hello",
                        registry.Capability("hello", real.version, wrong_job))
    with pytest.raises(ValueError, match="job_id"):
        registry.run(job())


def test_a_result_that_breaks_the_contract_is_refused(monkeypatch):
    real = registry.REGISTRY["hello"]

    def no_solver_status(context):
        result = real.run(context)
        # model_copy skips validation, as a careless capability could.
        return result.model_copy(update={"uncertainty": type(result.uncertainty)()})

    monkeypatch.setitem(registry.REGISTRY, "hello",
                        registry.Capability("hello", real.version, no_solver_status))
    with pytest.raises(ValueError, match="uncertainty"):
        registry.run(job())
