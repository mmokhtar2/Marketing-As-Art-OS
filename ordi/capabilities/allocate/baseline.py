"""Two simple rules for an allocation, under the same constraints, checked by the same independent checker.

proportional split (items with amounts): give every item the same fraction of its upper limit. Where a share rule is
broken, first scale the over-represented side down. Then take the largest fraction that keeps every limit; whole-number
items are rounded down.

first-fit (yes or no items): go through the items in the order listed and take each one that keeps every constraint,
repeating until nothing more fits.

Neither rule looks at the objective.
"""
from __future__ import annotations

import math
from typing import Optional

from ordi.capabilities.allocate import check
from ordi.capabilities.allocate.inputs import parse
from ordi.core.errors import SolutionRejected
from ordi.core.schema import JobContext

PROPORTIONAL = ("Every item gets the same fraction of its upper limit, with over-represented groups scaled down to "
                "keep the share rules; the largest fraction that keeps every limit is used.")
FIRST_FIT = ("Items are taken in the order listed whenever every constraint still holds, repeating until nothing "
             "more fits.")
ROUNDS = 200


def _weight(row: dict, constraint: dict) -> float:
    if constraint.get("coefficients") is not None:
        return constraint["coefficients"].get(row["id"], 0)
    return row[constraint["field"]] if constraint.get("field") else 1


def _inside(row: dict, constraint: dict) -> bool:
    where = constraint.get("where") or {}
    return all(row.get(k) in (v if isinstance(v, list) else [v]) for k, v in where.items())


def _activity(rows: list[dict], constraint: dict, amounts: dict) -> tuple[float, float, float]:
    """(activity, limit, size of the terms), as ordi.capabilities.allocate.check defines them."""
    share = constraint.get("kind") == "share"
    terms = {r["id"]: _weight(r, constraint) * amounts[r["id"]] for r in rows if share or _inside(r, constraint)}
    part = sum(terms[r["id"]] for r in rows if _inside(r, constraint))
    size = sum(abs(t) for t in terms.values())
    if share:
        return part - constraint["share"] * sum(terms.values()), 0.0, size
    return part, constraint["rhs"], size


def _holds(rows: list[dict], constraint: dict, amounts: dict) -> bool:
    activity, limit, size = _activity(rows, constraint, amounts)
    room = 1e-7 * max(1.0, abs(limit), size * 1e-2)
    return {"<=": activity <= limit + room, ">=": activity >= limit - room,
            "==": abs(activity - limit) <= room}[constraint["sense"]]


def _bounds(row: dict) -> tuple[float, Optional[float]]:
    lower = row.get("lower") if row.get("lower") is not None else 0.0
    upper = row.get("upper") if row.get("upper") is not None else (1.0 if row.get("type") == "binary" else None)
    return lower, upper


def _rebalance(rows: list[dict], constraints: list[dict], base: dict) -> dict:
    """Scale the over-represented side of each broken share rule down until all hold."""
    base = dict(base)
    shares = [c for c in constraints if c.get("kind") == "share"]
    for _ in range(ROUNDS):
        if all(_holds(rows, c, base) for c in shares):
            break
        for c in shares:
            if _holds(rows, c, base):
                continue
            inside = sum(_weight(r, c) * base[r["id"]] for r in rows if _inside(r, c))
            outside = sum(_weight(r, c) * base[r["id"]] for r in rows if not _inside(r, c))
            share, over = c["share"], _activity(rows, c, base)[0] > 0
            if over and inside > 0 and share < 1:          # too much inside the group
                factor, chosen = share * outside / ((1 - share) * inside), True
            elif not over and outside > 0 and share > 0:   # too much outside it
                factor, chosen = inside * (1 - share) / (share * outside), False
            else:
                continue
            for r in rows:
                if _inside(r, c) is chosen:
                    base[r["id"]] *= min(max(factor, 0.0), 1.0)
    return base


def _proportional(rows: list[dict], constraints: list[dict]) -> Optional[dict]:
    bounds = {r["id"]: _bounds(r) for r in rows}
    if any(upper is None for _, upper in bounds.values()):
        return None
    base = _rebalance(rows, constraints, {i: float(upper) for i, (_, upper) in bounds.items()})

    def at(fraction: float) -> dict:
        out = {}
        for r in rows:
            value = max(fraction * base[r["id"]], bounds[r["id"]][0])
            out[r["id"]] = float(math.floor(value + 1e-9)) if r.get("type") == "integer" else value
        return out

    linear = [c for c in constraints if c.get("kind") != "share"]
    equal = [c for c in linear if c["sense"] == "=="]
    if equal:                                       # the split is set by the total that must be met
        total = _activity(rows, equal[0], base)[0]
        return at(min(max(equal[0]["rhs"] / total, 0.0), 1.0)) if total else None
    ceilings = [c for c in linear if c["sense"] == "<="]
    low, high = 0.0, 1.0
    if all(_holds(rows, c, at(1.0)) for c in ceilings):
        low = 1.0
    else:
        for _ in range(ROUNDS):
            middle = (low + high) / 2
            if all(_holds(rows, c, at(middle)) for c in ceilings):
                low = middle
            else:
                high = middle
    amounts = at(low)
    # Rounding whole numbers down can tip a share rule; take single units from the heavy side until it holds.
    for c in (c for c in constraints if c.get("kind") == "share"):
        while not _holds(rows, c, amounts):
            over = _activity(rows, c, amounts)[0] > 0
            spare = [r for r in rows if _inside(r, c) is over and r.get("type") == "integer"
                     and amounts[r["id"]] - 1 >= bounds[r["id"]][0]]
            if not spare:
                break
            heaviest = max(spare, key=lambda r: amounts[r["id"]])
            amounts[heaviest["id"]] -= 1
    return amounts


def _first_fit(rows: list[dict], constraints: list[dict]) -> dict:
    amounts = {r["id"]: float(_bounds(r)[0]) for r in rows}
    ceilings = [c for c in constraints if c["sense"] == "<=" or c.get("kind") == "share"]
    added = True
    while added:
        added = False
        for r in rows:
            if amounts[r["id"]] >= _bounds(r)[1]:
                continue
            trial = {**amounts, r["id"]: 1.0}
            if all(_holds(rows, c, trial) for c in ceilings):
                amounts, added = trial, True
    return amounts


def _objective(rows: list[dict], objective: dict, amounts: dict) -> float:
    linear = sum(r[objective["field"]] * amounts[r["id"]] for r in rows)
    risk = 0.0
    if objective.get("risk"):
        pairs: dict = {}
        for a, others in objective["risk"]["covariance"].items():
            for b, value in others.items():
                pairs[(a, b)] = pairs[(b, a)] = value
        risk = objective["risk"]["aversion"] * sum(v * amounts[a] * amounts[b] for (a, b), v in pairs.items())
    return linear - risk if objective["sense"] == "maximize" else linear + risk


def solve(context: JobContext) -> dict:
    """{rule, description, status, sense, objective, unmet, allocation} for the job, under its constraints."""
    problem = parse(context).problem
    rows, objective, constraints = context.dataset, problem.effective_objective, problem.effective_constraints
    kinds = {r.get("type", "continuous") for r in rows}
    binary = kinds == {"binary"}
    rule, description = ("first-fit", FIRST_FIT) if binary else ("proportional split", PROPORTIONAL)
    answer = {"rule": rule, "description": description, "sense": objective["sense"], "status": "not_applicable",
              "objective": None, "unmet": 0, "allocation": None}
    if "binary" in kinds and not binary:
        return answer
    amounts = _first_fit(rows, constraints) if binary else _proportional(rows, constraints)
    if amounts is None:
        return answer
    value = _objective(rows, objective, amounts)
    reported = []
    for c in constraints:
        activity, limit, _ = _activity(rows, c, amounts)
        slack = limit - activity if c["sense"] == "<=" else activity - limit if c["sense"] == ">=" else 0.0
        reported.append({"name": c["name"], "activity": activity, "slack": slack})
    outputs = {"allocation": [{"id": r["id"], "value": amounts[r["id"]]} for r in rows], "constraints": reported,
               "objective": {"value": value}}
    broken = check.violations(rows, objective, constraints, outputs)
    if broken:
        # A rule that cannot keep the constraints is a finding. A wrong sum of ours is a fault.
        if any("does not match" in line for line in broken):
            raise SolutionRejected("; ".join(broken[:5]))
        return {**answer, "status": "incomplete", "allocation": outputs["allocation"]}
    return {**answer, "status": "feasible", "objective": round(value, 9) + 0.0, "allocation": outputs["allocation"]}
