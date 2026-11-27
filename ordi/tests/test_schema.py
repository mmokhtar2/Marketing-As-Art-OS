"""The result contract (plan section 4). Every capability returns exactly this shape."""
import math

import pytest
from pydantic import ValidationError

from ordi.core.schema import ResultContract

CONTRACT_FIELDS = {
    "job_id", "capability", "industry", "status", "inputs", "assumptions", "constraints",
    "method", "outputs", "uncertainty", "data_sufficiency", "fallback_used", "unknowns",
    "provenance", "explanation",
}
# Added by phase 5C. They default to None so that results stored before them stay valid; every field above is still
# required. Their own rules are tested in test_comparison.py and test_summary.py.
LATER_FIELDS = {"comparison", "plain_summary"}


def valid(**overrides) -> dict:
    base = {
        "job_id": "11111111-1111-1111-1111-111111111111",
        "capability": "hello",
        "industry": "ecommerce_retail",
        "status": "succeeded",
        "inputs": {"data_window": None, "row_count": 2, "dataset_hash": "abc"},
        "assumptions": [],
        "constraints": [],
        "method": {"name": "hello", "version": "0.1.0", "solver_status": "not_applicable"},
        "outputs": {"rows_received": 2},
        "uncertainty": {"n_samples": 2, "seed": 0},
        "data_sufficiency": {"level": "sufficient", "checks": []},
        "fallback_used": False,
        "unknowns": [],
        "provenance": "measured",
        "explanation": None,
    }
    base.update(overrides)
    return base


def test_contract_has_exactly_the_fields_in_the_plan():
    assert set(ResultContract.model_fields) == CONTRACT_FIELDS | LATER_FIELDS
    assert {n for n, f in ResultContract.model_fields.items() if not f.is_required()} == LATER_FIELDS


def test_the_later_fields_default_to_none():
    result = ResultContract.model_validate(valid())
    assert result.comparison is None and result.plain_summary is None


def test_a_complete_result_is_accepted():
    assert ResultContract.model_validate(valid()).status == "succeeded"


@pytest.mark.parametrize("field", sorted(CONTRACT_FIELDS))
def test_no_field_may_be_omitted(field):
    data = valid()
    del data[field]
    with pytest.raises(ValidationError):
        ResultContract.model_validate(data)


def test_unknown_fields_are_rejected():
    with pytest.raises(ValidationError):
        ResultContract.model_validate(valid(confidence=0.99))


def test_unknown_status_and_provenance_are_rejected():
    with pytest.raises(ValidationError):
        ResultContract.model_validate(valid(status="running"))
    with pytest.raises(ValidationError):
        ResultContract.model_validate(valid(provenance="guessed"))


@pytest.mark.parametrize("solver_status", [None, "", "   "])
def test_output_without_solver_status_is_rejected(solver_status):
    method = {"name": "hello", "version": "0.1.0", "solver_status": solver_status}
    with pytest.raises(ValidationError, match="solver_status"):
        ResultContract.model_validate(valid(method=method))


@pytest.mark.parametrize("uncertainty", [{}, {"intervals": []}, {"scenarios": []}])
def test_output_without_uncertainty_is_rejected(uncertainty):
    with pytest.raises(ValidationError, match="uncertainty"):
        ResultContract.model_validate(valid(uncertainty=uncertainty))


def test_succeeded_without_outputs_is_rejected():
    with pytest.raises(ValidationError, match="outputs"):
        ResultContract.model_validate(valid(outputs={}))


def test_insufficient_data_carries_no_outputs():
    ok = valid(status="insufficient_data", outputs={}, uncertainty={},
               method={"name": "hello", "version": "0.1.0", "solver_status": None},
               data_sufficiency={"level": "insufficient", "checks": []},
               unknowns=["Provide at least 12 points"])
    assert ResultContract.model_validate(ok).outputs == {}
    with pytest.raises(ValidationError, match="insufficient_data"):
        ResultContract.model_validate(valid(
            status="insufficient_data", data_sufficiency={"level": "insufficient", "checks": []}))
    with pytest.raises(ValidationError, match="insufficient_data"):
        ResultContract.model_validate(dict(ok, data_sufficiency={"level": "limited", "checks": []}))


@pytest.mark.parametrize("capability", ["forecast", "simulate"])
def test_forecasts_and_simulations_are_always_model_generated(capability):
    with pytest.raises(ValidationError, match="model_generated"):
        ResultContract.model_validate(valid(capability=capability, provenance="measured"))
    ResultContract.model_validate(valid(capability=capability, provenance="model_generated"))


def test_scenarios_are_always_model_generated():
    with pytest.raises(ValidationError, match="model_generated"):
        ResultContract.model_validate(valid(uncertainty={"scenarios": [{"name": "stress"}]}))


@pytest.mark.parametrize("bad", [math.nan, math.inf, -math.inf])
def test_non_finite_numbers_are_rejected(bad):
    with pytest.raises(ValidationError, match="finite"):
        ResultContract.model_validate(valid(outputs={"values": [{"x": bad}]}))
