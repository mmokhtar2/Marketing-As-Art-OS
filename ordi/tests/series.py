"""Series builders and a stand-in Chronos for the Phase 2 tests. Not test cases, and no model is downloaded."""
import datetime as dt
import math
import random

import numpy as np

from ordi.core import registry

SEASON = [10.0, 14.0, 18.0, 25.0, 31.0, 22.0, 12.0]


def dated(values, start=dt.date(2026, 1, 5), step=1):
    return [{"date": (start + dt.timedelta(days=i * step)).isoformat(), "value": v} for i, v in enumerate(values)]


def seasonal(n, noise=0.0, trend=0.0, seed=1):
    rng = random.Random(seed)
    return [round(SEASON[i % 7] + trend * i + rng.gauss(0, noise), 4) for i in range(n)]


def monthly(values, year=2022):
    return [{"date": f"{year + i // 12}-{i % 12 + 1:02d}-01", "value": v} for i, v in enumerate(values)]


def forecast(rows, industry="unit_test", **params):
    params.setdefault("frequency", "daily")
    return registry.run({"id": "55555555-5555-5555-5555-555555555555", "capability": "forecast",
                         "industry": industry, "params": params, "dataset": rows})


def simulate(params, rows=None, industry="unit_test"):
    return registry.run({"id": "66666666-6666-6666-6666-666666666666", "capability": "simulate",
                         "industry": industry, "params": params, "dataset": rows or []})


class StubChronos:
    """Knows the whole series ("oracle") or ignores it ("bad"), so selection can be tested both ways."""

    def __init__(self, truth, quality="oracle"):
        self.truth, self.quality, self.calls = list(truth), quality, []
        self.model_id, self.revision = "stub/chronos", "test"

    def predict(self, history, horizon, quantiles):
        self.calls.append((len(history), horizon, tuple(quantiles)))
        if self.quality == "oracle":
            future = (self.truth + [self.truth[-7 + i % 7] for i in range(horizon + 7)])
            point = np.array(future[len(history):len(history) + horizon], dtype=float)
        else:
            point = np.full(horizon, 1000.0)
        return np.array([[p + (q - 0.5) * 2 for q in quantiles] for p in point])


def finite(value):
    if isinstance(value, float):
        return math.isfinite(value)
    if isinstance(value, dict):
        return all(finite(v) for v in value.values())
    if isinstance(value, list):
        return all(finite(v) for v in value)
    return True
