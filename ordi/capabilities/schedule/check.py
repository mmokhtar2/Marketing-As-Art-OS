"""Independent check of a schedule against the job's own inputs.

This deliberately shares no code with the model builder (inputs.py, solve.py): it re-reads the raw rows and
params and recomputes every hard rule and the objective with plain arithmetic.
A partial plan must obey every hard rule except demand coverage, and must report its shortfall truthfully.
"""
from __future__ import annotations

from typing import Any


def violations(rows: list[dict[str, Any]], params: dict[str, Any], outputs: dict[str, Any]) -> list[str]:
    resources = {r["id"]: r for r in rows if r["type"] == "resource"}
    demands = {r["id"]: r for r in rows if r["type"] != "resource"}
    partial = outputs.get("partial") is True
    plan = outputs["partial_plan"] if partial else outputs
    assignments = plan["assignments"]
    found: list[str] = []
    seen = set()
    for a in assignments:
        if a["demand"] not in demands or a["resource"] not in resources:
            found.append(f"unknown demand or resource in {a['demand']} / {a['resource']}")
        if (a["demand"], a["resource"]) in seen:
            found.append(f"{a['demand']} is assigned twice to {a['resource']}")
        seen.add((a["demand"], a["resource"]))
    if found:
        return found
    rostering = params["problem"] in ("rostering", "shifts", "assignment")
    check = _roster if rostering else _intervals
    return check(resources, demands, params, assignments, plan, outputs, partial)


def _inside(resource: dict, start: int, end: int) -> bool:
    windows = resource.get("available")
    return windows is None or any(s <= start and end <= e for s, e in windows)


def _timeline(assignments: list[dict], min_rest: int) -> list[str]:
    found = []
    by_resource: dict[str, list[dict]] = {}
    for a in assignments:
        if a["start"] is not None:
            by_resource.setdefault(a["resource"], []).append(a)
    for resource, held in by_resource.items():
        held = sorted(held, key=lambda a: (a["start"], a["end"]))
        for i, first in enumerate(held):
            for second in held[i + 1:]:
                if second["start"] < first["end"]:
                    found.append(f"{resource}: {first['demand']} and {second['demand']} overlap")
                elif second["start"] - first["end"] < min_rest:
                    found.append(f"{resource}: rest between {first['demand']} and {second['demand']} is too short")
    return found


def _thousandths(coefficient: float) -> float:
    """The documented rule: every objective coefficient is used to three decimals."""
    return round(coefficient * 1000) / 1000


def _objective(outputs: dict, expected: float) -> list[str]:
    if abs(outputs["objective"]["value"] - expected) > 1e-6 * max(1.0, abs(expected)):
        return [f"objective {outputs['objective']['value']} does not match the schedule ({expected:.3f})"]
    return []


def _roster(resources, demands, params, assignments, plan, outputs, partial):
    limits = params.get("constraints") or {}
    found = _timeline(assignments, limits.get("min_rest", 0))
    count = {d: 0 for d in demands}
    held: dict[str, list[str]] = {r: [] for r in resources}
    for a in assignments:
        shift, resource = demands[a["demand"]], resources[a["resource"]]
        count[a["demand"]] += 1
        held[a["resource"]].append(a["demand"])
        if a["start"] != shift.get("start") or a["end"] != shift.get("end"):
            found.append(f"{a['demand']}: the time does not match the shift")
        if shift.get("skill") and shift["skill"] not in (resource.get("skills") or []):
            found.append(f"{a['resource']} lacks the skill needed for {a['demand']}")
        if shift.get("start") is not None and not _inside(resource, shift["start"], shift["end"]):
            found.append(f"{a['demand']} is outside the availability of {a['resource']}")
    for identifier, resource in resources.items():
        caps = [c for c in (resource.get("max_shifts"), limits.get("max_shifts_per_resource")) if c is not None]
        if caps and len(held[identifier]) > min(caps):
            found.append(f"{identifier} exceeds max_shifts")
        load = sum((demands[d].get("end") or 0) - (demands[d].get("start") or 0) for d in held[identifier])
        if resource.get("max_load") is not None and load > resource["max_load"]:
            found.append(f"{identifier} exceeds max_load")
    short = {}
    for identifier, shift in demands.items():
        required = shift.get("required", 1)
        if count[identifier] > required or (not partial and count[identifier] < required):
            found.append(f"coverage of {identifier} is {count[identifier]}, required {required}")
        if count[identifier] < required:
            short[identifier] = (required, count[identifier])
    if partial:
        reported = {u["demand"]: (u["required"], u["assigned"]) for u in plan["unmet"]}
        if reported != short:
            found.append("the unmet coverage reported does not match the partial plan")
        return found
    weights = {"preference_weight": 1, "cost_weight": 1, "balance_weight": 0, **(params.get("objective") or {})}
    pair = {(p["resource"], p["demand"]): p["cost"] for p in params.get("pair_costs") or []}
    value = 0.0
    for a in assignments:
        resource = resources[a["resource"]]
        value += _thousandths(
            weights["cost_weight"] * (resource.get("cost", 0) + pair.get((a["resource"], a["demand"]), 0))
            - weights["preference_weight"] * (resource.get("preferences") or {}).get(a["demand"], 0))
    sizes = [len(h) for h in held.values()]
    value += _thousandths(weights["balance_weight"]) * (max(sizes) - min(sizes))
    return found + _objective(outputs, value)


def _intervals(resources, demands, params, assignments, plan, outputs, partial):
    found = _timeline(assignments, 0)
    placed: dict[str, dict] = {}
    for a in assignments:
        task, resource = demands[a["demand"]], resources[a["resource"]]
        if a["demand"] in placed:
            found.append(f"{a['demand']} is scheduled twice")
        placed[a["demand"]] = a
        if a["end"] - a["start"] != task["duration"]:
            found.append(f"{a['demand']}: the duration is wrong")
        if a["start"] < 0 or (params.get("horizon") is not None and a["end"] > params["horizon"]):
            found.append(f"{a['demand']} is outside the horizon")
        if task.get("release") is not None and a["start"] < task["release"]:
            found.append(f"{a['demand']} starts before its release time")
        if task.get("deadline") is not None and a["end"] > task["deadline"]:
            found.append(f"{a['demand']} ends after its deadline")
        if ((task.get("eligible") is not None and a["resource"] not in task["eligible"])
                or (task.get("skill") and task["skill"] not in (resource.get("skills") or []))):
            found.append(f"{a['resource']} is not eligible for {a['demand']}")
        if not _inside(resource, a["start"], a["end"]):
            found.append(f"{a['demand']} is outside the availability of {a['resource']}")
    for identifier, task in demands.items():
        for earlier in task.get("after") or []:
            if identifier in placed and (earlier not in placed
                                         or placed[identifier]["start"] < placed[earlier]["end"]):
                found.append(f"precedence: {identifier} must follow {earlier}")
    mandatory_missing = [i for i, t in demands.items() if t.get("optional") is not True and i not in placed]
    if partial:
        if sorted(u["demand"] for u in plan["unmet"]) != sorted(mandatory_missing):
            found.append("the unmet tasks reported do not match the partial plan")
        return found
    found += [f"mandatory task {i} is not scheduled" for i in mandatory_missing]
    weights = {"tardiness_weight": 1, "makespan_weight": 0, "unscheduled_weight": 1000,
               **(params.get("objective") or {})}
    value = _thousandths(weights["makespan_weight"]) * max((a["end"] for a in assignments), default=0)
    for identifier, task in demands.items():
        priority = task.get("priority", 1)
        if identifier in placed and task.get("due") is not None:
            lateness = max(0, placed[identifier]["end"] - task["due"])
            value += _thousandths(weights["tardiness_weight"] * priority) * lateness
        if identifier not in placed and task.get("optional") is True:
            value += _thousandths(weights["unscheduled_weight"] * priority)
    return found + _objective(outputs, value)
