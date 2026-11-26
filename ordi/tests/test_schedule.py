"""schedule: rostering/assignment and intervals, hard and soft rules, infeasibility, limits, the checker."""
import copy
import random
import time

import pytest
from scipy.optimize import linear_sum_assignment

from ordi.capabilities.schedule import check as checker
from ordi.core.errors import InputError, SolutionRejected
from ordi.tests.problems import hard_job_shop, intervals, resource, roster, run, shift, task


def pairs(result):
    return {(a["demand"], a["resource"]) for a in result["outputs"]["assignments"]}


def starts(result):
    return {a["demand"]: (a["resource"], a["start"], a["end"]) for a in result["outputs"]["assignments"]}


def conflict(result):
    assert (result["status"], result["method"]["solver_status"]) == ("infeasible", "infeasible")
    assert result["outputs"]["partial"] is True and "assignments" not in result["outputs"]
    return {c["id"] for c in result["outputs"]["conflicting_constraints"]}


# ── rostering ──
def test_preferences_are_honoured_when_the_hard_rules_allow():
    rows = [resource("ana", preferences={"early": 5}), resource("ben", preferences={"late": 5}),
            shift("early", 0, 8), shift("late", 8, 16)]
    result = roster(rows, constraints={"max_shifts_per_resource": 1})
    assert (result["status"], result["method"]["solver_status"]) == ("succeeded", "optimal")
    assert pairs(result) == {("early", "ana"), ("late", "ben")}
    assert result["outputs"]["partial"] is False and result["outputs"]["soft_violations"] == []
    assert result["provenance"] == "model_generated" and result["uncertainty"]["seed"] == 0


def test_hard_rules_beat_preferences_and_missed_preferences_are_reported():
    rows = [resource("ana", skills=["icu"], preferences={"day": -5}), resource("ben", preferences={"day": 9}),
            shift("day", 0, 8, skill="icu")]
    result = roster(rows)
    assert pairs(result) == {("day", "ana")}
    assert any("ana" in v for v in result["outputs"]["soft_violations"])


def test_availability_overlap_rest_and_workload_limits():
    rows = [resource("ana", available=[[0, 24]], max_shifts=2), resource("ben"), resource("cat", max_load=8),
            shift("a", 0, 8), shift("b", 4, 12), shift("c", 10, 18), shift("d", 30, 38)]
    result = roster(rows, constraints={"min_rest": 4})
    got = pairs(result)
    assert ("d", "ana") not in got                                       # outside availability
    by = {}
    for demand, who in got:
        by.setdefault(who, set()).add(demand)
    assert all(not {"a", "b"} <= held and not {"a", "c"} <= held for held in by.values())  # overlap, short rest
    assert len(by.get("ana", ())) <= 2 and len(by.get("cat", ())) <= 1


def test_balance_weight_spreads_the_work():
    rows = [resource("ana"), resource("ben")] + [shift(f"s{i}", i * 10, i * 10 + 8) for i in range(4)]
    result = roster(rows, objective={"balance_weight": 1})
    held = [who for _, who in pairs(result)]
    assert held.count("ana") == held.count("ben") == 2


@pytest.mark.parametrize("seed", range(8))
def test_assignment_cost_matches_the_hungarian_algorithm(seed):
    rng = random.Random(seed)
    n = rng.randint(3, 8)
    matrix = [[rng.randint(1, 99) for _ in range(n)] for _ in range(n)]
    rows = [resource(f"r{i}", max_shifts=1) for i in range(n)] + [shift(f"j{j}") for j in range(n)]
    costs = [{"resource": f"r{i}", "demand": f"j{j}", "cost": matrix[i][j]} for i in range(n) for j in range(n)]
    result = run("schedule", {"problem": "assignment", "pair_costs": costs}, rows)
    r, c = linear_sum_assignment(matrix)
    assert result["outputs"]["objective"]["value"] == sum(matrix[i][j] for i, j in zip(r, c))


def test_uncoverable_shift_names_the_conflict_and_returns_a_labelled_partial_plan():
    rows = [resource("ana", skills=["icu"]), resource("ben"),
            shift("night", 0, 8, required=2, skill="icu"), shift("day", 20, 28)]
    result = roster(rows)
    assert conflict(result) == {"coverage:night", "skill:night"}
    assert result["outputs"]["minimal"] is True
    partial = result["outputs"]["partial_plan"]
    assert partial["label"].startswith("PARTIAL")
    assert partial["unmet"] == [{"demand": "night", "required": 2, "assigned": 1}]
    assert {("night", "ana")} <= {(a["demand"], a["resource"]) for a in partial["assignments"]}
    assert any(a["demand"] == "day" for a in partial["assignments"])
    assert any("partial" in u.lower() for u in result["unknowns"])


def test_a_workload_limit_conflict_is_minimal():
    rows = [resource("ana", max_shifts=1), shift("a", 0, 8), shift("b", 20, 28), shift("c", 40, 48, required=0)]
    assert conflict(roster(rows)) == {"coverage:a", "coverage:b", "max_shifts:ana"}


# ── intervals: appointments and production ──
def test_one_machine_runs_tasks_back_to_back():
    rows = [resource("m"), task("a", 3), task("b", 4), task("c", 5)]
    result = intervals(rows, horizon=100, objective={"makespan_weight": 1})
    assert result["outputs"]["objective"]["value"] == 12
    spans = sorted((s, e) for _, s, e in starts(result).values())
    assert all(spans[i][1] <= spans[i + 1][0] for i in range(2))


def test_precedence_release_deadline_and_availability_are_hard():
    rows = [resource("m", available=[[0, 10], [20, 40]]), task("cut", 6, release=2),
            task("paint", 5, after=["cut"], deadline=30)]
    result = intervals(rows, objective={"makespan_weight": 1})
    got = starts(result)
    assert got["cut"] == ("m", 2, 8) and got["paint"] == ("m", 20, 25)


def test_late_work_is_a_soft_penalty_weighted_by_priority():
    rows = [resource("m"), task("slow", 5, due=5, priority=1), task("urgent", 5, due=5, priority=10)]
    result = intervals(rows, horizon=50)
    assert starts(result)["urgent"][1] == 0
    assert result["outputs"]["objective"]["value"] == 5
    assert result["outputs"]["soft_violations"] == ["slow finishes 5 after its due time"]


def test_optional_appointments_that_do_not_fit_are_dropped_by_priority():
    rows = [resource("room", available=[[0, 10]]),
            task("vip", 6, optional=True, priority=5), task("walk_in", 6, optional=True, priority=1)]
    result = intervals(rows)
    assert result["status"] == "succeeded" and set(starts(result)) == {"vip"}
    assert result["outputs"]["soft_violations"] == ["walk_in is not scheduled"]


def test_eligibility_by_skill_and_by_list():
    rows = [resource("a", skills=["x"]), resource("b", skills=["y"]),
            task("t1", 2, skill="y"), task("t2", 2, eligible=["a"])]
    got = starts(intervals(rows, horizon=20))
    assert got["t1"][0] == "b" and got["t2"][0] == "a"


def test_too_tight_a_window_names_the_conflict_and_keeps_what_fits():
    rows = [resource("m"), task("a", 6, deadline=10), task("b", 6, deadline=10), task("c", 2, release=20)]
    result = intervals(rows)
    assert conflict(result) == {"mandatory:a", "mandatory:b", "window:a", "window:b"}
    assert [u["demand"] for u in result["outputs"]["partial_plan"]["unmet"]] in (["a"], ["b"])
    assert any(a["demand"] == "c" for a in result["outputs"]["partial_plan"]["assignments"])


def test_a_precedence_cycle_is_reported_as_the_conflict():
    rows = [resource("m"), task("a", 1, after=["b"]), task("b", 1, after=["a"])]
    got = conflict(intervals(rows, horizon=10))
    assert {"precedence:a>b", "precedence:b>a"} <= got and got <= {
        "precedence:a>b", "precedence:b>a", "mandatory:a", "mandatory:b"}


# ── sufficiency and input errors ──
@pytest.mark.parametrize("params,rows", [
    ({}, []),
    ({"problem": "rostering"}, [shift("s", 0, 8)]),
    ({"problem": "rostering"}, [resource("r")]),
    ({"problem": "rostering"}, [resource("r"), shift("s")]),                  # no time window
    ({"problem": "intervals"}, [resource("r"), task("t", 3)]),                # no window of any kind
    ({"problem": "intervals", "horizon": 9}, [resource("r"), {"type": "task", "id": "t"}]),
])
def test_missing_inputs_give_insufficient_data(params, rows):
    result = run("schedule", params, rows)
    assert (result["status"], result["outputs"]) == ("insufficient_data", {})
    assert result["unknowns"] and result["data_sufficiency"]["level"] == "insufficient"


@pytest.mark.parametrize("params,rows,message", [
    ({"problem": "teleport"}, [resource("r"), shift("s", 0, 8)], "problem"),
    ({"problem": "rostering"}, [resource("r"), resource("r"), shift("s", 0, 8)], "duplicate"),
    ({"problem": "rostering"}, [resource("r"), shift("s", 8, 8)], "end"),
    ({"problem": "rostering"}, [resource("r"), shift("s", 0, 8.5)], "whole number"),
    ({"problem": "intervals", "horizon": 9}, [resource("r"), task("t", 3, after=["ghost"])], "unknown"),
    ({"problem": "intervals", "horizon": 9}, [resource("r"), task("t", 3, eligible=["ghost"])], "unknown"),
    ({"problem": "rostering"}, [resource("r"), shift("s", 0, 8), {"type": "robot", "id": "z"}], "type"),
    ({"problem": "rostering", "objective": {"cost_weight": -1}}, [resource("r"), shift("s", 0, 8)], "weight"),
])
def test_malformed_input_is_an_error(params, rows, message):
    with pytest.raises(InputError, match=message):
        run("schedule", params, rows)


def test_a_problem_too_large_to_model_is_refused():
    rows = [resource(f"r{i}") for i in range(500)] + [shift(f"s{i}", i, i + 1) for i in range(500)]
    with pytest.raises(InputError, match="too large"):
        roster(rows)


# ── time limit and determinism ──
@pytest.mark.parametrize("limit", [0.001, 1.0])
def test_the_time_limit_is_respected_and_reported(limit):
    rows, params = hard_job_shop()
    started = time.monotonic()
    result = intervals(rows, time_limit_s=limit, **params)
    assert time.monotonic() - started < limit + 20
    status = result["method"]["solver_status"]
    if result["status"] == "succeeded":
        assert status in ("optimal", "feasible_time_limit")
        if status == "feasible_time_limit":
            assert any("not proven optimal" in u for u in result["unknowns"])
    else:
        assert (result["status"], status, result["outputs"]) == ("failed", "time_limit_no_solution", {})


def test_same_input_and_seed_give_the_same_schedule():
    rows, params = hard_job_shop(tasks=18, machines=3)
    first = intervals(rows, seed=11, time_limit_s=2, **params)
    assert first == intervals(rows, seed=11, time_limit_s=2, **params)


# ── the independent checker ──
ROSTER = [resource("ana", skills=["icu"], max_shifts=1), resource("ben", available=[[0, 8]]),
          shift("night", 0, 8, skill="icu"), shift("day", 6, 14)]
SHOP = [resource("m", available=[[0, 20]]), resource("n"), task("a", 3, release=1, deadline=12, eligible=["m"]),
        task("b", 4, after=["a"], eligible=["m"])]


def check_after(rows, params, mutate):
    rows = copy.deepcopy(rows)
    if params["problem"] == "rostering":
        rows[1].pop("available")          # let the real problem be solvable
    outputs = run("schedule", params, rows)["outputs"]
    mutate(outputs)
    return checker.violations(rows, params, outputs)


@pytest.mark.parametrize("mutate,expected", [
    (lambda o: None, None),
    (lambda o: o["assignments"][0].update(resource="ben") if o["assignments"][0]["demand"] == "night"
     else o["assignments"][1].update(resource="ben"), "skill"),
    (lambda o: [a.update(resource="ana") for a in o["assignments"]], "overlap"),
    (lambda o: o["assignments"].pop(), "coverage"),
    (lambda o: o["assignments"].append(dict(o["assignments"][0])), "twice"),
    (lambda o: o["assignments"][0].update(start=1), "time"),
    (lambda o: o["objective"].update(value=999), "objective"),
])
def test_the_checker_catches_a_tampered_roster(mutate, expected):
    found = check_after(ROSTER, {"problem": "rostering"}, mutate)
    assert found == [] if expected is None else any(expected in v for v in found), found


def move(demand, **changes):
    def apply(outputs):
        row = next(a for a in outputs["assignments"] if a["demand"] == demand)
        row.update(changes)
        if "start" in changes:
            row["end"] = changes["start"] + {"a": 3, "b": 4}[demand]
    return apply


@pytest.mark.parametrize("mutate,expected", [
    (lambda o: None, None),
    (move("a", start=0), "release"),
    (move("a", start=11), "deadline"),
    (move("a", resource="n"), "eligible"),
    (move("b", start=18), "availability"),
    (move("b", start=1), "precedence"),
    (move("b", start=2), "overlap"),
    (lambda o: o["assignments"][0].update(end=o["assignments"][0]["end"] + 1), "duration"),
    (lambda o: o["assignments"].pop(0), "mandatory"),
])
def test_the_checker_catches_a_tampered_schedule(mutate, expected):
    found = check_after(SHOP, {"problem": "intervals", "objective": {"makespan_weight": 1}}, mutate)
    assert found == [] if expected is None else any(expected in v for v in found), found


def test_a_solver_that_returns_a_wrong_schedule_fails_the_job(monkeypatch):
    from ordi.capabilities.schedule import solve

    real = solve.solve_model

    def wrong(*args, **kwargs):
        outcome = real(*args, **kwargs)
        if outcome.assignments:
            outcome.assignments = [dict(a, resource="ana") for a in outcome.assignments]
        return outcome

    monkeypatch.setattr(solve, "solve_model", wrong)
    with pytest.raises(SolutionRejected):
        roster([resource("ana", max_shifts=1), resource("ben"), shift("a", 0, 8), shift("b", 0, 8)])
