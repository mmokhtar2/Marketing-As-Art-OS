"""A null KPI object must never reach the model; with nothing measured the run is blocked."""
import asyncio

import pytest
from fastapi import HTTPException

import main

EMPTY = {"traffic": {"value": None, "delta": None, "trend": []}, "last_updated": "2026-12-16T00:00:00Z"}


def test_null_metrics_are_dropped():
    assert main._measured_kpis(EMPTY) == {}
    assert main._measured_kpis({**EMPTY, "revenue": {"value": 0, "delta": None}}) == {"revenue": {"value": 0}}


@pytest.mark.parametrize("kpis", [None, {}, EMPTY])
def test_insight_is_blocked_before_any_model_call(kpis):
    with pytest.raises(HTTPException) as err:
        asyncio.run(main.generate_insight(main.InsightRequest(kpis=kpis, prompt="x"), {"id": "u"}))
    assert err.value.status_code == 422 and err.value.detail["code"] == "no_kpis"
