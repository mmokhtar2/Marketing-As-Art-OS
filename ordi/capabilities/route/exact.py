"""Can every required stop be served at once?  An exact CP-SAT model, used only to prove or explain infeasibility.

The routing search is a heuristic: when it fails to place a stop it has proven nothing. Only a "no" from this
model, or from simple arithmetic (`static_conflicts`), makes a job infeasible.

Constraint groups, any of which can be switched off to find a minimal conflict:
  serve:<stop>   window:<stop>   capacity:<vehicle>   shift:<vehicle>   max_distance:<vehicle>
"""
from __future__ import annotations

import math
import time
from dataclasses import dataclass
from typing import Optional

import numpy as np
from ortools.sat.python import cp_model

from ordi.capabilities.route.inputs import MAX_TIME, SCALE, Problem
from ordi.core.diagnostics import minimal_conflict

MAX_SIZE = 60_000                 # vehicles x places x places: above this no proof is attempted


@dataclass
class Answer:
    feasible: Optional[bool]                       # None: not decided
    routes: Optional[dict[str, list[str]]]


def groups(problem: Problem) -> dict[str, str]:
    out = {}
    for stop in problem.stops:
        if stop.penalty is None:
            out[f"serve:{stop.id}"] = f"stop {stop.id} must be served"
            if stop.window != (0, MAX_TIME):
                out[f"window:{stop.id}"] = (f"service at {stop.id} starts between minute {stop.window[0]} "
                                            f"and minute {stop.window[1]}")
    for v in problem.vehicles:
        leave, back = problem.trip(v)
        out[f"capacity:{v.id}"] = f"vehicle {v.id} carries at most {v.capacity:g}"
        if back < MAX_TIME:
            out[f"shift:{v.id}"] = f"vehicle {v.id} leaves at minute {leave} and is back by minute {back}"
        if v.max_distance is not None:
            out[f"max_distance:{v.id}"] = f"vehicle {v.id} travels at most {v.max_distance:g}"
    return out


def feasible(problem: Problem, active: set, limit: float) -> Answer:
    """Whether the stops named by an active serve group can all be served under the active rules."""
    stops = [s for s in problem.stops if f"serve:{s.id}" in active]
    if not stops:
        return Answer(True, {v.id: [] for v in problem.vehicles})
    n = len(stops)
    if len(problem.vehicles) * (n + 1) ** 2 > MAX_SIZE:
        return Answer(None, None)
    cp = cp_model.CpModel()
    horizon = 2 * MAX_TIME
    node = [problem.node(s.id) for s in stops]
    start = []
    for s in stops:
        lo, hi = s.window if f"window:{s.id}" in active else (0, horizon)
        start.append(cp.new_int_var(lo, hi, f"t_{s.id}"))
    visits = [[cp.new_bool_var(f"v{k}_{i}") for i in range(n)] for k in range(len(problem.vehicles))]
    arcs_of = []
    for k, v in enumerate(problem.vehicles):
        leave, back = problem.trip(v)
        if f"shift:{v.id}" not in active:
            back = horizon
        first, last = problem.node(v.start), problem.node(v.end)
        unused = cp.new_bool_var(f"unused{k}")
        arcs = [(0, 0, unused)]
        lengths = []
        for i in range(n):
            cp.add_implication(visits[k][i], unused.negated())
            arcs.append((i + 1, i + 1, visits[k][i].negated()))
            out = cp.new_bool_var(f"a{k}_0_{i}")
            home = cp.new_bool_var(f"a{k}_{i}_0")
            arcs += [(0, i + 1, out), (i + 1, 0, home)]
            lengths += [(int(problem.distance[first, node[i]]), out), (int(problem.distance[node[i], last]), home)]
            cp.add(start[i] >= leave + int(problem.time[first, node[i]])).only_enforce_if(out)
            cp.add(start[i] + stops[i].service + int(problem.time[node[i], last]) <= back).only_enforce_if(home)
            for j in range(n):
                if i != j:
                    step = cp.new_bool_var(f"a{k}_{i}_{j}")
                    arcs.append((i + 1, j + 1, step))
                    lengths.append((int(problem.distance[node[i], node[j]]), step))
                    cp.add(start[j] >= start[i] + stops[i].service
                           + int(problem.time[node[i], node[j]])).only_enforce_if(step)
        cp.add_circuit(arcs)
        if f"capacity:{v.id}" in active:
            cp.add(sum(math.ceil(s.demand * SCALE - 1e-6) * visits[k][i] for i, s in enumerate(stops))
                   <= math.floor(v.capacity * SCALE + 1e-6))
        if f"max_distance:{v.id}" in active and v.max_distance is not None:
            cp.add(sum(d * lit for d, lit in lengths) <= round(v.max_distance * SCALE))
        if leave > problem.depots[v.start][1]:          # its depot is closed by the time it may leave
            cp.add(unused == 1)
        arcs_of.append(arcs)
    for i in range(n):
        cp.add_exactly_one(visits[k][i] for k in range(len(problem.vehicles)))

    solver = cp_model.CpSolver()
    solver.parameters.num_workers = 1
    solver.parameters.max_deterministic_time = limit
    solver.parameters.max_time_in_seconds = limit
    code = solver.solve(cp)
    if code == cp_model.INFEASIBLE:
        return Answer(False, None)
    if code not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return Answer(None, None)
    routes = {}
    for k, v in enumerate(problem.vehicles):
        after = {a: b for a, b, lit in arcs_of[k] if a != b and solver.boolean_value(lit)}
        order, here = [], after.get(0)
        while here:
            order.append(stops[here - 1].id)
            here = after.get(here)
        routes[v.id] = order
    return Answer(True, routes)


def _shortest(table: np.ndarray) -> np.ndarray:
    """No way from a to b, through any places, is shorter than this."""
    best = table.copy()
    np.fill_diagonal(best, 0)
    for through in range(len(best)):
        best = np.minimum(best, best[:, through, None] + best[None, through, :])
    return best


def unservable(problem: Problem) -> dict[str, tuple[str, str, list[str]]]:
    """Stops that no vehicle could serve even with nothing else to do: stop id -> (reason, detail, groups)."""
    time_floor, distance_floor = _shortest(problem.time), _shortest(problem.distance)
    out = {}
    for stop in problem.stops:
        here = problem.node(stop.id)
        carrying = [v for v in problem.vehicles if stop.demand <= v.capacity + 1e-9]
        if not carrying:
            largest = max(v.capacity for v in problem.vehicles)
            out[stop.id] = ("demand_exceeds_every_capacity",
                            f"demand {stop.demand:g} is more than the largest vehicle carries ({largest:g})",
                            ["capacity"])
            continue
        in_hours, in_time, near_enough = [], [], []
        for v in carrying:
            leave, back = problem.trip(v)
            if leave > problem.depots[v.start][1]:
                continue
            a, b = problem.node(v.start), problem.node(v.end)
            arrive = leave + int(time_floor[a, here])
            if arrive + stop.service + int(time_floor[here, b]) <= back:
                in_hours.append(v)
            begin = max(arrive, stop.window[0])
            if begin <= stop.window[1] and begin + stop.service + int(time_floor[here, b]) <= back:
                in_time.append(v)
                length = int(distance_floor[a, here] + distance_floor[here, b])
                if v.max_distance is None or length <= round(v.max_distance * SCALE):
                    near_enough.append(v)
        if not in_hours:
            out[stop.id] = ("vehicle_hours_too_short",
                            "no vehicle can reach it, serve it and get back within its hours and the depot hours",
                            [f"shift:{v.id}" for v in carrying])
        elif not in_time:
            out[stop.id] = ("time_window_unreachable",
                            "no vehicle can start service inside the window and get back within its hours",
                            [f"window:{stop.id}"])
        elif not near_enough:
            out[stop.id] = ("exceeds_max_distance", "the shortest trip serving it is longer than any vehicle may go",
                            [f"max_distance:{v.id}" for v in in_time])
    return out


def static_conflicts(problem: Problem, blocked: dict) -> list[dict]:
    """Proofs of infeasibility that need no search."""
    found: dict[str, str] = {}
    described = groups(problem)
    for stop in problem.stops:
        if stop.penalty is None and stop.id in blocked:
            reason, detail, names = blocked[stop.id]
            found[f"serve:{stop.id}"] = f"stop {stop.id} must be served"
            for name in names:
                found[name] = described.get(name, f"{stop.id}: {detail}")
    if not found:
        needed = sum(s.demand for s in problem.stops if s.penalty is None)
        carried = sum(v.capacity for v in problem.vehicles)
        if needed > carried + 1e-9:
            found["total_capacity"] = (f"required stops need {needed:g} and all vehicles together carry "
                                       f"{carried:g}; each vehicle makes one trip")
    return [{"id": name, "description": text} for name, text in found.items()]


def diagnose(problem: Problem, limit: float) -> tuple[list[dict], bool]:
    """A smallest set of rules that cannot all hold. The caller has already proven the whole set infeasible."""
    described = groups(problem)
    deadline = time.monotonic() + limit

    def verdict(subset: list[str]) -> Optional[bool]:
        answer = feasible(problem, set(subset), max(min(deadline - time.monotonic(), 3.0), 0.01))
        return None if answer.feasible is None else not answer.feasible

    conflict, minimal = minimal_conflict(list(described), verdict, deadline)
    return [{"id": g, "description": described[g]} for g in conflict], minimal
