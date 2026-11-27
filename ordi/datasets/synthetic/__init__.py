"""Seeded synthetic datasets, one per decision model. Everything made here is SYNTHETIC DEMO DATA.

The shapes are plausible for the industry; the figures are random and describe no real company, person or market.
The same seed always gives the same data. One dataset per industry has values missing at random (MISSING), as real
records do; REFUSALS are cut-down datasets that are too small to model.
"""
from __future__ import annotations

import datetime as dt
import math
import random
from typing import Any, Callable

from ordi.core import packs

LABEL = "SYNTHETIC DEMO DATA"


def _stock_budget(rng: random.Random) -> tuple[list[dict], dict]:
    rows = []
    for category in ("apparel", "home", "electronics"):
        for n in range(1, 7):
            cost = round(rng.uniform(6, 60), 2)
            rows.append({"id": f"{category}-sku-{n:02d}", "category": category, "type": "integer",
                         "unit_cost": cost, "margin": round(cost * rng.uniform(0.15, 0.7), 2),
                         "volume": rng.randint(1, 8), "upper": rng.randint(20, 160)})
    budget = round(0.55 * sum(r["unit_cost"] * r["upper"] for r in rows))
    space = round(0.65 * sum(r["volume"] * r["upper"] for r in rows))
    return rows, {"constraints": [
        {"name": "purchase_budget", "field": "unit_cost", "sense": "<=", "rhs": budget},
        {"name": "shelf_space", "field": "volume", "sense": "<=", "rhs": space},
        {"name": "category_balance", "kind": "share", "field": "unit_cost", "where": {"category": "apparel"},
         "sense": "<=", "share": 0.5}], "time_limit_s": 10, "mip_gap": 0.001}


def _media_mix(rng: random.Random) -> tuple[list[dict], dict]:
    channels = [("search-brand", "paid_search", "brand"), ("search-generic", "paid_search", "performance"),
                ("social-prospecting", "social", "performance"), ("social-video", "social", "brand"),
                ("display-retargeting", "display", "performance"), ("connected-tv", "video", "brand"),
                ("affiliate", "partner", "performance"), ("audio", "audio", "brand")]
    rows = [{"id": name, "family": family, "objective_group": group,
             "conversions_per_unit": round(rng.uniform(0.004, 0.05), 4),
             "upper": rng.randrange(15000, 45001, 1000)} for name, family, group in channels]
    budget = rng.randrange(80000, 120001, 1000)
    return rows, {"constraints": [
        {"name": "media_budget", "sense": "<=", "rhs": budget},
        {"name": "brand_floor", "kind": "share", "where": {"objective_group": "brand"}, "sense": ">=",
         "share": 0.15},
        {"name": "concentration_cap", "kind": "share", "where": {"family": "paid_search"}, "sense": "<=",
         "share": 0.4}]}


def _capital_budget(rng: random.Random) -> tuple[list[dict], dict]:
    rows = [{"id": f"project-{n:02d}", "type": "binary", "capital": rng.randrange(200, 1500, 10),
             "npv": rng.randrange(50, 900, 5), "staff": rng.randint(2, 12)} for n in range(1, 19)]
    return rows, {"constraints": [
        {"name": "capital_budget", "field": "capital", "sense": "<=",
         "rhs": round(0.45 * sum(r["capital"] for r in rows))},
        {"name": "staff_capacity", "field": "staff", "sense": "<=",
         "rhs": round(0.6 * sum(r["staff"] for r in rows))}], "time_limit_s": 10}


def _portfolio(rng: random.Random) -> tuple[list[dict], dict]:
    names = ["cash", "government-bonds", "corporate-bonds", "domestic-equity", "foreign-equity", "real-assets",
             "private-credit", "commodities"]
    volatility = [0.005, 0.05, 0.07, 0.17, 0.19, 0.13, 0.10, 0.22]
    rows = [{"id": name, "expected_return": round(0.015 + v * rng.uniform(0.2, 0.5), 4), "upper": 0.35}
            for name, v in zip(names, volatility)]
    # A one-factor covariance is positive semidefinite by construction.
    loading = [v * rng.uniform(0.2, 0.7) for v in volatility]
    covariance = {a: {b: round(loading[i] * loading[j] + (volatility[i] ** 2 - loading[i] ** 2) * (i == j), 8)
                      for j, b in enumerate(names) if j >= i} for i, a in enumerate(names)}
    return rows, {"objective": {"sense": "maximize", "field": "expected_return",
                                "risk": {"aversion": 3, "covariance": covariance}},
                  "constraints": [{"name": "fully_invested", "sense": "==", "rhs": 1}]}


def _delivery_jobs(rng: random.Random) -> tuple[list[dict], dict]:
    rows: list[dict] = [{"type": "resource", "id": f"van-{n}", "available": [[0, 600]]} for n in range(1, 5)]
    for n in range(1, 17):
        release, duration = rng.randrange(0, 181, 15), rng.randrange(30, 91, 5)
        rows.append({"type": "task", "id": f"job-{n:02d}", "duration": duration, "release": release,
                     "due": release + duration + rng.randrange(30, 181, 15), "deadline": 600,
                     "priority": rng.randint(1, 3)})
    return rows, {"time_limit_s": 5}


def _nurse_roster(rng: random.Random) -> tuple[list[dict], dict]:
    shifts = []
    for day in range(1, 8):
        base = (day - 1) * 24
        for name, offset, required in (("early", 6, 2), ("late", 14, 2), ("night", 22, 1)):
            shift = {"type": "shift", "id": f"day{day}-{name}", "start": base + offset, "end": base + offset + 8,
                     "required": required}
            if name == "night":
                shift["skill"] = "intensive-care"
            shifts.append(shift)
    staff = [{"type": "resource", "id": f"nurse-{n:02d}", "max_shifts": 5,
              "skills": ["intensive-care"] if n <= 5 else [],
              "preferences": {s["id"]: rng.choice([-2, -1, 1, 2]) for s in rng.sample(shifts, 6)}}
             for n in range(1, 11)]
    return staff + shifts, {"time_limit_s": 5}


def _dated(values: list[float], step_days: int = 1, start: dt.date = dt.date(2026, 1, 5)) -> list[dict]:
    return [{"date": (start + dt.timedelta(days=i * step_days)).isoformat(), "value": round(v, 2)}
            for i, v in enumerate(values)]


def _wave(rng: random.Random, n: int, base: float, shape: list[float], trend: float, noise: float) -> list[float]:
    """Level + trend + a repeating shape + noise, never negative."""
    return [max(base * shape[i % len(shape)] + trend * i + rng.gauss(0, noise), 0) for i in range(n)]


WEEK = [1.0, 0.95, 0.97, 1.02, 1.15, 1.35, 1.1]


def _demand(rng: random.Random) -> tuple[list[dict], dict]:
    return _dated(_wave(rng, 140, rng.uniform(180, 260), WEEK, rng.uniform(0.1, 0.6), 12)), {}


def _revenue(rng: random.Random) -> tuple[list[dict], dict]:
    year = [0.88, 0.9, 0.97, 0.98, 1.0, 0.99, 0.94, 0.93, 1.02, 1.05, 1.1, 1.24]
    values = _wave(rng, 48, rng.uniform(900, 1300), year, rng.uniform(3, 9), 25)
    return [{"date": f"{2022 + i // 12}-{i % 12 + 1:02d}-01", "value": round(v, 2)}
            for i, v in enumerate(values)], {}


def _liquidity(rng: random.Random) -> tuple[list[dict], dict]:
    return [{"month": i + 1, "inflow": round(rng.gauss(5200, 650), 2), "outflow": round(rng.gauss(4900, 450), 2)}
            for i in range(36)], {}


def _admissions(rng: random.Random) -> tuple[list[dict], dict]:
    shape = [1.18, 1.08, 1.02, 1.0, 0.97, 0.82, 0.8]
    return _dated(_wave(rng, 150, rng.uniform(34, 48), shape, 0.02, 3.5)), {}


def _surge(rng: random.Random) -> tuple[list[dict], dict]:
    return [{"day": i + 1, "admissions": max(round(rng.gauss(40, 6)), 0)} for i in range(90)], {}


def _shipments(rng: random.Random) -> tuple[list[dict], dict]:
    shape = [1.2, 1.12, 1.05, 1.04, 0.98, 0.55, 0.4]
    return _dated(_wave(rng, 126, rng.uniform(430, 520), shape, 0.4, 22)), {}


def _disruption(rng: random.Random) -> tuple[list[dict], dict]:
    return [{"day": i + 1, "volume": max(round(rng.gauss(480, 60)), 0)} for i in range(90)], {}


def _leads(rng: random.Random) -> tuple[list[dict], dict]:
    values = _wave(rng, 104, rng.uniform(300, 420), [0.9, 1.0, 1.04, 1.1], rng.uniform(0.5, 1.5), 18)
    return _dated(values, step_days=7), {}


def _campaign(rng: random.Random) -> tuple[list[dict], dict]:
    return [{"week": i + 1, "conversion_rate": round(max(rng.gauss(0.036, 0.006), 0.001), 5)}
            for i in range(40)], {}


def _load(rng: random.Random) -> tuple[list[dict], dict]:
    day = [0.72, 0.69, 0.67, 0.66, 0.68, 0.74, 0.86, 0.97, 1.03, 1.05, 1.07, 1.1,
           1.12, 1.13, 1.14, 1.13, 1.12, 1.15, 1.18, 1.16, 1.08, 0.98, 0.88, 0.79]
    values = _wave(rng, 24 * 21, rng.uniform(850, 950), day, 0.05, 12)
    start = dt.datetime(2026, 6, 1)
    return [{"date": (start + dt.timedelta(hours=i)).isoformat(timespec="minutes"), "value": round(v, 1)}
            for i, v in enumerate(values)], {}


def _outage(rng: random.Random) -> tuple[list[dict], dict]:
    """Two weeks of hourly load: a daily shape, lighter weekends, and noise."""
    day = [0.72, 0.69, 0.67, 0.66, 0.68, 0.74, 0.86, 0.97, 1.03, 1.05, 1.07, 1.1,
           1.12, 1.13, 1.14, 1.13, 1.12, 1.15, 1.18, 1.16, 1.08, 0.98, 0.88, 0.79]
    base = rng.uniform(930, 980)
    return [{"hour": i + 1, "load": round(base * day[i % 24] * (0.92 if (i // 24) % 7 > 4 else 1.0)
                                          + rng.gauss(0, 35), 1)} for i in range(336)], {}


# ── wave B: forecasts, schedules, allocations and simulations of the later industry packs ──
def _claims(rng: random.Random) -> tuple[list[dict], dict]:
    shape = [1.22, 1.1, 1.02, 1.0, 0.96, 0.52, 0.45]
    return _dated(_wave(rng, 140, rng.uniform(120, 180), shape, 0.15, 9)), {}


def _adjuster_roster(rng: random.Random) -> tuple[list[dict], dict]:
    shifts = []
    for day in range(1, 8):
        base, weekend = (day - 1) * 24, day > 5
        kinds = [("morning", 8, 14, 1 if weekend else 3), ("afternoon", 14, 20, 1 if weekend else 2)]
        if not weekend:
            kinds.append(("large-loss", 9, 17, 1))
        for name, start, end, required in kinds:
            shift = {"type": "shift", "id": f"day{day}-{name}", "start": base + start, "end": base + end,
                     "required": required}
            if name == "large-loss":
                shift["skill"] = "large-loss"
            shifts.append(shift)
    staff = [{"type": "resource", "id": f"adjuster-{n:02d}", "max_shifts": 5,
              "skills": ["large-loss"] if n <= 4 else [],
              "preferences": {s["id"]: rng.choice([-2, -1, 1, 2]) for s in rng.sample(shifts, 6)}}
             for n in range(1, 11)]
    return staff + shifts, {"time_limit_s": 5}


def _arr(rng: random.Random) -> tuple[list[dict], dict]:
    year = [0.98, 0.98, 1.0, 0.99, 1.0, 1.01, 0.99, 0.99, 1.0, 1.01, 1.02, 1.04]
    values = _wave(rng, 48, rng.uniform(4000, 5200), year, rng.uniform(40, 80), 60)
    return [{"date": f"{2022 + i // 12}-{i % 12 + 1:02d}-01", "value": round(v, 2)}
            for i, v in enumerate(values)], {}


def _success_capacity(rng: random.Random) -> tuple[list[dict], dict]:
    rows = [{"id": f"{segment}-{play}", "segment": segment, "play": play,
             "retained_per_hour": round(rng.uniform(low, high), 2), "upper": rng.randrange(80, 321, 10)}
            for segment, low, high in (("enterprise", 180, 420), ("mid-market", 120, 300), ("small-business", 60, 200))
            for play in ("onboarding", "adoption-review", "renewal-preparation", "support-follow-up")]
    return rows, {"constraints": [
        {"name": "success_hours", "sense": "<=", "rhs": round(0.55 * sum(r["upper"] for r in rows))},
        {"name": "onboarding_floor", "kind": "share", "where": {"play": "onboarding"}, "sense": ">=", "share": 0.2},
        {"name": "enterprise_cap", "kind": "share", "where": {"segment": "enterprise"}, "sense": "<=",
         "share": 0.5}]}


def _production(rng: random.Random) -> tuple[list[dict], dict]:
    rows: list[dict] = [
        {"type": "resource", "id": "line-1", "available": [[0, 960]]},
        {"type": "resource", "id": "line-2", "available": [[0, 300], [420, 960]]},       # planned maintenance
        {"type": "resource", "id": "line-3", "available": [[0, 960]]}]
    for n in range(1, 9):
        release, cut, finish = rng.randrange(0, 181, 15), rng.randrange(40, 91, 5), rng.randrange(35, 81, 5)
        due = release + cut + finish + rng.randrange(60, 241, 15)
        rows.append({"type": "task", "id": f"order-{n:02d}-cut", "duration": cut, "release": release,
                     "deadline": 960, "eligible": ["line-1", "line-2"]})
        rows.append({"type": "task", "id": f"order-{n:02d}-finish", "duration": finish, "release": release,
                     "due": due, "deadline": 960, "eligible": ["line-2", "line-3"],
                     "after": [f"order-{n:02d}-cut"], "priority": rng.randint(1, 3)})
    return rows, {"time_limit_s": 5}


def _product_mix(rng: random.Random) -> tuple[list[dict], dict]:
    rows = []
    for n in range(1, 13):
        machine, labour = round(rng.uniform(0.4, 3.0), 2), round(rng.uniform(0.2, 2.0), 2)
        row = {"id": f"product-{n:02d}", "type": "integer", "machine_hours": machine, "labour_hours": labour,
               "margin": round(8 * machine + 6 * labour + rng.uniform(2, 30), 2), "upper": rng.randint(80, 320)}
        if n % 4 == 0:
            row["lower"] = rng.randint(10, 30)                                      # already committed
        rows.append(row)
    return rows, {"constraints": [
        {"name": "machine_hours", "field": "machine_hours", "sense": "<=",
         "rhs": round(0.6 * sum(r["machine_hours"] * r["upper"] for r in rows))},
        {"name": "labour_hours", "field": "labour_hours", "sense": "<=",
         "rhs": round(0.7 * sum(r["labour_hours"] * r["upper"] for r in rows))}],
        "time_limit_s": 10, "mip_gap": 0.001}


def _downtime(rng: random.Random) -> tuple[list[dict], dict]:
    return [{"day": i + 1, "downtime_hours": round(min(rng.gammavariate(1.6, 1.1), 16), 2)} for i in range(90)], {}


def _occupancy(rng: random.Random) -> tuple[list[dict], dict]:
    year = [0.975, 0.978, 0.99, 1.0, 1.008, 1.015, 1.012, 1.02, 1.018, 1.0, 0.99, 0.98]
    values = _wave(rng, 48, rng.uniform(780, 860), year, rng.uniform(0.5, 1.8), 6)
    return [{"date": f"{2022 + i // 12}-{i % 12 + 1:02d}-01", "value": round(v)} for i, v in enumerate(values)], {}


def _maintenance_budget(rng: random.Random) -> tuple[list[dict], dict]:
    rows = [{"id": f"package-{n:02d}", "type": "binary", "category": ("safety", "comfort", "energy")[n % 3],
             "cost": rng.randrange(4000, 40001, 500), "contractor_days": rng.randint(2, 30),
             "priority_points": rng.randint(5, 100)} for n in range(1, 19)]
    return rows, {"constraints": [
        {"name": "maintenance_budget", "field": "cost", "sense": "<=",
         "rhs": round(0.45 * sum(r["cost"] for r in rows))},
        {"name": "contractor_time", "field": "contractor_days", "sense": "<=",
         "rhs": round(0.55 * sum(r["contractor_days"] for r in rows))},
        {"name": "safety_floor", "kind": "share", "field": "cost", "where": {"category": "safety"}, "sense": ">=",
         "share": 0.25}], "time_limit_s": 10}


def _skilled_jobs(rng: random.Random, *, crews: int, jobs: int, crew: str, job: str,
                  skill: str) -> tuple[list[dict], dict]:
    """One working day of 600 minutes; half the crews hold the skill that every fourth job needs."""
    rows: list[dict] = [{"type": "resource", "id": f"{crew}-{n}", "available": [[0, 600]],
                         "skills": [skill] if n <= crews // 2 else []} for n in range(1, crews + 1)]
    for n in range(1, jobs + 1):
        release, duration = rng.randrange(0, 181, 15), rng.randrange(35, 106, 5)
        row = {"type": "task", "id": f"{job}-{n:02d}", "duration": duration, "release": release,
               "due": release + duration + rng.randrange(30, 181, 15), "deadline": 600,
               "priority": rng.randint(1, 3)}
        if n % 4 == 0:
            row["skill"] = skill
        rows.append(row)
    return rows, {"time_limit_s": 5}


def _crews(rng: random.Random) -> tuple[list[dict], dict]:
    return _skilled_jobs(rng, crews=4, jobs=14, crew="crew", job="work-order", skill="high-voltage")


def _maintenance_teams(rng: random.Random) -> tuple[list[dict], dict]:
    return _skilled_jobs(rng, crews=5, jobs=17, crew="team", job="repair", skill="electrical")


# ── routing: invented depots and stops around an invented point ──
CENTRE = (10.0, 20.0)


def _places(rng: random.Random, spread: float) -> dict:
    return {"lat": round(CENTRE[0] + rng.uniform(-spread, spread), 5),
            "lon": round(CENTRE[1] + rng.uniform(-spread, spread), 5)}


def _visits(rng: random.Random, *, depots: int, vehicles: int, stops: int, name: str, car: str,
            demand: tuple[int, int], service: tuple[int, int], shift: int, spread: float, speed: float,
            optional_every: int = 0, penalty: tuple[int, int] = (20, 60)) -> tuple[list[dict], dict]:
    rows: list[dict] = [{"type": "depot", "id": f"depot-{k + 1}", "window": [0, shift], **_places(rng, spread / 2)}
                        for k in range(depots)]
    visits = []
    for n in range(1, stops + 1):
        row = {"type": "stop", "id": f"{name}-{n:02d}", "demand": rng.randint(*demand),
               "service_time": rng.randint(*service), **_places(rng, spread)}
        if n % 2 == 0:
            earliest = rng.randrange(0, shift - 270, 15)
            row["window"] = [earliest, earliest + 210]
        if optional_every and n % optional_every == 0:
            row["drop_penalty"] = rng.randint(*penalty)
        visits.append(row)
    # Room for a third more than the demand, so the sample has a plan on every seed.
    capacity = math.ceil(sum(v["demand"] for v in visits) * 1.35 / vehicles)
    rows += [{"type": "vehicle", "id": f"{car}-{k + 1}", "capacity": capacity, "shift": [0, shift],
              "start_depot": f"depot-{k % depots + 1}", "fixed_cost": 5, "cost_per_distance": 1}
             for k in range(vehicles)]
    return rows + visits, {"speed_kmh": speed, "detour_factor": 1.3, "time_limit_s": 20}


def _delivery_routes(rng: random.Random) -> tuple[list[dict], dict]:
    return _visits(rng, depots=2, vehicles=6, stops=30, name="drop", car="van", demand=(4, 20), service=(8, 15),
                   shift=540, spread=0.06, speed=30)


def _last_mile(rng: random.Random) -> tuple[list[dict], dict]:
    return _visits(rng, depots=1, vehicles=4, stops=24, name="order", car="rider", demand=(1, 6), service=(4, 8),
                   shift=480, spread=0.05, speed=25, optional_every=6)


def _home_visits(rng: random.Random) -> tuple[list[dict], dict]:
    return _visits(rng, depots=1, vehicles=5, stops=18, name="visit", car="nurse", demand=(1, 1),
                   service=(25, 40), shift=480, spread=0.05, speed=25)


def _adviser_visits(rng: random.Random) -> tuple[list[dict], dict]:
    return _visits(rng, depots=1, vehicles=3, stops=14, name="client", car="adviser", demand=(1, 1),
                   service=(30, 50), shift=480, spread=0.07, speed=30, optional_every=4)


def _activations(rng: random.Random) -> tuple[list[dict], dict]:
    return _visits(rng, depots=1, vehicles=3, stops=18, name="venue", car="team", demand=(10, 40),
                   service=(20, 30), shift=540, spread=0.06, speed=28, optional_every=3)


# ── prediction: a planted pattern with interactions, dated, with a few rows still to estimate ──
def _history(rng: random.Random, target: str, prefix: str,
             draw: Callable[[random.Random], tuple[dict, float]], labelled: int = 1500,
             waiting: int = 40) -> list[dict]:
    rows = []
    start = dt.date(2024, 1, 1)
    total = labelled + waiting
    for i in range(total):
        features, score = draw(rng)
        chance = 1 / (1 + math.exp(-score))
        rows.append({"id": f"{prefix}-{i + 1:05d}", "date": (start + dt.timedelta(days=i * 720 // total)).isoformat(),
                     **features, target: int(rng.random() < chance) if i < labelled else None})
    return rows


def _delivery_delay(rng: random.Random) -> tuple[list[dict], dict]:
    def draw(r):
        distance, load = round(r.uniform(2, 120), 1), round(r.uniform(0.2, 1.0), 2)
        weather = r.choices(["clear", "rain", "storm"], [0.7, 0.22, 0.08])[0]
        hour = r.randint(6, 20)
        score = (-3 + 3.2 * (load > 0.75 and weather != "clear") + 3.0 * (hour >= 15 and distance > 60)
                 + 0.012 * distance)
        return {"distance_km": distance, "load_factor": load, "weather": weather, "dispatch_hour": hour}, score

    return _history(rng, "delayed", "ship", draw), {}


def _customer_churn(rng: random.Random) -> tuple[list[dict], dict]:
    def draw(r):
        tenure, orders = r.randint(1, 60), r.randint(0, 12)
        quiet, tickets = r.randint(0, 120), r.randint(0, 5)
        score = -2.6 + 3.4 * (quiet > 60 and orders < 4) + 2.2 * (tickets >= 3 and tenure < 12) - 0.01 * tenure
        return {"tenure_months": tenure, "orders_90_days": orders, "days_since_last_order": quiet,
                "support_tickets": tickets}, score

    return _history(rng, "churned", "customer", draw), {}


def _appointment_no_show(rng: random.Random) -> tuple[list[dict], dict]:
    def draw(r):
        lead, missed = r.randint(0, 60), r.choices([0, 1, 2, 3], [0.65, 0.2, 0.1, 0.05])[0]
        reminder, hour = r.random() < 0.6, r.randint(8, 17)
        kind = r.choice(["first", "follow-up", "routine"])
        score = -2.4 + 3.0 * (lead > 21 and not reminder) + 2.4 * (missed >= 1 and hour < 10) + 0.2 * missed
        return {"booking_lead_days": lead, "earlier_missed_visits": missed, "reminder_sent": reminder,
                "appointment_hour": hour, "visit_type": kind}, score

    return _history(rng, "no_show", "booking", draw), {}


def _client_attrition(rng: random.Random) -> tuple[list[dict], dict]:
    def draw(r):
        months, products = r.randint(1, 180), r.randint(1, 6)
        logins, contacts = r.randint(0, 40), r.randint(0, 8)
        score = -2.7 + 3.3 * (logins < 8 and products <= 2) + 2.4 * (contacts == 0 and months < 36)
        return {"months_as_client": months, "products_held": products, "logins_30_days": logins,
                "contacts_90_days": contacts}, score

    return _history(rng, "attrited", "client", draw), {}


def _lead_conversion(rng: random.Random) -> tuple[list[dict], dict]:
    def draw(r):
        pages, opened = r.randint(1, 30), r.randint(0, 10)
        age = r.randint(0, 90)
        source = r.choice(["search", "social", "referral", "event"])
        score = -2.8 + 3.2 * (pages > 12 and age < 30) + 2.4 * (source == "referral" and opened >= 4) + 0.03 * opened
        return {"pages_viewed": pages, "emails_opened": opened, "days_since_first_touch": age, "source": source}, score

    return _history(rng, "converted", "lead", draw), {}


CLAIM_ROWS = 3000              # enough later rows (600) that the measured accuracy does not swing widely by chance
CLAIM_UNSEEN_SPREAD = 0.3      # what decides a claim's handling and is not in any column
CLAIM_LABEL_NOISE = 0.02       # share of outcomes recorded the wrong way round


def _claim_triage(rng: random.Random) -> tuple[list[dict], dict]:
    """No column describes the person who claims: only the claim itself. The pattern is deliberately faint: much of
    what decides the outcome is in no column, and a few outcomes are recorded wrongly, as in real records."""
    def draw(r):
        amount, missing = r.randint(200, 20000), r.choices([0, 1, 2, 3], [0.6, 0.22, 0.12, 0.06])[0]
        line, delay = r.choice(["motor", "property", "travel"]), r.randint(0, 60)
        score = (-2.2 + 2.3 * (missing >= 1 and amount > 9000) + 1.9 * (line == "property" and delay > 21)
                 + 0.25 * missing + r.gauss(0, CLAIM_UNSEEN_SPREAD))
        return {"estimated_amount": amount, "missing_documents": missing, "claim_line": line,
                "report_delay_days": delay}, score

    rows = _history(rng, "extended_handling", "claim", draw, labelled=CLAIM_ROWS)
    for row in rows:
        if row["extended_handling"] is not None and rng.random() < CLAIM_LABEL_NOISE:
            row["extended_handling"] = 1 - row["extended_handling"]
    return rows, {}


# ── treatment questions: a known effect is planted, and who is treated depends on the covariates ──
TREATED_ROWS = 1500


def _chance(score: float) -> float:
    return 1 / (1 + math.exp(-score))


def _promotion(rng: random.Random) -> tuple[list[dict], dict]:
    rows = []
    for i in range(TREATED_ROWS):
        past, tier = rng.gauss(30, 8), rng.choices(["standard", "silver", "gold"], [0.6, 0.25, 0.15])[0]
        promoted = int(rng.random() < _chance(-0.4 + 0.07 * (past - 30) + 0.7 * (tier == "gold")))
        units = 8 + PLANTED[("ecommerce_retail", "promotion_lift")] * promoted + 0.5 * past + 3 * (tier == "gold")
        rows.append({"id": f"basket-{i + 1:05d}", "prior_units": round(past, 2), "tier": tier, "promoted": promoted,
                     "units": round(units + rng.gauss(0, 6.5), 2)})
    return rows, {}


def _outreach(rng: random.Random) -> tuple[list[dict], dict]:
    rows = []
    for i in range(TREATED_ROWS):
        engagement, months = rng.gauss(0, 1), rng.randint(1, 60)
        contacted = int(rng.random() < _chance(-0.2 + 0.8 * engagement + 0.01 * (months - 30)))
        spend = 40 + PLANTED[("marketing_advertising", "outreach_response")] * contacted + 8 * engagement \
            + 0.2 * months
        rows.append({"id": f"contact-{i + 1:05d}", "engagement_score": round(engagement, 3),
                     "months_as_customer": months, "contacted": contacted,
                     "spend": round(spend + rng.gauss(0, 14), 2)})
    return rows, {}


def _fee_waiver(rng: random.Random) -> tuple[list[dict], dict]:
    rows = []
    for i in range(TREATED_ROWS):
        balance, months = rng.gauss(5000, 1500), rng.randint(1, 120)
        waived = int(rng.random() < _chance(-0.3 + 0.0004 * (balance - 5000) + 0.008 * (months - 60)))
        change = PLANTED[("financial_services", "fee_waiver")] * waived + 0.08 * balance + 1.5 * months
        rows.append({"id": f"account-{i + 1:05d}", "starting_balance": round(balance, 2), "months_open": months,
                     "fee_waived": waived, "balance_change": round(change + rng.gauss(0, 250), 2)})
    return rows, {}


def _reminders(rng: random.Random) -> tuple[list[dict], dict]:
    rows = []
    for i in range(TREATED_ROWS):
        lead, missed = rng.randint(0, 60), rng.choices([0, 1, 2], [0.7, 0.2, 0.1])[0]
        reminded = int(rng.random() < 0.5)                  # random assignment, as in a trial
        base = 0.68 - 0.003 * lead - 0.07 * missed
        attended = int(rng.random() < base + PLANTED[("healthcare_operations", "reminder_calls")] * reminded)
        rows.append({"id": f"visit-{i + 1:05d}", "booking_lead_days": lead, "earlier_missed_visits": missed,
                     "reminded": reminded, "attended": attended})
    return rows, {}


def _extra_staff(rng: random.Random) -> tuple[list[dict], dict]:
    rows = []
    for i in range(TREATED_ROWS):
        forecast, peak = rng.gauss(500, 80), rng.choice(["normal", "peak"])
        hours = max(0.0, 8 + 0.02 * (forecast - 500) + 2 * (peak == "peak") + rng.gauss(0, 2.5))
        shipped = 200 + PLANTED[("logistics_supply_chain", "extra_staff")] * hours + 0.4 * forecast \
            + 12 * (peak == "peak")
        rows.append({"id": f"shift-{i + 1:05d}", "forecast_volume": round(forecast, 1), "day_type": peak,
                     "extra_staff_hours": round(hours, 2), "orders_shipped": round(shipped + rng.gauss(0, 13), 2)})
    return rows, {}


def _success_review(rng: random.Random) -> tuple[list[dict], dict]:
    rows = []
    for i in range(TREATED_ROWS):
        logins, seats = rng.gauss(40, 10), rng.randint(5, 200)
        reviewed = int(rng.random() < _chance(-0.2 + 0.05 * (logins - 40) + 0.006 * (seats - 100)))
        change = -150 + PLANTED[("saas_technology", "success_review")] * reviewed + 4 * logins + 1.2 * seats
        rows.append({"id": f"account-{i + 1:05d}", "prior_logins": round(logins, 2), "seats": seats,
                     "success_review": reviewed, "revenue_change": round(change + rng.gauss(0, 120), 2)})
    return rows, {}


# The true average effect in each of those samples. It is not part of the job: tests compare against it.
PLANTED = {
    ("ecommerce_retail", "promotion_lift"): 4.0,
    ("marketing_advertising", "outreach_response"): 6.0,
    ("financial_services", "fee_waiver"): 150.0,
    ("healthcare_operations", "reminder_calls"): 0.18,
    ("logistics_supply_chain", "extra_staff"): 3.5,
    ("saas_technology", "success_review"): 120.0,
}


SAMPLES: dict[tuple[str, str], Callable[[random.Random], tuple[list[dict], dict]]] = {
    ("ecommerce_retail", "promotion_lift"): _promotion,
    ("marketing_advertising", "outreach_response"): _outreach,
    ("financial_services", "fee_waiver"): _fee_waiver,
    ("healthcare_operations", "reminder_calls"): _reminders,
    ("logistics_supply_chain", "extra_staff"): _extra_staff,
    ("logistics_supply_chain", "delivery_routes"): _delivery_routes,
    ("ecommerce_retail", "last_mile_routes"): _last_mile,
    ("healthcare_operations", "home_visit_routes"): _home_visits,
    ("financial_services", "adviser_visit_routes"): _adviser_visits,
    ("marketing_advertising", "activation_routes"): _activations,
    ("logistics_supply_chain", "delivery_delay"): _delivery_delay,
    ("ecommerce_retail", "customer_churn"): _customer_churn,
    ("healthcare_operations", "appointment_no_show"): _appointment_no_show,
    ("financial_services", "client_attrition"): _client_attrition,
    ("marketing_advertising", "lead_conversion"): _lead_conversion,
    ("ecommerce_retail", "stock_budget"): _stock_budget,
    ("marketing_advertising", "media_mix"): _media_mix,
    ("financial_services", "capital_budget"): _capital_budget,
    ("financial_services", "portfolio"): _portfolio,
    ("logistics_supply_chain", "delivery_jobs"): _delivery_jobs,
    ("healthcare_operations", "nurse_roster"): _nurse_roster,
    ("ecommerce_retail", "demand_forecast"): _demand,
    ("financial_services", "revenue_forecast"): _revenue,
    ("financial_services", "liquidity_stress"): _liquidity,
    ("healthcare_operations", "admissions_forecast"): _admissions,
    ("healthcare_operations", "surge_simulation"): _surge,
    ("logistics_supply_chain", "shipment_forecast"): _shipments,
    ("logistics_supply_chain", "disruption_stress"): _disruption,
    ("marketing_advertising", "leads_forecast"): _leads,
    ("marketing_advertising", "campaign_simulation"): _campaign,
    ("energy_utilities", "load_forecast"): _load,
    ("energy_utilities", "outage_stress"): _outage,
    ("energy_utilities", "crew_schedule"): _crews,
    ("insurance", "claims_forecast"): _claims,
    ("insurance", "adjuster_roster"): _adjuster_roster,
    ("insurance", "claim_triage"): _claim_triage,
    ("saas_technology", "arr_forecast"): _arr,
    ("saas_technology", "success_capacity"): _success_capacity,
    ("saas_technology", "success_review"): _success_review,
    ("manufacturing", "production_schedule"): _production,
    ("manufacturing", "product_mix"): _product_mix,
    ("manufacturing", "downtime_stress"): _downtime,
    ("real_estate", "occupancy_forecast"): _occupancy,
    ("real_estate", "maintenance_budget"): _maintenance_budget,
    ("real_estate", "maintenance_teams"): _maintenance_teams,
}


# One dataset per industry with values missing at random: (columns, share of rows each is blank in). Outcomes and
# treatments are never blanked; a treatment study drops the incomplete rows and says how many.
MISSING: dict[tuple[str, str], tuple[tuple[str, ...], float]] = {
    ("ecommerce_retail", "promotion_lift"): (("prior_units",), 0.07),
    ("energy_utilities", "outage_stress"): (("load",), 0.05),
    ("financial_services", "fee_waiver"): (("starting_balance",), 0.07),
    ("healthcare_operations", "surge_simulation"): (("admissions",), 0.08),
    ("insurance", "claim_triage"): (("estimated_amount", "report_delay_days"), 0.06),
    ("logistics_supply_chain", "extra_staff"): (("forecast_volume",), 0.07),
    ("manufacturing", "downtime_stress"): (("downtime_hours",), 0.08),
    ("marketing_advertising", "outreach_response"): (("engagement_score",), 0.07),
    ("real_estate", "occupancy_forecast"): (("value",), 0.04),
    ("saas_technology", "success_review"): (("prior_logins",), 0.07),
}


def _blank(rows: list[dict], columns: tuple[str, ...], share: float, rng: random.Random) -> None:
    """Empty `share` of each column, at random positions. The first and last rows are kept, and no two blanks in a
    column are neighbours, so a time series keeps gaps that may be filled."""
    for column in columns:
        positions = list(range(1, len(rows) - 1))
        rng.shuffle(positions)
        chosen: set[int] = set()
        for i in positions:
            if len(chosen) >= int(share * len(rows)):
                break
            if not {i - 1, i + 1} & chosen:
                chosen.add(i)
        for i in chosen:
            rows[i][column] = None


# Datasets too small to model: (industry, model) -> the rows that exist so far. Each is the start of a full sample.
REFUSALS: dict[tuple[str, str], int] = {
    ("insurance", "claim_triage"): 240,                 # a new line of business: under 500 labelled claims
    ("marketing_advertising", "outreach_response"): 380,        # a first campaign: under 1,000 complete rows
    ("real_estate", "occupancy_forecast"): 9,           # a new building: under 12 months
}


def refusal(industry: str, model: str, seed: int = 0) -> dict[str, Any]:
    """A job whose data gate must refuse it."""
    job = sample(industry, model, seed)
    return {**job, "dataset": job["dataset"][:REFUSALS[(industry, model)]]}


def sample(industry: str, model: str, seed: int = 0) -> dict[str, Any]:
    """A ready-to-queue job for one decision model of one industry pack."""
    rows, params = SAMPLES[(industry, model)](random.Random(f"{industry}/{model}/{seed}"))
    if (industry, model) in MISSING:
        # Its own random stream, so which values are blank does not disturb the values themselves.
        _blank(rows, *MISSING[(industry, model)], random.Random(f"{industry}/{model}/{seed}/missing"))
    decision = next(m for m in packs.load(industry).decision_models if m.name == model)
    merged = {**decision.params, **params, "model": model, "seed": seed, "synthetic": True}
    return {"label": LABEL, "industry": industry, "model": model, "capability": decision.capability,
            "params": merged, "dataset": rows}
