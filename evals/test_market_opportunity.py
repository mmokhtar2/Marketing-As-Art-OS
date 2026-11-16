"""MO1-MO5: Market Opportunity."""
import json
import re

import pytest

from evals.helpers import engines as E, math_checks as M


def _mo(brand, run_no, run_dir):
    return E.ok(brand, "market_opportunity", run_no, run_dir)


@pytest.mark.check("MO1")
def test_mo1_simulator_20_consecutive(run_no, brand):
    fails = []
    for i in range(20):
        r = brand.post("/api/market-opportunity/simulate",
                       json={"brand_id": brand.brand_id, "investment_aed": 50000 + i, "timeframe_months": 12})
        if r.status_code != 200 or not r.content:
            fails.append(f"run {i + 1}: HTTP {r.status_code} {r.text[:80]}")
    assert not fails, fails[:5]
    r = brand.post("/api/market-opportunity/simulate", headers={"X-Eval-Disable-Primary": "1"},
                   json={"brand_id": brand.brand_id, "investment_aed": 50000, "timeframe_months": 12})
    used = E.find_all(r.json() if r.status_code == 200 else {}, "provider_chain", "provider")
    assert r.status_code == 200 and used, f"primary-disabled run: HTTP {r.status_code}, provider trace {used}"


@pytest.mark.check("MO2")
def test_mo2_roi_on_margin(brand, run_no, run_dir):
    sim = E.ok(brand, "simulate", run_no, run_dir)
    need = ["revenue", "cogs_rate", "investment", "roi", "roi_method"]
    missing = [k for k in need if not E.find_all(sim, k)]
    assert not missing, f"simulator output missing {missing}"
    v = {k: E.find_all(sim, k)[0] for k in need}
    assert M.close(M.margin_roi(v["revenue"], v["cogs_rate"], v["investment"]), v["roi"]), "ROI is not margin-based"
    assert E.find_all(_mo(brand, run_no, run_dir), "ledger_id", "ledger"), "board impacts carry no ledger reference"


@pytest.mark.check("MO3")
def test_mo3_pain_points_and_sources(brand, run_no, run_dir):
    data = _mo(brand, run_no, run_dir)
    pains = [p for v in E.find_all(data, "pain_points") if isinstance(v, list) for p in v]
    assert len(pains) >= 4, f"{len(pains)} pain points"
    for p in pains:
        assert isinstance(p, dict) and (p.get("source_url") or p.get("source")), f"unsourced pain point: {str(p)[:100]}"
    listed, read = E.find_all(data, "data_sources"), E.find_all(data, "sources_read")
    assert listed and read and sorted(map(str, listed[0])) == sorted(map(str, read[0])), \
        "data sources listed differ from sources actually read"


@pytest.mark.check("MO4")
def test_mo4_urgency_confidence_consistency(brand, run_no, run_dir):
    data = _mo(brand, run_no, run_dir)
    assert E.find_all(data, "urgency_rule"), "no visible urgency rule"
    for c in E.find_all(data, "confidence"):
        assert isinstance(c, dict) and c.get("method"), f"confidence value without a computation method: {c}"
    board = {str(o.get("title")) for v in E.find_all(data, "board", "opportunities") if isinstance(v, list)
             for o in v if isinstance(o, dict)}
    cards = {str(o.get("title")) for v in E.find_all(data, "action_cards", "cards") if isinstance(v, list)
             for o in v if isinstance(o, dict)}
    assert board and board == cards, f"board and cards differ: {sorted(board ^ cards)[:4]}"


@pytest.mark.check("MO5")
def test_mo5_no_garbled_labels(brand, run_no, run_dir):
    blob = json.dumps(_mo(brand, run_no, run_dir))
    bad = re.findall(r"\b(\w+)\s*·\s*\1\b|\b\d+ Months: \d+m\b", blob)
    assert not bad, f"garbled or duplicated labels: {bad[:4]}"
