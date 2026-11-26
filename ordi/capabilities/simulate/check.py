"""The reported statistics must agree with one another."""
from __future__ import annotations

from typing import Any

ORDER = ("p1", "p5", "p10", "p25", "p50", "p75", "p90", "p95", "p99")


def violations(outputs: dict[str, Any]) -> list[str]:
    found = []
    base, tail = outputs["base"], outputs["tail"]
    room = 1e-6 * max(1.0, abs(base["min"]), abs(base["max"]))
    for block in [base, *outputs.get("scenarios", [])]:
        chain = [block["percentiles"][k] for k in ORDER]
        if "min" in block:
            chain = [block["min"], *chain, block["max"]]
        if any(a > b + room for a, b in zip(chain, chain[1:])):
            found.append("percentiles are not in order")
    if not base["min"] - room <= base["mean"] <= base["max"] + room:
        found.append("the mean lies outside the sampled range")
    lower = tail["side"] == "lower"
    value, beyond = tail["value_at_level"], tail["conditional_mean"]
    if (beyond > value + room if lower else beyond < value - room) or not base["min"] - room <= beyond \
            <= base["max"] + room:
        found.append("the tail average is not beyond the tail value")
    swings = [abs(r["swing"]) for r in outputs["sensitivity"]]
    if swings != sorted(swings, reverse=True):
        found.append("the sensitivity ranking is not ordered by swing")
    if any(not 0 <= t["probability"] <= 1 for t in outputs.get("thresholds", [])):
        found.append("a probability is outside 0 to 1")
    return found
