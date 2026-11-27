"""Compare the models on a rolling-origin backtest, return the one that earned it, and say why.

Chronos-2 is used only when the history is sufficient, at least two backtest windows exist, and its backtest
error is strictly lower than the best statistical baseline's. Otherwise the baseline is returned.
"""
from __future__ import annotations

import importlib.metadata
from typing import Optional

import numpy as np

from ordi.capabilities.forecast import backtest, check, chronos, models
from ordi.capabilities.forecast.series import Series, parse
from ordi.core import report
from ordi.core.errors import InputError, SolutionRejected
from ordi.core.schema import JobContext, ResultContract, Uncertainty

WIDENING_WHEN_LIMITED = 1.5
MIN_WINDOWS_FOR_MODEL = 2


def _chronos_model(model) -> "models.Callable":
    def predict(history: np.ndarray, horizon: int, levels: list[int]) -> dict:
        tails = {x: round((1 - x / 100) / 2, 6) for x in levels}
        quantiles = sorted({0.5, *tails.values(), *(round(1 - t, 6) for t in tails.values())})
        table = model.predict(history, horizon, quantiles)
        if table.shape != (horizon, len(quantiles)) or not np.isfinite(table).all():
            raise ValueError("the model returned an unexpected shape or values that are not finite")
        column = {q: table[:, i] for i, q in enumerate(quantiles)}
        return {"point": column[0.5], "lo": {x: column[tails[x]] for x in levels},
                "hi": {x: column[round(1 - tails[x], 6)] for x in levels}}

    return predict


def _error(score, metric: str) -> float:
    return score.mase if metric == "mase" else score.mae


def _compare(series: Series, candidates: dict) -> backtest.Report:
    return backtest.run(series.values, candidates, season=series.season, horizon=series.horizon,
                        levels=series.levels)


def run(context: JobContext) -> ResultContract:
    seed = report.seed_of(context)
    use_model = context.params.get("use_model", True)
    if not isinstance(use_model, bool):
        raise InputError("use_model must be true or false")
    parsed = parse(context)
    version = f"statsforecast {importlib.metadata.version('statsforecast')}"
    if parsed.series is None:
        return report.build(context, status="insufficient_data", method=("none", version), solver_status=None,
                            sufficiency=parsed.sufficiency, unknowns=parsed.missing)
    series = parsed.series
    limited = parsed.sufficiency.level != "sufficient"
    windows, _ = backtest.plan(len(series.values), series.season, series.horizon)

    one_model = models.restricted(len(series.values), series.season)
    candidates = models.statistical(series.season, one_model or "ZZZ")
    status, detail, loaded = "unavailable", "", None
    if not use_model:
        status, detail = "disabled", "turned off in the request"
    elif limited or windows < MIN_WINDOWS_FOR_MODEL:
        status = "not_eligible"
        detail = "the history is too short or incomplete to compare it fairly"
    else:
        try:
            loaded = chronos.load()
            candidates["chronos"] = _chronos_model(loaded)
        except chronos.ModelUnavailable as error:
            detail = str(error)

    comparison = _compare(series, candidates)
    baselines = [n for n in ("seasonal_naive", "auto_ets") if n in comparison.scores]
    if comparison.windows and "seasonal_naive" not in comparison.scores:
        raise RuntimeError(f"the seasonal naive comparator failed: {comparison.failed.get('seasonal_naive')}")
    metric = "mase" if all(s.mase is not None for s in comparison.scores.values()) else "mae"
    baseline = min(baselines, key=lambda n: _error(comparison.scores[n], metric)) if baselines else "seasonal_naive"
    selected = baseline
    if loaded is not None:
        if "chronos" not in comparison.scores:
            detail = comparison.failed.get("chronos", "it could not be backtested")
            status = "unavailable"
        elif _error(comparison.scores["chronos"], metric) < _error(comparison.scores[baseline], metric):
            status, selected = "used", "chronos"
            detail = "its backtest error was lower than the baseline's"
        else:
            status = "not_beaten"
            detail = (f"backtest {metric} {_error(comparison.scores['chronos'], metric):.4g} against "
                      f"{_error(comparison.scores[baseline], metric):.4g} for {baseline}")

    try:
        final = candidates[selected](series.values, series.horizon, series.levels)
    except Exception as error:  # noqa: BLE001
        if selected != "chronos":
            raise
        status, selected = "unavailable", baseline
        detail = f"{type(error).__name__}: {error}"[:200]
        final = candidates[baseline](series.values, series.horizon, series.levels)

    widening = WIDENING_WHEN_LIMITED if limited else 1.0
    floor = None
    if context.params.get("allow_negative") is not True and series.values.min() >= 0:
        floor = 0.0
    rows = []
    for i, time in enumerate(series.future_times):
        point = float(final["point"][i])
        row = {"time": time, "point": point}
        for x in series.levels:
            row[f"lo_{x}"] = point - (point - float(final["lo"][x][i])) * widening
            row[f"hi_{x}"] = point + (float(final["hi"][x][i]) - point) * widening
        rows.append({k: v if k == "time" else round(v if floor is None else max(v, floor), 6) + 0.0
                     for k, v in row.items()})

    reason: Optional[str] = {
        "unavailable": f"Chronos-2 was unavailable: {detail}",
        "not_beaten": f"Chronos-2 did not beat the baseline on the backtest ({detail})",
        "not_eligible": f"Chronos-2 was not used: {detail}",
    }.get(status)

    def summary(name: str) -> dict:
        s = comparison.scores[name]
        return {"model": name, "mae": round(s.mae, 6), "mase": None if s.mase is None else round(s.mase, 6),
                "smape": round(s.smape, 4)}

    outputs = {
        "series": series.name, "frequency": series.frequency, "season_length": series.season,
        "horizon": series.horizon, "levels": series.levels, "observations": series.observed,
        "forecast": rows, "model_used": selected,
        "baseline": summary(baseline) if baseline in comparison.scores
        else {"model": baseline, "mae": None, "mase": None, "smape": None},
        "comparison": [{**summary(n), "windows": s.windows, "points": s.points}
                       for n, s in comparison.scores.items()],
        "coverage": [{"model": n, "level": x, "nominal": x / 100, "observed": round(s.coverage[x], 4),
                      "points": s.points} for n, s in comparison.scores.items() for x in series.levels],
        "backtest": {"windows": comparison.windows, "horizon": comparison.horizon,
                     "failed_models": comparison.failed},
        "selection_metric": metric, "interval_widening": widening,
        "chronos": {"status": status, "detail": detail}, "fallback_reason": reason,
    }
    rejected = check.violations(outputs, series.future_times, series.levels)
    if rejected:
        raise SolutionRejected("; ".join(rejected[:5]))

    assumptions = ["The pattern in the history is assumed to continue; no outside event is modelled.",
                   f"The series is {series.frequency} with a season of {series.season} periods."]
    if series.season != series.stated_season:
        assumptions.append(f"Fewer than two seasonal cycles of {series.stated_season} periods, so no season "
                           "was modelled.")
    if one_model is not None:
        assumptions.append(f"The series has {len(series.values)} periods, so AutoETS fitted one model "
                           f"({models.RESTRICTED[one_model]}) instead of searching several, so that the job finishes "
                           "inside its time limit.")
    if series.blank_ends:
        assumptions.append(f"{series.blank_ends} blank values before the first or after the last observation were "
                           "ignored; the forecast starts after the last observed period.")
    if series.filled:
        assumptions.append(f"Missing periods were filled by straight-line interpolation: {', '.join(series.filled)}.")
    if limited:
        assumptions.append(f"Intervals were widened {WIDENING_WHEN_LIMITED} times because the history is short "
                           "or incomplete.")
    if floor is not None:
        assumptions.append("The history was never negative, so the forecast is not allowed below zero.")
    unknowns = ["Accuracy on future periods is unknown; the backtest describes the past only.",
                "The model was chosen on the same backtest that is reported, so its error is likely optimistic."]
    if not comparison.windows:
        unknowns.append("The history was too short for a backtest: the seasonal naive baseline is untested here.")
    if reason:
        unknowns.append(reason)
    unknowns += [f"The model {n} failed in the backtest: {m}" for n, m in comparison.failed.items()]

    if selected == "chronos":
        method = ("chronos", f"{loaded.model_id}@{loaded.revision}")
    else:
        method = (selected, version)
    return report.build(
        context, status="succeeded", method=method,
        solver_status="selected_by_backtest" if comparison.windows else "baseline_without_backtest",
        sufficiency=parsed.sufficiency, outputs=outputs, assumptions=assumptions, unknowns=unknowns,
        constraints=[f"Horizon {series.horizon} periods; interval levels {series.levels}"],
        fallback_used=status in ("unavailable", "not_beaten", "not_eligible"),
        uncertainty=Uncertainty(seed=seed, intervals=[
            {"level": x, "lower": [r[f"lo_{x}"] for r in rows], "upper": [r[f"hi_{x}"] for r in rows]}
            for x in series.levels]))
