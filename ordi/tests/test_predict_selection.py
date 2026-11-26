"""Which model predict picks on a 900-row table with 244 positives, and why (docs/ordi/phase3_selection.md).

A baseline result is legitimate when the signal is a straight line in the log-odds. It would be a defect if XGBoost
lost on a shape a straight line cannot express, or if a result hid why XGBoost was not used.
"""
import pytest

from ordi.tests.tabular import predict, signal_244

SEEDS = range(5)


def tuning(result):
    return {v["model"]: v["tuning_error"] for v in result["outputs"]["selection"]["values"]}


def labelled(rows):
    return [r["churned"] for r in rows if r["churned"] is not None]


@pytest.mark.parametrize("shape", ["linear", "nonlinear"])
def test_the_generated_table_has_900_labelled_rows_and_244_positives(shape):
    outcomes = labelled(signal_244(shape))
    assert (len(outcomes), sum(outcomes)) == (900, 244)


@pytest.mark.parametrize("seed", SEEDS)
def test_the_linear_baseline_wins_a_straight_line_signal_and_says_xgboost_lost(seed):
    result = predict(signal_244("linear", seed=seed))
    outputs, errors = result["outputs"], tuning(result)
    assert set(errors) == {"xgboost", "linear", "average"}          # XGBoost was fitted and measured
    assert errors["linear"] < errors["xgboost"] < errors["average"]  # it learned the signal, and still lost
    assert (outputs["model_used"], result["fallback_used"]) == ("linear", True)
    assert result["method"]["name"] == "ordi-linear-baseline"
    assert outputs["fallback_reason"] == "XGBoost did not beat the linear baseline on the tuning period"


@pytest.mark.parametrize("seed", SEEDS)
def test_xgboost_wins_a_signal_no_straight_line_can_express(seed):
    result = predict(signal_244("nonlinear", seed=seed))
    errors = tuning(result)
    assert errors["xgboost"] < 0.8 * errors["linear"]
    assert (result["outputs"]["model_used"], result["fallback_used"]) == ("xgboost", False)
    assert result["method"]["name"] == "xgboost" and result["outputs"]["fallback_reason"] is None
    later = {m["model"]: m["auc"] for m in result["outputs"]["metrics"]}
    assert later["xgboost"] > 0.9 and later["xgboost"] > later["linear"] + 0.2
