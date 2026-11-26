"""Read a labelled table, order it in time, split it, and decide which columns a model may see.

dataset rows: one per observation: {<id_field>?, <time_field>, <target>, any feature columns}. A row whose target is
empty is a row to estimate.

params
  target, time_field          required        id_field?: "id"
  task?: classification | regression          positive_value?: the outcome counted as positive
  features?: [columns]        leakage_columns?: [columns known only after the outcome]
  allow_columns?: [columns you confirm are known in time, although the guard rejected them]
  label_horizon_days?: how long an outcome takes to be known (steps, for a numeric time field)
  mode?: model | describe     seed?

Everything that shapes a model (which columns, their categories, the leakage tests) is read from the training period
only, so nothing in a later period can reach it.
"""
from __future__ import annotations

import datetime as dt
import math
import re
from dataclasses import dataclass, field
from typing import Any, Optional

import numpy as np

from ordi.capabilities.predict import metrics
from ordi.core.errors import InputError
from ordi.core.schema import JobContext

MAX_FEATURES = 200
MAX_ENCODED = 1000
MAX_CELLS = 2_000_000            # rows times feature columns; more does not fit the worker's job memory
MAX_CATEGORIES = 50
TRAIN_END, TUNING_END = 0.6, 0.8
NEAR_PERFECT_AUC = 0.99
NEAR_PERFECT_RANK = 0.995
NEAR_PERFECT_FIT = 0.99
MIN_LEAK_SUPPORT = 20            # fewer filled rows than this cannot show that a column gives the outcome away
_GENERIC = {"flag", "label", "target", "will", "outcome", "within", "days", "rate", "value", "result"}


@dataclass
class Table:
    task: str
    target: str
    ids: list[str]                       # every row, in time order
    times: np.ndarray                    # comparable numbers: days, or steps
    shown: list[Any]                     # the time value as given
    columns: dict[str, list[Any]]        # candidate feature columns
    raw_target: list[Any]
    y: np.ndarray                        # NaN where the outcome is empty
    labelled: np.ndarray                 # indices
    unlabelled: np.ndarray
    horizon: Optional[float]
    declared: set = field(default_factory=set)
    allowed: set = field(default_factory=set)


@dataclass
class Parsed:
    table: Optional[Table]
    missing: list[str]


def _names(value: Any, where: str) -> list[str]:
    if value is None:
        return []
    if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
        raise InputError(f"{where} must be a list of column names")
    return value


def _moment(value: Any) -> Optional[float]:
    """A date or date-time as days; None when the value is not one."""
    if not isinstance(value, str) or not re.match(r"^\d{4}-\d{2}-\d{2}", value):
        return None
    try:
        moment = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if moment.tzinfo is not None:
        moment = moment.astimezone(dt.timezone.utc).replace(tzinfo=None)
    return moment.toordinal() + (moment.hour * 3600 + moment.minute * 60 + moment.second) / 86400


def _value(value: Any, column: str) -> Any:
    if value is None or isinstance(value, (bool, str)):
        return None if value == "" else value
    if isinstance(value, (int, float)):
        if not math.isfinite(value) or abs(value) > 1e15:
            raise InputError(f"{column} holds a number that is not finite or is too large")
        return value
    raise InputError(f"{column} must hold text, numbers, true or false, or nothing")


def parse(context: JobContext) -> Parsed:
    params, rows = context.params, context.dataset
    target, time_field = params.get("target"), params.get("time_field")
    id_field = params.get("id_field", "id")
    task = params.get("task")
    if task not in (None, "classification", "regression"):
        raise InputError("task must be classification or regression")
    horizon = params.get("label_horizon_days")
    if horizon is not None and (isinstance(horizon, bool) or not isinstance(horizon, (int, float))
                                or not math.isfinite(horizon) or horizon < 0):
        raise InputError("label_horizon_days must be a number that is not negative")
    chosen = params.get("features")
    declared = set(_names(params.get("leakage_columns"), "leakage_columns"))
    allowed = set(_names(params.get("allow_columns"), "allow_columns"))
    if chosen is not None:
        chosen = _names(chosen, "features")
    missing = []
    if not isinstance(target, str) or not target:
        missing.append("Set params.target to the column holding the outcome.")
    if not isinstance(time_field, str) or not time_field:
        missing.append("Set params.time_field to the column saying when each row was known.")
    if not rows:
        missing.append("Add rows: one per observation, with its time, its outcome where known, and its features.")
    if missing:
        return Parsed(None, missing)
    if not all(isinstance(r, dict) for r in rows):
        raise InputError("every row must be an object")
    present = set().union(*(r.keys() for r in rows))
    if target not in present:
        return Parsed(None, [f"Add the outcome column {target} to the rows."])

    times, kinds = [], set()
    for row in rows:
        raw = row.get(time_field)
        if isinstance(raw, (int, float)) and not isinstance(raw, bool) and math.isfinite(raw):
            times.append(float(raw))
            kinds.add("step")
        elif _moment(raw) is not None:
            times.append(_moment(raw))
            kinds.add("date")
        else:
            raise InputError(f"every row needs {time_field} as an ISO date or a number")
    if len(kinds) > 1:
        raise InputError(f"{time_field} mixes dates and numbers")

    given = [row.get(id_field) for row in rows]
    if all(v is None for v in given):
        ids = [f"row-{i + 1}" for i in range(len(rows))]
    else:
        if any(not isinstance(v, (str, int)) or isinstance(v, bool) for v in given):
            raise InputError(f"every row needs {id_field}, or none of them")
        ids = [str(v) for v in given]
        if len(set(ids)) != len(ids):
            raise InputError(f"{id_field} must be different on every row")

    if chosen is None:
        names = sorted(present - {target, time_field, id_field})
    else:
        unknown = [c for c in chosen if c not in present or c in (target, time_field, id_field)]
        if unknown:
            raise InputError(f"features may not include the outcome, time or id column or an unknown one: {unknown}")
        names = sorted(set(chosen))
    if len(names) > MAX_FEATURES:
        raise InputError(f"at most {MAX_FEATURES} feature columns")
    if len(rows) * len(names) > MAX_CELLS:
        raise InputError(f"rows times feature columns is {len(rows) * len(names)}, above the limit of {MAX_CELLS}: "
                         "send fewer rows or name the columns to use in params.features")

    # One written form for every time, so that periods read and compare the same whatever was sent.
    if kinds == {"date"}:
        midnight = all(abs(t - round(t)) < 1e-9 for t in times)
        stamps = [dt.datetime.fromordinal(int(t)) + dt.timedelta(seconds=round((t - int(t)) * 86400))
                  for t in times]
        written = [s.date().isoformat() if midnight else s.isoformat() for s in stamps]
    else:
        written = [row[time_field] for row in rows]

    # Rows are put in time order (then by id), so the order they were sent in changes nothing.
    order = sorted(range(len(rows)), key=lambda i: (times[i], ids[i]))
    columns = {c: [_value(rows[i].get(c), c) for i in order] for c in names}
    raw_target = [_value(rows[i].get(target), target) for i in order]
    labelled = np.array([i for i, v in enumerate(raw_target) if v is not None], dtype=int)
    unlabelled = np.array([i for i, v in enumerate(raw_target) if v is None], dtype=int)

    values = [raw_target[i] for i in labelled]
    positive = params.get("positive_value")
    binary = all(isinstance(v, (int, float)) and v in (0, 1) for v in values)
    numeric = all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in values)
    if task is None:
        if binary or positive is not None:
            task = "classification"
        elif numeric:
            task = "regression"
        else:
            raise InputError(f"{target} holds text: set params.positive_value to the outcome counted as positive")
    y = np.full(len(rows), np.nan)
    if task == "classification":
        if positive is None and not binary:
            raise InputError(f"{target} must be 0 or 1, or set params.positive_value (two outcomes at most)")
        if positive is not None and len(set(values)) > 2:
            raise InputError(f"{target} has more than two outcomes")
        y[labelled] = [float(v == positive) if positive is not None else float(v) for v in values]
    else:
        if not numeric:
            raise InputError(f"{target} must hold numbers for regression")
        y[labelled] = values
    return Parsed(Table(task, target, [ids[i] for i in order], np.array([times[i] for i in order]),
                        [written[i] for i in order], columns, raw_target, y, labelled, unlabelled,
                        horizon, declared, allowed), [])


def time_split(times: np.ndarray) -> dict[str, np.ndarray]:
    """Earliest rows train, the next tune, the latest test. Rows sharing a time are never divided."""
    ordered = np.sort(times)
    n = len(ordered)
    first, second = ordered[int(TRAIN_END * n)], ordered[int(TUNING_END * n)]
    return {"train": np.flatnonzero(times < first),
            "tuning": np.flatnonzero((times >= first) & (times < second)),
            "test": np.flatnonzero(times >= second)}


def split_table(table: Table) -> tuple[dict[str, np.ndarray], int]:
    """The split of the labelled rows, with outcomes not yet known at a boundary left out of the earlier part."""
    times = table.times[table.labelled]
    parts = {name: table.labelled[found] for name, found in time_split(times).items()}
    dropped = 0
    if table.horizon:
        for earlier, later in (("train", "tuning"), ("tuning", "test")):
            if len(parts[later]):
                keep = table.times[parts[earlier]] + table.horizon < table.times[parts[later]].min()
                dropped += int((~keep).sum())
                parts[earlier] = parts[earlier][keep]
    return parts, dropped


# ── columns and the leakage guard ──
@dataclass
class Selection:
    kinds: dict[str, str]                     # usable column -> numeric | category
    categories: dict[str, list[str]]
    blanks: set
    excluded: list[dict]
    rejected: list[dict]
    flagged: list[dict]


def _stems(target: str) -> list[str]:
    out = []
    for token in re.split(r"[^a-z0-9]+", target.lower()):
        for ending in ("ing", "ed", "s"):
            if token.endswith(ending) and len(token) - len(ending) >= 4:
                token = token[: -len(ending)]
                break
        if len(token) >= 4 and token not in _GENERIC:
            out.append(token)
    return out


def _separates(task: str, signal: np.ndarray, y: np.ndarray) -> bool:
    """Does this one number, on its own, give the outcome away?"""
    if len(y) < 2 or np.ptp(signal) == 0 or np.ptp(y) == 0:
        return False
    if task == "classification":
        score = metrics.auc(y, signal)
        return score >= NEAR_PERFECT_AUC or score <= 1 - NEAR_PERFECT_AUC
    return abs(metrics.rank_correlation(signal, y)) >= NEAR_PERFECT_RANK


def _category_gives_away(task: str, values: list[str], y: np.ndarray) -> bool:
    groups: dict[str, list[float]] = {}
    for value, outcome in zip(values, y):
        groups.setdefault(value, []).append(outcome)
    means = np.array([np.mean(groups[v]) for v in values])
    if np.ptp(y) == 0 or np.ptp(means) == 0:
        return False
    if task == "classification":
        return metrics.auc(y, means) >= NEAR_PERFECT_AUC
    return 1 - np.sum((y - means) ** 2) / np.sum((y - y.mean()) ** 2) >= NEAR_PERFECT_FIT


def select_columns(table: Table, train: np.ndarray) -> Selection:
    out = Selection({}, {}, set(), [], [], [])
    y = table.y[train]
    stems = _stems(table.target)
    for name, all_values in table.columns.items():
        values = [all_values[i] for i in train]
        known = [(i, v) for i, v in enumerate(values) if v is not None]

        def reject(reason: str) -> None:
            out.rejected.append({"column": name, "reason": reason})

        if name in table.declared:
            reject("it is declared as known only after the outcome")
            continue
        if known and all(v == table.raw_target[train[i]] or (not isinstance(v, str) and v == y[i])
                         for i, v in known) and len(known) == len(values):
            reject("it is identical to the outcome")
            continue
        if not known:
            out.excluded.append({"column": name, "reason": "it is empty throughout the training period"})
            continue
        texts = [v for _, v in known if isinstance(v, str)]
        if texts and len(texts) != len(known):
            out.excluded.append({"column": name, "reason": "it mixes text and numbers"})
            continue
        dates = [_moment(v) for _, v in known] if texts else []
        is_date = bool(texts) and all(d is not None for d in dates)
        leak = None
        if is_date and any(d > table.times[train[i]] + 1e-9 for (i, _), d in zip(known, dates)):
            leak = "it holds dates later than the row's own time"
        if leak is None and len(known) < len(values):
            blank = np.array([v is None for v in values], dtype=float)
            if _separates(table.task, blank, y):
                leak = "its blank values almost perfectly predict the outcome"
        if leak is None and not is_date and len(known) >= MIN_LEAK_SUPPORT:
            rows = np.array([i for i, _ in known])
            if not texts:
                if _separates(table.task, np.array([float(v) for _, v in known]), y[rows]):
                    leak = "on its own it predicts the outcome almost perfectly"
            elif len(set(texts)) <= MAX_CATEGORIES and _category_gives_away(table.task, texts, y[rows]):
                leak = "on its own it predicts the outcome almost perfectly"
        if leak is not None:
            if name not in table.allowed or is_date:
                reject(leak)
                continue
            out.flagged.append({"column": name, "reason": f"used because you allowed it, although {leak}"})
        if is_date:
            out.excluded.append({"column": name, "reason": "date columns are not used as inputs"})
            continue
        distinct = set(v for _, v in known)
        if len(distinct) == 1 and len(known) == len(values):
            out.excluded.append({"column": name, "reason": "it has the same value in every training row"})
            continue
        if texts:
            if len(distinct) > MAX_CATEGORIES:
                out.excluded.append({"column": name, "reason": "it has too many different text values"})
                continue
            out.kinds[name] = "category"
            out.categories[name] = sorted(distinct)
        else:
            out.kinds[name] = "numeric"
        if len(known) < len(values):
            out.blanks.add(name)
        if leak is None and any(stem in name.lower() for stem in stems):
            out.flagged.append({"column": name, "reason": "its name resembles the outcome: confirm it was known at "
                                                          "the time of each row"})
    return out


def encode(table: Table, selection: Selection) -> tuple[np.ndarray, list[str], list[str]]:
    """The numeric matrix for every row, its column names, and the feature each column came from."""
    blocks, names, owners = [], [], []
    for name, kind in selection.kinds.items():
        values = table.columns[name]
        if kind == "numeric":
            if any(isinstance(v, str) for v in values):
                raise InputError(f"{name} is numeric in the training period but holds text elsewhere")
            blocks.append(np.array([np.nan if v is None else float(v) for v in values]))
            names.append(name)
            owners.append(name)
            continue
        levels = [(f"{name}={c}", c) for c in selection.categories[name]]
        if name in selection.blanks:
            levels.append((f"{name} is blank", None))
        for label, wanted in levels:
            blocks.append(np.array([float(v == wanted) for v in values]))
            names.append(label)
            owners.append(name)
    if len(blocks) > MAX_ENCODED:
        raise InputError(f"the columns expand to more than {MAX_ENCODED} model inputs")
    matrix = np.column_stack(blocks) if blocks else np.empty((len(table.ids), 0))
    return matrix, names, owners
