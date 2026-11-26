"""Seeded synthetic datasets, one per decision model. Everything made here is SYNTHETIC DEMO DATA.

The shapes are plausible for the industry; the figures are random and describe no real company, person or market.
The same seed always gives the same data.
"""
from __future__ import annotations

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


SAMPLES: dict[tuple[str, str], Callable[[random.Random], tuple[list[dict], dict]]] = {
    ("ecommerce_retail", "stock_budget"): _stock_budget,
    ("marketing_advertising", "media_mix"): _media_mix,
    ("financial_services", "capital_budget"): _capital_budget,
    ("financial_services", "portfolio"): _portfolio,
    ("logistics_supply_chain", "delivery_jobs"): _delivery_jobs,
    ("healthcare_operations", "nurse_roster"): _nurse_roster,
}


def sample(industry: str, model: str, seed: int = 0) -> dict[str, Any]:
    """A ready-to-queue job for one decision model of one industry pack."""
    rows, params = SAMPLES[(industry, model)](random.Random(f"{industry}/{model}/{seed}"))
    decision = next(m for m in packs.load(industry).decision_models if m.name == model)
    merged = {**decision.params, **params, "model": model, "seed": seed, "synthetic": True}
    return {"label": LABEL, "industry": industry, "model": model, "capability": decision.capability,
            "params": merged, "dataset": rows}
