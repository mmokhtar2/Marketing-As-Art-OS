"""Nearest-neighbour routes, under the same rules, checked by the same independent checker.

Vehicles are filled one at a time, in the order listed. From where it stands, a vehicle goes to the closest stop it can
still serve inside the time window, its load, its distance and its hours, including the way back. When none is left, the
next vehicle starts. Costs and drop penalties are not looked at.
"""
from __future__ import annotations

from ordi.capabilities.route import check, exact
from ordi.capabilities.route.inputs import SCALE, Problem, parse
from ordi.capabilities.route.solve import schedule
from ordi.core.errors import SolutionRejected
from ordi.core.schema import JobContext

NEAREST = ("Vehicles are filled one at a time; each goes to the closest stop it can still serve inside the time "
           "window, load, distance and hours; costs and penalties are not looked at.")


def _routes(problem: Problem) -> dict[str, list[str]]:
    left = list(problem.stops)
    routes: dict[str, list[str]] = {}
    for vehicle in problem.vehicles:
        if not problem.usable(vehicle):
            continue
        clock, back = problem.trip(vehicle)
        here, home = problem.node(vehicle.start), problem.node(vehicle.end)
        load, length, order = 0.0, 0, []
        while True:
            reachable = []
            for position, stop in enumerate(left):
                there = problem.node(stop.id)
                step = int(problem.distance[here, there])
                begin = max(clock + (int(problem.time[here, there]) if here != there else 0), stop.window[0])
                home_leg = int(problem.distance[there, home]) if there != home else 0
                home_time = int(problem.time[there, home]) if there != home else 0
                if (load + stop.demand <= vehicle.capacity + 1e-6 and begin <= stop.window[1]
                        and begin + stop.service + home_time <= back
                        and (vehicle.max_distance is None
                             or length + step + home_leg <= round(vehicle.max_distance * SCALE))):
                    reachable.append((step, position, stop, there, begin))
            if not reachable:
                break
            step, _, stop, here, begin = min(reachable, key=lambda r: r[:2])
            left.remove(stop)
            order.append(stop.id)
            load, length, clock = load + stop.demand, length + step, begin + stop.service
        if order:
            routes[vehicle.id] = order
    return routes


def solve(context: JobContext) -> dict:
    """{rule, description, status, sense, objective, unmet, plan} for the job, under its rules."""
    problem = parse(context).problem
    plan = schedule(problem, _routes(problem), exact.unservable(problem))
    unmet = sum(u["required"] for u in plan["unserved"])
    if unmet:
        outputs = {"partial": True, "partial_plan": {"label": "PARTIAL PLAN: the simple rule", **plan}}
    else:
        outputs = {"partial": False, **plan}
    broken = check.violations(context.dataset, context.params, outputs)
    if broken:
        raise SolutionRejected("; ".join(broken[:5]))
    return {"rule": "nearest-neighbour", "description": NEAREST, "sense": "minimize",
            "status": "incomplete" if unmet else "feasible",
            "objective": None if unmet else plan["totals"]["objective"], "unmet": unmet, "plan": plan}
