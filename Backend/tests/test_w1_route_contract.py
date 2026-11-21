"""W1 route-level contract: the Strategy, Intelligence, SWOT and Audience
routes, run in-process with the model stubbed, satisfy the same assertions
`evals/test_global.py` and `evals/test_strategy.py` make (G1, G2, G4, G5, G6,
G8, G9, G10, ST1, ST2, ST3, ST8, IN2)."""
import json

import pytest
from fastapi import HTTPException

from tests._route_harness import E, Fakes, M, T, USERS, main, run

STRATEGY_REPLY = {
    "strategy_title": "Gymshark 90-day growth plan",
    "executive_summary": "Grow conversion for Gymshark. Join 10,000+ athletes. Built on the seamless range.",
    "channels": [{"channel": "instagram", "budget_percent": 90}], "kpi_targets": {"reach": "999"},
    "sentiment": {"overall_score": 0.8}, "quick_wins": ["Launch a creator week"], "risk_mitigation": ["x"],
}


def _strategy(fakes, who="gymshark", reply=STRATEGY_REPLY, **over):
    fakes.reply(reply)
    body = dict(brand_name="Gymshark", industry="E-Commerce & Retail", budget="50000 USD",
                goals="Increase conversion and revenue", timeframe="90 days", target_market="UK, US, UAE, Global")
    body.update(over)
    return run(main.generate_strategy(main.StrategyRequest(**body), current_user=USERS[who]))


def test_strategy_ledger_sums_roas_and_fx(monkeypatch):
    data = _strategy(Fakes(monkeypatch))
    led = [v for v in E.find_all(data, "ledger", "plan_ledger") if isinstance(v, dict)][0]
    assert M.sums_to([w["spend"] for w in led["weekly_allocation"]], led["total_budget"])      # ST1
    assert M.sums_to([b["amount"] for b in led["budget_lines"]], led["total_budget"])          # ST1
    assert "paid spend" in led["roas_definition"].lower()                                       # ST2
    assert M.roas_ok(led["revenue"], led["paid_spend"], led["roas"])                            # ST2
    assert M.leads_within_budget(led["leads"], led["cpl"], led["paid_spend"])                   # ST2
    assert float(led["usd_aed"]) == 3.6725                                                      # ST3
    assert E.find_all(data, "reach")[0] == led["reach"], "the ledger's reach must be the first one a reader finds"


def test_strategy_quality_gate_replaces_self_score(monkeypatch):
    data = _strategy(Fakes(monkeypatch))
    gate = [g for g in E.find_all(data, "quality_gate") if isinstance(g, dict)]
    assert gate and "checks" in gate[0] and gate[0].get("blocked") is False                    # ST8
    assert not E.find_all(data, "self_score", "nemotron_score")


def test_strategy_global_checks(monkeypatch):
    data = _strategy(Fakes(monkeypatch))
    assert "gymshark" in json.dumps(data).lower()                                               # G1
    assert not T.forbidden_terms(data, ["UK", "US", "UAE", "Global"])                           # G2
    assert not T.internal_tokens(data), T.internal_tokens(data)[:3]                             # G4
    sourced = [str(v) for v in E.find_all(data, "ledger", "sources")]
    assert not T.unsourced_numbers(data, sourced), T.unsourced_numbers(data, sourced)[:3]       # G5
    found = [m for v in E.find_all(data, "markets", "market", "location", "locations", "region")
             for m in (v if isinstance(v, list) else [v]) if isinstance(m, str)]
    assert found and not T.outside_markets(found, ["UK", "US", "UAE", "Global"])                # G6
    for s in E.find_all(data, "sentiment", "sentiment_score"):                                  # G8
        assert isinstance(s, dict) and s.get("status") == "not computed" and "overall_score" not in s
    assert T.has_inputs_used(data)                                                              # G9
    assert not T.cross_brand_terms(data, ["Harbour & Finch", "LegalZoom", "Clio"])              # G10


def test_strategy_never_persists_or_returns_a_blocked_output(monkeypatch):
    fakes = Fakes(monkeypatch)
    bad = {**STRATEGY_REPLY, "executive_summary": "Gymshark is a blue ocean brand."}
    with pytest.raises(HTTPException) as e:
        _strategy(fakes, reply=bad)
    assert e.value.status_code == 422 and e.value.detail["retry"] is True
    assert "try again" in e.value.detail["message"].lower()
    assert not [t for t, _ in fakes.saved if t == "strategies"], "a blocked strategy must not be saved"
    assert len(fakes.prompts) == 3, "one attempt plus two regenerations"
    assert "CORRECTION REQUIRED" in fakes.prompts[1]


def test_strategy_markets_never_default_to_mena_for_the_second_brand(monkeypatch):
    data = _strategy(Fakes(monkeypatch), who="second", brand_name="Harbour & Finch Legal",
                     industry="Legal Services", target_market="Canada",
                     reply={"strategy_title": "Harbour & Finch Legal plan", "executive_summary": "Win clients.",
                            "channels": [], "kpi_targets": {}})
    assert data["strategy"]["markets"] == ["Canada"]
    assert not T.forbidden_terms(data, ["Canada"])
    assert not T.cross_brand_terms(data, ["Gymshark", "Lululemon", "Alphalete"])


def test_predictions_read_the_strategy_ledger(monkeypatch):
    fakes = Fakes(monkeypatch)
    strat = _strategy(fakes)
    saved_ledger = strat["strategy"]["_ledger"]

    async def _latest(owner_id, brand_name):
        return saved_ledger

    monkeypatch.setattr(main, "_load_latest_strategy_ledger", _latest)
    fakes.reply({"opportunities": ["Creator partnerships"], "threats": ["Rising paid costs"]})
    pred = run(main.predict_intelligence(
        main.IntelligencePredictRequest(brand_name="Gymshark", industry="E-Commerce & Retail", budget="50000",
                                        channels="Instagram, TikTok"), current_user=USERS["gymshark"]))
    assert E.find_all(pred, "ledger_id", "ledger")                                              # IN2
    for k in ("reach", "engagement", "leads", "revenue"):
        a, b = E.find_all(pred, k), E.find_all(strat, k)
        assert a and b and M.close(a[0], b[0]), k
    assert pred["reconciled_with_strategy_ledger"] is True
    assert "confidence" not in json.dumps(pred), "no invented confidence value"


def test_predictions_are_not_computed_without_a_ledger_or_budget(monkeypatch):
    fakes = Fakes(monkeypatch).reply({"opportunities": ["a"], "threats": ["b"]})

    async def _none(owner_id, brand_name):
        return None

    monkeypatch.setattr(main, "_load_latest_strategy_ledger", _none)
    pred = run(main.predict_intelligence(main.IntelligencePredictRequest(brand_name="Gymshark"),
                                         current_user=USERS["gymshark"]))
    assert pred["predictions"] == [] and pred["predictions_state"] == "not computed"


def test_intelligence_sentiment_is_not_a_model_number(monkeypatch):
    fakes = Fakes(monkeypatch).reply({
        "trends": [{"name": "Hybrid training", "score": 60}, {"name": "Run clubs", "score": 80}],
        "sentiment": {"overall_score": 0.4, "label": "Positive", "breakdown": {"brand_mentions": 0.5},
                      "key_themes": ["fit"]},
        "insights": ["Gymshark can lean on community."], "competitor_gaps": [], "market_opportunities": []})
    data = run(main.analyze_intelligence(
        main.IntelligenceAnalyzeRequest(brand_name="Gymshark", industry="E-Commerce & Retail"),
        current_user=USERS["gymshark"]))
    assert data["sentiment"]["status"] == "not computed"
    assert not any(isinstance(v, (int, float)) for v in data["sentiment"].values())
    assert [t["score"] for t in data["trends"]] == [80, 60]                                     # IN1
    assert T.has_inputs_used(data) and data["quality_gate"]["blocked"] is False
    saved = [d for t, d in fakes.saved if t == "intelligence"][0]
    assert saved["raw_data"]["sentiment"]["status"] == "not computed", "the stored record shows no number either"


def test_content_unsupported_platform_is_an_error_with_no_posts(monkeypatch):
    Fakes(monkeypatch).reply({"content_pieces": [{"caption": "x"}]})
    with pytest.raises(HTTPException) as e:
        run(main.generate_content(main.ContentRequest(platform="NotARealPlatform", brand_voice="x",
                                                      product_service="x", campaign_goal="x"),
                                  current_user=USERS["gymshark"]))
    assert e.value.status_code == 400 and "posts" not in json.dumps(e.value.detail)            # G3


def test_ramadan_moment_note_names_no_region_so_the_plan_does_not_depend_on_todays_date():
    """The 12-week window reaches Ramadan 2027 from mid-November 2026. A region name in that note
    (it used to cite a Gulf newspaper) made the quality gate (G2) reject plans for non-Gulf brands."""
    from datetime import date
    from app.engines.plan_ledger import commercial_moments_in_window
    moments = commercial_moments_in_window(date(2027, 2, 1), date(2027, 2, 28))
    ramadan = [m for m in moments if m["name"].startswith("Ramadan")]
    assert ramadan, "Ramadan 2027 should be in the window"
    assert not T.forbidden_terms(ramadan, ["Canada"])
