"""Inputs at the edges of both models."""
import pytest

from ordi.core.errors import InputError
from ordi.tests.problems import alloc, con, intervals, resource, roster, shift, task


def values(result):
    return {a["id"]: a["value"] for a in result["outputs"]["allocation"]}


def test_an_item_outside_every_constraint_and_the_objective_still_respects_its_bounds():
    items = [{"id": "x", "value": 1}, {"id": "idle", "value": 0, "lower": 5, "upper": 9},
             {"id": "owed", "value": 0, "lower": -9, "upper": -2}]
    result = alloc(items, [con("cap", "<=", 3, coefficients={"x": 1})])
    assert result["status"] == "succeeded"
    assert values(result)["x"] == 3 and 5 <= values(result)["idle"] <= 9 and -9 <= values(result)["owed"] <= -2


@pytest.mark.parametrize("kind", ["continuous", "integer"])
def test_an_objective_of_all_zeros_returns_any_feasible_plan(kind):
    result = alloc([{"id": "x", "value": 0, "type": kind, "upper": 9}], [con("floor", ">=", 2)])
    assert result["status"] == "succeeded" and values(result)["x"] >= 2
    assert result["outputs"]["objective"]["value"] == 0


def test_a_filtered_constraint_only_needs_its_field_on_the_items_it_covers():
    items = [{"id": "a", "value": 2, "group": "heavy", "weight": 2}, {"id": "b", "value": 1, "group": "light"}]
    result = alloc(items, [con("heavy_weight", "<=", 8, field="weight", where={"group": "heavy"}),
                           con("light_units", "<=", 3, where={"group": "light"})])
    assert result["status"] == "succeeded" and values(result) == {"a": 4, "b": 3}


def test_a_preference_for_a_shift_that_does_not_exist_is_an_error():
    with pytest.raises(InputError, match="unknown"):
        roster([resource("r", preferences={"nigth": 3}), shift("night", 0, 8)])


def test_a_horizon_that_is_too_short_is_named_in_the_conflict():
    result = intervals([resource("m"), task("long", 10)], horizon=5)
    assert result["status"] == "infeasible"
    assert {c["id"] for c in result["outputs"]["conflicting_constraints"]} == {"horizon", "mandatory:long"}
    assert result["outputs"]["partial_plan"]["unmet"][0]["demand"] == "long"


def test_the_checker_enforces_the_horizon():
    from ordi.capabilities.schedule import check

    rows = [resource("m"), task("t", 2)]
    outputs = {"assignments": [{"demand": "t", "resource": "m", "start": 4, "end": 6}], "partial": False,
               "objective": {"value": 0}}
    assert any("horizon" in v for v in check.violations(rows, {"problem": "intervals", "horizon": 5}, outputs))


def test_too_many_availability_windows_are_refused():
    windows = [[i * 10, i * 10 + 5] for i in range(201)]
    with pytest.raises(InputError, match="windows"):
        intervals([resource("m", available=windows), task("t", 1)])


def test_a_partial_plan_that_was_not_proven_best_says_so(monkeypatch):
    from ordi.capabilities.schedule import solve

    real = solve.partial_plan

    def unproven(*args, **kwargs):
        found = real(*args, **kwargs)
        found.coverage_proven = False
        return found

    monkeypatch.setattr(solve, "partial_plan", unproven)
    result = roster([resource("r"), shift("s", 0, 8, required=2)])
    assert any("may be possible to cover more" in u for u in result["unknowns"])


def test_floors_and_share_limits_are_worded_truthfully():
    items = [{"id": "a", "value": 2}, {"id": "b", "value": 1}]
    result = alloc(items, [con("budget", "<=", 10), con("floor_b", ">=", 1, coefficients={"b": 1}),
                           {"name": "a_share", "kind": "share", "where": {"id": "a"}, "sense": "<=", "share": 0.5},
                           con("easy_floor", ">=", 2)])
    text = result["explanation"]
    assert "unused" not in text and "“easy_floor” is not binding; its margin is 8." in text
    rows = {r["name"]: r for r in result["outputs"]["constraints"]}
    assert rows["a_share"]["share_limit"] == 0.5 and rows["budget"]["share_limit"] is None
    assert rows["a_share"]["binding"] and "one unit changes" in text
    assert "Raising the “a_share”" not in text and "“a_share” is at its limit." in text
