"""Small routing instances and an exhaustive reference solver. Not test cases.

The reference solver shares no code with ordi.capabilities.route: it tries every assignment and every order.
"""
import itertools
import math
import random

from ordi.tests.problems import run


def depot(did="hub", **extra):
    return {"type": "depot", "id": did, **extra}


def vehicle(vid, capacity=100, **extra):
    return {"type": "vehicle", "id": vid, "capacity": capacity, **extra}


def stop(sid, demand=1, **extra):
    return {"type": "stop", "id": sid, "demand": demand, **extra}


def matrix(points, speed=1.0):
    """A distance and time matrix from named points on a plane: whole numbers, one minute per unit."""
    ids = list(points)
    distance = [[round(math.dist(points[a], points[b])) for b in ids] for a in ids]
    return {"ids": ids, "distance": distance, "time": [[math.ceil(d / speed) for d in row] for row in distance]}


def route(rows, **params):
    return run("route", params, rows)


def random_instance(seed, stops=6, vehicles=2, windows=True, optional=False):
    rng = random.Random(seed)
    points = {"hub": (50, 50)}
    rows = [depot()]
    rows += [vehicle(f"v{k}", capacity=rng.randint(8, 12), shift=[0, 600], cost_per_distance=1 + k * 0.5,
                     fixed_cost=10 * k) for k in range(vehicles)]
    for i in range(stops):
        points[f"s{i}"] = (rng.randint(0, 100), rng.randint(0, 100))
        extra = {"service_time": rng.randint(0, 10)}
        if windows and i % 2:
            earliest = rng.randint(0, 200)
            extra["window"] = [earliest, earliest + rng.randint(150, 300)]
        if optional and i % 3 == 0:
            extra["drop_penalty"] = rng.randint(5, 120)
        rows.append(stop(f"s{i}", rng.randint(1, 4), **extra))
    return rows, {"matrix": matrix(points)}


def _trip_cost(order, car, stops, table, index, home):
    time, here, load, distance = car.get("shift", [0, 10**9])[0], home, 0, 0
    for sid in order:
        row = stops[sid]
        distance += table["distance"][index[here]][index[sid]]
        earliest, latest = row.get("window", [0, 10**9])
        time = max(time + table["time"][index[here]][index[sid]], earliest)
        if time > latest:
            return None
        time += row.get("service_time", 0)
        load += row["demand"]
        here = sid
    end = car.get("end_depot", home)
    distance += table["distance"][index[here]][index[end]]
    time += table["time"][index[here]][index[end]]
    if load > car["capacity"] or time > car.get("shift", [0, 10**9])[1]:
        return None
    if distance > car.get("max_distance", math.inf):
        return None
    return distance * car.get("cost_per_distance", 1) + car.get("fixed_cost", 0)


def best_cost(rows, params):
    """The cheapest total over every plan, or None when the required stops cannot all be served."""
    table = params["matrix"]
    index = {name: i for i, name in enumerate(table["ids"])}
    home = next(r["id"] for r in rows if r["type"] == "depot")
    cars = [r for r in rows if r["type"] == "vehicle"]
    stops = {r["id"]: r for r in rows if r["type"] == "stop"}
    cheapest = []
    for car in cars:
        start = car.get("start_depot", home)
        table_for_car = {}
        for size in range(len(stops) + 1):
            for subset in itertools.combinations(sorted(stops), size):
                if not subset:
                    table_for_car[frozenset()] = 0
                    continue
                costs = [_trip_cost(order, car, stops, table, index, start)
                         for order in itertools.permutations(subset)]
                costs = [c for c in costs if c is not None]
                if costs:
                    table_for_car[frozenset(subset)] = min(costs)
        cheapest.append(table_for_car)
    best = {frozenset(): 0}
    for table_for_car in cheapest:
        merged = {}
        for done, cost in best.items():
            for subset, extra in table_for_car.items():
                if not done & subset:
                    key = done | subset
                    if cost + extra < merged.get(key, math.inf):
                        merged[key] = cost + extra
        best = merged
    totals = []
    for served, cost in best.items():
        left = set(stops) - served
        if all("drop_penalty" in stops[s] for s in left):
            totals.append(cost + sum(stops[s]["drop_penalty"] for s in left))
    return min(totals) if totals else None
