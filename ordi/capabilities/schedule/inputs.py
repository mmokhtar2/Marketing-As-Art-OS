"""Read a scheduling job into a problem, or say what is missing. All times are whole numbers in one unit.

dataset rows
  {"type": "resource", "id", "skills"?, "available"?: [[start, end]], "max_shifts"?, "max_load"?, "cost"?,
   "preferences"?: {demand id: weight}}                                       # positive: wanted
  {"type": "shift", "id", "start", "end", "required"?: 1, "skill"?}           # rostering
  {"type": "task", "id", "duration", "release"?, "due"?, "deadline"?, "skill"?, "eligible"?: [resource ids],
   "optional"?: false, "priority"?: 1, "after"?: [task ids]}                  # intervals
params
  problem     rostering | shifts | assignment      (shift rows; assignment needs no times)
              intervals | appointments | production (task rows)
  constraints {"min_rest"?, "max_shifts_per_resource"?}
  objective   rostering: preference_weight, cost_weight, balance_weight
              intervals: tardiness_weight, makespan_weight, unscheduled_weight
  pair_costs  [{"resource", "demand", "cost"}]; horizon?; time_limit_s?; seed?
Costs, weights and priorities are used to three decimals.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any, Optional

from ordi.core.errors import InputError
from ordi.core.schema import JobContext

ROSTERING = ("rostering", "shifts", "assignment")
INTERVALS = ("intervals", "appointments", "production")
MAX_PAIRS = 100_000
MAX_TIME = 10**9
MAX_AMOUNT = 10**6
MAX_WINDOWS = 200
WEIGHTS = {"rostering": {"preference_weight": 1.0, "cost_weight": 1.0, "balance_weight": 0.0},
           "intervals": {"tardiness_weight": 1.0, "makespan_weight": 0.0, "unscheduled_weight": 1000.0}}


@dataclass
class Resource:
    id: str
    skills: frozenset
    windows: Optional[list[tuple[int, int]]]
    max_shifts: Optional[int]
    max_load: Optional[int]
    cost: float
    preferences: dict[str, float]


@dataclass
class Demand:
    id: str
    skill: Optional[str]
    start: Optional[int] = None        # shift
    end: Optional[int] = None
    required: int = 1
    duration: int = 0                  # task
    release: Optional[int] = None
    due: Optional[int] = None
    deadline: Optional[int] = None
    eligible: Optional[frozenset] = None
    optional: bool = False
    priority: float = 1.0
    after: tuple = ()


@dataclass
class Problem:
    family: str                        # rostering | intervals
    resources: list[Resource]
    demands: list[Demand]
    weights: dict[str, float]
    min_rest: int = 0
    max_shifts: Optional[int] = None
    pair_costs: dict[tuple[str, str], float] = field(default_factory=dict)
    horizon: int = 0                   # the model's time axis
    stated_horizon: Optional[int] = None   # the user's own limit, a rule that can be part of a conflict


@dataclass
class Parsed:
    problem: Optional[Problem]
    counts: dict[str, int]
    missing: list[str]


def _whole(value: Any, where: str, minimum: int = 0) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or not minimum <= value <= MAX_TIME:
        raise InputError(f"{where} must be a whole number of at least {minimum}")
    return value


def _optional_whole(row: dict, key: str, minimum: int = 0) -> Optional[int]:
    return None if row.get(key) is None else _whole(row[key], f"{row['id']}.{key}", minimum)


def _amount(value: Any, where: str, signed: bool = False) -> float:
    if (isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value)
            or abs(value) > MAX_AMOUNT or (value < 0 and not signed)):
        kind = "a number" if signed else "a number that is not negative"
        raise InputError(f"{where} must be {kind}, at most {MAX_AMOUNT}")
    return float(value)


def _names(value: Any, where: str) -> list[str]:
    if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
        raise InputError(f"{where} must be a list of text values")
    return value


def _resource(row: dict) -> Resource:
    windows = None
    if row.get("available") is not None:
        if not isinstance(row["available"], list):
            raise InputError(f"{row['id']}.available must be a list of [start, end] pairs")
        if len(row["available"]) > MAX_WINDOWS:
            raise InputError(f"{row['id']}: at most {MAX_WINDOWS} availability windows")
        windows = []
        for pair in row["available"]:
            if not isinstance(pair, list) or len(pair) != 2:
                raise InputError(f"{row['id']}.available must be a list of [start, end] pairs")
            start, end = (_whole(v, f"{row['id']}.available") for v in pair)
            if end <= start:
                raise InputError(f"{row['id']}.available: each end must be after its start")
            windows.append((start, end))
    preferences = row.get("preferences") or {}
    if not isinstance(preferences, dict):
        raise InputError(f"{row['id']}.preferences must be an object")
    return Resource(
        row["id"], frozenset(_names(row.get("skills") or [], f"{row['id']}.skills")), windows,
        _optional_whole(row, "max_shifts"), _optional_whole(row, "max_load"),
        _amount(row.get("cost", 0), f"{row['id']}.cost"),
        {k: _amount(v, f"{row['id']}.preferences.{k}", signed=True) for k, v in preferences.items()})


def parse(context: JobContext) -> Parsed:
    params, rows = context.params, context.dataset
    kind = params.get("problem")
    if kind is not None and kind not in ROSTERING + INTERVALS:
        raise InputError(f"problem must be one of {', '.join(ROSTERING + INTERVALS)}")
    family = None if kind is None else "rostering" if kind in ROSTERING else "intervals"
    demand_type = {"rostering": "shift", "intervals": "task"}.get(family)
    missing: list[str] = []
    seen: dict[str, set] = {"resource": set(), "demand": set()}
    resource_rows, demand_rows = [], []
    for number, row in enumerate(rows, 1):
        row_type = row.get("type")
        if row_type not in ("resource", "shift", "task") or (
                row_type != "resource" and demand_type and row_type != demand_type):
            raise InputError(f"row {number}: type must be 'resource' or {demand_type or 'a demand'!r}")
        identifier = row.get("id")
        if not isinstance(identifier, str) or not identifier or ">" in identifier:
            raise InputError(f"row {number} needs a text id without '>'")
        group = "resource" if row_type == "resource" else "demand"
        if identifier in seen[group]:
            raise InputError(f"duplicate {group} id {identifier!r}")
        seen[group].add(identifier)
        (resource_rows if row_type == "resource" else demand_rows).append(row)

    if family is None:
        missing.append(f"The kind of problem: one of {', '.join(ROSTERING + INTERVALS)}")
    if not resource_rows:
        missing.append("Resources (staff, rooms or machines): rows of type 'resource'")
    if not demand_rows:
        missing.append("Demand to schedule: rows of type 'shift' or 'task'")
    if len(resource_rows) * len(demand_rows) > MAX_PAIRS:
        raise InputError(f"problem too large: resources x demand must not exceed {MAX_PAIRS}")

    resources = [_resource(r) for r in resource_rows]
    for r in resources:
        unknown = sorted(set(r.preferences) - seen["demand"])
        if unknown:
            raise InputError(f"{r.id}.preferences names an unknown shift or task: {unknown[0]!r}")
    demands: list[Demand] = []
    for row in demand_rows if family else []:
        skill = row.get("skill")
        if skill is not None and not isinstance(skill, str):
            raise InputError(f"{row['id']}.skill must be text")
        if family == "rostering":
            start, end = _optional_whole(row, "start"), _optional_whole(row, "end")
            if (start is None or end is None) and kind != "assignment":
                missing.append(f"A start and end time for shift {row['id']!r}")
            if (start is None) != (end is None) or (start is not None and end <= start):
                raise InputError(f"shift {row['id']!r}: end must be after start, and both given together")
            demands.append(Demand(row["id"], skill, start=start, end=end,
                                  required=_whole(row.get("required", 1), f"{row['id']}.required")))
        else:
            if row.get("duration") is None:
                missing.append(f"A duration for task {row['id']!r}")
                continue
            eligible = row.get("eligible")
            if eligible is not None:
                unknown = [r for r in _names(eligible, f"{row['id']}.eligible") if r not in seen["resource"]]
                if unknown:
                    raise InputError(f"task {row['id']!r}: unknown resource {unknown[0]!r}")
            after = _names(row.get("after") or [], f"{row['id']}.after")
            unknown = [t for t in after if t not in seen["demand"] or t == row["id"]]
            if unknown:
                raise InputError(f"task {row['id']!r}: unknown earlier task {unknown[0]!r}")
            demands.append(Demand(
                row["id"], skill, duration=_whole(row["duration"], f"{row['id']}.duration", 1),
                release=_optional_whole(row, "release"), due=_optional_whole(row, "due"),
                deadline=_optional_whole(row, "deadline"),
                eligible=None if eligible is None else frozenset(eligible),
                optional=row.get("optional") is True,
                priority=_amount(row.get("priority", 1), f"{row['id']}.priority"), after=tuple(after)))

    horizon = None if params.get("horizon") is None else _whole(params["horizon"], "horizon", 1)
    windows = 1
    if family == "rostering" and kind != "assignment":
        windows = int(bool(demands) and all(d.start is not None for d in demands))
    elif family == "intervals":
        windows = int(horizon is not None or any(r.windows for r in resources)
                      or any(x is not None for d in demands for x in (d.release, d.due, d.deadline)))
        if not windows:
            missing.append("A time window: a horizon, task release/due/deadline times, or resource availability")
    counts = {"resources": len(resources), "demand": len(demand_rows), "time_windows": windows}
    if missing:
        return Parsed(None, counts, list(dict.fromkeys(missing)))

    weights = dict(WEIGHTS[family])
    given = params.get("objective") or {}
    if not isinstance(given, dict) or set(given) - set(weights):
        raise InputError(f"objective may only set these weights: {', '.join(weights)}")
    weights.update({k: _amount(v, f"objective weight {k}") for k, v in given.items()})
    limits = params.get("constraints") or {}
    if not isinstance(limits, dict) or set(limits) - {"min_rest", "max_shifts_per_resource"}:
        raise InputError("constraints may only set min_rest and max_shifts_per_resource")
    pair_costs = {}
    for entry in params.get("pair_costs") or []:
        if (not isinstance(entry, dict) or entry.get("resource") not in seen["resource"]
                or entry.get("demand") not in seen["demand"]):
            raise InputError("pair_costs names an unknown resource or demand")
        pair_costs[(entry["resource"], entry["demand"])] = _amount(entry.get("cost"), "pair_costs.cost")
    axis = 0
    if family == "intervals":
        marks = [x for d in demands for x in (d.release, d.due, d.deadline) if x is not None]
        marks += [end for r in resources for _, end in r.windows or []]
        # Long enough to hold every task even if the stated horizon is set aside during diagnosis.
        axis = max([horizon or 0, *marks]) + sum(d.duration for d in demands)
    return Parsed(Problem(
        family, resources, demands, weights,
        min_rest=_whole(limits.get("min_rest", 0), "min_rest"),
        max_shifts=None if limits.get("max_shifts_per_resource") is None
        else _whole(limits["max_shifts_per_resource"], "max_shifts_per_resource"),
        pair_costs=pair_costs, horizon=min(axis, MAX_TIME),
        stated_horizon=horizon if family == "intervals" else None), counts, [])
