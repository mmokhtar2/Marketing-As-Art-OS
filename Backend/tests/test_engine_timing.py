from app.services import engine_timing


def test_no_estimate_until_enough_runs():
    engine_timing._runs.clear()
    for s in (10, 20, 30, 40):
        engine_timing.record("strategy", s)
    assert engine_timing.estimate("strategy") == {"feature": "strategy", "samples": 4, "p50": None, "p95": None}


def test_percentiles_come_from_the_measured_runs():
    engine_timing._runs.clear()
    for s in range(1, 21):
        engine_timing.record("strategy", s)
    out = engine_timing.estimate("strategy")
    assert (out["p50"], out["p95"]) == (10, 19)
