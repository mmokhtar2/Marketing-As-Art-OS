"""Read an allocation job into a problem, or say what is missing.

dataset: one row per item: {"id", <numeric fields>, "lower"?, "upper"?, "type"?: continuous|integer|binary, <labels>}
params:
  objective   {"sense": "maximize"|"minimize", "field": <item field>,
               "risk"?: {"aversion": a, "covariance": {id: {id: v}}}}
  constraints [{"name", "sense": "<="|">="|"==", "rhs",
                "field"? | "coefficients"?: {id: v},        # default: 1 for each item
                "where"?: {label: value or [values]},       # which items; default all
                "kind"?: "share", "share"?: s}]             # share: selected total <= s x total of all items
  use_template_defaults?, model?, mip_gap?, time_limit_s?, seed?
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any, Optional

from ordi.core import packs
from ordi.core.errors import InputError
from ordi.core.schema import JobContext

SENSES = ("<=", ">=", "==")
TYPES = ("continuous", "integer", "binary")
MAX_ITEMS = 20_000
MAX_CONSTRAINTS = 2_000
MAX_QUADRATIC_ITEMS = 500


@dataclass
class Item:
    id: str
    kind: str
    lower: Optional[float]           # None: the default (zero)
    upper: Optional[float]           # None: unlimited (one for binary)


@dataclass
class Constraint:
    name: str
    sense: str
    rhs: float
    coefficients: dict[str, float]
    share: Optional[float] = None

    @property
    def id(self) -> str:
        return f"constraint:{self.name}"


@dataclass
class Problem:
    items: list[Item]
    sense: str
    objective: dict[str, float]
    constraints: list[Constraint]
    quadratic: dict[tuple[str, str], float] = field(default_factory=dict)   # risk term, already x aversion
    effective_objective: dict[str, Any] = field(default_factory=dict)       # as given, for the checker
    effective_constraints: list[dict[str, Any]] = field(default_factory=list)

    @property
    def kind(self) -> str:
        if self.quadratic:
            return "QP"
        return "MIP" if any(i.kind != "continuous" for i in self.items) else "LP"


@dataclass
class Parsed:
    problem: Optional[Problem]
    counts: dict[str, int]
    missing: list[str]
    template_notes: list[str]


def _number(value: Any, where: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise InputError(f"{where} must be a number")
    return float(value)


def _mapping(value: Any, where: str) -> dict:
    if not isinstance(value, dict):
        raise InputError(f"{where} must be an object")
    return value


def _items(rows: list[dict]) -> list[Item]:
    if len(rows) > MAX_ITEMS:
        raise InputError(f"at most {MAX_ITEMS} items can be allocated")
    items, seen = [], set()
    for number, row in enumerate(rows, 1):
        identifier = row.get("id")
        if not isinstance(identifier, str) or not identifier:
            raise InputError(f"item {number} needs a text id")
        if identifier in seen:
            raise InputError(f"duplicate item id {identifier!r}")
        seen.add(identifier)
        kind = row.get("type", "continuous")
        if kind not in TYPES:
            raise InputError(f"item {identifier!r}: type must be one of {', '.join(TYPES)}")
        lower = None if row.get("lower") is None else _number(row["lower"], f"{identifier}.lower")
        upper = None if row.get("upper") is None else _number(row["upper"], f"{identifier}.upper")
        floor = 0.0 if lower is None else lower
        if upper is not None and upper < floor:
            raise InputError(f"item {identifier!r}: upper is below lower")
        items.append(Item(identifier, kind, lower, upper))
    return items


def _selected(rows: list[dict], where: Any, name: str) -> list[dict]:
    if where is None:
        return rows
    wanted = {k: v if isinstance(v, list) else [v] for k, v in _mapping(where, f"{name}.where").items()}
    chosen = [r for r in rows if all(r.get(k) in values for k, values in wanted.items())]
    if not chosen:
        raise InputError(f"constraint {name!r}: where matches no item")
    return chosen


def _constraint(raw: Any, rows: list[dict], ids: set, missing: list[str]) -> Optional[Constraint]:
    raw = _mapping(raw, "each constraint")
    name = raw.get("name")
    if not isinstance(name, str) or not name:
        raise InputError("each constraint needs a name")
    sense = raw.get("sense")
    if sense not in SENSES:
        raise InputError(f"constraint {name!r}: sense must be one of {', '.join(SENSES)}")
    is_share = raw.get("kind") == "share"
    if raw.get("kind") not in (None, "linear", "share"):
        raise InputError(f"constraint {name!r}: unknown kind")
    share = _number(raw.get("share"), f"{name}.share") if is_share else None
    if share is not None and not 0 <= share <= 1:
        raise InputError(f"constraint {name!r}: share must be between 0 and 1")
    rhs = 0.0 if is_share else _number(raw.get("rhs"), f"{name}.rhs")

    given = raw.get("coefficients")
    if given is not None:
        given = _mapping(given, f"{name}.coefficients")
        unknown = sorted(set(given) - ids)
        if unknown:
            raise InputError(f"constraint {name!r}: unknown item {unknown[0]!r}")
    column = raw.get("field")

    def weight(row: dict) -> Optional[float]:
        if given is not None:
            return _number(given.get(row["id"], 0), f"{name}.coefficients.{row['id']}")
        if column is None:
            return 1.0
        if row.get(column) is None:
            missing.append(f"A {column!r} value for item {row['id']!r} (used by constraint {name!r})")
            return None
        return _number(row[column], f"{row['id']}.{column}")

    chosen = {r["id"] for r in _selected(rows, raw.get("where"), name)}
    coefficients: dict[str, float] = {}
    for row in rows:
        if not is_share and row["id"] not in chosen:
            continue
        value = weight(row)
        if value is None:
            return None
        if is_share:
            value *= (1.0 if row["id"] in chosen else 0.0) - share
        if value != 0:
            coefficients[row["id"]] = value
    if not coefficients:
        raise InputError(f"constraint {name!r} uses no item with a non-zero coefficient")
    return Constraint(name, sense, rhs, coefficients, share)


def _quadratic(risk: Any, items: list[Item]) -> dict[tuple[str, str], float]:
    import numpy as np

    risk = _mapping(risk, "objective.risk")
    aversion = _number(risk.get("aversion"), "objective.risk.aversion")
    if aversion < 0:
        raise InputError("objective.risk.aversion must not be negative")
    covariance = _mapping(risk.get("covariance"), "objective.risk.covariance")
    index = {item.id: n for n, item in enumerate(items)}
    if len(items) > MAX_QUADRATIC_ITEMS:
        raise InputError(f"a risk term supports at most {MAX_QUADRATIC_ITEMS} items")
    matrix = np.zeros((len(items), len(items)))
    given = np.zeros_like(matrix, dtype=bool)
    for a, row in covariance.items():
        for b, value in _mapping(row, f"covariance.{a}").items():
            if a not in index or b not in index:
                raise InputError(f"covariance names an unknown item: {a if a not in index else b!r}")
            i, j, value = index[a], index[b], _number(value, f"covariance.{a}.{b}")
            if given[j, i] and not math.isclose(matrix[j, i], value, rel_tol=1e-9, abs_tol=1e-12):
                raise InputError(f"covariance is not symmetric for {a!r} and {b!r}")
            matrix[i, j] = matrix[j, i] = value
            given[i, j] = given[j, i] = True
    scale = max(1.0, float(np.abs(matrix).max()))
    if aversion and np.linalg.eigvalsh(matrix).min() < -1e-9 * scale:
        raise InputError("the covariance matrix is not positive semidefinite, so the problem is not convex")
    quadratic = {(a.id, b.id): aversion * float(matrix[i, j])
                 for i, a in enumerate(items) for j, b in enumerate(items) if aversion * matrix[i, j] != 0}
    if quadratic and any(item.kind != "continuous" for item in items):
        raise InputError("a risk term cannot be combined with integer or binary items")
    return quadratic


def parse(context: JobContext) -> Parsed:
    params, rows = context.params, context.dataset
    items = _items(rows)
    ids = {item.id for item in items}
    missing: list[str] = []
    notes: list[str] = []
    objective = params.get("objective")
    constraints = params.get("constraints") or []
    if not isinstance(constraints, list):
        raise InputError("constraints must be a list")
    if len(constraints) > MAX_CONSTRAINTS:
        raise InputError(f"at most {MAX_CONSTRAINTS} constraints are supported")

    # Industry pack defaults fill what was not supplied, and every use is reported.
    pack = packs.load(context.industry)
    model = pack.model_for("allocate", params.get("model")) if pack else None
    if model and rows and params.get("use_template_defaults", True) is True:
        if not objective and model.params.get("objective"):
            objective = model.params["objective"]
            if all(r.get(objective.get("field")) is not None for r in rows):
                notes.append(f"The objective is a template default from the {context.industry} pack.")
            else:
                objective = None
        if not constraints:
            for template in pack.constraint_templates:
                if template.name not in model.constraint_templates:
                    continue
                candidate = {"name": template.name, **template.constraint}
                try:
                    usable = _constraint(candidate, rows, ids, []) is not None
                except InputError:
                    usable = False
                if usable:
                    constraints.append(candidate)
                    notes.append(f"Constraint {template.name!r} is a template default from the {context.industry} "
                                 f"pack, not your figure: {template.note}")
                else:
                    missing.append(f"Data for the pack constraint {template.name!r}, or your own constraint")

    linear: dict[str, float] = {}
    sense = column = None
    if not rows:
        missing.append("Items to allocate between: one dataset row per item, each with an id")
    if not objective:
        missing.append('An objective: {"sense": "maximize" or "minimize", "field": the item value to total}')
    else:
        objective = _mapping(objective, "objective")
        sense, column = objective.get("sense"), objective.get("field")
        if sense not in ("maximize", "minimize"):
            raise InputError("objective.sense must be maximize or minimize")
        if not isinstance(column, str):
            raise InputError("objective.field must name an item field")
        for row in rows:
            if row.get(column) is None:
                missing.append(f"A {column!r} value for item {row['id']!r} (the objective)")
                break
            linear[row["id"]] = _number(row[column], f"{row['id']}.{column}")
    if not constraints:
        missing.append("At least one budget or capacity constraint")

    parsed_constraints, seen = [], set()
    if rows:
        for raw in constraints:
            made = _constraint(raw, rows, ids, missing)
            if made is None:
                continue
            if made.name in seen:
                raise InputError(f"duplicate constraint name {made.name!r}")
            seen.add(made.name)
            parsed_constraints.append(made)
    counts = {"items": len(items), "objective_values": 1 if rows and len(linear) == len(rows) else 0,
              "budget_or_capacity_constraints": len(parsed_constraints)}
    if missing:
        return Parsed(None, counts, list(dict.fromkeys(missing)), notes)
    quadratic = _quadratic(objective["risk"], items) if objective.get("risk") else {}
    return Parsed(Problem(items, sense, linear, parsed_constraints, quadratic, objective, constraints),
                  counts, [], notes)
