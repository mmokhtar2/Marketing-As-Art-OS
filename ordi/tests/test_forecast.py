"""forecast: known answers, data sufficiency, the rolling-origin backtest, coverage, model choice and fallback."""
import copy
import sys
import types

import numpy as np
import pytest

from ordi.capabilities.forecast import backtest, check, chronos
from ordi.core import explain_guard
from ordi.core.errors import InputError, SolutionRejected
from ordi.core.schema import ResultContract
from ordi.tests.series import SEASON, StubChronos, dated, forecast, monthly, seasonal


@pytest.fixture(autouse=True)
def no_real_model(monkeypatch):
    """By default the model is simply not there, as on a worker built without it."""
    def absent():
        raise chronos.ModelUnavailable("not installed in tests")

    monkeypatch.setattr(chronos, "load", absent)


def use(monkeypatch, stub):
    monkeypatch.setattr(chronos, "load", lambda: stub)
    return stub


def points(result):
    return [row["point"] for row in result["outputs"]["forecast"]]


# ── known answers ──
def test_a_perfectly_seasonal_series_is_continued_exactly():
    result = forecast(dated(seasonal(70)), horizon=14)
    out = result["outputs"]
    assert result["status"] == "succeeded" and out["season_length"] == 7
    assert points(result) == pytest.approx(SEASON * 2, abs=1e-3)
    assert [r["time"] for r in out["forecast"]][:2] == ["2026-03-16", "2026-03-17"]
    assert all(r["lo_95"] == pytest.approx(r["hi_95"], abs=1e-2) for r in out["forecast"])
    assert result["provenance"] == "model_generated" and result["data_sufficiency"]["level"] == "sufficient"


def test_a_constant_series_forecasts_the_constant_without_dividing_by_zero():
    result = forecast(dated([5.0] * 60), horizon=5)
    assert points(result) == pytest.approx([5.0] * 5)
    assert all(row["mase"] is None for row in result["outputs"]["comparison"])
    assert result["outputs"]["selection_metric"] == "mae"


def test_a_noisy_seasonal_series_reports_intervals_that_nest_and_a_baseline_comparison():
    result = forecast(dated(seasonal(120, noise=2.0, trend=0.1)), horizon=10)
    out = result["outputs"]
    models = {row["model"] for row in out["comparison"]}
    assert {"seasonal_naive", "auto_ets"} <= models and out["model_used"] in models
    assert out["baseline"]["model"] in ("seasonal_naive", "auto_ets")
    for row in out["forecast"]:
        assert row["lo_95"] <= row["lo_80"] <= row["point"] <= row["hi_80"] <= row["hi_95"]
    assert {i["level"] for i in result["uncertainty"]["intervals"]} == {80, 95}
    best = min(r["mase"] for r in out["comparison"] if r["model"] in ("seasonal_naive", "auto_ets"))
    assert out["baseline"]["mase"] == best


def test_monthly_data_uses_a_yearly_season():
    result = forecast(monthly([100 + 20 * (i % 12) for i in range(48)]), frequency="monthly", horizon=3)
    assert result["outputs"]["season_length"] == 12
    assert [r["time"] for r in result["outputs"]["forecast"]] == ["2026-01-01", "2026-02-01", "2026-03-01"]
    assert points(result) == pytest.approx([100, 120, 140], abs=1e-2)


def test_quantities_that_were_never_negative_are_not_forecast_below_zero():
    result = forecast(dated([0, 0, 3, 0, 9, 0, 0, 0, 4, 0, 8, 0] * 5), horizon=7)
    assert min(r["lo_95"] for r in result["outputs"]["forecast"]) >= 0
    assert any("below zero" in a for a in result["assumptions"])


# ── data sufficiency (plan section 5) ──
@pytest.mark.parametrize("count", [0, 1, 11])
def test_fewer_than_12_points_is_insufficient_and_never_a_forecast(count):
    result = forecast(dated(seasonal(count)), horizon=3)
    assert (result["status"], result["outputs"]) == ("insufficient_data", {})
    assert any("12" in u for u in result["unknowns"])


@pytest.mark.parametrize("count", [12, 23])
def test_12_to_23_points_use_the_baseline_only_with_widened_intervals(count, monkeypatch):
    stub = use(monkeypatch, StubChronos(seasonal(count)))
    result = forecast(dated(seasonal(count, noise=2.0)), horizon=3)
    out = result["outputs"]
    assert result["status"] == "succeeded" and result["data_sufficiency"]["level"] == "limited"
    assert result["fallback_used"] is True and out["chronos"]["status"] == "not_eligible" and stub.calls == []
    assert out["interval_widening"] == 1.5
    assert any("widened" in a for a in result["assumptions"])


def test_less_than_two_seasonal_cycles_is_limited_and_not_seasonal(monkeypatch):
    use(monkeypatch, StubChronos([1.0] * 30))
    result = forecast(monthly([float(i % 5) for i in range(30)]), frequency="monthly", season_length=24, horizon=4)
    assert result["data_sufficiency"]["level"] == "limited"
    assert result["outputs"]["season_length"] == 1 and result["outputs"]["chronos"]["status"] == "not_eligible"
    assert any("seasonal cycles" in c["name"] and not c["passed"] for c in result["data_sufficiency"]["checks"])


def test_a_series_with_many_gaps_is_insufficient_and_lists_what_is_missing():
    rows = [r for i, r in enumerate(dated(seasonal(80))) if i % 4 != 2]
    result = forecast(rows, horizon=7)
    assert (result["status"], result["outputs"]) == ("insufficient_data", {})
    assert any("2026-01-07" in u for u in result["unknowns"])


@pytest.mark.parametrize("missing", [{30, 31, 32}, {10, 11, 12, 13, 14}])
def test_one_long_gap_is_insufficient(missing):
    rows = [r for i, r in enumerate(dated(seasonal(90))) if i not in missing]
    assert forecast(rows, horizon=7)["status"] == "insufficient_data"


def test_a_few_short_gaps_are_filled_and_declared(monkeypatch):
    stub = use(monkeypatch, StubChronos(seasonal(90)))
    rows = dated(seasonal(90))
    rows[20]["value"] = None
    del rows[50]
    result = forecast(rows, horizon=7)
    assert result["status"] == "succeeded" and result["data_sufficiency"]["level"] == "limited"
    assert any("filled" in a and "2026-01-25" in a for a in result["assumptions"])
    assert stub.calls == [] and result["outputs"]["chronos"]["status"] == "not_eligible"


@pytest.mark.parametrize("params", [{"frequency": None}, {"frequency": "daily", "horizon": 3, "value_field": "sales"}])
def test_missing_inputs_say_what_to_provide(params):
    result = forecast(dated(seasonal(40)), **params)
    assert result["status"] == "insufficient_data" and result["unknowns"]


@pytest.mark.parametrize("mutate,params,message", [
    (lambda r: r.append(dict(r[0])), {}, "duplicate"),
    (lambda r: r[3].update(date="yesterday"), {}, "date"),
    (lambda r: r[3].update(value="many"), {}, "number"),
    (lambda r: None, {"frequency": "fortnightly"}, "frequency"),
    (lambda r: None, {"horizon": 0}, "horizon"),
    (lambda r: None, {"horizon": 100}, "horizon"),
    (lambda r: None, {"levels": [100]}, "levels"),
    (lambda r: None, {"season_length": -2}, "season_length"),
    (lambda r: r[3].update(date="2026-01-08T13:00:00"), {}, "date"),
])
def test_malformed_input_is_an_error(mutate, params, message):
    rows = dated(seasonal(60))
    mutate(rows)
    with pytest.raises(InputError, match=message):
        forecast(rows, **params)


def test_weekly_dates_must_fall_on_the_same_weekday():
    rows = dated(seasonal(40), step=7)
    rows[5]["date"] = "2026-02-10"
    with pytest.raises(InputError, match="weekday"):
        forecast(rows, frequency="weekly")


# ── rolling-origin backtest and coverage ──
def test_each_backtest_window_trains_only_on_the_past():
    seen = []

    def spy(train, horizon, levels):
        seen.append(list(train))
        return {"point": np.full(horizon, train[-1]), "lo": {80: np.full(horizon, -1e9)},
                "hi": {80: np.full(horizon, 1e9)}}

    y = np.arange(60, dtype=float)
    report = backtest.run(y, {"spy": spy}, season=7, horizon=7, levels=[80])
    assert report.windows == 5 and report.horizon == 7
    assert [len(t) for t in seen] == [25, 32, 39, 46, 53]
    assert all(t == list(range(len(t))) for t in seen)


def test_the_metrics_match_a_hand_calculation():
    y = np.array([1.0, 3.0] * 20)                      # seasonal naive with season 1 errs by 2 every step

    def last_value(train, horizon, levels):
        point = np.full(horizon, train[-1])
        return {"point": point, "lo": {80: point - 1}, "hi": {80: point + 1}}

    score = backtest.run(y, {"naive": last_value}, season=1, horizon=2, levels=[80]).scores["naive"]
    assert score.mae == pytest.approx(1.0)             # errors 2, 0, 2, 0 ...
    assert score.mase == pytest.approx(0.5)
    assert score.smape == pytest.approx(50.0)          # half the points: 200*2/4 = 100, half 0
    assert score.coverage[80] == pytest.approx(0.5)    # only the exact points fall inside +-1


@pytest.mark.parametrize("width,expected", [(1e9, 1.0), (-1.0, 0.0), (2.0, 1.0)])
def test_observed_coverage_is_the_share_of_outcomes_inside_the_interval(width, expected):
    y = np.array([10.0, 12.0] * 30)

    def band(train, horizon, levels):
        centre = np.full(horizon, 11.0)
        return {"point": centre, "lo": {80: centre - width}, "hi": {80: centre + width}}

    score = backtest.run(y, {"band": band}, season=1, horizon=3, levels=[80]).scores["band"]
    assert score.coverage[80] == expected and score.points == 15


def test_the_coverage_report_states_nominal_and_observed_for_every_model_and_level():
    out = forecast(dated(seasonal(120, noise=2.0)), horizon=7)["outputs"]
    keys = {(r["model"], r["level"]) for r in out["coverage"]}
    assert keys == {(m["model"], level) for m in out["comparison"] for level in (80, 95)}
    for row in out["coverage"]:
        assert row["nominal"] == row["level"] / 100 and 0 <= row["observed"] <= 1 and row["points"] == 35


def test_a_failing_candidate_is_reported_and_the_others_still_compete():
    def broken(train, horizon, levels):
        raise RuntimeError("model blew up")

    def fine(train, horizon, levels):
        point = np.full(horizon, 1.0)
        return {"point": point, "lo": {80: point}, "hi": {80: point}}

    report = backtest.run(np.ones(60), {"broken": broken, "fine": fine}, season=1, horizon=3, levels=[80])
    assert list(report.scores) == ["fine"] and "blew up" in report.failed["broken"]


# ── Chronos against the baseline ──
def test_chronos_is_used_only_when_it_beats_the_baseline(monkeypatch):
    truth = seasonal(120, noise=3.0, seed=4)
    stub = use(monkeypatch, StubChronos(truth, "oracle"))
    result = forecast(dated(truth), horizon=7)
    out = result["outputs"]
    assert out["model_used"] == "chronos" and out["chronos"]["status"] == "used"
    assert result["fallback_used"] is False and out["fallback_reason"] is None
    chronos_row = next(r for r in out["comparison"] if r["model"] == "chronos")
    assert chronos_row["mase"] < out["baseline"]["mase"]
    assert result["method"]["name"] == "chronos" and "stub/chronos" in result["method"]["version"]
    assert len(stub.calls) == out["backtest"]["windows"] + 1


def test_when_chronos_loses_the_baseline_is_returned_and_the_result_says_so(monkeypatch):
    use(monkeypatch, StubChronos([0.0] * 120, "bad"))
    result = forecast(dated(seasonal(120, noise=1.0)), horizon=7)
    out = result["outputs"]
    assert out["model_used"] == out["baseline"]["model"] and out["chronos"]["status"] == "not_beaten"
    assert result["fallback_used"] is True and "did not beat" in out["fallback_reason"]
    assert "did not beat" in result["explanation"]
    assert max(points(result)) < 100


def test_an_unavailable_model_falls_back_with_the_reason():
    result = forecast(dated(seasonal(120, noise=1.0)), horizon=7)
    out = result["outputs"]
    assert result["fallback_used"] is True and out["chronos"]["status"] == "unavailable"
    assert "not installed in tests" in out["fallback_reason"]
    assert all(r["model"] != "chronos" for r in out["comparison"])


def test_a_model_that_crashes_while_predicting_falls_back(monkeypatch):
    class Crashing(StubChronos):
        def predict(self, *a):
            raise MemoryError("out of memory")

    use(monkeypatch, Crashing([0.0]))
    out = forecast(dated(seasonal(120, noise=1.0)), horizon=7)["outputs"]
    assert out["chronos"]["status"] == "unavailable" and "MemoryError" in out["fallback_reason"]


def test_the_request_can_turn_the_model_off(monkeypatch):
    stub = use(monkeypatch, StubChronos(seasonal(120)))
    result = forecast(dated(seasonal(120)), horizon=7, use_model=False)
    assert result["outputs"]["chronos"]["status"] == "disabled" and stub.calls == []
    assert result["fallback_used"] is False


def test_a_model_that_returns_nonsense_fails_the_job(monkeypatch):
    class Inverted(StubChronos):
        def predict(self, history, horizon, quantiles):
            return super().predict(history, horizon, quantiles)[:, ::-1]      # upper below lower

    truth = seasonal(120, noise=3.0, seed=4)
    use(monkeypatch, Inverted(truth))
    with pytest.raises(SolutionRejected, match="interval"):
        forecast(dated(truth), horizon=7)


# ── the adapter itself, against a fake `chronos` package ──
def test_the_adapter_loads_a_pinned_model_from_local_files_and_reads_its_quantiles(monkeypatch):
    seen = {}

    class Pipeline:
        @classmethod
        def from_pretrained(cls, model_id, **kwargs):
            seen["load"] = (model_id, kwargs)
            return cls()

        def predict_quantiles(self, inputs, prediction_length, quantile_levels):
            seen["call"] = (len(inputs), len(inputs[0]), prediction_length, quantile_levels)
            block = np.tile(np.array(quantile_levels), (1, prediction_length, 1))
            return [block], [block[..., 0]]

    fake_torch = types.SimpleNamespace(set_num_threads=lambda n: None, manual_seed=lambda s: None,
                                       tensor=lambda a, dtype=None: np.asarray(a), float32="float32")
    monkeypatch.setitem(sys.modules, "torch", fake_torch)
    monkeypatch.setitem(sys.modules, "chronos", types.SimpleNamespace(Chronos2Pipeline=Pipeline))
    monkeypatch.delenv("ORDI_CHRONOS_ALLOW_DOWNLOAD", raising=False)
    model = chronos.ChronosModel()
    out = model.predict(np.arange(30.0), 4, [0.1, 0.5, 0.9])
    assert out.shape == (4, 3) and list(out[0]) == [0.1, 0.5, 0.9]
    assert seen["load"] == (chronos.DEFAULT_MODEL, {"revision": chronos.DEFAULT_REVISION, "device_map": "cpu",
                                                    "local_files_only": True})
    assert seen["call"] == (1, 30, 4, [0.1, 0.5, 0.9])


def test_without_the_packages_the_adapter_says_unavailable(monkeypatch):
    monkeypatch.undo()
    monkeypatch.setitem(sys.modules, "chronos", None)
    chronos.load.cache_clear()
    with pytest.raises(chronos.ModelUnavailable, match="not installed"):
        chronos.load()


# ── contract, determinism, checker, explanation ──
def test_same_series_gives_the_same_result():
    rows = dated(seasonal(90, noise=2.0))
    assert forecast(rows, horizon=7) == forecast(copy.deepcopy(rows), horizon=7)


def test_row_order_does_not_matter_to_the_forecast():
    rows = dated(seasonal(90, noise=2.0))
    assert points(forecast(list(reversed(rows)), horizon=7)) == points(forecast(rows, horizon=7))


def test_the_result_is_complete_and_explained_from_its_own_facts():
    result = forecast(dated(seasonal(120, noise=1.5)), horizon=7)
    ResultContract.model_validate(result)
    assert result["assumptions"] and result["unknowns"] and result["constraints"]
    assert explain_guard.problems(result["explanation"], result) == []
    assert "model estimates" in result["explanation"] and "optimal" not in result["explanation"]
    wrong = result["explanation"] + "\nSales will certainly rise by 31337 units."
    assert explain_guard.problems(wrong, result)


@pytest.mark.parametrize("mutate,expected", [
    (lambda o: None, None),
    (lambda o: o["forecast"].pop(), "horizon"),
    (lambda o: o["forecast"][0].update(lo_80=1e9), "interval"),
    (lambda o: o["forecast"][0].update(lo_95=o["forecast"][0]["lo_80"] + 1), "interval"),
    (lambda o: o["forecast"][0].update(time="2020-01-01"), "time"),
    (lambda o: o.update(model_used="crystal_ball"), "model"),
])
def test_the_checker_rejects_an_inconsistent_forecast(mutate, expected):
    out = forecast(dated(seasonal(90, noise=2.0)), horizon=5)["outputs"]
    times = [r["time"] for r in out["forecast"]]
    mutate(out)
    found = check.violations(out, times, [80, 95])
    assert found == [] if expected is None else any(expected in v for v in found), found
