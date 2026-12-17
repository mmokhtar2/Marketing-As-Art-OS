"""Measured engine run times, for the "how long will this take" line.

A rolling window of successful runs per feature, held in memory: it starts
empty after a restart, and until there are enough runs no estimate is given.
"""
import math
from collections import defaultdict, deque
from typing import Deque, Dict

WINDOW = 50
MIN_SAMPLES = 5

_runs: Dict[str, Deque[float]] = defaultdict(lambda: deque(maxlen=WINDOW))


def record(feature: str, seconds: float) -> None:
    _runs[feature].append(seconds)


def _percentile(ordered: list, q: float) -> int:
    """Nearest-rank percentile, rounded up to whole seconds."""
    return max(1, math.ceil(ordered[max(0, math.ceil(q * len(ordered)) - 1)]))


def estimate(feature: str) -> dict:
    ordered = sorted(_runs.get(feature, ()))
    if len(ordered) < MIN_SAMPLES:
        return {"feature": feature, "samples": len(ordered), "p50": None, "p95": None}
    return {"feature": feature, "samples": len(ordered),
            "p50": _percentile(ordered, 0.5), "p95": _percentile(ordered, 0.95)}
