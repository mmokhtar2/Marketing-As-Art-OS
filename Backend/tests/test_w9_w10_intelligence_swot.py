"""W9 (IN1, IN3) and W10 (SW1-SW3): Intelligence and SWOT routes, in-process
with the model stubbed. Applies the assertions of evals/test_intelligence.py
and evals/test_swot.py."""
import pytest
from fastapi import HTTPException

from tests._route_harness import E, Fakes, M, USERS, main, run
from tests._swot_fixture import complete

QUADRANTS = ["strengths", "weaknesses", "opportunities", "threats"]
SWOT = {
    "competitors": [{"name": "Lululemon", "strengths": ["Retail"], "weaknesses": ["Price"], "threat_level": "HIGH"},
                    {"name": "Nike", "strengths": ["Scale"], "weaknesses": ["Focus"], "threat_level": "MEDIUM"}],
    "strengths": ["Gymshark has a strong creator community",
                  {"text": "Gymshark seamless range", "source": "Gymshark site https://gymshark.com/seamless"}],
    "weaknesses": [{"text": "Gymshark has few stores", "source": "inferred"}],
    "opportunities": [{"text": "Gymshark lifting education", "source": "inferred", "reasoning": "r"}],
    "threats": [{"text": "Lululemon retail pressure on Gymshark", "impact": 4, "likelihood": 3, "source": "inferred"},
                {"text": "Rising paid costs", "impact": 5, "likelihood": 4, "source": "inferred"}],
    "counter_strategies": [{"text": "Limited drops", "owner_role": "Head of Growth", "kpi": "sell-through", "timeframe": "90 days"},
                           {"text": "Own channels", "owner_role": "CRM lead", "kpi": "email revenue share", "timeframe": "6 months"}],
    "insights": [{"text": "Gymshark vs Lululemon", "source": "inferred"}],
    "recommended_positioning": "Gymshark owns lifting against Lululemon.", "market_gap": "Gymshark can lead.",
}


def _swot(fakes, reply):
    fakes.reply(reply)
    req = main.SWOTRequest(brand_name="Gymshark", industry="E-Commerce & Retail",
                           competitors=[{"name": "Lululemon", "url": ""}, {"name": "Alphalete Athletics", "url": ""}])
    return run(main.swot_analyze(req, current_user=USERS["gymshark"]))["data"]


def test_sw1_four_to_six_items_each_sourced_or_labelled_inferred(monkeypatch):
    data = _swot(Fakes(monkeypatch), complete(SWOT, "Gymshark"))
    for q in QUADRANTS:
        items = E.find_all(data, q)[0]
        assert 4 <= len(items) <= 6
        for i in items:
            assert isinstance(i, dict) and (i.get("source_url") or i.get("source") or i.get("inferred"))
    assert data["strengths"][0]["inferred"] is True, "a bare string becomes an explicitly inferred item"
    assert data["strengths"][1]["source_url"] == "https://gymshark.com/seamless"


def test_sw1_too_few_items_is_blocked(monkeypatch):
    with pytest.raises(HTTPException) as e:
        _swot(Fakes(monkeypatch), SWOT)
    assert e.value.status_code == 422 and "SW1" in e.value.detail["quality_gate"]["critical_failures"]


def test_sw2_risks_scored_in_code_with_counter_strategy(monkeypatch):
    data = _swot(Fakes(monkeypatch), complete(SWOT, "Gymshark"))
    risks = [r for v in E.find_all(data, "risks", "ranked_risks") if isinstance(v, list) for r in v]
    assert risks and [r["score"] for r in risks] == sorted((r["score"] for r in risks), reverse=True)
    for r in risks:
        assert float(r["impact"]) * float(r["likelihood"]) == pytest.approx(float(r["score"]))
        assert not [k for k in ("owner_role", "kpi", "timeframe") if not r["counter_strategy"].get(k)]
    top = risks[0]
    assert top["text"] == "Rising paid costs" and top["counter_strategy"]["owner_role"] == "CRM lead", \
        "a counter-strategy stays with its own threat after ranking"


def test_sw2_counter_strategy_without_an_owner_is_blocked(monkeypatch):
    bad = complete(SWOT, "Gymshark")
    bad["counter_strategies"][0].pop("owner_role")
    with pytest.raises(HTTPException) as e:
        _swot(Fakes(monkeypatch), bad)
    assert "SW2" in e.value.detail["quality_gate"]["critical_failures"]


def test_sw3_competitor_origin_labels(monkeypatch):
    data = _swot(Fakes(monkeypatch), complete(SWOT, "Gymshark"))
    comps = [c for v in E.find_all(data, "competitors") if isinstance(v, list) for c in v if isinstance(c, dict)]
    user = {"lululemon", "alphalete athletics"}
    assert comps
    for c in comps:
        if c["name"].lower() not in user:
            assert c.get("origin") == "added by system" and c.get("reason")
        else:
            assert c.get("origin") == "user-supplied"


def test_in1_in3_trends_sorted_and_benchmarks_carry_date_and_url(monkeypatch):
    fakes = Fakes(monkeypatch).reply({
        "trends": [{"name": "a", "score": 10}, {"name": "b", "score": 90}], "sentiment": {"overall_score": 0.2},
        "insights": ["Gymshark insight"], "competitor_gaps": [], "market_opportunities": [],
        "benchmarks": [{"metric": "made up", "value": 99}]})
    data = run(main.analyze_intelligence(
        main.IntelligenceAnalyzeRequest(brand_name="Gymshark", industry="E-Commerce & Retail"),
        current_user=USERS["gymshark"]))
    trends = [t for v in E.find_all(data, "trends") if isinstance(v, list) for t in v]
    assert M.sorted_desc([float(t["score"]) for t in trends])
    bms = [b for v in E.find_all(data, "benchmarks") if isinstance(v, list) for b in v]
    assert bms and not any(b["metric"] == "made up" for b in bms), "a model-typed benchmark is replaced"
    for b in bms:
        assert not [k for k in ("metric", "value", "fetch_date", "url") if not b.get(k)]
        assert isinstance(b["verified"], bool), "every benchmark states whether its figure was checked against its source"
