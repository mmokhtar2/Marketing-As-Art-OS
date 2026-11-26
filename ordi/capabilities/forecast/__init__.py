"""forecast: statistical baselines (statsforecast) with a Chronos-2 challenger chosen only by backtest."""
from __future__ import annotations

VERSION = "1.0.0"


def run(context):
    from ordi.capabilities.forecast import solve      # model libraries load only in a job that needs them

    return solve.run(context)
