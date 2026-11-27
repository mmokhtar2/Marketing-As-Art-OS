"""The statistical models. Seasonal naive is the mandatory comparator; AutoETS may replace it as baseline.

Every model is a function (history, horizon, levels) -> {"point": array, "lo": {level: array}, "hi": {...}}.
"""
from __future__ import annotations

from typing import Callable, Optional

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


# AutoETS tries several models and fits each over the whole history, six times in a job (five backtest windows and
# the forecast). 20,000 hourly periods took far longer than the worker's 120 s limit. A longer series than this gets
# one named model instead of the search; the history is still used whole (docs/ordi/phase5c_engine.md).
LONG_SERIES = 4_000
SEASONAL_LIMIT = 24          # AutoETS models no season longer than this
RESTRICTED = {"ANA": "additive error, no trend, additive season", "ANN": "additive error, no trend, no season"}


def restricted(length: int, season: int) -> Optional[str]:
    """The one exponential smoothing model a long series gets, or None to let AutoETS search."""
    if length <= LONG_SERIES:
        return None
    return "ANA" if 1 < season <= SEASONAL_LIMIT else "ANN"


def statistical(season: int, ets: str = "ZZZ") -> dict[str, Callable]:
    """In preference order: on a tie the earlier, simpler model wins."""
    return {"seasonal_naive": _wrap(lambda: SeasonalNaive(season_length=season)),
            "auto_ets": _wrap(lambda: AutoETS(season_length=season, model=ets))}
