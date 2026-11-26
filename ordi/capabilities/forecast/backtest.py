"""Rolling-origin backtest: each window forecasts the periods after a cut, from the history before it only.

Windows do not overlap and the last one ends at the last observation. Metrics are averaged over all points:
MAE; MASE (MAE divided by the in-sample error of a seasonal naive forecast on that window's history); sMAPE in
percent; and, per interval level, the share of outcomes inside the interval (observed coverage).
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable, Optional

import numpy as np

MAX_WINDOWS = 5
MIN_TRAIN = 12


@dataclass
class Score:
    mae: float
    mase: Optional[float]            # None when a window's history never changes, so the scale is zero
    smape: float
    coverage: dict[int, float]
    points: int
    windows: int


@dataclass
class Report:
    windows: int
    horizon: int
    scores: dict[str, Score] = field(default_factory=dict)
    failed: dict[str, str] = field(default_factory=dict)


def plan(length: int, season: int, horizon: int) -> tuple[int, int]:
    """(number of windows, periods per window) that the history can support."""
    smallest = max(MIN_TRAIN, 2 * season)
    room = length - smallest
    if room < 2 * horizon:
        horizon = max(1, min(horizon, room // 2))
    return max(0, min(MAX_WINDOWS, room // horizon)), horizon


def run(values: np.ndarray, candidates: dict[str, Callable], *, season: int, horizon: int,
        levels: list[int]) -> Report:
    y = np.asarray(values, dtype=float)
    windows, horizon = plan(len(y), season, horizon)
    report = Report(windows, horizon)
    starts = [len(y) - horizon * (windows - i) for i in range(windows)]
    for name, model in candidates.items():
        if not windows:
            break
        errors, scaled, symmetric = [], [], []
        inside: dict[int, list] = {x: [] for x in levels}
        try:
            for start in starts:
                train, actual = y[:start].copy(), y[start:start + horizon]
                out = model(train, horizon, levels)
                error = np.abs(actual - out["point"])
                errors.extend(error)
                lag = season if len(train) > season else 1
                scale = float(np.mean(np.abs(train[lag:] - train[:-lag])))
                scaled.extend(error / scale if scale > 1e-12 else np.full(horizon, np.nan))
                total = np.abs(actual) + np.abs(out["point"])
                symmetric.extend(np.where(total > 0, 200 * error / np.where(total > 0, total, 1), 0))
                for x in levels:
                    inside[x].extend((actual >= out["lo"][x] - 1e-9) & (actual <= out["hi"][x] + 1e-9))
        except Exception as error:  # noqa: BLE001 - one model failing must not stop the comparison
            report.failed[name] = f"{type(error).__name__}: {error}"[:200]
            continue
        mase = float(np.mean(scaled))
        report.scores[name] = Score(
            mae=float(np.mean(errors)), mase=mase if np.isfinite(mase) else None,
            smape=float(np.mean(symmetric)), coverage={x: float(np.mean(inside[x])) for x in levels},
            points=len(errors), windows=windows)
    return report
