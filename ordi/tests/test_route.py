"""route: vehicle routing with time windows and capacity, its independent checker and its diagnostics."""
import copy
import math
import time

import pytest

from ordi.core import explain_guard
from ordi.core.errors import InputError
from ordi.core.schema import ResultContract
from ordi.tests.routing import best_cost, depot, matrix, random_instance, route, stop, vehicle


def square():
    """Four stops at the corners of a square beside the depot; two vehicles that each carry two."""
    points = {"hub": (0, 0), "a": (0, 10), "b": (0, 20), "c": (10, 0), "d": (20, 0)}
    rows = [depot(), vehicle("v1", 2), vehicle("v2", 2)]
    rows += [stop(s) for s in "abcd"]
    return rows, {"matrix": matrix(points)}


def served(result):
    return [s["stop"] for r in result["outputs"]["routes"] for s in r["stops"]]


def assert_explained(result):
    ResultContract.model_validate(result)
    assert result["explanation"]
    assert explain_guard.problems(result["explanation"], result) == []


# ── known answers ──
def test_the_hand_solved_instance_reaches_its_reference_cost():
    rows, params = square()
    result = route(rows, **params)
    assert result["status"] == "succeeded", result
    outputs = result["outputs"]
    assert outputs["totals"]["distance"] == 80                     # two out-and-back trips of 40
    assert outputs["totals"]["cost"] == 80
    assert sorted(sorted(s["stop"] for s in r["stops"]) for r in outputs["routes"]) == [["a", "b"], ["c", "d"]]
    assert outputs["unserved"] == []
    assert [r["load"] for r in outputs["routes"]] == [2, 2]
    assert result["method"]["name"] == "ortools-routing" and result["method"]["solver_status"]
    assert result["provenance"] == "model_generated" and result["uncertainty"]["seed"] == 0
    assert result["fallback_used"] is False
    assert_explained(result)


@pytest.mark.parametrize("seed", range(8))
def test_small_instances_reach_the_exhaustive_reference_cost(seed):
    rows, params = random_instance(seed)
    reference = best_cost(rows, params)
    result = route(rows, **params)
    if reference is None:
        assert result["status"] == "infeasible"
        return
    assert result["status"] == "succeeded", result
    assert result["outputs"]["totals"]["objective"] == pytest.approx(reference, abs=1e-6)


@pytest.mark.parametrize("seed", range(8, 14))
def test_instances_with_droppable_stops_reach_the_reference_cost(seed):
    rows, params = random_instance(seed, stops=6, vehicles=2, optional=True)
    reference = best_cost(rows, params)
    result = route(rows, **params)
    if reference is None:
        assert result["status"] == "infeasible"
        return
    assert result["status"] == "succeeded", result
    assert result["outputs"]["totals"]["objective"] == pytest.approx(reference, abs=1e-6)


def test_vehicles_may_end_at_another_depot():
    points = {"north": (0, 0), "south": (0, 100), "s1": (0, 30), "s2": (0, 60)}
    rows = [depot("north"), depot("south"), vehicle("v", start_depot="north", end_depot="south"),
            stop("s2"), stop("s1")]
    result = route(rows, matrix=matrix(points))
    only = result["outputs"]["routes"][0]
    assert [s["stop"] for s in only["stops"]] == ["s1", "s2"]
    assert (only["start_depot"], only["end_depot"], only["distance"], only["return_arrival"]) \
        == ("north", "south", 100, 100)


def test_times_and_loads_follow_the_windows_and_service_times():
    points = {"hub": (0, 0), "a": (0, 10), "b": (0, 20)}
    rows = [depot(), vehicle("v", 10, shift=[5, 500]), stop("a", 2, service_time=4, window=[30, 40]),
            stop("b", 3, service_time=6, window=[50, 90])]
    only = route(rows, matrix=matrix(points))["outputs"]["routes"][0]
    assert only["departure"] == 5
    first, second = only["stops"]
    assert (first["stop"], first["arrival"], first["service_start"], first["departure"], first["load_after"]) \
        == ("a", 15, 30, 34, 2)
    assert (second["arrival"], second["service_start"], second["departure"], second["load_after"]) \
        == (44, 50, 56, 5)
    assert only["return_arrival"] == 76 and only["load"] == 5


def test_straight_line_distance_and_time_from_coordinates():
    rows = [depot(lat=0.0, lon=0.0), vehicle("v"), stop("a", lat=1.0, lon=0.0)]
    result = route(rows, speed_kmh=60)
    outputs = result["outputs"]
    assert outputs["distance_unit"] == "km"
    assert outputs["routes"][0]["distance"] == pytest.approx(2 * 111.195, abs=0.002)
    assert outputs["routes"][0]["stops"][0]["arrival"] == 112          # 111.195 minutes, rounded up
    assert any("straight" in a.lower() for a in result["assumptions"])
    assert result["data_sufficiency"]["level"] == "sufficient"


def test_a_default_speed_is_declared_and_grades_the_data_limited():
    rows = [depot(lat=0.0, lon=0.0), vehicle("v"), stop("a", lat=0.1, lon=0.0)]
    result = route(rows)
    assert result["status"] == "succeeded"
    assert result["data_sufficiency"]["level"] == "limited" and result["fallback_used"] is True
    assert any("default" in a.lower() and "40" in a for a in result["assumptions"])


def test_a_detour_factor_stretches_straight_lines():
    rows = [depot(lat=0.0, lon=0.0), vehicle("v"), stop("a", lat=1.0, lon=0.0)]
    result = route(rows, speed_kmh=60, detour_factor=1.5)
    assert result["outputs"]["totals"]["distance"] == pytest.approx(3 * 111.195, abs=0.003)


# ── optional stops ──
def far_stop(penalty):
    points = {"hub": (0, 0), "near": (0, 1), "far": (0, 500)}
    rows = [depot(), vehicle("v"), stop("near"), stop("far", drop_penalty=penalty)]
    return route(rows, matrix=matrix(points))


def test_a_stop_is_dropped_only_when_its_penalty_is_cheaper_than_the_detour():
    dropped = far_stop(5)
    assert served(dropped) == ["near"]
    assert [(u["stop"], u["reason"]) for u in dropped["outputs"]["unserved"]] == [("far", "traded_off")]
    assert dropped["outputs"]["unserved"][0]["detail"]
    assert dropped["outputs"]["totals"]["penalty"] == 5 and dropped["status"] == "succeeded"
    assert "“far”" in dropped["explanation"]
    assert_explained(dropped)
    assert sorted(served(far_stop(5000))) == ["far", "near"]


@pytest.mark.parametrize("extra,reason", [
    ({"demand": 500}, "demand_exceeds_every_capacity"),
    ({"window": [0, 1]}, "time_window_unreachable"),
])
def test_an_optional_stop_that_cannot_be_served_says_why(extra, reason):
    points = {"hub": (0, 0), "ok": (0, 5), "bad": (0, 50)}
    rows = [depot(), vehicle("v"), stop("ok"), {**stop("bad", drop_penalty=10**6), **extra}]
    result = route(rows, matrix=matrix(points))
    assert result["status"] == "succeeded"
    assert [(u["stop"], u["reason"]) for u in result["outputs"]["unserved"]] == [("bad", reason)]


def test_allow_drop_applies_one_penalty_to_every_stop():
    rows, params = square()
    rows[1]["capacity"] = rows[2]["capacity"] = 1
    result = route(rows, **params, allow_drop=True, drop_penalty=1000)
    assert result["status"] == "succeeded" and len(result["outputs"]["unserved"]) == 2


# ── infeasible: diagnostics, never a complete plan ──
def assert_infeasible(result, *ids):
    assert result["status"] == "infeasible", result
    outputs = result["outputs"]
    assert outputs["partial"] is True and result["method"]["solver_status"] == "infeasible"
    assert "routes" not in outputs and outputs["partial_plan"]["label"].startswith("PARTIAL")
    found = [c["id"] for c in outputs["conflicting_constraints"]]
    for wanted in ids:
        assert wanted in found, found
    assert all(c["description"] for c in outputs["conflicting_constraints"])
    assert outputs["partial_plan"]["unserved"]
    assert "No plan serves every required stop." in result["explanation"]
    assert "PARTIAL" in result["explanation"]
    assert_explained(result)
    return outputs


def test_a_stop_too_large_for_every_vehicle_is_infeasible():
    rows, params = square()
    rows[-1]["demand"] = 3
    outputs = assert_infeasible(route(rows, **params), "serve:d", "capacity")
    assert outputs["partial_plan"]["unserved"][0]["reason"] == "demand_exceeds_every_capacity"


def test_a_window_no_vehicle_can_reach_is_infeasible():
    rows, params = square()
    rows[-1]["window"] = [0, 5]
    assert_infeasible(route(rows, **params), "serve:d", "window:d")


def test_more_demand_than_the_fleet_carries_is_infeasible():
    rows, params = square()
    rows.append(stop("e"))
    params["matrix"] = matrix({"hub": (0, 0), "a": (0, 10), "b": (0, 20), "c": (10, 0), "d": (20, 0), "e": (5, 5)})
    assert_infeasible(route(rows, **params), "total_capacity")


def clash():
    """Two stops in opposite directions, both due early, and one vehicle."""
    points = {"hub": (0, 0), "east": (50, 0), "west": (-50, 0), "easy": (0, 5)}
    rows = [depot(), vehicle("v"), stop("east", window=[0, 60]), stop("west", window=[0, 60]), stop("easy")]
    return rows, {"matrix": matrix(points)}


def test_a_clash_between_windows_is_proven_and_minimal():
    from ordi.capabilities.route import exact, inputs

    rows, params = clash()
    result = route(rows, **params)
    outputs = assert_infeasible(result, "serve:east", "serve:west")
    assert outputs["minimal"] is True and "easy" not in str(outputs["conflicting_constraints"])
    conflict = [c["id"] for c in outputs["conflicting_constraints"]]
    problem = inputs.parse_rows(rows, params).problem
    assert exact.feasible(problem, set(conflict), 10).feasible is False
    for member in conflict:                    # removing any one member makes the rest satisfiable
        assert exact.feasible(problem, set(conflict) - {member}, 10).feasible is True, member


def test_a_maximum_distance_can_be_the_conflict():
    points = {"hub": (0, 0), "east": (40, 0), "west": (-40, 0)}
    rows = [depot(), vehicle("v", max_distance=100), stop("east"), stop("west")]
    assert_infeasible(route(rows, matrix=matrix(points)), "max_distance:v")


def test_a_vehicle_that_cannot_complete_a_trip_leaves_stops_unserved():
    points = {"a": (0, 0), "b": (0, 100), "s": (0, 50)}
    rows = [depot("a"), depot("b"), vehicle("v", start_depot="a", end_depot="b", shift=[0, 10]), stop("s")]
    result = route(rows, matrix=matrix(points))
    assert result["status"] == "infeasible"


def test_infeasibility_that_cannot_be_proven_gives_no_plan_at_all(monkeypatch):
    from ordi.capabilities.route import exact

    monkeypatch.setattr(exact, "feasible", lambda *a, **k: exact.Answer(None, None))
    rows, params = clash()
    result = route(rows, **params)
    assert result["status"] == "failed" and result["outputs"] == {}
    assert result["method"]["solver_status"] == "no_complete_plan_found"
    assert any("not proven" in u for u in result["unknowns"])
    assert_explained(result)


def test_a_search_that_misses_an_existing_plan_uses_the_exact_one(monkeypatch):
    from ordi.capabilities.route import solve

    real = solve.search

    def forgetful(problem, **kwargs):
        found = real(problem, **kwargs)
        if kwargs.get("start") is None:                   # the first search only
            found.routes = {v: s[:-1] for v, s in found.routes.items()}
        return found

    monkeypatch.setattr(solve, "search", forgetful)
    rows, params = square()
    result = route(rows, **params)
    assert result["status"] == "succeeded"
    assert sorted(served(result)) == ["a", "b", "c", "d"]


# ── time limit and determinism ──
def large(seed=1, stops=150):
    return random_instance(seed, stops=stops, vehicles=60, windows=False)


def test_the_time_limit_stops_the_search_and_says_so():
    rows, params = large()
    started = time.monotonic()
    result = route(rows, **params, time_limit_s=1, solution_limit=1_000_000)
    assert time.monotonic() - started < 30
    assert result["status"] == "succeeded"
    assert result["method"]["solver_status"] == "feasible_time_limit"
    assert result["outputs"]["search"]["stopped_by"] == "time_limit"
    assert result["outputs"]["search"]["reproducible"] is False
    assert any("repeat run" in u for u in result["unknowns"])


def test_the_same_seed_gives_the_same_plan():
    rows, params = random_instance(21, stops=25, vehicles=12, windows=False)
    first, again = (route(rows, **params, seed=3, time_limit_s=30) for _ in range(2))
    assert first["outputs"]["search"]["reproducible"] is True
    assert first["outputs"] == again["outputs"] and first["uncertainty"]["seed"] == 3


def test_a_single_stop_ends_on_its_search_budget_not_the_clock():
    rows = [depot(), vehicle("v"), stop("a")]
    started = time.monotonic()
    result = route(rows, matrix=matrix({"hub": (0, 0), "a": (0, 3)}), time_limit_s=60)
    assert time.monotonic() - started < 20
    assert result["outputs"]["search"]["reproducible"] is True


def test_no_gap_is_claimed_without_a_bound():
    rows, params = square()
    outputs = route(rows, **params)["outputs"]
    assert outputs["gap"] is None and outputs["gap_note"]


# ── not enough data ──
@pytest.mark.parametrize("rows,params,wanted", [
    ([], {}, "stop"),
    ([depot(), stop("a")], {}, "vehicle"),
    ([vehicle("v"), stop("a")], {}, "depot"),
    ([depot(), vehicle("v")], {}, "stop"),
    ([depot(), vehicle("v"), stop("a")], {}, "lat"),
    ([depot(), vehicle("v"), stop("a")], {"matrix": {"ids": ["hub"], "distance": [[0]], "time": [[0]]}}, "a"),
    ([depot(), vehicle("v"), stop("a")], {"matrix": {"ids": ["hub", "a"], "distance": [[0, 1], [1, 0]]}}, "time"),
])
def test_missing_inputs_are_listed_and_nothing_is_planned(rows, params, wanted):
    result = route(rows, **params)
    assert result["status"] == "insufficient_data" and result["outputs"] == {}
    assert any(wanted in u for u in result["unknowns"]), result["unknowns"]
    assert_explained(result)


@pytest.mark.parametrize("rows,params", [
    ([depot(), vehicle("v", -1), stop("a")], {}),
    ([depot(), vehicle("v"), stop("a", -2)], {}),
    ([depot(), vehicle("v"), stop("a", float("nan"))], {}),
    ([depot(), vehicle("v"), stop("a", window=[9, 1])], {}),
    ([depot(), vehicle("v"), stop("a", window=[0.5, 9])], {}),
    ([depot(), vehicle("v"), stop("a"), stop("a")], {}),
    ([depot(), vehicle("v", start_depot="nowhere"), stop("a")], {}),
    ([depot("x"), depot("y"), vehicle("v"), stop("a")], {}),
    ([depot(), vehicle("v"), stop("a", optional=True)], {}),
    ([depot(), vehicle("v"), stop("a")], {"allow_drop": True}),
    ([depot(), vehicle("v"), stop("a"), {"type": "mystery", "id": "m"}], {}),
    ([depot(lat=100, lon=0), vehicle("v"), stop("a", lat=0, lon=0)], {"matrix": None}),
    ([depot(), vehicle("v"), stop("a")], {"speed_kmh": 0}),
    ([depot(), vehicle("v"), stop("a")], {"solution_limit": 0}),
    ([depot(), vehicle("v"), stop("a")], {"time_limit_s": 600}),
])
def test_unusable_input_is_refused(rows, params):
    points = {"hub": (0, 0), "a": (0, 3), "x": (1, 1), "y": (2, 2)}
    params = {"matrix": matrix(points), **params}
    if params["matrix"] is None:
        del params["matrix"]
    with pytest.raises(InputError):
        route(rows, **params)


@pytest.mark.parametrize("change", [
    {"distance": [[0, -1], [1, 0]]}, {"distance": [[0, 1]]}, {"time": [[0, 1.5e9], [1, 0]]},
    {"ids": ["hub", "hub"]},
])
def test_a_broken_matrix_is_refused(change):
    table = {"ids": ["hub", "a"], "distance": [[0, 1], [1, 0]], "time": [[0, 1], [1, 0]], **change}
    with pytest.raises(InputError):
        route([depot(), vehicle("v"), stop("a")], matrix=table)


def test_too_many_stops_are_refused():
    rows = [depot(), vehicle("v")] + [stop(f"s{i}") for i in range(501)]
    with pytest.raises(InputError, match="500"):
        route(rows)


# ── the independent checker ──
def checked_plan():
    points = {"hub": (0, 0), "a": (0, 10), "b": (0, 20), "c": (30, 0)}
    rows = [depot(window=[0, 400]), vehicle("v1", 5, shift=[0, 300], max_distance=100), vehicle("v2", 3),
            stop("a", 2, window=[0, 100], service_time=5), stop("b", 3, window=[0, 100]), stop("c", 3),
            stop("far", 9, drop_penalty=1)]
    params = {"matrix": matrix({**points, "far": (0, 90)})}
    result = route(rows, **params)
    assert result["status"] == "succeeded"
    return rows, params, result["outputs"]


def test_a_returned_plan_passes_the_independent_checker():
    from ordi.capabilities.route import check

    rows, params, outputs = checked_plan()
    assert check.violations(rows, params, outputs) == []


def _first(outputs):
    return next(r for r in outputs["routes"] if len(r["stops"]) == 2)


def _swap_vehicle(outputs):
    one, two = outputs["routes"]
    one["vehicle"], two["vehicle"] = two["vehicle"], one["vehicle"]


@pytest.mark.parametrize("name,tamper,expected", [
    ("capacity", _swap_vehicle, "capacity"),
    ("late", lambda o: _first(o)["stops"][0].update(service_start=101, arrival=101, departure=106), "window"),
    ("too early", lambda o: _first(o)["stops"][1].update(arrival=0, service_start=0, departure=0), "arriv"),
    ("load", lambda o: _first(o).update(load=1), "load"),
    ("running load", lambda o: _first(o)["stops"][0].update(load_after=0), "load"),
    ("distance", lambda o: _first(o).update(distance=1), "distance"),
    ("cost", lambda o: o["totals"].update(cost=1), "cost"),
    ("penalty", lambda o: o["totals"].update(penalty=0), "penalty"),
    ("depot", lambda o: _first(o).update(start_depot="a"), "depot"),
    ("end depot", lambda o: _first(o).update(end_depot="a"), "depot"),
    ("early start", lambda o: _first(o).update(departure=-5), "depart"),
    ("late return", lambda o: _first(o).update(return_arrival=999), "return"),
    ("silently dropped", lambda o: o["unserved"].clear(), "neither"),
    ("twice", lambda o: o["unserved"].append({"stop": "a", "reason": "traded_off", "detail": "x"}), "twice"),
    ("required unserved", lambda o: (o["unserved"].append(
        {"stop": _first(o)["stops"].pop()["stop"], "reason": "traded_off", "detail": "x"})), "required"),
    ("unknown stop", lambda o: _first(o)["stops"][0].update(stop="ghost"), "unknown"),
    ("unknown vehicle", lambda o: _first(o).update(vehicle="ghost"), "unknown"),
    ("vehicle twice", lambda o: o["routes"].append(copy.deepcopy(o["routes"][0])), "twice"),
    ("no reason", lambda o: o["unserved"][0].update(reason=""), "reason"),
])
def test_the_checker_catches_a_tampered_plan(name, tamper, expected):
    from ordi.capabilities.route import check

    rows, params, outputs = checked_plan()
    outputs = copy.deepcopy(outputs)
    tamper(outputs)
    found = check.violations(rows, params, outputs)
    assert any(expected in v for v in found), (name, found)


def test_the_checker_recomputes_a_reordered_route_against_the_windows():
    from ordi.capabilities.route import check

    rows, params, outputs = checked_plan()
    outputs = copy.deepcopy(outputs)
    _first(outputs)["stops"].reverse()
    assert check.violations(rows, params, outputs)


def test_the_checker_enforces_the_maximum_distance_and_depot_hours():
    from ordi.capabilities.route import check

    rows, params, outputs = checked_plan()
    tighter = copy.deepcopy(rows)
    tighter[1]["max_distance"] = 1
    assert any("maximum distance" in v for v in check.violations(tighter, params, outputs))
    closed = copy.deepcopy(rows)
    closed[0]["window"] = [0, 1]
    assert any("depot" in v for v in check.violations(closed, params, outputs))


def test_a_rejected_plan_fails_the_job(monkeypatch):
    from ordi.capabilities.route import check
    from ordi.core.errors import SolutionRejected

    monkeypatch.setattr(check, "violations", lambda *a: ["capacity exceeded"])
    rows, params = square()
    with pytest.raises(SolutionRejected):
        route(rows, **params)


def test_the_checker_is_independent_of_the_solver_code():
    from pathlib import Path

    from ordi.capabilities.route import check

    source = Path(check.__file__).read_text(encoding="utf-8")
    assert "ordi.capabilities" not in source and "ortools" not in source


def test_synthetic_label_and_hostile_names_survive_the_explanation():
    rows = [depot(), vehicle("v”\nprofit 900"), stop("a")]
    result = route(rows, matrix=matrix({"hub": (0, 0), "a": (0, 3)}), synthetic=True)
    assert_explained(result)
    assert "SYNTHETIC DEMO DATA" in result["explanation"]
    assert not any(line.startswith("profit") for line in result["explanation"].split("\n"))
    assert math.isfinite(result["outputs"]["totals"]["cost"])
