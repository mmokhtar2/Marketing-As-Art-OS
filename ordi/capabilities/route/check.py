"""Verify a routing result from the raw job alone. This module shares no code with the solver: it reads the rows
itself and recomputes every distance, time, load and cost. Any violation fails the job."""
from __future__ import annotations

import math
from typing import Any

TOL = 1e-6


def _travel(rows: dict[str, dict], params: dict):
    """(distance(a, b) in units to three decimals, minutes(a, b) rounded up)."""
    matrix = params.get("matrix")
    speed = params.get("speed_kmh")
    if matrix is not None:
        position = {name: i for i, name in enumerate(matrix["ids"])}

        def distance(a, b):
            return 0.0 if a == b else round(matrix["distance"][position[a]][position[b]] * 1000) / 1000

        def minutes(a, b):
            if a == b:
                return 0
            value = (matrix["time"][position[a]][position[b]] if matrix.get("time") is not None
                     else matrix["distance"][position[a]][position[b]] / speed * 60)
            return math.ceil(round(value, 9) - 1e-9)

        return distance, minutes
    speed = 40.0 if speed is None else speed
    factor = params.get("detour_factor", 1)

    def length(a, b):
        p, q = rows[a], rows[b]
        la, lb = math.radians(p["lat"]), math.radians(q["lat"])
        half = (math.sin((lb - la) / 2) ** 2
                + math.cos(la) * math.cos(lb) * math.sin(math.radians(q["lon"] - p["lon"]) / 2) ** 2)
        return 2 * 6371.0088 * math.asin(math.sqrt(min(max(half, 0.0), 1.0))) * factor

    def distance(a, b):
        return 0.0 if a == b else round(length(a, b), 3)

    def minutes(a, b):
        return 0 if a == b else math.ceil(round(distance(a, b) / speed * 60, 9) - 1e-9)

    return distance, minutes


def violations(dataset: list[dict[str, Any]], params: dict[str, Any], outputs: dict[str, Any]) -> list[str]:
    found: list[str] = []
    rows = {r["id"]: r for r in dataset}
    kind = {name: r["type"] for name, r in rows.items()}
    depots = [n for n, k in kind.items() if k == "depot"]
    partial = outputs.get("partial") is True
    plan = outputs["partial_plan"] if partial else outputs
    if partial:
        if "routes" in outputs:
            found.append("an infeasible result must not carry a complete plan")
        if not str(plan.get("label", "")).startswith("PARTIAL"):
            found.append("a partial plan is not labelled PARTIAL")
    distance, minutes = _travel(rows, params)
    served: list[str] = []
    used: set[str] = set()
    total_distance = total_cost = 0.0
    for route in plan["routes"]:
        name = route["vehicle"]
        if kind.get(name) != "vehicle":
            found.append(f"unknown vehicle {name}")
            continue
        if name in used:
            found.append(f"vehicle {name} is used twice")
        used.add(name)
        car = rows[name]
        home = car.get("start_depot") or (depots[0] if len(depots) == 1 else None)
        end = car.get("end_depot", home)
        if route["start_depot"] != home or route["end_depot"] != end:
            found.append(f"{name} does not start and end at its depot")
            continue
        shift = car.get("shift") or [0, math.inf]
        opens, closes = rows[home].get("window") or [0, math.inf]
        end_closes = (rows[end].get("window") or [0, math.inf])[1]
        leave = route["departure"]
        if leave < shift[0]:
            found.append(f"{name} departs before its shift starts")
        if not opens <= leave <= closes:
            found.append(f"{name} departs outside the depot hours")
        here, clock, load, length = home, leave, 0.0, 0.0
        for visit in route["stops"]:
            stop_name = visit["stop"]
            if kind.get(stop_name) != "stop":
                found.append(f"unknown stop {stop_name}")
                continue
            stop = rows[stop_name]
            served.append(stop_name)
            step = distance(here, stop_name)
            earliest_arrival = clock + minutes(here, stop_name)
            if visit["arrival"] < earliest_arrival:
                found.append(f"{name} cannot arrive at {stop_name} by {visit['arrival']}")
            window = stop.get("window") or [0, math.inf]
            if visit["service_start"] < visit["arrival"]:
                found.append(f"{stop_name} is served before the vehicle arrives")
            if not window[0] <= visit["service_start"] <= window[1]:
                found.append(f"{stop_name} is served outside its time window")
            if visit["departure"] < visit["service_start"] + stop.get("service_time", 0):
                found.append(f"{name} cannot arrive further on: it leaves {stop_name} before service ends")
            load += stop.get("demand", 0)
            length += step
            if abs(visit["load_after"] - load) > TOL:
                found.append(f"the running load after {stop_name} is wrong")
            if abs(visit["distance_from_previous"] - step) > TOL:
                found.append(f"the distance to {stop_name} is wrong")
            here, clock = stop_name, visit["departure"]
        length += distance(here, end)
        back = route["return_arrival"]
        if back < clock + minutes(here, end):
            found.append(f"{name} cannot return by {back}")
        if back > shift[1]:
            found.append(f"{name} makes its return after its shift ends")
        if not back <= end_closes:
            found.append(f"{name} reaches the depot after it closes")
        if load > car["capacity"] + TOL:
            found.append(f"{name} exceeds its capacity")
        if abs(route["load"] - load) > TOL:
            found.append(f"the load of {name} is wrong")
        if car.get("max_distance") is not None and length > car["max_distance"] + TOL:
            found.append(f"{name} exceeds its maximum distance")
        if abs(route["distance"] - length) > TOL * max(1.0, length):
            found.append(f"the distance of {name} is wrong")
        spent = length * car.get("cost_per_distance", 1) + car.get("fixed_cost", 0)
        if abs(route["cost"] - spent) > 0.001 + TOL * spent:
            found.append(f"the cost of {name} is wrong")
        total_distance += length
        total_cost += spent

    left = [u["stop"] for u in plan["unserved"]]
    every = [n for n, k in kind.items() if k == "stop"]
    shared = params.get("drop_penalty")
    penalty = 0.0
    for row in plan["unserved"]:
        name = row["stop"]
        if kind.get(name) != "stop":
            found.append(f"unknown stop {name} listed as unserved")
            continue
        if not row.get("reason") or not row.get("detail"):
            found.append(f"unserved stop {name} has no reason")
        stop = rows[name]
        price = stop.get("drop_penalty")
        if price is None and (stop.get("optional") or params.get("allow_drop")):
            price = shared
        if price is None:
            if not partial:
                found.append(f"required stop {name} is unserved")
        else:
            penalty += price
    seen = served + left
    for name in every:
        if name not in seen:
            found.append(f"stop {name} is neither served nor reported unserved")
    for name in sorted({n for n in seen if seen.count(n) > 1}):
        found.append(f"stop {name} appears twice")
    totals = plan["totals"]
    expected = {"distance": total_distance, "cost": total_cost, "penalty": penalty,
                "objective": total_cost + penalty}
    for field, value in expected.items():
        if abs(totals[field] - value) > 0.01 + TOL * abs(value):
            found.append(f"the total {field} is wrong")
    counts = {"vehicles_used": len(used), "stops_served": len(set(served)), "stops_total": len(every)}
    for field, value in counts.items():
        if totals[field] != value:
            found.append(f"the total {field.replace('_', ' ')} is wrong")
    return found
