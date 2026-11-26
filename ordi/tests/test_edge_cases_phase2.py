"""Inputs at the edges of forecast and simulate."""
import datetime as dt

import pytest

from ordi.core import explain_guard
from ordi.core.errors import InputError
from ordi.tests.series import dated, forecast, seasonal, simulate

NORMAL = {"distribution": "normal", "mean": 100, "std": 10}


def test_blank_values_at_the_ends_are_not_counted_as_data_or_gaps():
    rows = dated(seasonal(40))
    for i in (0, 38, 39):
        rows[i]["value"] = None
    result = forecast(rows, horizon=2)
    assert result["status"] == "succeeded" and result["outputs"]["observations"] == 37
    assert result["outputs"]["forecast"][0]["time"] == rows[38]["date"]
    assert any("blank" in a for a in result["assumptions"])


def test_a_weekly_season_of_52_still_forecasts():
    rows = dated([float(100 + (i % 52)) for i in range(130)], step=7)
    result = forecast(rows, frequency="weekly", horizon=4)
    assert result["status"] == "succeeded" and result["outputs"]["season_length"] == 52
    assert "seasonal_naive" in {r["model"] for r in result["outputs"]["comparison"]}


@pytest.mark.parametrize("frequency,times", [
    ("step", [{"step": i} for i in range(30)]),
    ("hourly", [{"date": (dt.datetime(2026, 1, 1) + dt.timedelta(hours=i)).isoformat(timespec="minutes")}
                for i in range(96)]),
    ("quarterly", [{"date": f"{2018 + i // 4}-{3 * (i % 4) + 1:02d}-01"} for i in range(32)]),
])
def test_every_frequency_continues_the_calendar(frequency, times):
    rows = [dict(t, value=float(i % 4 + 10)) for i, t in enumerate(times)]
    result = forecast(rows, frequency=frequency, horizon=2)
    assert result["status"] == "succeeded", result["unknowns"]
    first = result["outputs"]["forecast"][0]["time"]
    expected = {"step": "30", "hourly": "2026-01-05T00:00", "quarterly": "2026-01-01"}[frequency]
    assert first == expected


@pytest.mark.parametrize("spec,message", [
    ({"distribution": "bootstrap"}, "column"),
    ({"distribution": "normal", "mean": 1}, "std"),
    ("normal", "distribution"),
])
def test_incomplete_distributions_are_errors(spec, message):
    with pytest.raises(InputError, match=message):
        simulate({"variables": {"x": spec}, "metric": {"name": "m", "expression": "x"}})


@pytest.mark.parametrize("extra", [{"correlations": ["x"]}, {"thresholds": ["x"]}, {"scenarios": ["x"]},
                                   {"scenarios": {"name": "s"}}, {"n_samples": True}, {"tail_level": 2}])
def test_malformed_options_are_input_errors_not_crashes(extra):
    with pytest.raises(InputError):
        simulate({"variables": {"x": NORMAL, "y": NORMAL}, "metric": {"name": "m", "expression": "x"}, **extra})


def test_a_metric_name_cannot_smuggle_a_claim_into_the_explanation():
    result = simulate({"variables": {"x": NORMAL}, "metric": {"name": "p”\nProfit is certain: 999.",
                                                              "expression": "x"}})
    assert explain_guard.problems(result["explanation"], result) == []
    assert not any(line.startswith("Profit") for line in result["explanation"].split("\n"))


def test_the_seed_changes_nothing_in_a_forecast_but_is_recorded():
    rows = dated(seasonal(60, noise=1.0))
    a, b = forecast(rows, horizon=3, seed=1), forecast(rows, horizon=3, seed=2)
    assert a["outputs"] == b["outputs"] and (a["uncertainty"]["seed"], b["uncertainty"]["seed"]) == (1, 2)
