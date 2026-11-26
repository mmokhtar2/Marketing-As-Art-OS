"""Model an allocation in Pyomo, solve it with HiGHS, check it, and diagnose it when it cannot be solved."""
from __future__ import annotations

import importlib.metadata
import time
from dataclasses import dataclass, field
from typing import Optional

import pyomo.environ as pyo
from pyomo.contrib.solver.common.results import SolutionStatus, TerminationCondition
from pyomo.contrib.solver.solvers.highs import Highs
from pyomo.core.expr.numeric_expr import LinearExpression, MonomialTermExpression

from ordi.capabilities.allocate import check
from ordi.capabilities.allocate.inputs import Constraint, Item, Problem, parse
from ordi.core import report
from ordi.core.diagnostics import minimal_conflict
from ordi.core.errors import InputError, SolutionRejected
from ordi.core.schema import JobContext, ResultContract
from ordi.core.sufficiency import Requirement, evaluate

DEFAULT_TIME_LIMIT_S = 30.0
MAX_TIME_LIMIT_S = 60.0
DIAGNOSIS_LIMIT_S = 30.0
DEFAULT_MIP_GAP = 1e-4


@dataclass
class Outcome:
    status: str                      # optimal | time_limit_feasible | infeasible | unbounded | no_solution
    values: dict[str, float] = field(default_factory=dict)
    objective: Optional[float] = None
    bound: Optional[float] = None
    duals: dict[str, float] = field(default_factory=dict)


def _bounds(item: Item, active: set) -> tuple[Optional[float], Optional[float]]:
    """Bounds the user gave can be switched off for diagnosis; the item's domain cannot."""
    lower = item.lower if item.lower is not None and f"lower:{item.id}" in active else None
    if lower is None and (item.lower is None or item.lower >= 0):
        lower = 0.0
    upper = item.upper if item.upper is not None and f"upper:{item.id}" in active else None
    if item.kind == "binary":
        lower = max(lower or 0.0, 0.0)
        upper = 1.0 if upper is None else min(upper, 1.0)
    return lower, upper


def candidates(problem: Problem) -> list[str]:
    ids = [c.id for c in problem.constraints]
    for item in problem.items:
        if item.lower is not None and item.lower != 0:
            ids.append(f"lower:{item.id}")
        if item.upper is not None:
            ids.append(f"upper:{item.id}")
    return ids


def build_model(problem: Problem, active: set, relax: Optional[str] = None, feasibility_only: bool = False):
    """`active` lists the constraint and bound ids that apply. `relax` names one that may be broken, at a cost."""
    model = pyo.ConcreteModel()
    index = {item.id: n for n, item in enumerate(problem.items)}
    domains = {"continuous": pyo.Reals, "integer": pyo.Integers, "binary": pyo.Binary}
    model.x = pyo.Var(range(len(problem.items)), domain=lambda m, n: domains[problem.items[n].kind])
    model.rows = pyo.ConstraintList()
    if relax is not None:
        model.over = pyo.Var(domain=pyo.NonNegativeReals)
        model.under = pyo.Var(domain=pyo.NonNegativeReals)
    for item in problem.items:
        n = index[item.id]
        lower, upper = _bounds(item, active)
        if relax == f"lower:{item.id}":
            model.rows.add(model.x[n] + model.under >= item.lower)
            lower = None
        if relax == f"upper:{item.id}":
            model.rows.add(model.x[n] - model.over <= item.upper)
            upper = None
        model.x[n].setlb(lower)
        model.x[n].setub(upper)
    handles: dict[str, object] = {}
    for constraint in problem.constraints:
        if constraint.id not in active:
            continue
        expression = LinearExpression([MonomialTermExpression((value, model.x[index[i]]))
                                       for i, value in constraint.coefficients.items()])
        if relax == constraint.id:
            if constraint.sense == "<=":
                expression = expression - model.over
            elif constraint.sense == ">=":
                expression = expression + model.under
            else:
                expression = expression + model.under - model.over
        relation = {"<=": expression <= constraint.rhs, ">=": expression >= constraint.rhs,
                    "==": expression == constraint.rhs}[constraint.sense]
        handles[constraint.name] = model.rows.add(relation)
    if relax is not None:
        model.goal = pyo.Objective(expr=model.over + model.under, sense=pyo.minimize)
    elif feasibility_only:
        model.goal = pyo.Objective(expr=0 * model.x[0], sense=pyo.minimize)
    else:
        linear = sum(problem.objective[item.id] * model.x[index[item.id]] for item in problem.items)
        risk = sum(value * model.x[index[a]] * model.x[index[b]] for (a, b), value in problem.quadratic.items())
        maximize = problem.sense == "maximize"
        model.goal = pyo.Objective(expr=linear - risk if maximize else linear + risk,
                                   sense=pyo.maximize if maximize else pyo.minimize)
    return model, handles


def _solve(model, handles, *, time_limit: float, seed: int, gap: float, want_duals: bool) -> Outcome:
    results = Highs().solve(
        model, load_solutions=False, raise_exception_on_nonoptimal_result=False,
        time_limit=max(time_limit, 1e-3), solver_options={"threads": 1, "random_seed": seed, "mip_rel_gap": gap})
    condition = results.termination_condition
    if condition == TerminationCondition.provenInfeasible:
        return Outcome("infeasible")
    if condition == TerminationCondition.unbounded:
        return Outcome("unbounded")
    if condition == TerminationCondition.infeasibleOrUnbounded:
        return Outcome("infeasible_or_unbounded")
    optimal = condition == TerminationCondition.convergenceCriteriaSatisfied
    usable = results.solution_status in (SolutionStatus.optimal, SolutionStatus.feasible)
    if not usable or results.incumbent_objective is None:
        return Outcome("no_solution")
    results.solution_loader.load_vars()
    outcome = Outcome("optimal" if optimal else "time_limit_feasible",
                      objective=float(results.incumbent_objective),
                      bound=None if results.objective_bound is None else float(results.objective_bound))
    outcome.values = {n: float(pyo.value(model.x[n])) for n in model.x if model.x[n].value is not None}
    if want_duals and optimal:
        duals = results.solution_loader.get_duals()
        outcome.duals = {name: float(duals[row]) for name, row in handles.items() if row in duals}
    return outcome


def is_infeasible(problem: Problem, active: set, time_limit: float, seed: int) -> Optional[bool]:
    model, handles = build_model(problem, active, feasibility_only=True)
    status = _solve(model, handles, time_limit=time_limit, seed=seed, gap=1.0, want_duals=False).status
    if status == "infeasible" or status == "infeasible_or_unbounded":
        return True            # with a zero objective nothing can be unbounded
    if status in ("optimal", "time_limit_feasible"):
        return False
    return None


def solve_model(problem: Problem, *, time_limit: float, seed: int, gap: float) -> Outcome:
    """The main solve. Values come back keyed by item id."""
    active = set(candidates(problem))
    model, handles = build_model(problem, active)
    outcome = _solve(model, handles, time_limit=time_limit, seed=seed, gap=gap, want_duals=problem.kind != "MIP")
    if outcome.status in ("unbounded", "infeasible_or_unbounded"):
        outcome = Outcome("infeasible" if is_infeasible(problem, active, time_limit, seed) else "unbounded")
    for n, item in enumerate(problem.items):
        if outcome.objective is None:
            break
        value = outcome.values.pop(n, 0.0)        # an item in no row and no objective has no solver value
        if item.kind != "continuous" and abs(value - round(value)) <= 1e-6:
            value = float(round(value))
        lower, upper = _bounds(item, active)
        # Remove solver noise at the bounds; anything larger is left for the checker to reject.
        for edge in (lower, upper):
            if edge is not None and abs(value - edge) <= 1e-9 * max(1.0, abs(edge)):
                value = edge
        outcome.values[item.id] = round(value, 10) + 0.0
    return outcome


def _constraint_rows(problem: Problem, outcome: Outcome) -> list[dict]:
    rows = []
    for c in problem.constraints:
        activity = sum(value * outcome.values[i] for i, value in c.coefficients.items())
        slack = c.rhs - activity if c.sense == "<=" else activity - c.rhs if c.sense == ">=" else 0.0
        price = outcome.duals.get(c.name)
        rows.append({"name": c.name, "sense": c.sense, "rhs": c.rhs, "share_limit": c.share,
                     "activity": round(activity, 9) + 0.0,
                     "slack": round(slack, 9) + 0.0, "binding": abs(slack) <= 1e-6 * max(1.0, abs(c.rhs)),
                     "shadow_price": None if price is None else round(price, 6) + 0.0})
    return rows


def _describe(c: Constraint) -> str:
    if c.share is not None:
        return f"{c.name}: selected total {c.sense} {c.share:g} x total"
    return f"{c.name}: weighted total {c.sense} {c.rhs:g}"


def _relaxation(problem: Problem, identifier: str, limit: float, seed: int) -> dict:
    """The smallest change to this one limit that makes everything else satisfiable, verified by solving again."""
    kind, name = identifier.split(":", 1)
    entry = {"id": identifier, "name": name if kind == "constraint" else identifier,
             "new_limit": None, "restores_feasibility": False}
    constraint = next((c for c in problem.constraints if c.id == identifier), None)
    active = set(candidates(problem))
    if constraint is not None and constraint.share is not None:
        entry["restores_feasibility"] = is_infeasible(problem, active - {identifier}, limit, seed) is False
        return entry                              # a share limit is removed or re-stated, not shifted
    model, handles = build_model(problem, active, relax=identifier)
    if _solve(model, handles, time_limit=limit, seed=seed, gap=0.0, want_duals=False).status != "optimal":
        return entry
    over, under = pyo.value(model.over), pyo.value(model.under)
    if constraint is not None:
        old = constraint.rhs
    else:
        item = next(i for i in problem.items if i.id == name)
        old = item.lower if kind == "lower" else item.upper
    entry["new_limit"] = round(old + over - under, 9) + 0.0
    if constraint is not None:
        constraint.rhs, kept = entry["new_limit"], constraint.rhs
        entry["restores_feasibility"] = is_infeasible(problem, active, limit, seed) is False
        constraint.rhs = kept
    else:
        item = next(i for i in problem.items if i.id == name)
        kept = (item.lower, item.upper)
        if kind == "lower":
            item.lower = entry["new_limit"]
        else:
            item.upper = entry["new_limit"]
        entry["restores_feasibility"] = is_infeasible(problem, set(candidates(problem)), limit, seed) is False
        item.lower, item.upper = kept
    return entry


def diagnose(problem: Problem, seed: int) -> dict:
    deadline = time.monotonic() + DIAGNOSIS_LIMIT_S

    def verdict(subset: list[str]) -> Optional[bool]:
        return is_infeasible(problem, set(subset), max(deadline - time.monotonic(), 0.01), seed)

    conflict, minimal = minimal_conflict(candidates(problem), verdict, deadline)
    by_id = {c.id: c for c in problem.constraints}
    described = []
    for identifier in conflict:
        kind, name = identifier.split(":", 1)
        if kind == "constraint":
            described.append({"id": identifier, "name": name, "description": _describe(by_id[identifier])})
        else:
            item = next(i for i in problem.items if i.id == name)
            limit = item.lower if kind == "lower" else item.upper
            described.append({"id": identifier, "name": identifier,
                              "description": f"{name}: {kind} bound {limit:g}"})
    relaxations = [_relaxation(problem, i, max(deadline - time.monotonic(), 1.0), seed) for i in conflict[:20]
                   if time.monotonic() < deadline]
    return {"conflicting_constraints": described, "minimal": minimal, "relaxations": relaxations}


def _method() -> tuple[str, str]:
    return "pyomo+highs", (f"pyomo {importlib.metadata.version('pyomo')}; "
                           f"highs {importlib.metadata.version('highspy')}")


def run(context: JobContext) -> ResultContract:
    time_limit = report.time_limit_of(context, DEFAULT_TIME_LIMIT_S, MAX_TIME_LIMIT_S)
    seed = report.seed_of(context)
    gap = context.params.get("mip_gap", DEFAULT_MIP_GAP)
    if isinstance(gap, bool) or not isinstance(gap, (int, float)) or not 0 <= gap <= 0.5:
        raise InputError("mip_gap must be between 0 and 0.5")
    parsed = parse(context)
    sufficiency = evaluate([Requirement(name, actual=count, minimum=1) for name, count in parsed.counts.items()])
    if parsed.problem is None:
        sufficiency = sufficiency.model_copy(update={"level": "insufficient"})
        return report.build(context, status="insufficient_data", method=_method(), solver_status=None,
                            sufficiency=sufficiency, unknowns=parsed.missing)
    problem = parsed.problem
    fallback = bool(parsed.template_notes)
    if fallback:
        sufficiency = sufficiency.model_copy(update={"level": "limited"})
    assumptions = ["Inputs are treated as exact; no uncertainty was sampled.",
                   "Amounts may take any value in range unless an item is marked integer or binary.",
                   "An item cannot be negative unless it gives a negative lower bound.",
                   *parsed.template_notes]
    statements = [_describe(c) for c in problem.constraints]
    unknowns = ["How the plan changes if the supplied figures differ from reality was not tested."]
    common = dict(method=_method(), sufficiency=sufficiency, assumptions=assumptions, constraints=statements,
                  fallback_used=fallback)

    outcome = solve_model(problem, time_limit=time_limit, seed=seed, gap=float(gap))
    if outcome.status == "infeasible":
        diagnosis = diagnose(problem, seed)
        if not diagnosis["minimal"]:
            unknowns.append("The reported conflict was not proven to be the smallest one.")
        return report.build(context, status="infeasible", solver_status="infeasible", outputs=diagnosis,
                            unknowns=unknowns, **common)
    if outcome.status == "unbounded":
        return report.build(context, status="failed", solver_status="unbounded", unknowns=[
            "The objective can grow without limit: add an upper bound or a capacity constraint."], **common)
    if outcome.status == "no_solution":
        return report.build(context, status="failed", solver_status="time_limit_no_solution", unknowns=[
            "No allocation was found within the time limit; raise time_limit_s or simplify the problem."], **common)

    mip_gap = None
    if problem.kind == "MIP" and outcome.bound is not None:
        distance = abs(outcome.bound - outcome.objective)
        mip_gap = round(distance / max(abs(outcome.objective), 1e-9), 8) if distance > 0 else 0.0
        if mip_gap > 1e12:
            mip_gap = None
    if outcome.status == "time_limit_feasible":
        unknowns.append("The time limit was reached: this allocation is feasible but not proven optimal, "
                        "and a repeat run may differ.")
    linear = sum(problem.objective[i] * v for i, v in outcome.values.items())
    outputs = {
        "problem_class": problem.kind,
        "allocation": [{"id": item.id, "value": outcome.values[item.id]} for item in problem.items],
        "objective": {"sense": problem.sense, "value": round(outcome.objective, 9) + 0.0,
                      "linear": round(linear, 9) + 0.0,
                      "risk": round(abs(outcome.objective - linear), 9) if problem.quadratic else 0.0},
        "constraints": _constraint_rows(problem, outcome),
        "mip_gap": mip_gap,
        "best_bound": None if problem.kind != "MIP" or mip_gap is None else round(outcome.bound, 9) + 0.0,
    }
    if problem.kind == "MIP":
        unknowns.append("Shadow prices are not defined for integer problems.")
    rejected = check.violations(context.dataset, problem.effective_objective, problem.effective_constraints, outputs)
    if rejected:
        raise SolutionRejected("; ".join(rejected[:5]))
    return report.build(context, status="succeeded", solver_status=outcome.status, outputs=outputs,
                        unknowns=unknowns, **common)
