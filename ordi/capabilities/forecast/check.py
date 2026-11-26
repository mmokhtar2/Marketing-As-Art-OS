"""A forecast must be internally consistent before anyone sees it."""
from __future__ import annotations

import math
from typing import Any

MODELS = ("seasonal_naive", "auto_ets", "chronos")


def violations(outputs: dict[str, Any], expected_times: list[str], levels: list[int]) -> list[str]:
    found = []
    rows = outputs["forecast"]
    if len(rows) != len(expected_times):
        found.append(f"horizon: {len(rows)} periods returned, {len(expected_times)} expected")
    compared = {r["model"] for r in outputs.get("comparison", [])}
    if outputs["model_used"] not in MODELS or (compared and outputs["model_used"] not in compared):
        found.append(f"model {outputs['model_used']!r} was not one of the compared models")
    for row, time in zip(rows, expected_times):
        if row["time"] != time:
            found.append(f"time {row['time']} should be {time}")
        below = above = row["point"]
        for level in sorted(levels):                       # each wider interval must contain the narrower
            lower, upper = row[f"lo_{level}"], row[f"hi_{level}"]
            room = 1e-6 * max(1.0, abs(row["point"]))
            if not all(map(math.isfinite, (lower, upper))) or lower > below + room or upper < above - room:
                found.append(f"interval {level} at {row['time']} does not contain the narrower values")
            below, above = lower, upper
    return found
