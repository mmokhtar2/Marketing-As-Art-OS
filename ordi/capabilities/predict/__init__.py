"""predict: tabular propensity and regression with XGBoost, validated on later rows."""
from __future__ import annotations

VERSION = "1.0.0"


def run(context):
    from ordi.capabilities.predict import solve       # model libraries load only in a job that needs them

    return solve.run(context)
