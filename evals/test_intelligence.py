"""IN1-IN3: Intelligence."""
import pytest

from evals.helpers import engines as E, math_checks as M


@pytest.mark.check("IN1")
def test_in1_trends_sorted(brand, run_no, run_dir):
    data = E.ok(brand, "intelligence", run_no, run_dir)
    trends = [t for v in E.find_all(data, "trends") if isinstance(v, list) for t in v if isinstance(t, dict)]
    assert trends, "no trends"
    scores = [float(t.get("score", t.get("trend_score", -1))) for t in trends]
    assert M.sorted_desc(scores), f"trends not sorted by score: {scores}"


@pytest.mark.check("IN2")
def test_in2_predictions_from_ledger(brand, run_no, run_dir):
    # the plan must exist before predictions are read from its ledger
    strat = E.ok(brand, "strategy", run_no, run_dir)
    pred = E.ok(brand, "predict", run_no, run_dir)
    ledger = E.find_all(pred, "ledger_id", "ledger")
    assert ledger, "predictions carry no Plan Ledger reference"
    for k in ("reach", "engagement", "leads", "revenue"):
        a, b = E.find_all(pred, k), E.find_all(strat, k)
        assert a and b, f"{k} missing from predictions or strategy"
        assert M.close(a[0], b[0]), f"{k}: predict {a[0]} != strategy {b[0]}"


@pytest.mark.check("IN3")
def test_in3_benchmarks_sourced(brand, run_no, run_dir):
    data = E.ok(brand, "intelligence", run_no, run_dir)
    bms = [b for v in E.find_all(data, "benchmarks") if isinstance(v, list) for b in v]
    assert bms, "no benchmarks"
    for b in bms:
        missing = [k for k in ("metric", "value", "fetch_date", "url") if not (isinstance(b, dict) and b.get(k))]
        assert not missing, f"benchmark missing {missing}: {str(b)[:120]}"
