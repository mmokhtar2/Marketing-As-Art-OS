"""Seeded synthetic datasets, one per decision model. Everything made here is SYNTHETIC DEMO DATA.

The shapes are plausible for the industry; the figures are random and describe no real company, person or market.
The same seed always gives the same data.
"""
from __future__ import annotations

import datetime as dt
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
    return [{"hour": i + 1, "load": round(rng.gauss(960, 110), 1)} for i in range(168)], {}


SAMPLES: dict[tuple[str, str], Callable[[random.Random], tuple[list[dict], dict]]] = {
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
}


def sample(industry: str, model: str, seed: int = 0) -> dict[str, Any]:
    """A ready-to-queue job for one decision model of one industry pack."""
    rows, params = SAMPLES[(industry, model)](random.Random(f"{industry}/{model}/{seed}"))
    decision = next(m for m in packs.load(industry).decision_models if m.name == model)
    merged = {**decision.params, **params, "model": model, "seed": seed, "synthetic": True}
    return {"label": LABEL, "industry": industry, "model": model, "capability": decision.capability,
            "params": merged, "dataset": rows}
