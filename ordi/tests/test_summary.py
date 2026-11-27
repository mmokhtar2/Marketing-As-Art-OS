"""The plain summary: templated, backed by the result, and free of wording the result has not earned."""
import copy

import pytest
from pydantic import ValidationError

from ordi.core import explain, explain_guard, summary, wording
from ordi.core.schema import ResultContract
from ordi.tests.problems import alloc, con, resource, roster, run, shift, textbook_lp
from ordi.tests.series import dated, forecast, simulate


@pytest.fixture(scope="module")
def optimal():
    items, constraints = textbook_lp()
    return alloc(items, constraints)


def text_of(result, part=None):
    parts = [part] if part else summary.PARTS
    return " ".join(line for name in parts for line in result["plain_summary"][name])


def assert_summarised(result):
    ResultContract.model_validate(result)
    written = result["plain_summary"]
    assert set(written) == set(summary.PARTS) and all(written[part] for part in summary.PARTS)
    assert explain_guard.summary_problems(result) == []


def test_a_result_says_what_it_shows_what_to_decide_and_what_to_check(optimal):
    assert_summarised(optimal)
    assert "36" in text_of(optimal, "shows") and "“y”" in text_of(optimal, "decide")
    assert "treated as exact" in text_of(optimal, "check")


@pytest.mark.parametrize("make", [
    lambda: alloc([{"id": "a", "value": 1}], [con("a", "<=", 1), con("b", ">=", 2)]),
    lambda: alloc([{"id": "x", "value": 1}], [con("f", ">=", 1)]),
    lambda: run("allocate"),
    lambda: roster([resource("ana"), shift("s", 0, 8)]),
    lambda: roster([resource("ana"), shift("s", 0, 8, required=2)]),
    lambda: forecast(dated([float(i % 7) + 1 for i in range(60)]), horizon=3),
    lambda: simulate({"variables": {"x": {"distribution": "normal", "mean": 5, "std": 1}},
                      "metric": {"name": "m", "expression": "x"}}),
], ids=["infeasible", "unbounded", "insufficient", "roster", "infeasible_roster", "forecast", "simulate"])
def test_every_kind_of_result_is_summarised_from_its_own_facts(make):
    assert_summarised(make())


def test_a_capability_without_decisions_has_no_summary():
    assert run("hello", dataset=[{"a": 1}])["plain_summary"] is None


@pytest.mark.parametrize("change,reason", [
    (lambda s: s["shows"].__setitem__(0, s["shows"][0].replace("36", "42")), "number"),
    (lambda s: s["decide"].__setitem__(0, s["decide"][0].replace("“y”", "“z”")), "name"),
    (lambda s: s["check"].append("This plan is the best choice for the business."), "unsupported"),
    (lambda s: s["shows"].append("The plan raised sales because of the budget."), "causal"),
    (lambda s: s["shows"].append("It beats your current process."), "comparison wording"),
    (lambda s: s["check"].pop(), "not the one the templates give"),
])
def test_free_or_unbacked_text_is_rejected_by_the_guard_and_the_contract(optimal, change, reason):
    result = copy.deepcopy(optimal)
    change(result["plain_summary"])
    assert any(reason in p for p in explain_guard.summary_problems(result)), explain_guard.summary_problems(result)
    with pytest.raises(ValidationError):
        ResultContract.model_validate(result)


@pytest.mark.parametrize("part", summary.PARTS)
def test_each_part_must_say_something(optimal, part):
    result = copy.deepcopy(optimal)
    result["plain_summary"][part] = []
    with pytest.raises(ValidationError):
        ResultContract.model_validate(result)


def test_a_summary_cannot_vouch_for_its_own_numbers(optimal):
    result = copy.deepcopy(optimal)
    result["plain_summary"]["check"].append("The margin of error is 17.")
    assert any("17" in p for p in explain_guard.summary_problems(result))


def test_a_rejected_summary_is_left_out_rather_than_shown(optimal, monkeypatch):
    wrong = {"shows": ["It earns 999."], "decide": ["x"], "check": ["y"]}
    monkeypatch.setattr(summary, "build", lambda result: wrong)
    assert summary.render(optimal) is None


def test_the_summary_words_nothing_causal_for_a_result_that_did_not_earn_it(optimal):
    assert not wording.claims(optimal["plain_summary"])


# ── no sentence runs from a figure to the same figure ──
def test_a_spread_of_nothing_is_said_in_words_not_as_a_range_from_zero_to_zero():
    result = simulate({"variables": {"x": {"distribution": "fixed", "value": 0}},
                       "metric": {"name": "m", "expression": "x"}})
    text = result["explanation"] + "\n" + text_of(result)
    assert "from 0 to 0" not in text and "between 0 and 0" not in text
    assert "almost every sample has that same value" in result["explanation"]
    assert "does not differ from the median" in result["explanation"]
    assert "Almost every one of" in text
    assert_summarised(result)


def test_a_spread_that_exists_is_still_given_as_a_range():
    result = simulate({"variables": {"x": {"distribution": "uniform", "low": 0, "high": 1}},
                       "metric": {"name": "m", "expression": "x"}})
    assert "the central range of samples runs from" in result["explanation"]
    assert "samples fall between" in text_of(result)


def test_a_forecast_without_spread_says_so():
    result = forecast(dated([4.0] * 60), horizon=2)
    text = result["explanation"] + "\n" + text_of(result)
    assert "between 4 and 4" not in text and "from 4 to 4" not in text
    assert "with no spread at the 95 percent level" in result["explanation"]
    assert_summarised(result)


@pytest.mark.parametrize("low,high,spread", [(0.0, 0.0, False), (0.0, 1e-9, False), (0.0, 0.001, True)])
def test_spread_is_judged_on_the_figures_as_printed(low, high, spread):
    assert explain.span(low, high) is spread
