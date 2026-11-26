"""Cases found by reviewing route and predict after they first passed."""
import re

import pytest

from ordi.core import explain_guard
from ordi.core.errors import InputError
from ordi.tests.routing import depot, matrix, route, stop, vehicle
from ordi.tests.tabular import interaction, predict


# ── route ──
def test_the_explanation_says_when_a_default_speed_was_used():
    result = route([depot(lat=0.0, lon=0.0), vehicle("v"), stop("a", lat=0.1, lon=0.0)])
    assert "Template default settings were used; check them before relying on this." in result["explanation"]
    assert explain_guard.problems(result["explanation"], result) == []


def test_a_matrix_with_a_distance_from_a_place_to_itself_is_read_as_zero():
    table = {"ids": ["hub", "a"], "distance": [[50, 5], [5, 50]], "time": [[50, 5], [5, 50]]}
    result = route([depot(), vehicle("v", max_distance=10, shift=[0, 10]), stop("a")], matrix=table)
    assert result["status"] == "succeeded" and result["outputs"]["totals"]["distance"] == 10


def test_a_shortcut_through_a_stop_is_not_mistaken_for_infeasibility():
    # Going straight between the depots takes too long; going by way of the stop does not.
    table = {"ids": ["a", "b", "s"], "distance": [[0, 100, 1], [100, 0, 1], [1, 1, 0]],
             "time": [[0, 100, 1], [100, 0, 1], [1, 1, 0]]}
    result = route([depot("a"), depot("b"), vehicle("v", start_depot="a", end_depot="b", shift=[0, 10]), stop("s")],
                   matrix=table)
    assert result["status"] == "succeeded", result["outputs"]
    assert [x["stop"] for x in result["outputs"]["routes"][0]["stops"]] == ["s"]
    assert not any("Not used" in u for u in result["unknowns"])


def test_a_vehicle_that_cannot_leave_before_its_depot_closes_serves_nothing():
    result = route([depot(window=[0, 10]), vehicle("v", shift=[20, 200]), stop("a")],
                   matrix=matrix({"hub": (0, 0), "a": (0, 3)}))
    assert result["status"] == "infeasible"
    assert result["outputs"]["partial_plan"]["routes"] == []


def test_every_search_after_the_first_fits_inside_the_job_timeout(monkeypatch):
    from ordi.capabilities.route import solve

    limits = []
    real = solve.search

    def watched(problem, **kwargs):
        limits.append(kwargs["time_limit"])
        found = real(problem, **{**kwargs, "time_limit": min(kwargs["time_limit"], 2)})
        if kwargs.get("start") is None:
            found.routes = {v: [] for v in found.routes}
        return found

    monkeypatch.setattr(solve, "search", watched)
    route([depot(), vehicle("v"), stop("a")], matrix=matrix({"hub": (0, 0), "a": (0, 3)}), time_limit_s=60)
    longest = limits[0] + solve.PROOF_LIMIT_S + sum(limits[1:]) + solve.DIAGNOSIS_LIMIT_S
    assert longest <= 110, (limits, longest)


def test_the_search_budget_follows_the_number_of_stops():
    rows = [depot()] + [vehicle(f"v{i}") for i in range(60)] + [stop("a")]
    outputs = route(rows, matrix=matrix({"hub": (0, 0), "a": (0, 3)}))["outputs"]
    assert outputs["search"]["solution_limit"] == 2000


# ── predict ──
def test_times_are_reported_in_one_format_whatever_was_sent():
    rows = interaction()
    for i, row in enumerate(rows):
        row["date"] += "T12:00:00Z" if i % 2 else "T12:00:00+00:00"
    split = predict(rows)["outputs"]["split"]
    for name in ("train", "tuning", "test"):
        for end in ("from", "to"):
            assert re.fullmatch(r"\d{4}-\d\d-\d\dT12:00:00", split[name][end]), split[name]


def test_a_table_too_large_for_the_job_memory_is_refused_with_the_limit(monkeypatch):
    from ordi.capabilities.predict import inputs

    assert inputs.MAX_CELLS == 2_000_000
    monkeypatch.setattr(inputs, "MAX_CELLS", 1000)
    with pytest.raises(InputError, match="1000"):
        predict(interaction())


def test_columns_are_chosen_from_the_training_period_alone():
    rows = interaction()
    for i, row in enumerate(rows):
        row["filled_later"] = None if i < 720 else i % 7
        row["varies_later"] = 1 if i < 720 else i % 7
    outputs = predict(rows)["outputs"]
    left_out = {c["column"]: c["reason"] for c in outputs["excluded"]}
    assert "training period" in left_out["filled_later"]
    assert "same value in every training row" in left_out["varies_later"]
    assert not {"filled_later", "varies_later"} & set(outputs["features_used"])


def test_a_column_filled_on_a_handful_of_rows_is_not_called_a_leak():
    rows = interaction()
    rows[0].update(rare=5, churned=1)
    rows[1].update(rare=1, churned=0)
    result = predict(rows)
    assert "rare" not in [c["column"] for c in result["outputs"]["leakage"]["rejected"]]


def test_a_missing_library_is_named_without_internal_detail(monkeypatch):
    import sys

    monkeypatch.setitem(sys.modules, "xgboost", None)
    reason = predict(interaction())["outputs"]["fallback_reason"]
    assert re.search(r"\((ImportError|ModuleNotFoundError)\)", reason), reason
    assert "sys.modules" not in reason
