"""predict: compare XGBoost with a linear model and the average, on rows later than any it learned from.

The earliest 60 percent of labelled rows train, the next 20 percent stop the boosting and choose the model, and the
latest 20 percent measure it. The measured model is the one that estimates: it is not refitted on the later rows.
"""
from __future__ import annotations

import importlib.metadata

import numpy as np

from ordi.capabilities.predict import check, inputs, metrics, models
from ordi.core import report
from ordi.core.errors import InputError, SolutionRejected
from ordi.core.schema import Check, DataSufficiency, JobContext, ResultContract, Uncertainty
from ordi.core.sufficiency import Requirement, evaluate

MIN_ROWS = 500
MIN_PER_CLASS = 30
MIN_FEATURES = 2
MIN_TIMES = 3
MIN_TRAIN_PER_CLASS = 10
MIN_LATER_PER_CLASS = 5
MARGIN = 0.01                     # a model must lower the tuning error by this share against the average
RESAMPLES = 200
INTERVAL = 90
RANGE_LEVEL = 80
MAX_SCORES = 1000
MAX_DRIVERS = 15
MAX_SEGMENTS = 200
VERSIONS = {"average": "ordi-average-baseline", "linear": "ordi-linear-baseline"}


def _r(value: float) -> float:
    return round(float(value), 6) + 0.0


def _need(name: str, have: float, minimum: float, what: str) -> tuple[Requirement, str]:
    return Requirement(name, actual=have, minimum=minimum), f"Provide at least {minimum:g} {what} (have {have:g})."


def _refuse(context: JobContext, needs: list, extra: list[str], method) -> ResultContract:
    sufficiency = evaluate([requirement for requirement, _ in needs])
    sufficiency = sufficiency.model_copy(update={"level": "insufficient"})
    missing = [text for requirement, text in needs if requirement.level != "sufficient"] + extra
    missing.append("No model was fitted. For observed figures only, send params.mode = 'describe'.")
    return report.build(context, status="insufficient_data", method=method, solver_status=None,
                        sufficiency=sufficiency, unknowns=missing)


def run(context: JobContext) -> ResultContract:
    seed = report.seed_of(context)
    mode = context.params.get("mode", "model")
    if mode not in ("model", "describe"):
        raise InputError("mode must be model or describe")
    method = ("ordi-predict", f"xgboost {_installed()}")
    parsed = inputs.parse(context)
    if parsed.table is None:
        empty = DataSufficiency(level="insufficient",
                                checks=[Check(name="inputs", passed=False, detail="; ".join(parsed.missing))])
        return report.build(context, status="insufficient_data", method=method, solver_status=None,
                            sufficiency=empty, unknowns=parsed.missing)
    table = parsed.table
    if mode == "describe":
        return _describe(context, table, method)

    y = table.y[table.labelled]
    classify = table.task == "classification"
    needs = [_need("labelled rows", len(y), MIN_ROWS, "labelled rows")]
    extra: list[str] = []
    if classify:
        needs.append(_need("positive examples", int(y.sum()), MIN_PER_CLASS, "positive examples"))
        needs.append(_need("negative examples", int(len(y) - y.sum()), MIN_PER_CLASS, "negative examples"))
    elif len(np.unique(y)) < 2:
        needs.append((Requirement("different outcome values", actual=len(np.unique(y)), minimum=2),
                      "The outcome must differ between rows; it has one value."))
    needs.append(_need("different times", len(np.unique(table.times[table.labelled])), MIN_TIMES,
                       "different values of the time column"))
    if any(requirement.level != "sufficient" for requirement, _ in needs):
        return _refuse(context, needs, extra, method)

    parts, embargoed = inputs.split_table(table)
    periods = (("train", "the training period", MIN_TRAIN_PER_CLASS),
               ("tuning", "the middle period", MIN_LATER_PER_CLASS),
               ("test", "the latest period", MIN_LATER_PER_CLASS))
    for name, words, minimum in periods:
        outcomes = table.y[parts[name]]
        if classify:
            for label, count in (("positive", outcomes.sum()), ("negative", len(outcomes) - outcomes.sum())):
                needs.append(_need(f"{label} examples in {words}", int(count), minimum,
                                   f"{label} examples in {words}"))
        else:
            needs.append(_need(f"rows in {words}", len(outcomes), minimum, f"rows in {words}"))
    if any(requirement.level != "sufficient" for requirement, _ in needs):
        return _refuse(context, needs, ["Check how outcomes are spread over time, or the label horizon."], method)

    selection = inputs.select_columns(table, parts["train"])
    needs.append(_need("usable feature columns", len(selection.kinds), MIN_FEATURES, "usable feature columns"))
    left_out = [f"Left out {c['column']}: {c['reason']}." for c in selection.rejected]
    if len(selection.kinds) < MIN_FEATURES:
        return _refuse(context, needs, left_out + [f"Left out {c['column']}: {c['reason']}."
                                                   for c in selection.excluded], method)
    return _model(context, table, parts, embargoed, selection, needs, left_out, seed)


def _installed() -> str:
    try:
        return importlib.metadata.version("xgboost-cpu")
    except importlib.metadata.PackageNotFoundError:
        try:
            return importlib.metadata.version("xgboost")
        except importlib.metadata.PackageNotFoundError:
            return "not installed"


def _measure(task: str, name: str, y: np.ndarray, guess: np.ndarray) -> dict:
    if task == "classification":
        return {"model": name, "auc": _r(metrics.auc(y, guess)),
                "pr_auc": _r(metrics.average_precision(y, guess)), "log_loss": _r(metrics.log_loss(y, guess)),
                "brier": _r(metrics.brier(y, guess))}
    return {"model": name, "mae": _r(metrics.mae(y, guess)), "rmse": _r(metrics.rmse(y, guess)),
            "r2": _r(metrics.r2(y, guess))}


def _resampled(task: str, model: str, y: np.ndarray, guess: np.ndarray, seed: int) -> list[dict]:
    """How much the later-period measures move when its rows are resampled."""
    measures = ([("test AUC", metrics.auc), ("test log loss", metrics.log_loss)] if task == "classification"
                else [("test MAE", metrics.mae), ("test RMSE", metrics.rmse)])
    rng = np.random.default_rng(seed)
    drawn: dict[str, list[float]] = {name: [] for name, _ in measures}
    for _ in range(RESAMPLES):
        rows = rng.integers(0, len(y), len(y))
        if task == "classification" and y[rows].min() == y[rows].max():
            continue
        for name, measure in measures:
            drawn[name].append(measure(y[rows], guess[rows]))
    tail = (100 - INTERVAL) / 2
    return [{"quantity": name, "model": model, "level": INTERVAL,
             "lo": _r(np.percentile(values, tail)), "hi": _r(np.percentile(values, 100 - tail))}
            for name, values in drawn.items() if values]


def _drivers(fitted, matrix: np.ndarray, owners: list[str], selection) -> list[dict]:
    parts = fitted.contributions(matrix)
    by_feature = {}
    for name in selection.kinds:
        columns = [i for i, owner in enumerate(owners) if owner == name]
        by_feature[name] = parts[:, columns].sum(axis=1)
    strength = {name: float(np.mean(np.abs(values))) for name, values in by_feature.items()}
    total = sum(strength.values())
    if total <= 0:
        return []
    out = []
    for name in sorted(strength, key=lambda n: (-strength[n], n))[:MAX_DRIVERS]:
        direction = None
        if selection.kinds[name] == "numeric":
            column = matrix[:, owners.index(name)]
            known = ~np.isnan(column)
            link = metrics.rank_correlation(column[known], by_feature[name][known]) if known.sum() > 2 else 0.0
            direction = ("higher values go with a higher estimate" if link > 0.3 else
                         "higher values go with a lower estimate" if link < -0.3 else "no single direction")
        out.append({"feature": name, "importance": _r(strength[name]), "share": _r(strength[name] / total),
                    "direction": direction})
    return out


def _model(context, table, parts, embargoed, selection, needs, left_out, seed) -> ResultContract:
    classify = table.task == "classification"
    matrix, columns, owners = inputs.encode(table, selection)
    x = {name: matrix[rows] for name, rows in parts.items()}
    y = {name: table.y[rows] for name, rows in parts.items()}
    fitted, unavailable = {}, None
    for name in ("xgboost", "linear", "average"):
        try:
            fitted[name] = models.fit(name, table.task, x["train"], y["train"], x["tuning"], y["tuning"], seed,
                                      columns)
        except models.ModelUnavailable as error:
            unavailable = str(error)
    metric = "log_loss" if classify else "rmse"
    error_of = metrics.log_loss if classify else metrics.rmse
    tuning = {name: error_of(y["tuning"], m.estimate(x["tuning"])) for name, m in fitted.items()}
    bar = tuning["average"] * (1 - MARGIN)
    if "xgboost" in tuning and tuning["xgboost"] <= bar and tuning["xgboost"] < tuning["linear"]:
        used = "xgboost"
    elif tuning["linear"] <= bar:
        used = "linear"
    else:
        used = "average"
    reason = None
    if unavailable is not None:
        reason = f"XGBoost could not be loaded ({unavailable}), so a baseline is used"
    elif used == "linear":
        reason = "XGBoost did not beat the linear baseline on the tuning period"
    elif used == "average":
        reason = "Neither model did better than predicting the average on the tuning period"

    guesses = {name: m.estimate(x["test"]) for name, m in fitted.items()}
    measured = [_measure(table.task, name, y["test"], guess) for name, guess in guesses.items()]
    later = {row["model"]: row[metric] for row in measured}
    no_better = used != "average" and later[used] >= later["average"]

    split = {}
    for name, rows in parts.items():
        split[name] = {"rows": int(len(rows)), "from": table.shown[rows[0]], "to": table.shown[rows[-1]]}
        if classify:
            split[name]["positives"] = int(table.y[rows].sum())
    split["embargo_rows"] = embargoed

    outputs = {
        "task": table.task, "target": table.target, "model_used": used, "fallback_reason": reason,
        "selection": {"metric": metric, "measured_on": "tuning period",
                      "values": [{"model": n, "tuning_error": _r(v)} for n, v in tuning.items()]},
        "split": split, "metrics": measured,
        "features_used": list(selection.kinds), "excluded": selection.excluded,
        "leakage": {"rejected": selection.rejected, "flagged": selection.flagged},
        "drivers": [] if used == "average" else _drivers(fitted[used], x["test"], owners, selection),
    }
    half = None
    if classify:
        outputs["test_positive_rate"] = _r(y["test"].mean())
        outputs["calibration"], gap = metrics.calibration(y["test"], guesses[used])
        outputs["expected_calibration_error"] = _r(gap)
    else:
        half = float(np.quantile(np.abs(y["tuning"] - fitted[used].estimate(x["tuning"])), RANGE_LEVEL / 100))
        inside = np.abs(y["test"] - guesses[used]) <= half
        outputs["interval_coverage"] = {"level": RANGE_LEVEL, "observed": _r(inside.mean()),
                                        "rows": int(len(inside))}

    scores = []
    waiting = table.unlabelled
    if used != "average" and len(waiting):
        estimates = fitted[used].estimate(matrix[waiting])
        order = sorted(range(len(waiting)), key=lambda i: (-estimates[i], table.ids[waiting[i]]))
        for i in order[:MAX_SCORES]:
            row = {"id": table.ids[waiting[i]]}
            if classify:
                row["estimated_probability"] = _r(min(max(estimates[i], 0.0), 1.0))
            else:
                row.update(estimate=_r(estimates[i]), lo=_r(estimates[i] - half), hi=_r(estimates[i] + half))
            scores.append(row)
    outputs.update(scores=scores, scores_total=int(len(waiting)), scores_listed=len(scores))

    assumptions = [
        "Every feature value was known at the row's own time; the guard cannot confirm this.",
        "Rows are split by time: the earliest train, the next choose the model, the latest measure it. The measured "
        "model makes the estimates and is not refitted on later rows.",
        f"A model is used only if it lowers the tuning error by at least {MARGIN:.0%} against predicting the "
        "average."]
    blank = [name for name in selection.kinds if name in selection.blanks]
    if blank:
        gaps = sum(any(table.columns[name][i] is None for name in blank) for i in table.labelled)
        assumptions.append(f"Blank values were kept as blanks, not filled in. Labelled rows with at least one: {gaps}. "
                           f"Columns with blanks in the training period: {', '.join(blank)}.")
    if table.horizon is None:
        assumptions.append("No label_horizon_days was given: each outcome is assumed settled before the next "
                           "period begins.")
    else:
        assumptions.append(f"Outcomes take {table.horizon:g} days to be known; rows too close to the next period "
                           "were left out.")
    unknowns = [
        "What the model relies on is not evidence of what causes the outcome.",
        "How the model performs on data later than the test period, or if conditions change, is not known.",
        "The leakage guard cannot find every leak, for example one spread across several columns.",
        "Performance for particular groups of people was not examined."]
    unknowns += left_out
    unknowns += [f"Check {c['column']}: {c['reason']}." for c in selection.flagged]
    if reason:
        unknowns.append(reason)
    if no_better:
        unknowns.append("On the latest period the chosen model did no better than predicting the average.")
    if len(waiting) and table.times[waiting].min() <= table.times[parts["train"]].max():
        unknowns.append("Some rows to estimate are dated inside the training period.")
    if len(waiting) > len(scores) and used != "average":
        unknowns.append(f"Only the {MAX_SCORES} highest estimates are listed.")
    sufficiency = evaluate([requirement for requirement, _ in needs])
    if selection.flagged or used == "average" or no_better:
        sufficiency = sufficiency.model_copy(update={"level": "limited"})

    rejected = check.violations(outputs)
    if rejected:
        raise SolutionRejected("; ".join(rejected[:5]))
    version = fitted[used].version if used == "xgboost" else "1.0.0"
    return report.build(
        context, status="succeeded", method=("xgboost" if used == "xgboost" else VERSIONS[used], version),
        solver_status="validated_on_time_split", sufficiency=sufficiency, outputs=outputs, assumptions=assumptions,
        constraints=["Training rows are earlier than tuning rows, which are earlier than test rows.",
                     f"At least {MIN_ROWS} labelled rows, and for two outcomes at least {MIN_PER_CLASS} of each."],
        unknowns=unknowns, fallback_used=used != "xgboost",
        uncertainty=Uncertainty(intervals=_resampled(table.task, used, y["test"], guesses[used], seed),
                                n_samples=RESAMPLES, seed=seed))


def _describe(context, table, method) -> ResultContract:
    """Observed figures by segment; nothing is fitted (plan section 5, below the data minimum)."""
    rows = table.labelled
    if not len(rows):
        needs = [_need("labelled rows", 0, 1, "labelled row")]
        return _refuse(context, needs, [], method)
    y = table.y[rows]
    segments = []
    for name, values in table.columns.items():
        found = [values[i] for i in rows]
        known = [v for v in found if v is not None]
        labels: list = [None if v is None else str(v) for v in found]
        if len(set(known)) > 20:
            if any(isinstance(v, str) for v in known):
                continue
            edges = np.unique(np.quantile(np.array(known, dtype=float), [0, 0.25, 0.5, 0.75, 1]))
            for i, v in enumerate(found):
                if v is not None:
                    k = min(max(int(np.searchsorted(edges, v, side="right")) - 1, 0), len(edges) - 2)
                    labels[i] = f"{edges[k]:g} to {edges[k + 1]:g}"
        groups: dict[str, list[float]] = {}
        for label, outcome in zip(labels, y):
            groups.setdefault("(blank)" if label is None else label, []).append(outcome)
        segments += [{"column": name, "segment": label, "rows": len(g), "observed": _r(np.mean(g))}
                     for label, g in sorted(groups.items())]
    if not segments:
        needs = [_need("columns to describe", 0, 1, "column with at most 20 text values")]
        return _refuse(context, needs, [], method)
    reason = "description was requested, so no model was fitted"
    outputs = {"task": table.task, "target": table.target, "labelled_rows": int(len(rows)),
               "overall": _r(y.mean()), "segments": segments[:MAX_SEGMENTS], "fallback_reason": reason}
    sufficiency = DataSufficiency(level="limited", checks=[Check(
        name="labelled rows", passed=len(rows) >= MIN_ROWS, detail=f"have {len(rows)}, a model needs {MIN_ROWS}")])
    return report.build(
        context, status="succeeded", method=("ordi-descriptive", "1.0.0"), solver_status="descriptive_only",
        sufficiency=sufficiency, outputs=outputs, fallback_used=True,
        assumptions=["Figures are observed in the labelled rows supplied; nothing is estimated for other rows."],
        unknowns=[reason, "Differences between segments may be chance, and do not show a cause.",
                  "Columns that are known only after the outcome were not screened out."])
