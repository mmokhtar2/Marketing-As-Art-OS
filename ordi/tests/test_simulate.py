"""simulate: distributions against theory, determinism by seed, stress tests, tail risk and sensitivity."""
import copy
import math

import numpy as np
import pytest
from scipy import stats

from ordi.capabilities.simulate import check
from ordi.core import explain_guard
from ordi.core.errors import InputError
from ordi.core.schema import ResultContract
from ordi.tests.series import simulate

NORMAL = {"distribution": "normal", "mean": 100, "std": 10}


def run(variables, metric, **extra):
    return simulate({"variables": variables, "metric": {"name": "result", "expression": metric}, **extra})


def base(result):
    return result["outputs"]["base"]


def test_a_normal_variable_matches_its_theoretical_percentiles():
    result = run({"x": NORMAL}, "x", n_samples=200_000, seed=3)
    assert base(result)["mean"] == pytest.approx(100, abs=0.1)
    assert base(result)["std"] == pytest.approx(10, abs=0.1)
    for key, q in (("p5", 0.05), ("p50", 0.5), ("p95", 0.95)):
        assert base(result)["percentiles"][key] == pytest.approx(stats.norm.ppf(q, 100, 10), abs=0.15)
    tail = result["outputs"]["tail"]
    expected = 100 - 10 * stats.norm.pdf(stats.norm.ppf(0.05)) / 0.05
    assert tail["side"] == "lower" and tail["conditional_mean"] == pytest.approx(expected, abs=0.2)
    assert tail["value_at_level"] == base(result)["percentiles"]["p5"]


@pytest.mark.parametrize("spec,mean", [
    ({"distribution": "uniform", "low": 2, "high": 6}, 4.0),
    ({"distribution": "triangular", "low": 0, "mode": 3, "high": 9}, 4.0),
    ({"distribution": "lognormal", "mean_log": 0, "std_log": 0.5}, math.exp(0.125)),
    ({"distribution": "discrete", "values": [0, 10], "probabilities": [0.7, 0.3]}, 3.0),
    ({"distribution": "fixed", "value": 8}, 8.0),
])
def test_each_distribution_has_the_right_mean(spec, mean):
    assert base(run({"x": spec}, "x", n_samples=100_000))["mean"] == pytest.approx(mean, abs=0.05)


def test_expressions_combine_variables():
    result = run({"price": {"distribution": "fixed", "value": 5}, "demand": {"distribution": "fixed", "value": 30},
                  "stock": {"distribution": "fixed", "value": 20}},
                 {"op": "sub", "args": [{"op": "mul", "args": ["price", {"op": "min", "args": ["demand", "stock"]}]},
                                        {"op": "div", "args": [{"op": "add", "args": ["stock", 10]}, 3]}]})
    assert base(result)["mean"] == pytest.approx(90)


def test_correlation_is_reproduced():
    low = run({"a": NORMAL, "b": NORMAL}, {"op": "add", "args": ["a", "b"]}, n_samples=100_000,
              correlations=[{"a": "a", "b": "b", "rho": -0.8}])
    assert base(low)["std"] == pytest.approx(math.sqrt(200 * (1 - 0.8)), abs=0.1)


def test_the_same_seed_reproduces_the_result_and_another_seed_does_not():
    args = ({"x": NORMAL}, "x")
    assert run(*args, seed=5) == run(*args, seed=5)
    assert base(run(*args, seed=5))["mean"] != base(run(*args, seed=6))["mean"]
    assert run(*args, seed=5)["uncertainty"]["seed"] == 5


def test_variable_order_in_the_request_does_not_change_the_samples():
    metric = {"op": "sub", "args": ["a", "b"]}
    one = run({"a": NORMAL, "b": {"distribution": "uniform", "low": 0, "high": 1}}, metric)
    two = run({"b": {"distribution": "uniform", "low": 0, "high": 1}, "a": NORMAL}, metric)
    assert base(one) == base(two)


def test_stress_scenarios_use_the_same_draws_so_their_effect_is_exact():
    result = run({"x": NORMAL, "y": NORMAL}, {"op": "add", "args": ["x", "y"]}, scenarios=[
        {"name": "shock", "changes": {"x": {"shift": -25}}},
        {"name": "slump", "changes": {"y": {"scale": 0.5}}},
        {"name": "replaced", "changes": {"x": {"distribution": "fixed", "value": 0}}}])
    rows = {s["name"]: s for s in result["outputs"]["scenarios"]}
    assert rows["shock"]["change_in_mean"] == pytest.approx(-25, abs=1e-9)
    assert rows["slump"]["change_in_mean"] == pytest.approx(-50, abs=0.5)
    assert rows["replaced"]["mean"] == pytest.approx(100, abs=0.5)
    assert rows["shock"]["percentiles"]["p5"] == pytest.approx(base(result)["percentiles"]["p5"] - 25, abs=1e-9)


def test_sensitivity_ranks_the_variables_by_their_effect():
    result = run({"big": {"distribution": "normal", "mean": 0, "std": 50}, "small": {"distribution": "normal",
                  "mean": 0, "std": 1}, "flat": {"distribution": "fixed", "value": 3},
                  "negative": {"distribution": "normal", "mean": 0, "std": 10}},
                 {"op": "sub", "args": [{"op": "add", "args": ["big", "small", "flat"]}, "negative"]})
    ranked = result["outputs"]["sensitivity"]
    assert [r["variable"] for r in ranked] == ["big", "negative", "small", "flat"]
    swing = {r["variable"]: r for r in ranked}
    z = stats.norm.ppf(0.9)
    assert swing["big"]["swing"] == pytest.approx(100 * z, abs=1e-6)
    assert swing["negative"]["rank_correlation"] < 0 < swing["big"]["rank_correlation"]
    assert swing["flat"]["swing"] == 0 and swing["flat"]["rank_correlation"] == 0


def test_thresholds_report_probabilities_and_the_upper_tail_can_be_the_bad_one():
    result = run({"x": NORMAL}, "x", n_samples=100_000, worse="higher",
                 thresholds=[{"name": "over", "op": ">", "value": 110}, {"name": "under", "op": "<", "value": 100}])
    probability = {t["name"]: t["probability"] for t in result["outputs"]["thresholds"]}
    assert probability["over"] == pytest.approx(1 - stats.norm.cdf(1), abs=0.01)
    assert probability["under"] == pytest.approx(0.5, abs=0.01)
    tail = result["outputs"]["tail"]
    assert tail["side"] == "upper" and tail["value_at_level"] == base(result)["percentiles"]["p95"]
    assert tail["conditional_mean"] >= tail["value_at_level"]


# ── history and assumptions (plan section 5) ──
def history(n):
    return [{"demand": float(i % 10)} for i in range(n)]


BOOT = {"variables": {"d": {"distribution": "bootstrap", "column": "demand"}},
        "metric": {"name": "demand", "expression": "d"}}


def test_a_history_is_resampled_and_says_how_much_it_had():
    result = simulate({**BOOT, "n_samples": 50_000}, history(40))
    assert base(result)["mean"] == pytest.approx(4.5, abs=0.1)
    assert base(result)["min"] >= 0 and base(result)["max"] <= 9
    assert result["data_sufficiency"]["level"] == "sufficient"


@pytest.mark.parametrize("count,status,level", [(11, "insufficient_data", "insufficient"),
                                                (12, "succeeded", "limited"), (24, "succeeded", "sufficient")])
def test_a_fitted_variable_needs_enough_history(count, status, level):
    result = simulate({**BOOT}, history(count))
    assert (result["status"], result["data_sufficiency"]["level"]) == (status, level)
    if status != "succeeded":
        assert result["outputs"] == {} and any("demand" in u for u in result["unknowns"])


def test_supplied_ranges_are_flagged_as_assumptions():
    result = run({"x": NORMAL}, "x")
    assert result["data_sufficiency"]["level"] == "limited"
    assert any("“x”" in a and "not observed" in a for a in result["assumptions"])


@pytest.mark.parametrize("params", [{}, {"variables": {"x": NORMAL}}, {"metric": {"name": "m", "expression": "x"}}])
def test_without_variables_or_a_metric_there_is_nothing_to_simulate(params):
    result = simulate(params)
    assert (result["status"], result["outputs"]) == ("insufficient_data", {}) and result["unknowns"]


@pytest.mark.parametrize("variables,metric,extra,message", [
    ({"x": {"distribution": "cauchy"}}, "x", {}, "distribution"),
    ({"x": {"distribution": "normal", "mean": 0, "std": -1}}, "x", {}, "std"),
    ({"x": {"distribution": "uniform", "low": 5, "high": 1}}, "x", {}, "high"),
    ({"x": {"distribution": "triangular", "low": 0, "mode": 9, "high": 5}}, "x", {}, "mode"),
    ({"x": {"distribution": "discrete", "values": [1], "probabilities": [0.4]}}, "x", {}, "probabilities"),
    ({"x": NORMAL}, "y", {}, "unknown variable"),
    ({"x": NORMAL}, {"op": "pow", "args": ["x", 2]}, {}, "op"),
    ({"x": NORMAL}, "__import__('os')", {}, "unknown variable"),
    ({"x": NORMAL}, {"op": "div", "args": ["x", 0]}, {}, "finite"),
    ({"x": NORMAL}, "x", {"n_samples": 10}, "n_samples"),
    ({"x": NORMAL}, "x", {"n_samples": 10_000_000}, "n_samples"),
    ({"x": NORMAL}, "x", {"scenarios": [{"name": "s", "changes": {"z": {"shift": 1}}}]}, "unknown variable"),
    ({"x": NORMAL, "y": NORMAL}, "x", {"correlations": [{"a": "x", "b": "y", "rho": 2}]}, "rho"),
    ({"x": NORMAL, "y": NORMAL, "z": NORMAL}, "x", {"correlations": [
        {"a": "x", "b": "y", "rho": 0.9}, {"a": "y", "b": "z", "rho": 0.9}, {"a": "x", "b": "z", "rho": -0.9}]},
     "positive definite"),
])
def test_malformed_input_is_an_error(variables, metric, extra, message):
    with pytest.raises(InputError, match=message):
        run(variables, metric, **extra)


def test_a_deeply_nested_expression_is_refused():
    metric = "x"
    for _ in range(40):
        metric = {"op": "add", "args": [metric, 1]}
    with pytest.raises(InputError, match="nested"):
        run({"x": NORMAL}, metric)


def test_the_result_is_complete_model_generated_and_explained():
    result = run({"x": NORMAL}, "x", scenarios=[{"name": "shock", "changes": {"x": {"shift": -5}}}],
                 thresholds=[{"name": "low", "op": "<", "value": 90}])
    ResultContract.model_validate(result)
    assert result["provenance"] == "model_generated"
    assert result["uncertainty"]["n_samples"] == 10_000 and result["uncertainty"]["scenarios"]
    assert result["assumptions"] and result["unknowns"] and result["constraints"]
    assert explain_guard.problems(result["explanation"], result) == []
    assert "“shock”" in result["explanation"] and "optimal" not in result["explanation"]
    assert explain_guard.problems(result["explanation"].replace("10000", "10001", 1), result)
    assert not any(isinstance(v, np.generic) for v in base(result)["percentiles"].values())


@pytest.mark.parametrize("mutate,expected", [
    (lambda o: None, None),
    (lambda o: o["base"]["percentiles"].update(p5=1e9), "percentiles"),
    (lambda o: o["tail"].update(conditional_mean=1e9), "tail"),
    (lambda o: o["sensitivity"].reverse(), "ranking"),
    (lambda o: o["base"].update(mean=1e9), "mean"),
])
def test_the_checker_rejects_inconsistent_statistics(mutate, expected):
    out = copy.deepcopy(run({"x": NORMAL, "y": {"distribution": "uniform", "low": 0, "high": 1}},
                            {"op": "add", "args": ["x", "y"]})["outputs"])
    mutate(out)
    found = check.violations(out)
    assert found == [] if expected is None else any(expected in v for v in found), found


def test_restating_a_distribution_in_a_scenario_changes_nothing():
    # The scenario must reuse the same draws, or noise would look like a stress effect.
    result = run({"x": NORMAL, "y": NORMAL}, {"op": "add", "args": ["x", "y"]},
                 scenarios=[{"name": "same", "changes": {"x": NORMAL}}])
    same = result["outputs"]["scenarios"][0]
    assert same["change_in_mean"] == 0 and same["percentiles"] == base(result)["percentiles"]
