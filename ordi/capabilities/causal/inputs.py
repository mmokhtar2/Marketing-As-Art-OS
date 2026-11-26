"""Read a table for a treatment question: which rows can be used, and how covariates become numbers.

dataset rows: one per unit: {<treatment>, <outcome>, <covariates...>, <time_field>?}
params
  treatment, outcome        required
  covariates                columns measured before treatment; required unless design is randomized
  design?: observational | randomized          treated_value?: the treatment value counted as treated
  time_field?: when each row was treated       post_treatment_columns?: [columns measured afterwards]
  confirmed_pre_treatment?: [columns you confirm were measured before, although their name suggests otherwise]
  mode?: estimate | associational              seed?
A binary treatment is 0/1, true/false, or two values with treated_value. Any other numeric treatment is continuous.
"""
from __future__ import annotations

import datetime as dt
import math
import re
from dataclasses import dataclass
from typing import Any, Optional

import numpy as np

from ordi.core.errors import InputError
from ordi.core.schema import JobContext

MAX_ROWS = 50_000
MAX_WORK = 1_200_000               # rows times model inputs; sized from docs/ordi/phase4_resources.md
MAX_COVARIATES = 30
MAX_CATEGORIES = 20
MAX_INPUTS = 100
MIN_DOSES = 10                   # distinct values before a numeric treatment is treated as a quantity


@dataclass
class Table:
    treatment: str
    outcome: str
    design: str
    binary: bool
    t: np.ndarray                          # 0/1, or the quantity
    y: np.ndarray
    covariates: dict[str, list[Any]]       # complete rows only
    times: Optional[list[Any]]
    rows_given: int
    rows_dropped: int
    doses: int
    declared_post: set
    confirmed: set


@dataclass
class Parsed:
    table: Optional[Table]
    missing: list[str]


def moment(value: Any) -> Optional[float]:
    if not isinstance(value, str) or not re.match(r"^\d{4}-\d{2}-\d{2}", value):
        return None
    try:
        found = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if found.tzinfo is not None:
        found = found.astimezone(dt.timezone.utc).replace(tzinfo=None)
    return found.toordinal() + (found.hour * 3600 + found.minute * 60 + found.second) / 86400


def _names(value: Any, where: str) -> list[str]:
    if value is None:
        return []
    if not isinstance(value, list) or not all(isinstance(v, str) and v for v in value):
        raise InputError(f"{where} must be a list of column names")
    return list(dict.fromkeys(value))


def _value(value: Any, column: str) -> Any:
    if value is None or isinstance(value, (bool, str)):
        return None if value == "" else value
    if isinstance(value, (int, float)):
        if not math.isfinite(value) or abs(value) > 1e12:
            raise InputError(f"{column} holds a number that is not finite or is too large")
        return value
    raise InputError(f"{column} must hold text, numbers, true or false, or nothing")


def parse(context: JobContext) -> Parsed:
    params, rows = context.params, context.dataset
    treatment, outcome = params.get("treatment"), params.get("outcome")
    design = params.get("design", "observational")
    if design not in ("observational", "randomized"):
        raise InputError("design must be observational or randomized")
    covariates = _names(params.get("covariates"), "covariates")
    declared = set(_names(params.get("post_treatment_columns"), "post_treatment_columns"))
    confirmed = set(_names(params.get("confirmed_pre_treatment"), "confirmed_pre_treatment"))
    time_field = params.get("time_field")
    if time_field is not None and not isinstance(time_field, str):
        raise InputError("time_field must be a column name")
    missing = []
    if not isinstance(treatment, str) or not treatment:
        missing.append("Set params.treatment to the column saying what was done.")
    if not isinstance(outcome, str) or not outcome:
        missing.append("Set params.outcome to the column holding what was measured afterwards.")
    if design == "observational" and not covariates:
        missing.append("Set params.covariates to the columns measured before treatment that differ between groups.")
    if not rows:
        missing.append("Add rows: one per unit, with its treatment, outcome and covariates.")
    if missing:
        return Parsed(None, missing)
    if len(rows) > MAX_ROWS:
        raise InputError(f"at most {MAX_ROWS} rows for this capability")
    if len(covariates) > MAX_COVARIATES:
        raise InputError(f"at most {MAX_COVARIATES} covariates")
    if treatment == outcome or {treatment, outcome} & set(covariates):
        raise InputError("treatment, outcome and covariates must be different columns")
    if not all(isinstance(r, dict) for r in rows):
        raise InputError("every row must be an object")
    present = set().union(*(r.keys() for r in rows))
    absent = [c for c in [treatment, outcome, *covariates] if c not in present]
    if absent:
        return Parsed(None, [f"Add the column “{c}” to the rows." for c in absent])

    needed = [treatment, outcome, *covariates]
    kept = []
    for row in rows:
        values = [_value(row.get(c), c) for c in needed]
        if all(v is not None for v in values):
            kept.append((values, row.get(time_field) if time_field else None))
    if not kept:
        return Parsed(None, ["No row has a treatment, an outcome and every covariate."])
    # Rows are put in one order, so the order they were sent in changes nothing.
    kept.sort(key=lambda item: repr(item))

    raw_t = [item[0][0] for item in kept]
    treated = params.get("treated_value")
    distinct = set(raw_t)
    numeric = all(isinstance(v, (int, float)) for v in raw_t)
    if treated is not None:
        if len(distinct) > 2:
            raise InputError("treated_value is for a treatment with two values")
        binary, t = True, np.array([float(v == treated) for v in raw_t])
    elif numeric and distinct <= {0, 1}:
        binary, t = True, np.array([float(v) for v in raw_t])
    elif numeric:
        binary, t = False, np.array([float(v) for v in raw_t])
    else:
        raise InputError("a treatment holding text needs params.treated_value, with two values at most")
    raw_y = [item[0][1] for item in kept]
    if not all(isinstance(v, (int, float)) for v in raw_y):
        raise InputError(f"{outcome} must hold numbers (use 0 and 1 for yes or no)")

    return Parsed(Table(
        treatment, outcome, design, binary, t, np.array([float(v) for v in raw_y]),
        {c: [item[0][k + 2] for item in kept] for k, c in enumerate(covariates)},
        [item[1] for item in kept] if time_field else None, len(rows), len(rows) - len(kept), len(distinct),
        declared, confirmed), [])


@dataclass
class Design:
    matrix: np.ndarray               # one row per unit
    names: list[str]                 # a label per matrix column
    owners: list[str]                # the covariate each column came from
    raw: np.ndarray                  # the same without squares, for balance and overlap reporting
    raw_names: list[str]
    raw_owners: list[str]
    excluded: list[dict]


def encode(table: Table) -> Design:
    """Numbers are standardised and also squared; text becomes one column per value but the first."""
    columns, names, owners, raw, raw_names, raw_owners, excluded = [], [], [], [], [], [], []
    for name, values in table.covariates.items():
        texts = [v for v in values if isinstance(v, str)]
        if texts and len(texts) != len(values):
            raise InputError(f"{name} mixes text and numbers")
        if len(set(values)) < 2:
            excluded.append({"column": name, "reason": "it has the same value on every row"})
            continue
        if texts:
            if all(moment(v) is not None for v in texts):
                excluded.append({"column": name, "reason": "date columns are not used as inputs"})
                continue
            levels = sorted(set(texts))
            if len(levels) > MAX_CATEGORIES:
                raise InputError(f"{name} has more than {MAX_CATEGORIES} different text values")
            for level in levels[1:]:
                column = np.array([float(v == level) for v in values])
                for store, label, owner in ((columns, names, owners), (raw, raw_names, raw_owners)):
                    store.append(column)
                    label.append(f"{name}={level}")
                    owner.append(name)
            continue
        column = np.array([float(v) for v in values])
        standard = (column - column.mean()) / column.std()
        raw.append(standard)
        raw_names.append(name)
        raw_owners.append(name)
        columns.append(standard)
        names.append(name)
        owners.append(name)
        if len(set(values)) > 2:
            columns.append(standard ** 2)
            names.append(f"{name} squared")
            owners.append(name)
    if len(columns) > MAX_INPUTS:
        raise InputError(f"the covariates expand to more than {MAX_INPUTS} model inputs")
    n = len(table.t)
    if n * len(columns) > MAX_WORK:
        raise InputError(f"rows times model inputs is {n * len(columns)}, above the limit of {MAX_WORK}: send fewer "
                         "rows or fewer covariates")

    def stack(found):
        return np.column_stack(found) if found else np.zeros((n, 0))

    return Design(stack(columns), names, owners, stack(raw), raw_names, raw_owners, excluded)
