"""route with the OR-Tools routing library.

The search is guided local search, ended by a count of solutions and of failed moves, so a run that finishes inside
its time limit is repeatable. The library proves no lower bound, so no optimality gap is reported unless it says the
plan is optimal. A required stop left unplaced by the search means nothing by itself: ordi.capabilities.route.exact
must prove the job infeasible, otherwise the job fails without a plan.
"""
from __future__ import annotations

import importlib.metadata
import math
import time
from dataclasses import dataclass
from typing import Optional

from ortools.constraint_solver import pywrapcp, routing_enums_pb2

from ordi.capabilities.route import check, exact
from ordi.capabilities.route.inputs import MAX_TIME, SCALE, Problem, parse
from ordi.core import report
from ordi.core.errors import InputError, SolutionRejected
from ordi.core.schema import JobContext, ResultContract
from ordi.core.sufficiency import Requirement, evaluate

DEFAULT_TIME_LIMIT_S, MAX_TIME_LIMIT_S = 20.0, 60.0
MAX_SOLUTION_LIMIT = 1_000_000
FAILURE_LIMIT = 100_000          # ends a search that has stopped finding anything, without looking at the clock
PROOF_LIMIT_S = 10.0
DIAGNOSIS_LIMIT_S = 15.0
PARTIAL_TIME_LIMIT_S = 10.0
SECOND_SEARCH_LIMIT_S = 20.0     # with the first search, the proof and the diagnosis this stays inside 120 s


def default_solutions(stops: int) -> int:
    """More for small problems, where a solution is cheap; fewer for large ones, to stay inside the time limit."""
    return max(100, min(2000, 10_000 // max(stops, 1)))


@dataclass
class Found:
    routes: dict[str, list[str]]             # vehicle id -> stop ids in order
    status: str                              # optimal | feasible_search_budget | feasible_time_limit | none
    seconds: float = 0.0


def search(problem: Problem, *, time_limit: float, solutions: int, seed: int,
           start: Optional[dict[str, list[str]]] = None) -> Found:
    """The cheapest routes found. Required stops carry a penalty larger than any whole plan, so one is returned even
    when not everything fits."""
    cars = [v for v in problem.vehicles if problem.usable(v)]
    if not cars:
        return Found({}, "feasible_search_budget")
    depots = sorted({d for v in cars for d in (v.start, v.end)})
    names = depots + [s.id for s in problem.stops]
    rows = [problem.node(n) for n in names]
    service = [0] * len(depots) + [s.service for s in problem.stops]
    demand = [0] * len(depots) + [math.ceil(s.demand * SCALE - 1e-6) for s in problem.stops]
    manager = pywrapcp.RoutingIndexManager(len(names), len(cars), [depots.index(v.start) for v in cars],
                                           [depots.index(v.end) for v in cars])
    routing = pywrapcp.RoutingModel(manager)
    distance = [[int(problem.distance[a, b]) for b in rows] for a in rows]
    far = routing.RegisterTransitMatrix(distance)
    costs: dict[float, int] = {}
    for k, v in enumerate(cars):
        if v.cost_per_distance not in costs:
            costs[v.cost_per_distance] = routing.RegisterTransitMatrix(
                [[round(d * v.cost_per_distance) for d in line] for line in distance])
        routing.SetArcCostEvaluatorOfVehicle(costs[v.cost_per_distance], k)
        routing.SetFixedCostOfVehicle(round(v.fixed_cost * SCALE), k)

    horizon = 2 * MAX_TIME
    minutes = routing.RegisterTransitMatrix(
        [[service[i] + (int(problem.time[a, b]) if a != b else 0) for b in rows] for i, a in enumerate(rows)])
    routing.AddDimension(minutes, horizon, horizon, False, "time")
    clock = routing.GetDimensionOrDie("time")
    load = routing.RegisterUnaryTransitVector(demand)
    routing.AddDimensionWithVehicleCapacity(
        load, 0, [math.floor(v.capacity * SCALE + 1e-6) for v in cars], True, "load")
    unlimited = 10**15
    routing.AddDimensionWithVehicleCapacity(
        far, 0, [unlimited if v.max_distance is None else round(v.max_distance * SCALE) for v in cars], True, "far")
    for k, v in enumerate(cars):
        leave, back = problem.trip(v)
        clock.CumulVar(routing.Start(k)).SetRange(leave, leave)
        clock.CumulVar(routing.End(k)).SetRange(leave, min(back, horizon))

    optional = sum(round(s.penalty * SCALE) for s in problem.stops if s.penalty is not None)
    dearest = max(map(max, distance)) * max(max(v.cost_per_distance for v in cars), 1)
    required = int(optional + sum(round(v.fixed_cost * SCALE) for v in cars)
                   + dearest * (len(problem.stops) + len(cars)) + 1)
    for offset, stop in enumerate(problem.stops):
        index = manager.NodeToIndex(len(depots) + offset)
        clock.CumulVar(index).SetRange(*stop.window)
        routing.AddDisjunction([index], required if stop.penalty is None else round(stop.penalty * SCALE))

    parameters = pywrapcp.DefaultRoutingSearchParameters()
    parameters.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.PARALLEL_CHEAPEST_INSERTION
    parameters.local_search_metaheuristic = routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    parameters.time_limit.FromMilliseconds(max(int(time_limit * 1000), 1))
    parameters.solution_limit = solutions
    routing.solver().ReSeed(seed)
    endless = 2**62
    routing.AddSearchMonitor(routing.solver().Limit(endless, endless, FAILURE_LIMIT, endless, True))
    began = time.monotonic()
    if start is None:
        solution = routing.SolveWithParameters(parameters)
    else:
        routing.CloseModelWithParameters(parameters)
        initial = routing.ReadAssignmentFromRoutes(
            [[manager.NodeToIndex(names.index(s)) for s in start.get(v.id, [])] for v in cars], True)
        if initial is None:
            return Found({}, "none")
        solution = routing.SolveFromAssignmentWithParameters(initial, parameters)
    seconds = time.monotonic() - began
    code = routing.status()
    if solution is None:
        if code == 5:
            raise InputError("the routing model is invalid; check the sizes of costs and times")
        return Found({}, "none", seconds)
    routes = {}
    for k, v in enumerate(cars):
        order, index = [], solution.Value(routing.NextVar(routing.Start(k)))
        while not routing.IsEnd(index):
            order.append(names[manager.IndexToNode(index)])
            index = solution.Value(routing.NextVar(index))
        routes[v.id] = order
    if code == 7:
        status = "optimal"
    elif seconds >= time_limit * 0.98:
        status = "feasible_time_limit"
    else:
        status = "feasible_search_budget"
    return Found(routes, status, seconds)


def schedule(problem: Problem, routes: dict[str, list[str]], blocked: dict) -> dict:
    """Turn stop orders into timed, loaded, costed routes, leaving each stop as early as the rules allow."""
    stops = {s.id: s for s in problem.stops}
    out, served = [], set()
    total_distance = cost = 0.0
    for v in problem.vehicles:
        order = routes.get(v.id) or []
        if not order:
            continue
        leave, _ = problem.trip(v)
        here, clock, load, length, visits = problem.node(v.start), leave, 0.0, 0, []
        for name in order:
            stop, there = stops[name], problem.node(name)
            step = int(problem.distance[here, there])
            arrival = clock + (int(problem.time[here, there]) if here != there else 0)
            begin = max(arrival, stop.window[0])
            clock, here, load, length = begin + stop.service, there, load + stop.demand, length + step
            visits.append({"stop": name, "arrival": arrival, "service_start": begin, "departure": clock,
                           "load_after": round(load, 6) + 0.0, "distance_from_previous": step / SCALE})
            served.add(name)
        end = problem.node(v.end)
        length += int(problem.distance[here, end]) if here != end else 0
        back = clock + (int(problem.time[here, end]) if here != end else 0)
        distance = length / SCALE
        spent = distance * v.cost_per_distance + v.fixed_cost
        total_distance += distance
        cost += spent
        out.append({"vehicle": v.id, "start_depot": v.start, "end_depot": v.end, "departure": leave,
                    "stops": visits, "stop_count": len(visits), "return_arrival": back,
                    "load": round(load, 6) + 0.0, "distance": round(distance, 3), "cost": round(spent, 3)})
    unserved = []
    for stop in problem.stops:
        if stop.id in served:
            continue
        if stop.id in blocked:
            reason, detail = blocked[stop.id][:2]
        elif stop.penalty is None:
            reason = "conflicts_with_other_stops"
            detail = "it could be served on its own, but not together with the other required stops"
        else:
            reason = "traded_off"
            detail = ("it could be served on its own; in this plan its penalty was the cheaper choice, "
                      "or it did not fit beside the other stops")
        row = {"stop": stop.id, "reason": reason, "detail": detail, "required": stop.penalty is None}
        if stop.penalty is not None:
            row["penalty"] = stop.penalty
        unserved.append(row)
    penalty = sum(u.get("penalty", 0) for u in unserved)
    return {"routes": out, "unserved": unserved,
            "totals": {"distance": round(total_distance, 3), "cost": round(cost, 3),
                       "penalty": round(penalty, 3), "objective": round(cost + penalty, 3),
                       "vehicles_used": len(out), "stops_served": len(served), "stops_total": len(problem.stops)}}


def _whole(context: JobContext, name: str, default: int, maximum: int) -> int:
    value = context.params.get(name, default)
    if isinstance(value, bool) or not isinstance(value, int) or not 1 <= value <= maximum:
        raise InputError(f"{name} must be a whole number from 1 to {maximum}")
    return value


def _missed(problem: Problem, found: Found) -> bool:
    served = {s for order in found.routes.values() for s in order}
    return any(s.penalty is None and s.id not in served for s in problem.stops)


def run(context: JobContext) -> ResultContract:
    time_limit = report.time_limit_of(context, DEFAULT_TIME_LIMIT_S, MAX_TIME_LIMIT_S)
    stops = sum(1 for r in context.dataset if isinstance(r, dict) and r.get("type") == "stop")
    solutions = _whole(context, "solution_limit", default_solutions(stops), MAX_SOLUTION_LIMIT)
    seed = report.seed_of(context)
    parsed = parse(context)
    sufficiency = evaluate([Requirement(name, actual=count, minimum=1) for name, count in parsed.counts.items()])
    method = ("ortools-routing", f"ortools {importlib.metadata.version('ortools')}")
    if parsed.problem is None:
        sufficiency = sufficiency.model_copy(update={"level": "insufficient"})
        return report.build(context, status="insufficient_data", method=method, solver_status=None,
                            sufficiency=sufficiency, unknowns=parsed.missing)
    problem = parsed.problem
    if problem.defaults:
        sufficiency = sufficiency.model_copy(update={"level": "limited"})
    assumptions = problem.notes + [
        "Travel times and distances are treated as exact and the same at every time of day.",
        "Each vehicle makes at most one trip, leaves as early as its hours and depot allow, and may wait.",
        "A time window limits when service starts. Travel minutes are rounded up.",
        "Costs, distances and quantities are used to three decimals."]
    statements = [f"{name}: {text}" for name, text in exact.groups(problem).items()]
    unknowns = ["How the plan holds if traffic, service times or demand differ was not tested.",
                "Driver breaks, loading order and road restrictions are not modelled."]
    common = dict(method=method, sufficiency=sufficiency, assumptions=assumptions, constraints=statements,
                  fallback_used=problem.defaults)

    blocked = exact.unservable(problem)
    found = search(problem, time_limit=time_limit, solutions=solutions, seed=seed)
    proof = exact.static_conflicts(problem, blocked)
    if not proof and (found.status == "none" or _missed(problem, found)):
        every = set(exact.groups(problem))
        answer = exact.feasible(problem, every, PROOF_LIMIT_S)
        if answer.feasible:
            better = search(problem, time_limit=min(time_limit, SECOND_SEARCH_LIMIT_S), solutions=solutions,
                            seed=seed, start=answer.routes)
            if better.status == "none" or _missed(problem, better):
                better = Found(answer.routes, "feasible_search_budget")
                unknowns.append("This plan serves every required stop but its cost was not improved.")
            found = better
        elif answer.feasible is None:
            return report.build(context, status="failed", solver_status="no_complete_plan_found", **{
                **common, "unknowns": unknowns + [
                    "No plan serving every required stop was found, and that none exists was not proven. Raise "
                    "time_limit_s, add vehicles, or give some stops a drop_penalty."]})
        else:
            proof, minimal = exact.diagnose(problem, DIAGNOSIS_LIMIT_S)
            return _infeasible(context, problem, blocked, found, proof, minimal, common, unknowns, seed, time_limit)
    if proof:
        # Each arithmetic proof stands alone, so more than one cause makes the listed set larger than needed.
        causes = sum(1 for c in proof if c["id"].startswith("serve:")) or 1
        return _infeasible(context, problem, blocked, found, proof, causes == 1, common, unknowns, seed, time_limit)

    outputs = schedule(problem, found.routes, blocked)
    working = {r["vehicle"] for r in outputs["routes"]}
    unusable = [v.id for v in problem.vehicles if not problem.usable(v) and v.id not in working]
    if unusable:
        unknowns.append(f"Not used, because driving straight between their depots breaks their hours or distance: "
                        f"{', '.join(unusable[:10])}.")
    clock = found.status == "feasible_time_limit"
    outputs.update({
        "distance_unit": problem.unit, "time_unit": "minutes", "partial": False,
        "gap": 0.0 if found.status == "optimal" else None,
        "gap_note": "The search reports this plan as optimal." if found.status == "optimal" else
        "Not known: the routing search proves no lower bound.",
        "search": {"solution_limit": solutions, "time_limit_s": time_limit,
                   "stopped_by": "time_limit" if clock else "search_budget", "reproducible": not clock}})
    if found.status != "optimal":
        unknowns.append("How far this plan is from the cheapest possible one is not known.")
    if clock:
        unknowns.append("The time limit ended the search, so a repeat run may give a different plan.")
    _verify(context, outputs)
    return report.build(context, status="succeeded", solver_status=found.status, outputs=outputs,
                        unknowns=unknowns, **common)


def _verify(context: JobContext, outputs: dict) -> None:
    rejected = check.violations(context.dataset, context.params, outputs)
    if rejected:
        raise SolutionRejected("; ".join(rejected[:5]))


def _infeasible(context, problem, blocked, found, conflict, minimal, common, unknowns, seed, time_limit):
    """The conflict, and the best partial plan the search found, labelled as partial (plan section 5)."""
    if found.status == "none":
        found = search(problem, time_limit=min(time_limit, PARTIAL_TIME_LIMIT_S),
                       solutions=default_solutions(len(problem.stops)), seed=seed)
    partial = {"label": "PARTIAL PLAN: does not serve every required stop",
               **schedule(problem, found.routes, blocked)}
    outputs = {"conflicting_constraints": conflict, "minimal": minimal, "partial": True, "partial_plan": partial,
               "distance_unit": problem.unit, "time_unit": "minutes"}
    _verify(context, outputs)
    unknowns = unknowns + ["The partial plan leaves required stops unserved; it is not a solution to the problem "
                           "as given.", "It may be possible to serve more stops than this partial plan does."]
    if not minimal:
        unknowns.append("The reported conflict was not proven to be the smallest one.")
    return report.build(context, status="infeasible", solver_status="infeasible", outputs=outputs,
                        unknowns=unknowns, **common)
