"""allocate: known optima, SciPy golden LPs, infeasibility, sufficiency, limits, determinism, the checker."""
import copy
import itertools
import random
import time

import numpy as np
import pytest
from scipy.optimize import linprog

from ordi.capabilities.allocate import check as checker
from ordi.core.errors import InputError, SolutionRejected
from ordi.tests.problems import alloc, con, hard_knapsack, run, textbook_lp


def values(result):
    return {a["id"]: a["value"] for a in result["outputs"]["allocation"]}


def rows(result):
    return {c["name"]: c for c in result["outputs"]["constraints"]}


def test_textbook_lp_optimum_slack_and_shadow_prices():
    items, constraints = textbook_lp()
    result = alloc(items, constraints)
    assert (result["status"], result["method"]["solver_status"]) == ("succeeded", "optimal")
    assert result["outputs"]["problem_class"] == "LP" and result["outputs"]["mip_gap"] is None
    assert result["outputs"]["objective"]["value"] == pytest.approx(36, abs=1e-6)
    assert values(result) == pytest.approx({"x": 2, "y": 6})
    table = rows(result)
    assert {n: c["shadow_price"] for n, c in table.items()} == pytest.approx(
        {"plant1": 0, "plant2": 1.5, "plant3": 1}, abs=1e-6)
    assert table["plant1"]["slack"] == pytest.approx(2) and table["plant1"]["binding"] is False
    assert table["plant3"]["slack"] == pytest.approx(0) and table["plant3"]["binding"] is True
    assert result["provenance"] == "model_generated" and result["fallback_used"] is False
    assert result["data_sufficiency"]["level"] == "sufficient"
    assert result["assumptions"] and result["unknowns"] and result["constraints"]


@pytest.mark.parametrize("sense,constraints", [
    ("minimize", [con("demand", ">=", 10, coefficients={"x": 1, "y": 1}), con("cap_x", "<=", 6, coefficients={"x": 1})]),
    ("minimize", [con("exact", "==", 10, coefficients={"x": 1, "y": 1}), con("cap_x", "<=", 6, coefficients={"x": 1})]),
    ("maximize", [con("total", "<=", 10, coefficients={"x": 1, "y": 1}), con("floor_x", ">=", 3, coefficients={"x": 1})]),
])
def test_shadow_price_is_the_change_in_objective_per_unit_of_limit(sense, constraints):
    items = [{"id": "x", "value": 2}, {"id": "y", "value": 3}]
    base = alloc(items, constraints, sense=sense)
    for index, c in enumerate(constraints):
        bumped = copy.deepcopy(constraints)
        bumped[index]["rhs"] += 0.01
        change = (alloc(items, bumped, sense=sense)["outputs"]["objective"]["value"]
                  - base["outputs"]["objective"]["value"]) / 0.01
        assert rows(base)[c["name"]]["shadow_price"] == pytest.approx(change, abs=1e-5), c["name"]


@pytest.mark.parametrize("seed", range(40))
def test_golden_lp_matches_scipy_linprog_within_1e_6(seed):
    rng = random.Random(seed)
    n, m = rng.randint(2, 9), rng.randint(1, 6)
    sense = rng.choice(["maximize", "minimize"])
    items = [{"id": f"i{i}", "value": round(rng.uniform(-5, 10), 3), "lower": 0,
              "upper": round(rng.uniform(1, 20), 3)} for i in range(n)]
    inside = [rng.uniform(0, it["upper"]) for it in items]          # guarantees feasibility
    constraints, a_ub, b_ub, a_eq, b_eq = [], [], [], [], []
    for j in range(m):
        coefficients = {f"i{i}": round(rng.uniform(-3, 6), 3) for i in range(n)}
        vector = [coefficients[f"i{i}"] for i in range(n)]
        at = sum(a * x for a, x in zip(vector, inside))
        kind = rng.choice(["<=", ">=", "=="] if j == 0 else ["<=", ">="])
        rhs = at + (rng.uniform(0, 5) if kind == "<=" else -rng.uniform(0, 5) if kind == ">=" else 0)
        constraints.append(con(f"c{j}", kind, rhs, coefficients=coefficients))
        if kind == "==":
            a_eq.append(vector), b_eq.append(rhs)
        else:
            sign = 1 if kind == "<=" else -1
            a_ub.append([sign * a for a in vector]), b_ub.append(sign * rhs)
    flip = -1 if sense == "maximize" else 1
    reference = linprog([flip * it["value"] for it in items], A_ub=a_ub or None, b_ub=b_ub or None,
                        A_eq=a_eq or None, b_eq=b_eq or None,
                        bounds=[(0, it["upper"]) for it in items], method="highs")
    assert reference.status == 0
    result = alloc(items, constraints, sense=sense)
    assert result["status"] == "succeeded"
    assert result["outputs"]["objective"]["value"] == pytest.approx(flip * reference.fun, abs=1e-6)


@pytest.mark.parametrize("seed", range(5))
def test_integer_knapsack_matches_brute_force(seed):
    rng = random.Random(100 + seed)
    items = [{"id": f"i{i}", "type": "binary", "value": rng.randint(5, 50), "weight": rng.randint(3, 30)}
             for i in range(12)]
    best = max(sum(it["value"] for it, take in zip(items, pick) if take)
               for pick in itertools.product([0, 1], repeat=12)
               if sum(it["weight"] for it, take in zip(items, pick) if take) <= 60)
    result = alloc(items, [con("bag", "<=", 60, field="weight")])
    out = result["outputs"]
    assert (out["problem_class"], result["method"]["solver_status"]) == ("MIP", "optimal")
    assert out["objective"]["value"] == pytest.approx(best)
    assert 0 <= out["mip_gap"] <= 1e-4
    assert all(c["shadow_price"] is None for c in out["constraints"])
    assert all(v in (0, 1) for v in values(result).values())


def test_share_limit_and_group_filter():
    items = [{"id": "search", "value": 5, "group": "paid"}, {"id": "social", "value": 3, "group": "paid"},
             {"id": "email", "value": 1, "group": "owned"}]
    result = alloc(items, [con("budget", "<=", 100),
                           {"name": "search_share", "kind": "share", "where": {"id": "search"}, "sense": "<=",
                            "share": 0.4},
                           con("paid_cap", "<=", 70, where={"group": "paid"})])
    assert values(result) == pytest.approx({"search": 40, "social": 30, "email": 30})


def test_minimum_variance_portfolio_matches_the_closed_form():
    items = [{"id": "a", "r": 0}, {"id": "b", "r": 0}]
    cov = {"a": {"a": 0.04}, "b": {"b": 0.09}}
    result = run("allocate", {"objective": {"sense": "minimize", "field": "r",
                                            "risk": {"aversion": 1, "covariance": cov}},
                              "constraints": [con("fully_invested", "==", 1)]}, items)
    assert result["outputs"]["problem_class"] == "QP"
    assert values(result) == pytest.approx({"a": 9 / 13, "b": 4 / 13}, abs=1e-5)
    assert result["outputs"]["objective"]["value"] == pytest.approx(0.04 * 0.09 / 0.13, abs=1e-6)


def test_return_minus_risk_matches_the_closed_form():
    # max 0.10a + 0.06b - 2(0.04a^2 + 0.01b^2), a + b = 1  ->  a = (0.04 + 0.04) / 0.20 = 0.4
    cov = {"a": {"a": 0.04}, "b": {"b": 0.01}}
    result = run("allocate", {"objective": {"sense": "maximize", "field": "r",
                                            "risk": {"aversion": 2, "covariance": cov}},
                              "constraints": [con("fully_invested", "==", 1)]},
                 [{"id": "a", "r": 0.10}, {"id": "b", "r": 0.06}])
    assert values(result) == pytest.approx({"a": 0.4, "b": 0.6}, abs=1e-5)


@pytest.mark.parametrize("problem,message", [
    (([{"id": "a", "r": 1}, {"id": "b", "r": 1}], {"a": {"a": 1, "b": 3}, "b": {"b": 1}}), "convex"),
    (([{"id": "a", "r": 1, "type": "integer", "upper": 3}], {"a": {"a": 1}}), "integer"),
    (([{"id": "a", "r": 1}], {"zz": {"zz": 1}}), "unknown item"),
])
def test_quadratic_problems_that_cannot_be_solved_correctly_are_refused(problem, message):
    items, cov = problem
    with pytest.raises(InputError, match=message):
        run("allocate", {"objective": {"sense": "minimize", "field": "r", "risk": {"aversion": 1, "covariance": cov}},
                         "constraints": [con("t", "==", 1)]}, items)


# ── infeasible ──
def assert_infeasible(result):
    assert (result["status"], result["method"]["solver_status"]) == ("infeasible", "infeasible")
    assert "allocation" not in result["outputs"] and "objective" not in result["outputs"]
    return {c["id"] for c in result["outputs"]["conflicting_constraints"]}


def test_infeasible_reports_exactly_the_conflicting_constraints_and_a_working_relaxation():
    items = [{"id": "x", "value": 1}, {"id": "y", "value": 1}]
    constraints = [con("budget", "<=", 10), con("service_level", ">=", 20), con("irrelevant", "<=", 500)]
    result = alloc(items, constraints)
    assert assert_infeasible(result) == {"constraint:budget", "constraint:service_level"}
    assert result["outputs"]["minimal"] is True
    for relaxation in result["outputs"]["relaxations"]:
        assert relaxation["restores_feasibility"] is True
        fixed = copy.deepcopy(constraints)
        next(c for c in fixed if "constraint:" + c["name"] == relaxation["id"])["rhs"] = relaxation["new_limit"]
        assert alloc(items, fixed)["status"] == "succeeded"
    assert {r["id"]: r["new_limit"] for r in result["outputs"]["relaxations"]} == pytest.approx(
        {"constraint:budget": 20, "constraint:service_level": 10}, abs=1e-5)


def test_the_conflict_is_minimal():
    items = [{"id": f"i{i}", "value": 1, "upper": 10} for i in range(30)]
    constraints = [con(f"cap{i}", "<=", 9, coefficients={f"i{i}": 1}) for i in range(30)]
    constraints += [con("need", ">=", 15, coefficients={"i3": 1, "i7": 1}),
                    con("limit37", "<=", 12, coefficients={"i3": 1, "i7": 1})]
    result = alloc(items, constraints)
    conflict = assert_infeasible(result)
    assert conflict == {"constraint:need", "constraint:limit37"}
    for gone in conflict:
        remaining = [c for c in constraints if "constraint:" + c["name"] != gone]
        assert alloc(items, remaining)["status"] == "succeeded"


def test_a_bound_can_be_part_of_the_conflict():
    result = alloc([{"id": "x", "value": 1, "lower": 8}], [con("budget", "<=", 5)])
    assert assert_infeasible(result) == {"constraint:budget", "lower:x"}


def test_infeasible_integer_problem():
    items = [{"id": "x", "value": 1, "type": "integer", "upper": 10}]
    result = alloc(items, [con("a", ">=", 2.2, coefficients={"x": 1}), con("b", "<=", 2.8, coefficients={"x": 1})])
    assert assert_infeasible(result) == {"constraint:a", "constraint:b"}


def test_unbounded_is_a_failure_not_a_plan():
    result = alloc([{"id": "x", "value": 1}], [con("floor", ">=", 1)])
    assert (result["status"], result["method"]["solver_status"], result["outputs"]) == ("failed", "unbounded", {})
    assert any("upper" in u for u in result["unknowns"])


# ── data sufficiency ──
@pytest.mark.parametrize("params,dataset", [
    ({}, []),
    ({"constraints": [con("b", "<=", 1)]}, [{"id": "x", "value": 1}]),                      # no objective
    ({"objective": {"sense": "maximize", "field": "value"}}, [{"id": "x", "value": 1}]),    # no constraint
    ({"objective": {"sense": "maximize", "field": "value"}, "constraints": [con("b", "<=", 1)]}, [{"id": "x"}]),
    ({"objective": {"sense": "maximize", "field": "value"}, "constraints": [con("b", "<=", 1, field="cost")]},
     [{"id": "x", "value": 1}]),
])
def test_missing_inputs_give_insufficient_data_and_say_what_to_provide(params, dataset):
    result = run("allocate", params, dataset)
    assert (result["status"], result["outputs"]) == ("insufficient_data", {})
    assert result["data_sufficiency"]["level"] == "insufficient" and result["unknowns"]
    assert any(not c["passed"] for c in result["data_sufficiency"]["checks"])


def test_missing_constraints_fall_back_to_the_industry_pack_and_say_so():
    from ordi.datasets.synthetic import sample

    job = sample("marketing_advertising", "media_mix", seed=1)
    params = {k: v for k, v in job["params"].items() if k not in ("constraints", "objective")}
    result = run("allocate", params, job["dataset"], industry="marketing_advertising")
    assert result["status"] == "succeeded" and result["fallback_used"] is True
    assert result["data_sufficiency"]["level"] == "limited"
    assert sum("template default" in a for a in result["assumptions"]) >= 2
    refused = run("allocate", {**params, "use_template_defaults": False}, job["dataset"],
                  industry="marketing_advertising")
    assert refused["status"] == "insufficient_data"


@pytest.mark.parametrize("items,constraints,message", [
    ([{"id": "x", "value": 1}, {"id": "x", "value": 2}], [con("c", "<=", 1)], "duplicate"),
    ([{"id": "x", "value": 1}], [con("c", "<", 1)], "sense"),
    ([{"id": "x", "value": 1}], [con("c", "<=", 1), con("c", "<=", 2)], "duplicate"),
    ([{"id": "x", "value": "lots"}], [con("c", "<=", 1)], "number"),
    ([{"id": "x", "value": 1, "lower": 3, "upper": 1}], [con("c", "<=", 1)], "lower"),
    ([{"id": "x", "value": 1}], [con("c", "<=", 1, coefficients={"nobody": 1})], "unknown item"),
    ([{"id": "x", "value": 1}], [con("c", "<=", 1, where={"group": "none"})], "matches no item"),
])
def test_malformed_input_is_an_error(items, constraints, message):
    with pytest.raises(InputError, match=message):
        alloc(items, constraints)


@pytest.mark.parametrize("limit", [0, -1, 61, "soon"])
def test_the_time_limit_must_leave_room_inside_the_job_timeout(limit):
    items, constraints = textbook_lp()
    with pytest.raises(InputError, match="time_limit_s"):
        alloc(items, constraints, time_limit_s=limit)


# ── time limit and determinism ──
@pytest.mark.parametrize("limit", [0.001, 1.0])
def test_stopping_at_the_time_limit_never_claims_optimality(limit):
    items, constraints = hard_knapsack()
    started = time.monotonic()
    result = alloc(items, constraints, time_limit_s=limit)
    assert time.monotonic() - started < limit + 20
    status = result["method"]["solver_status"]
    if result["status"] == "succeeded":
        assert status == "time_limit_feasible" and result["outputs"]["mip_gap"] > 1e-4
        assert any("not proven optimal" in u for u in result["unknowns"])
    else:
        assert (result["status"], status, result["outputs"]) == ("failed", "time_limit_no_solution", {})


def test_same_input_and_seed_give_the_same_result_when_the_solve_finishes():
    # Only a search that finishes is reproducible; one stopped by the clock says it may differ.
    items, constraints = hard_knapsack(n=30, k=2)
    first = alloc(items, constraints, seed=7)
    assert first["method"]["solver_status"] == "optimal"
    assert all(first == alloc(items, constraints, seed=7) for _ in range(3))


# ── the independent checker ──
def solved():
    items, constraints = textbook_lp()
    outputs = alloc(items, constraints)["outputs"]
    objective = {"sense": "maximize", "field": "value"}
    return items, objective, constraints, outputs


def violations(mutate):
    items, objective, constraints, outputs = solved()
    outputs = copy.deepcopy(outputs)
    mutate(outputs)
    return checker.violations(items, objective, constraints, outputs)


def test_the_checker_accepts_the_real_solution():
    assert violations(lambda o: None) == []


@pytest.mark.parametrize("mutate,expected", [
    (lambda o: o["allocation"][0].update(value=4.0), "plant3"),
    (lambda o: o["allocation"][0].update(value=-1.0), "lower"),
    (lambda o: o["allocation"].pop(), "missing"),
    (lambda o: o["allocation"].append({"id": "ghost", "value": 1}), "unknown"),
    (lambda o: o["objective"].update(value=40.0), "objective"),
    (lambda o: o["constraints"][0].update(slack=0.0), "slack"),
])
def test_the_checker_catches_a_tampered_solution(mutate, expected):
    assert any(expected in v for v in violations(mutate)), violations(mutate)


def test_the_checker_catches_a_fraction_in_an_integer_item():
    items = [{"id": "x", "value": 1, "type": "integer", "upper": 5}]
    outputs = alloc(items, [con("c", "<=", 3)])["outputs"]
    outputs["allocation"][0]["value"] = 2.5
    assert any("integer" in v for v in
               checker.violations(items, {"sense": "maximize", "field": "value"}, [con("c", "<=", 3)], outputs))


def test_a_solver_that_returns_a_wrong_answer_fails_the_job(monkeypatch):
    from ordi.capabilities.allocate import solve

    real = solve.solve_model

    def wrong(*args, **kwargs):
        outcome = real(*args, **kwargs)
        outcome.values = {k: v + 1 for k, v in outcome.values.items()}
        return outcome

    monkeypatch.setattr(solve, "solve_model", wrong)
    with pytest.raises(SolutionRejected, match="plant"):
        alloc(*textbook_lp())


def test_numpy_types_never_reach_the_result():
    items, constraints = textbook_lp()
    assert not any(isinstance(v, np.generic) for v in values(alloc(items, constraints)).values())
