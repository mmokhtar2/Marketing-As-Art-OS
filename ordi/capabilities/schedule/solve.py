"""Model a schedule in CP-SAT, solve it, check it, and explain it by its conflict when it cannot be done.

Hard rules belong to named groups, so a conflict can be found by leaving groups out. Two things are physical and
never left out: one resource cannot do two things at once, and a task has its duration.

Reproducibility: one search worker, a fixed seed, and a deterministic work budget equal to time_limit_s. The wall
clock is capped at twice that; if the cap, not the budget, ends a search, a repeat run may differ and says so.
"""
from __future__ import annotations

import importlib.metadata
import time
from dataclasses import dataclass, field
from typing import Optional

from ortools.sat.python import cp_model

from ordi.capabilities.schedule import check
from ordi.capabilities.schedule.inputs import Problem, parse
from ordi.core import report
from ordi.core.diagnostics import minimal_conflict
from ordi.core.errors import InputError, SolutionRejected
from ordi.core.schema import JobContext, ResultContract
from ordi.core.sufficiency import Requirement, evaluate

# Worst case inside the 120 s job timeout: main 2 x 25 s, diagnosis 25 s, partial plan 2 x 2 x 8 s.
DEFAULT_TIME_LIMIT_S = 20.0
MAX_TIME_LIMIT_S = 25.0
DIAGNOSIS_LIMIT_S = 25.0
PARTIAL_PHASE_LIMIT_S = 8.0
SCALE = 1000


@dataclass
class Outcome:
    status: str                    # optimal | feasible_time_limit | infeasible | no_solution
    assignments: list[dict] = field(default_factory=list)
    objective: Optional[float] = None
    bound: Optional[float] = None
    stopped_by_clock: bool = False
    coverage_proven: bool = True   # partial plans: no plan meets more demand


@dataclass
class Model:
    cp: cp_model.CpModel
    pick: dict                     # (demand index, resource index) -> presence literal
    start: dict                    # task index -> start variable
    objective: object = None
    coverage: object = None


def scaled(value: float) -> int:
    return round(value * SCALE)


def groups(problem: Problem) -> dict[str, str]:
    """Every hard rule group that actually restricts something, with a plain description."""
    out: dict[str, str] = {}
    resources, demands = problem.resources, problem.demands
    if problem.family == "rostering":
        for d in demands:
            out[f"coverage:{d.id}"] = f"{d.id} needs exactly {d.required}"
            if d.skill and any(d.skill not in r.skills for r in resources):
                out[f"skill:{d.id}"] = f"{d.id} requires the skill {d.skill}"
        for r in resources:
            if problem.max_shifts is not None or r.max_shifts is not None:
                out[f"max_shifts:{r.id}"] = f"{r.id} has a limit on the number of shifts"
            if r.max_load is not None:
                out[f"max_load:{r.id}"] = f"{r.id} works at most {r.max_load} time units"
            if problem.min_rest > 0:
                out[f"rest:{r.id}"] = f"{r.id} needs {problem.min_rest} time units between shifts"
    else:
        if problem.stated_horizon is not None:
            out["horizon"] = f"everything must finish by the horizon {problem.stated_horizon}"
        for d in demands:
            if not d.optional:
                out[f"mandatory:{d.id}"] = f"{d.id} must be scheduled"
            if d.release is not None or d.deadline is not None:
                out[f"window:{d.id}"] = f"{d.id} must run between its release and deadline"
            if d.eligible is not None or d.skill:
                out[f"eligibility:{d.id}"] = f"only some resources may do {d.id}"
            for earlier in d.after:
                out[f"precedence:{earlier}>{d.id}"] = f"{d.id} follows {earlier}"
    for r in resources:
        if r.windows is not None:
            out[f"availability:{r.id}"] = f"{r.id} is only available at stated times"
    return out


def build(problem: Problem, active: set, soft: bool = False) -> Model:
    """`soft` drops the demand rules (exact coverage, mandatory) so a partial plan can be found."""
    return (_build_roster if problem.family == "rostering" else _build_intervals)(problem, active, soft)


def _build_roster(problem: Problem, active: set, soft: bool) -> Model:
    cp = cp_model.CpModel()
    demands, resources = problem.demands, problem.resources
    pick = {(i, j): cp.new_bool_var(f"x{i}_{j}") for i in range(len(demands)) for j in range(len(resources))}
    for i, d in enumerate(demands):
        total = sum(pick[i, j] for j in range(len(resources)))
        if soft:
            cp.add(total <= d.required)
        elif f"coverage:{d.id}" in active:
            cp.add(total == d.required)
    counts = []
    for j, r in enumerate(resources):
        intervals = []
        for i, d in enumerate(demands):
            x = pick[i, j]
            if f"skill:{d.id}" in active and d.skill not in r.skills:
                cp.add(x == 0)
            if d.start is not None:
                if (f"availability:{r.id}" in active
                        and not any(s <= d.start and d.end <= e for s, e in r.windows)):
                    cp.add(x == 0)
                intervals.append(cp.new_optional_interval_var(d.start, d.end - d.start, d.end, x, f"v{i}_{j}"))
        cp.add_no_overlap(intervals)
        if f"rest:{r.id}" in active:
            timed = sorted((d.start, d.end, i) for i, d in enumerate(demands) if d.start is not None)
            for position, (_, end, i) in enumerate(timed):
                for start, _, k in timed[position + 1:]:
                    if start - end >= problem.min_rest:
                        break
                    if start >= end:
                        cp.add_bool_or([pick[i, j].negated(), pick[k, j].negated()])
        count = sum(pick[i, j] for i in range(len(demands)))
        if f"max_shifts:{r.id}" in active:
            cp.add(count <= min(c for c in (r.max_shifts, problem.max_shifts) if c is not None))
        if f"max_load:{r.id}" in active:
            cp.add(sum((d.end - d.start) * pick[i, j] for i, d in enumerate(demands) if d.start is not None)
                   <= r.max_load)
        counts.append(count)
    weights = problem.weights
    terms = []
    for (i, j), x in pick.items():
        d, r = demands[i], resources[j]
        coefficient = scaled(weights["cost_weight"] * (r.cost + problem.pair_costs.get((r.id, d.id), 0))
                             - weights["preference_weight"] * r.preferences.get(d.id, 0))
        if coefficient:
            terms.append(coefficient * x)
    if weights["balance_weight"] and resources:
        most = cp.new_int_var(0, len(demands), "most")
        least = cp.new_int_var(0, len(demands), "least")
        for count in counts:
            cp.add(most >= count)
            cp.add(least <= count)
        terms.append(scaled(weights["balance_weight"]) * (most - least))
    return Model(cp, pick, {}, objective=sum(terms), coverage=sum(pick.values()))


def _build_intervals(problem: Problem, active: set, soft: bool) -> Model:
    cp = cp_model.CpModel()
    demands, resources, horizon = problem.demands, problem.resources, problem.horizon
    weights = problem.weights
    pick, start, scheduled = {}, {}, {}
    on_resource: list[list] = [[] for _ in resources]
    terms = []
    for i, d in enumerate(demands):
        scheduled[i] = cp.new_bool_var(f"s{i}")
        start[i] = cp.new_int_var(0, max(horizon - d.duration, 0), f"t{i}")
        if d.duration > horizon:
            cp.add(scheduled[i] == 0)
        for j, r in enumerate(resources):
            x = pick[i, j] = cp.new_bool_var(f"x{i}_{j}")
            on_resource[j].append(cp.new_optional_interval_var(
                start[i], d.duration, start[i] + d.duration, x, f"v{i}_{j}"))
            if f"eligibility:{d.id}" in active and (
                    (d.eligible is not None and r.id not in d.eligible) or (d.skill and d.skill not in r.skills)):
                cp.add(x == 0)
            if f"availability:{r.id}" in active:
                inside = []
                for k, (opens, closes) in enumerate(r.windows):
                    if closes - opens < d.duration:
                        continue
                    w = cp.new_bool_var(f"w{i}_{j}_{k}")
                    cp.add(start[i] >= opens).only_enforce_if(w)
                    cp.add(start[i] + d.duration <= closes).only_enforce_if(w)
                    inside.append(w)
                cp.add(sum(inside) == x)
        cp.add(sum(pick[i, j] for j in range(len(resources))) == scheduled[i])
        if f"window:{d.id}" in active:
            if d.release is not None:
                cp.add(start[i] >= d.release).only_enforce_if(scheduled[i])
            if d.deadline is not None:
                cp.add(start[i] + d.duration <= d.deadline).only_enforce_if(scheduled[i])
        if "horizon" in active:
            cp.add(start[i] + d.duration <= problem.stated_horizon).only_enforce_if(scheduled[i])
        if not soft and f"mandatory:{d.id}" in active:
            cp.add(scheduled[i] == 1)
        if d.due is not None and scaled(weights["tardiness_weight"] * d.priority):
            late = cp.new_int_var(0, max(horizon, 0) + d.duration, f"late{i}")
            cp.add(late >= start[i] + d.duration - d.due).only_enforce_if(scheduled[i])
            terms.append(scaled(weights["tardiness_weight"] * d.priority) * late)
        if d.optional:
            terms.append(scaled(weights["unscheduled_weight"] * d.priority) * (1 - scheduled[i]))
    for intervals in on_resource:
        cp.add_no_overlap(intervals)
    index = {d.id: i for i, d in enumerate(demands)}
    for i, d in enumerate(demands):
        for earlier in d.after:
            if f"precedence:{earlier}>{d.id}" in active:
                e = index[earlier]
                cp.add(start[i] >= start[e] + demands[e].duration).only_enforce_if([scheduled[e], scheduled[i]])
                cp.add_implication(scheduled[i], scheduled[e])
    if scaled(weights["makespan_weight"]):
        makespan = cp.new_int_var(0, max(horizon, 0), "makespan")
        for i, d in enumerate(demands):
            cp.add(makespan >= start[i] + d.duration).only_enforce_if(scheduled[i])
        terms.append(scaled(weights["makespan_weight"]) * makespan)
    return Model(cp, pick, start, objective=sum(terms), coverage=sum(scheduled.values()))


def _solver(limit: float, seed: int) -> cp_model.CpSolver:
    solver = cp_model.CpSolver()
    solver.parameters.num_workers = 1
    solver.parameters.random_seed = seed
    solver.parameters.max_deterministic_time = limit
    solver.parameters.max_time_in_seconds = limit * 2
    return solver


def _assignments(problem: Problem, model: Model, solver: cp_model.CpSolver) -> list[dict]:
    out = []
    for (i, j), x in model.pick.items():
        if solver.boolean_value(x):
            d = problem.demands[i]
            if problem.family == "rostering":
                begin, end = d.start, d.end
            else:
                begin = solver.value(model.start[i])
                end = begin + d.duration
            out.append({"demand": d.id, "resource": problem.resources[j].id, "start": begin, "end": end})
    return sorted(out, key=lambda a: (a["start"] or 0, a["demand"], a["resource"]))


def _optimise(problem: Problem, model: Model, limit: float, seed: int) -> Outcome:
    model.cp.minimize(model.objective)
    solver = _solver(limit, seed)
    code = solver.solve(model.cp)
    if code == cp_model.INFEASIBLE:
        return Outcome("infeasible")
    if code == cp_model.MODEL_INVALID:
        raise InputError(f"the scheduling model is invalid: {model.cp.validate()[:200]}")
    if code not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return Outcome("no_solution")
    optimal = code == cp_model.OPTIMAL
    return Outcome("optimal" if optimal else "feasible_time_limit",
                   assignments=_assignments(problem, model, solver),
                   objective=solver.objective_value / SCALE, bound=solver.best_objective_bound / SCALE,
                   stopped_by_clock=not optimal and solver.wall_time >= limit * 2 * 0.99)


def solve_model(problem: Problem, *, time_limit: float, seed: int) -> Outcome:
    """The main solve, with every hard rule."""
    return _optimise(problem, build(problem, set(groups(problem))), time_limit, seed)


def partial_plan(problem: Problem, seed: int, limit: float) -> Optional[Outcome]:
    """Meet as much demand as possible under every other rule; then prefer the better of those plans."""
    active = set(groups(problem))
    first = build(problem, active, soft=True)
    first.cp.maximize(first.coverage)
    solver = _solver(limit, seed)
    code = solver.solve(first.cp)
    if code not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return None
    most = round(solver.objective_value)
    fallback = Outcome("feasible_time_limit", assignments=_assignments(problem, first, solver))
    second = build(problem, active, soft=True)
    second.cp.add(second.coverage >= most)
    better = _optimise(problem, second, limit, seed)
    chosen = better if better.assignments or most == 0 else fallback
    chosen.coverage_proven = code == cp_model.OPTIMAL
    return chosen


def diagnose(problem: Problem, seed: int) -> tuple[list[dict], bool]:
    described = groups(problem)
    deadline = time.monotonic() + DIAGNOSIS_LIMIT_S

    def verdict(subset: list[str]) -> Optional[bool]:
        model = build(problem, set(subset))
        solver = _solver(max(min(deadline - time.monotonic(), 5.0), 0.01), seed)
        code = solver.solve(model.cp)
        if code == cp_model.INFEASIBLE:
            return True
        return False if code in (cp_model.OPTIMAL, cp_model.FEASIBLE) else None

    conflict, minimal = minimal_conflict(list(described), verdict, deadline)
    return [{"id": g, "description": described[g]} for g in conflict], minimal


def _soft_violations(problem: Problem, assignments: list[dict]) -> list[str]:
    out = []
    if problem.family == "rostering":
        held = {r.id: {a["demand"] for a in assignments if a["resource"] == r.id} for r in problem.resources}
        known = {d.id for d in problem.demands}
        for r in problem.resources:
            for demand, weight in sorted(r.preferences.items()):
                if weight < 0 and demand in held[r.id]:
                    out.append(f"{r.id} is assigned {demand}, marked as unwanted")
                if weight > 0 and demand in known and demand not in held[r.id]:
                    out.append(f"{r.id} does not get preferred {demand}")
        sizes = [len(h) for h in held.values()]
        if problem.weights["balance_weight"] and max(sizes) - min(sizes) > 1:
            out.append("the number of shifts is uneven between resources")
        return out
    placed = {a["demand"]: a for a in assignments}
    for d in problem.demands:
        if d.id not in placed:
            out.append(f"{d.id} is not scheduled")
        elif d.due is not None and placed[d.id]["end"] > d.due:
            out.append(f"{d.id} finishes {placed[d.id]['end'] - d.due} after its due time")
    return out


def _unmet(problem: Problem, assignments: list[dict]) -> list[dict]:
    count: dict[str, int] = {}
    for a in assignments:
        count[a["demand"]] = count.get(a["demand"], 0) + 1
    if problem.family == "rostering":
        return [{"demand": d.id, "required": d.required, "assigned": count.get(d.id, 0)}
                for d in problem.demands if count.get(d.id, 0) < d.required]
    return [{"demand": d.id, "required": 1, "assigned": 0}
            for d in problem.demands if not d.optional and d.id not in count]


def run(context: JobContext) -> ResultContract:
    time_limit = report.time_limit_of(context, DEFAULT_TIME_LIMIT_S, MAX_TIME_LIMIT_S)
    seed = report.seed_of(context)
    parsed = parse(context)
    sufficiency = evaluate([Requirement(name, actual=count, minimum=1) for name, count in parsed.counts.items()])
    method = ("ortools-cp-sat", f"ortools {importlib.metadata.version('ortools')}")
    if parsed.problem is None:
        sufficiency = sufficiency.model_copy(update={"level": "insufficient"})
        return report.build(context, status="insufficient_data", method=method, solver_status=None,
                            sufficiency=sufficiency, unknowns=parsed.missing)
    problem = parsed.problem
    assumptions = ["Inputs are treated as exact; no uncertainty was sampled.",
                   "All times are whole numbers in one unit; one resource does one thing at a time.",
                   "Costs, weights and priorities are used to three decimals."]
    statements = [f"{g}: {text}" for g, text in groups(problem).items()]
    unknowns = ["How the schedule changes if durations, availability or demand differ was not tested."]
    common = dict(method=method, sufficiency=sufficiency, assumptions=assumptions, constraints=statements)

    outcome = solve_model(problem, time_limit=time_limit, seed=seed)
    if outcome.status == "infeasible":
        conflict, minimal = diagnose(problem, seed)
        if not minimal:
            unknowns.append("The reported conflict was not proven to be the smallest one.")
        found = partial_plan(problem, seed, min(time_limit, PARTIAL_PHASE_LIMIT_S))
        plan = None
        if found is not None:
            plan = {"label": "PARTIAL PLAN: does not meet all demand", "assignments": found.assignments,
                    "unmet": _unmet(problem, found.assignments)}
        outputs = {"problem": problem.family, "conflicting_constraints": conflict, "minimal": minimal,
                   "partial": True, "partial_plan": plan}
        if plan is not None:
            rejected = check.violations(context.dataset, context.params, outputs)
            if rejected:
                raise SolutionRejected("; ".join(rejected[:5]))
            unknowns.append("The partial plan leaves demand unmet; it is not a solution to the problem as given.")
            if not found.coverage_proven:
                unknowns.append("It may be possible to cover more demand than this partial plan does.")
        else:
            unknowns.append("No partial plan was found in the time allowed.")
        return report.build(context, status="infeasible", solver_status="infeasible", outputs=outputs,
                            unknowns=unknowns, **common)
    if outcome.status == "no_solution":
        return report.build(context, status="failed", solver_status="time_limit_no_solution", unknowns=[
            "No schedule was found within the time limit; raise time_limit_s or simplify the problem."], **common)

    if outcome.status == "feasible_time_limit":
        unknowns.append("The search budget ran out: this schedule is feasible but not proven optimal.")
        if outcome.stopped_by_clock:
            unknowns.append("The wall-clock cap ended the search, so a repeat run may differ.")
    outputs = {"problem": problem.family, "assignments": outcome.assignments,
               "objective": {"sense": "minimize", "value": round(outcome.objective, 3) + 0.0},
               "best_bound": round(outcome.bound, 3) + 0.0,
               "soft_violations": _soft_violations(problem, outcome.assignments), "partial": False}
    rejected = check.violations(context.dataset, context.params, outputs)
    if rejected:
        raise SolutionRejected("; ".join(rejected[:5]))
    return report.build(context, status="succeeded", solver_status=outcome.status, outputs=outputs,
                        unknowns=unknowns, **common)
