"""Independent check of an allocation against the job's own inputs.

This deliberately shares no code with the model builder (inputs.py, solve.py): it re-reads the raw rows and the
raw constraint definitions and recomputes everything with plain arithmetic, so a modelling mistake cannot hide.
"""
from __future__ import annotations

from typing import Any

RELATIVE = 1e-6


def _close(a: float, b: float, scale: float = 1.0) -> bool:
    return abs(a - b) <= RELATIVE * max(1.0, abs(scale), abs(b))


def violations(rows: list[dict[str, Any]], objective: dict[str, Any], constraints: list[dict[str, Any]],
               outputs: dict[str, Any]) -> list[str]:
    found: list[str] = []
    chosen: dict[str, float] = {}
    for entry in outputs.get("allocation", []):
        if entry["id"] in chosen:
            found.append(f"item {entry['id']} appears twice")
        chosen[entry["id"]] = entry["value"]
    by_id = {row["id"]: row for row in rows}
    found += [f"missing item {i}" for i in by_id if i not in chosen]
    found += [f"unknown item {i}" for i in chosen if i not in by_id]
    if found:
        return found

    for identifier, row in by_id.items():
        value, kind = chosen[identifier], row.get("type", "continuous")
        lower = row.get("lower") if row.get("lower") is not None else 0
        upper = row.get("upper") if row.get("upper") is not None else (1 if kind == "binary" else None)
        if value < lower - RELATIVE * max(1.0, abs(lower)):
            found.append(f"{identifier} is below its lower bound {lower}")
        if upper is not None and value > upper + RELATIVE * max(1.0, abs(upper)):
            found.append(f"{identifier} is above its upper bound {upper}")
        if kind != "continuous" and abs(value - round(value)) > 1e-6:
            found.append(f"{identifier} must be an integer")
        if kind == "binary" and not -1e-6 <= value <= 1 + 1e-6:
            found.append(f"{identifier} is above its upper bound 1 or below its lower bound 0")

    reported = {entry["name"]: entry for entry in outputs.get("constraints", [])}
    for constraint in constraints:
        name = constraint["name"]
        where = constraint.get("where") or {}

        def selected(row, where=where):
            return all(row.get(k) in (v if isinstance(v, list) else [v]) for k, v in where.items())

        def weight(row, constraint=constraint):
            if constraint.get("coefficients") is not None:
                return constraint["coefficients"].get(row["id"], 0)
            return row[constraint["field"]] if constraint.get("field") else 1

        share = constraint.get("kind") == "share"
        # Only a share limit looks beyond the selected items, so only it needs their values.
        terms = {r["id"]: weight(r) * chosen[r["id"]] for r in rows if share or selected(r)}
        part = sum(terms[r["id"]] for r in rows if selected(r))
        magnitude = sum(abs(t) for t in terms.values())
        if share:
            activity, rhs = part - constraint["share"] * sum(terms.values()), 0.0
        else:
            activity, rhs = part, constraint["rhs"]
        room = RELATIVE * max(1.0, abs(rhs), magnitude * 1e-2)
        sense = constraint["sense"]
        if ((sense == "<=" and activity > rhs + room) or (sense == ">=" and activity < rhs - room)
                or (sense == "==" and abs(activity - rhs) > room)):
            found.append(f"constraint {name} is violated: {activity:.9g} {sense} {rhs:.9g} is false")
        entry = reported.get(name)
        if entry is None:
            found.append(f"constraint {name} is not reported")
            continue
        slack = rhs - activity if sense == "<=" else activity - rhs if sense == ">=" else 0.0
        if not _close(entry["activity"], activity, magnitude) or not _close(entry["slack"], slack, magnitude):
            found.append(f"constraint {name}: reported activity or slack does not match the allocation")

    linear = sum(row[objective["field"]] * chosen[row["id"]] for row in rows)
    risk = 0.0
    if objective.get("risk"):
        aversion, pairs = objective["risk"]["aversion"], {}
        for a, others in objective["risk"]["covariance"].items():
            for b, value in others.items():
                pairs[(a, b)] = pairs[(b, a)] = value
        risk = aversion * sum(value * chosen[a] * chosen[b] for (a, b), value in pairs.items())
    value = linear - risk if objective["sense"] == "maximize" else linear + risk
    if not _close(outputs["objective"]["value"], value):
        found.append(f"objective {outputs['objective']['value']:.9g} does not match the allocation ({value:.9g})")
    return found
