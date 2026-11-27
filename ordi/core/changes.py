"""Change a job's inputs in a declared way, for the stances and sensitivity runs of ordi.core.compare.

A change is data from an industry pack: where it applies, which field, and whether to multiply or add. A change that
names nothing in the job is an error, so a pack cannot silently compare a plan with itself.
"""
from __future__ import annotations

import copy
import math
from typing import Any, Optional

# Fields the engines require to be whole numbers. A changed value is rounded half up.
WHOLE = frozenset({"duration", "release", "due", "deadline", "service_time", "min_rest", "max_shifts", "required",
                   "max_shifts_per_resource", "start", "end"})


def _new(value: Any, field: str, operation: str, amount: float, where: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{where} is not a number")
    changed = value * amount if operation == "scale" else value + amount
    if field in WHOLE:
        return int(math.floor(changed + 0.5))
    return round(changed, 9)


def _matches(row: dict, where: dict) -> bool:
    return all(row.get(k) in (v if isinstance(v, list) else [v]) for k, v in where.items())


def _set(holder: dict, key: str, operation: str, amount: float, where: str, field: str) -> int:
    """Change holder[key], a number or a table of numbers; the count of values that moved."""
    value = holder[key]
    if isinstance(value, dict):
        return sum(_set(value, name, operation, amount, f"{where}.{name}", field) for name in value)
    changed = _new(value, field, operation, amount, where)
    holder[key] = changed
    return int(changed != value)


def describe(target: dict) -> str:
    """Which inputs a change touches, in words."""
    where = target.get("where") or {}
    chosen = ", ".join(f"{k} {', '.join(map(str, v)) if isinstance(v, list) else v}" for k, v in where.items())
    if target["part"] == "params":
        return f"setting “{target['field']}”"
    if target["part"] == "constraints":
        return f"“{target['field']}” of constraint “{where.get('name')}”"
    return f"“{target['field']}” of " + (f"rows with {chosen}" if chosen else "every row that has it")


def apply(params: dict, rows: list[dict], change: dict, operation: str, amount: float) -> tuple[dict, list, dict]:
    """(new params, new rows, what was done). The inputs given are left as they were."""
    params, rows = copy.deepcopy(params), copy.deepcopy(rows)
    part, field, where = change["part"], change["field"], change.get("where") or {}
    found = moved = 0
    if part == "params":
        *parents, key = field.split(".")
        holder: Optional[dict] = params
        for name in parents:
            holder = holder.get(name) if isinstance(holder, dict) else None
        if isinstance(holder, dict) and holder.get(key) is not None:
            found = 1
            moved = _set(holder, key, operation, amount, field, key)
    else:
        pool = rows if part == "rows" else (params.get("constraints") or [])
        for item in pool:
            if _matches(item, where) and item.get(field) is not None:
                found += 1
                moved += _set(item, field, operation, amount, field, field)
    if not found:
        raise ValueError(f"the change names nothing in this job: {describe(change)}")
    return params, rows, {"target": describe(change), "operation": operation, "amount": amount,
                          "values_changed": moved}
