"""A first-fit schedule, under the same hard rules, checked by the same independent checker.

Rosters: shifts that need a skill are filled first, then the rest by start time. Each place goes to the first listed
person who may take it without breaking a hard rule. Preferences, cost and balance are not looked at.

Jobs: in order of release time, and never before the jobs it follows, each job goes to whichever eligible resource can
start it soonest (the first listed on a tie). Due times and priorities are not looked at.
"""
from __future__ import annotations

from typing import Optional

from ordi.capabilities.schedule import check
from ordi.capabilities.schedule.inputs import Demand, Problem, Resource, parse
from ordi.core.errors import SolutionRejected
from ordi.core.schema import JobContext

ROSTER = ("Shifts needing a skill are filled first, then the rest by start time; each place goes to the first listed "
          "person who may take it under every hard rule.")
JOBS = ("In order of release time, each job goes to the eligible resource that can start it soonest; due times and "
        "priorities are not looked at.")


def _inside(resource: Resource, start: int, end: int) -> bool:
    return resource.windows is None or any(s <= start and end <= e for s, e in resource.windows)


def _may_take(problem: Problem, resource: Resource, shift: Demand, held: list[Demand]) -> bool:
    if shift.skill and shift.skill not in resource.skills:
        return False
    caps = [c for c in (resource.max_shifts, problem.max_shifts) if c is not None]
    if caps and len(held) >= min(caps):
        return False
    if shift.start is None:
        return True
    if not _inside(resource, shift.start, shift.end):
        return False
    load = sum(d.end - d.start for d in held if d.start is not None) + shift.end - shift.start
    if resource.max_load is not None and load > resource.max_load:
        return False
    return all(d.start is None or shift.start >= d.end + problem.min_rest or d.start >= shift.end + problem.min_rest
               for d in held)


def _roster(problem: Problem) -> list[dict]:
    held: dict[str, list[Demand]] = {r.id: [] for r in problem.resources}
    order = sorted(range(len(problem.demands)), key=lambda i: (
        problem.demands[i].skill is None, problem.demands[i].start or 0, i))
    out = []
    for i in order:
        shift = problem.demands[i]
        placed = 0
        for resource in problem.resources:
            if placed == shift.required:
                break
            if _may_take(problem, resource, shift, held[resource.id]):
                held[resource.id].append(shift)
                out.append({"demand": shift.id, "resource": resource.id, "start": shift.start, "end": shift.end})
                placed += 1
    return out


def _earliest(resource: Resource, task: Demand, ready: int, busy: list, horizon: Optional[int]) -> Optional[int]:
    """The first minute at which the task fits on this resource, or None."""
    windows = resource.windows or [(0, 10**9)]
    for opens, closes in sorted(windows):
        start = max(opens, ready)
        for begin, end in sorted(busy):
            if start + task.duration <= begin:
                break
            if start < end:
                start = end
        finish = start + task.duration
        if finish <= closes and (task.deadline is None or finish <= task.deadline) \
                and (horizon is None or finish <= horizon):
            return start
    return None


def _jobs(problem: Problem) -> list[dict]:
    busy: dict[str, list] = {r.id: [] for r in problem.resources}
    ends: dict[str, int] = {}
    waiting = list(enumerate(problem.demands))
    out = []
    while waiting:
        ready = [(i, d) for i, d in waiting if all(e in ends for e in d.after)]
        if not ready:                      # whatever is left follows a job that was never placed
            break
        i, task = min(ready, key=lambda pair: (pair[1].release or 0, pair[0]))
        waiting.remove((i, task))
        not_before = max([task.release or 0, *(ends[e] for e in task.after)])
        best = None
        for position, resource in enumerate(problem.resources):
            if (task.eligible is not None and resource.id not in task.eligible) \
                    or (task.skill and task.skill not in resource.skills):
                continue
            start = _earliest(resource, task, not_before, busy[resource.id], problem.stated_horizon)
            if start is not None and (best is None or (start, position) < best[:2]):
                best = (start, position, resource.id)
        if best is not None:
            start, _, name = best
            busy[name].append((start, start + task.duration))
            ends[task.id] = start + task.duration
            out.append({"demand": task.id, "resource": name, "start": start, "end": start + task.duration})
    return out


def _value(problem: Problem, assignments: list[dict]) -> float:
    """The solver's objective for this plan, with every coefficient used to three decimals."""
    weights = problem.weights

    def thousandths(x: float) -> float:
        return round(x * 1000) / 1000

    if problem.family == "rostering":
        people = {r.id: r for r in problem.resources}
        total = sum(thousandths(
            weights["cost_weight"] * (people[a["resource"]].cost
                                      + problem.pair_costs.get((a["resource"], a["demand"]), 0))
            - weights["preference_weight"] * people[a["resource"]].preferences.get(a["demand"], 0))
            for a in assignments)
        sizes = [sum(a["resource"] == r for a in assignments) for r in people]
        return total + thousandths(weights["balance_weight"]) * (max(sizes) - min(sizes))
    placed = {a["demand"]: a for a in assignments}
    total = thousandths(weights["makespan_weight"]) * max((a["end"] for a in assignments), default=0)
    for task in problem.demands:
        if task.id in placed and task.due is not None:
            total += thousandths(weights["tardiness_weight"] * task.priority) * max(
                0, placed[task.id]["end"] - task.due)
        if task.id not in placed and task.optional:
            total += thousandths(weights["unscheduled_weight"] * task.priority)
    return total


def solve(context: JobContext) -> dict:
    """{rule, description, status, sense, objective, unmet, assignments} for the job, under its hard rules."""
    problem = parse(context).problem
    rostering = problem.family == "rostering"
    assignments = _roster(problem) if rostering else _jobs(problem)
    assignments.sort(key=lambda a: (a["start"] or 0, a["demand"], a["resource"]))
    count: dict[str, int] = {}
    for a in assignments:
        count[a["demand"]] = count.get(a["demand"], 0) + 1
    unmet = [{"demand": d.id, "required": d.required, "assigned": count.get(d.id, 0)} for d in problem.demands
             if (count.get(d.id, 0) < d.required if rostering else not d.optional and d.id not in count)]
    value = _value(problem, assignments)
    if unmet:
        outputs = {"partial": True, "partial_plan": {"assignments": assignments, "unmet": unmet}}
    else:
        outputs = {"partial": False, "assignments": assignments, "objective": {"value": value}}
    broken = check.violations(context.dataset, context.params, outputs)
    if broken:
        raise SolutionRejected("; ".join(broken[:5]))
    short = sum(u["required"] - u["assigned"] for u in unmet)
    return {"rule": "first-fit", "description": ROSTER if rostering else JOBS, "sense": "minimize",
            "status": "incomplete" if unmet else "feasible",
            "objective": None if unmet else round(value, 3) + 0.0, "unmet": short, "assignments": assignments}
