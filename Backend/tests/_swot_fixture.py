"""Brings an older, minimal SWOT model-reply fixture up to the W10 contract
(4 to 6 items per quadrant; every threat scored; one counter-strategy with an
owner, KPI and timeframe per threat) without changing what it already says."""
import copy

QUADRANTS = ("strengths", "weaknesses", "opportunities", "threats")


def complete(fixture: dict, brand: str) -> dict:
    d = copy.deepcopy(fixture)
    for q in QUADRANTS:
        items = list(d.get(q) or [])
        n = 0
        while len(items) < 4:
            n += 1
            item = {"text": f"{brand} {q[:-1]} point {n}", "source": "inferred", "reasoning": "fixture padding"}
            if q == "threats":
                item.update(impact=2, likelihood=2)
            items.append(item)
        d[q] = items
    for t in d["threats"]:
        if isinstance(t, dict):
            t.setdefault("impact", 2)
            t.setdefault("likelihood", 2)
    counters = list(d.get("counter_strategies") or [])
    while len(counters) < len(d["threats"]):
        counters.append({"text": f"{brand} response {len(counters) + 1}", "owner_role": "Head of Growth",
                         "kpi": "repeat purchase rate", "timeframe": "90 days"})
    for c in counters:
        c.setdefault("owner_role", "Head of Growth")
        c.setdefault("kpi", "repeat purchase rate")
        c.setdefault("timeframe", "90 days")
    d["counter_strategies"] = counters
    return d
