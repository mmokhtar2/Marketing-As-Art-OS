"""The statistical models. Seasonal naive is the mandatory comparator; AutoETS may replace it as baseline.

Every model is a function (history, horizon, levels) -> {"point": array, "lo": {level: array}, "hi": {...}}.
"""
from __future__ import annotations

from typing import Callable

import numpy as np
from statsforecast.models import AutoETS, SeasonalNaive


def _wrap(factory: Callable[[], object]) -> Callable:
    def predict(history: np.ndarray, horizon: int, levels: list[int]) -> dict:
        out = factory().forecast(y=np.asarray(history, dtype=float), h=horizon, level=list(levels))
        result = {"point": np.asarray(out["mean"], dtype=float),
                  "lo": {x: np.asarray(out[f"lo-{x}"], dtype=float) for x in levels},
                  "hi": {x: np.asarray(out[f"hi-{x}"], dtype=float) for x in levels}}
        arrays = [result["point"], *result["lo"].values(), *result["hi"].values()]
        if not all(np.isfinite(a).all() for a in arrays):
            raise ValueError("the model returned values that are not finite")
        return result

    return predict


def statistical(season: int) -> dict[str, Callable]:
    """In preference order: on a tie the earlier, simpler model wins."""
    return {"seasonal_naive": _wrap(lambda: SeasonalNaive(season_length=season)),
            "auto_ets": _wrap(lambda: AutoETS(season_length=season))}
