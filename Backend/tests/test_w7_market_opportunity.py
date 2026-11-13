"""W7 (MO1-MO5): Market Opportunity, in-process with the model stubbed.
Applies the assertions of evals/test_market_opportunity.py."""
import json
import re
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.engines.plan_ledger import build_plan_ledger
from tests._route_harness import E, Fakes, M, T, USERS, main, run

ANALYSIS = {
    "customer_voice": {"top_themes": [{"theme": "fit", "frequency": 80}], "sentiment_score": 72, "satisfaction_rate": 88},
    "pain_points": [{"text": "Restocks sell out fast", "source_url": "https://lululemon.com"},
                    {"text": "Sizing varies between lines", "source_url": "https://not-read.example"},
                    {"text": "Delivery costs are unclear"}],
    "competitor_scores": [{"name": "Lululemon", "score": 90, "threat_level": "HIGH", "strengths": [], "weaknesses": []}],
    "gap_analysis": {"unmet_needs": ["x"], "market_gap": "Gymshark can own lifting education.", "urgency": 80},
    "opportunities": [{"id": "opp_1", "title": "Lifting education series", "description": "Weekly how-to content.",
                       "effort": "high", "timeline_months": 2, "confidence": 0.8, "potential_aed": 500000},
                      {"id": "opp_2", "title": "Creator fit guide", "effort": "low", "timeline_months": 9,
                       "confidence": 0.5}],
    "market_size_aed": 9000000, "key_insights": ["Gymshark has a strong community."],
}


@pytest.fixture
def mo(monkeypatch):
    fakes = Fakes(monkeypatch).reply(ANALYSIS)
    fakes.contexts["brand-gym"]["audience_pain_points"] = ["low trust due to privacy/security concerns"]
    ledger = build_plan_ledger("50000 USD", requested_markets=["UK", "US"], brand_geography=["UK", "US"],
                               channel_mix_input={"instagram": 1.0, "tiktok": 1.0}).to_dict()
    state = {"ledger": ledger, "gw_ok": True}

    async def _latest(owner_id, brand_name):
        return state["ledger"]

    async def _fetch(url, max_chars=2500):
        return {"fetched": "lululemon" in url, "url": url, "text": "Lululemon page text", "reason": "blocked"}

    async def _owned(user):
        from tests import _route_harness as h
        return [h.BRAND_IDS[user["id"]]]

    async def _gw(messages, candidates, **kw):
        for c in candidates:
            try:
                txt = await c.call(messages, 100, 0.0)
                parsed = json.loads(txt)
                return SimpleNamespace(success=True, parsed=parsed, text=txt, provider=c.provider, model=c.model,
                                       correlation_id="cid")
            except Exception:
                continue
        return SimpleNamespace(success=False, correlation_id="cid", error="all down", parsed=None)

    def _cands(models):
        async def ok(messages, max_tokens, temperature):
            if not state["gw_ok"]:
                raise RuntimeError("down")
            return json.dumps({"risk_factors": ["Supply constraints", "Creator dependence"]})
        return [main.generation_gateway.Candidate(provider="primary", model="m1", call=ok),
                main.generation_gateway.Candidate(provider="backup", model="m2", call=ok)]

    monkeypatch.setattr(main, "_load_latest_strategy_ledger", _latest)
    monkeypatch.setattr(main, "_fetch_public_page_text", _fetch)
    monkeypatch.setattr(main, "_owned_brand_ids", _owned)
    monkeypatch.setattr(main.generation_gateway, "run", _gw)
    monkeypatch.setattr(main, "_gateway_candidates", _cands)
    return SimpleNamespace(fakes=fakes, state=state)


def _analyze(who="gymshark", **kw):
    body = dict(brand_name="Gymshark", industry="E-Commerce & Retail", target_market="UK, US, UAE, Global",
                competitor_urls=["https://lululemon.com", "https://alphaleteathletics.com"])
    body.update(kw)
    return run(main.market_opportunity_analyze(main.MarketOpportunityRequest(**body), current_user=USERS[who]))


def _simulate(headers=None, **kw):
    req = main.SimulateRequest(brand_id="brand-gym", investment_aed=50000, timeframe_months=12, **kw)
    request = SimpleNamespace(headers={k.lower(): v for k, v in (headers or {}).items()})
    return run(main.market_opportunity_simulate(req, request, current_user=USERS["gymshark"]))


def test_mo1_simulator_20_consecutive_runs_and_primary_disabled(mo, monkeypatch):
    for i in range(20):
        out = run(main.market_opportunity_simulate(
            main.SimulateRequest(brand_id="brand-gym", investment_aed=50000 + i, timeframe_months=12),
            None, current_user=USERS["gymshark"]))
        assert out["success"] is True
    monkeypatch.setenv("EVAL_FAULT_INJECTION", "1")
    out = _simulate({"X-Eval-Disable-Primary": "1"})
    used = E.find_all(out, "provider_chain", "provider")
    assert used and out["provider_chain"][-1] == "backup:m2", "the backup answered when the primary was disabled"


def test_fault_headers_are_ignored_unless_the_server_opts_in(mo, monkeypatch):
    monkeypatch.delenv("EVAL_FAULT_INJECTION", raising=False)
    assert _simulate({"X-Eval-Fault": "all:500"})["provider_chain"][-1] == "primary:m1"


def test_simulator_survives_every_provider_being_down(mo):
    mo.state["gw_ok"] = False
    out = _simulate()
    assert out["success"] is True and out["risk_factors_state"] == "not computed"
    assert out["provider_chain"] == ["plan_ledger:deterministic"]


def test_mo2_roi_is_margin_based_and_reconciles_with_the_strategy_ledger(mo):
    sim = _simulate()
    need = ["revenue", "cogs_rate", "investment", "roi", "roi_method"]
    v = {k: E.find_all(sim, k)[0] for k in need}
    assert M.close(M.margin_roi(v["revenue"], v["cogs_rate"], v["investment"]), v["roi"])
    assert "margin" in v["roi_method"] and sim["cogs_rate_source"]
    assert sim["ledger_basis"].startswith("channel mix and order value from the saved Strategy plan")
    assert [c["channel"] for c in sim["ledger"]["channel_mix"]] == ["instagram", "tiktok"]
    assert E.find_all(_analyze(), "ledger_id", "ledger"), "board impacts carry a ledger reference"


def test_mo3_pain_points_are_sourced_and_data_sources_equal_sources_read(mo):
    data = _analyze()
    pains = [p for v in E.find_all(data, "pain_points") if isinstance(v, list) for p in v]
    assert len(pains) >= 4
    for p in pains:
        assert isinstance(p, dict) and (p.get("source_url") or p.get("source"))
    by_text = {p["text"]: p for p in pains}
    assert by_text["Restocks sell out fast"]["source_url"] == "https://lululemon.com"
    assert by_text["Sizing varies between lines"].get("inferred") is True, "a URL that was not read is not a source"
    assert "stated by the brand" in by_text["low trust due to privacy/security concerns"]["source"]
    listed, read = E.find_all(data, "data_sources"), E.find_all(data, "sources_read")
    assert listed and read and sorted(listed[0]) == sorted(read[0])
    assert "https://alphaleteathletics.com" not in read[0], "a page that could not be fetched is not listed"


def test_mo4_urgency_rule_no_model_confidence_and_board_equals_cards(mo):
    data = _analyze()
    assert E.find_all(data, "urgency_rule")
    assert not E.find_all(data, "confidence") and not E.find_all(data, "potential_aed", "market_size_aed")
    board = {str(o.get("title")) for v in E.find_all(data, "board", "opportunities") if isinstance(v, list)
             for o in v if isinstance(o, dict)}
    cards = {str(o.get("title")) for v in E.find_all(data, "action_cards", "cards") if isinstance(v, list)
             for o in v if isinstance(o, dict)}
    assert board and board == cards
    urg = {o["title"]: o["urgency"] for o in data["board"]}
    assert urg == {"Lifting education series": "HIGH", "Creator fit guide": "LOW"}
    impacts = [o["impact"] for o in data["board"]]
    assert all(i["ledger_id"] == data["ledger_id"] and i["method"] for i in impacts)
    assert sum(i["value"] for i in impacts) == pytest.approx(data["board"][0]["impact"]["value"] * 4 / 3, rel=1e-3)


def test_impact_is_not_computed_without_a_strategy_plan(mo):
    mo.state["ledger"] = None
    data = _analyze()
    assert all(o["impact"]["status"] == "not computed" for o in data["board"])


def test_mo5_and_global_checks(mo):
    data = _analyze()
    blob = json.dumps(data)
    assert not re.findall(r"\b(\w+)\s*·\s*\1\b|\b\d+ Months: \d+m\b", blob)
    assert "gymshark" in blob.lower() and T.has_inputs_used(data)
    for s in E.find_all(data, "sentiment", "sentiment_score"):
        assert isinstance(s, dict) and s["status"] == "not computed"
    assert data["customer_voice"]["satisfaction"]["status"] == "not computed"
    assert "score" not in data["competitor_scores"][0]
    assert [c["name"] for c in data["competitors"]] == ["Lululemon", "Alphalete Athletics"]


def test_failed_analysis_is_502_not_a_200(mo):
    async def _down(*a, **k):
        raise RuntimeError("all down")
    import main as m
    m_chat = m.chat_with_fallback
    try:
        m.chat_with_fallback = _down
        with pytest.raises(HTTPException) as e:
            _analyze()
    finally:
        m.chat_with_fallback = m_chat
    assert e.value.status_code == 502 and e.value.detail["retry"] is True


def test_too_few_pain_points_regenerates_then_blocks(mo):
    mo.fakes.contexts["brand-gym"].pop("audience_pain_points")
    mo.fakes.reply({**ANALYSIS, "pain_points": [{"text": "only one"}]})
    with pytest.raises(HTTPException) as e:
        _analyze()
    assert e.value.status_code == 422 and "MO3" in e.value.detail["quality_gate"]["critical_failures"]
    assert len(mo.fakes.prompts) == 3


def test_second_brand_markets_and_currency_have_no_gulf_default(mo):
    mo.state["ledger"] = None
    mo.fakes.reply({**ANALYSIS, "gap_analysis": {"market_gap": "Harbour & Finch Legal can lead on clarity."},
                    "key_insights": ["Harbour & Finch Legal is trusted."],
                    "competitor_scores": [{"name": "Clio", "threat_level": "LOW"}],
                    "pain_points": ANALYSIS["pain_points"] + [{"text": "Fees are hard to predict"}]})
    data = _analyze(who="second", brand_name="Harbour & Finch Legal", industry="Legal Services", target_market="",
                    competitor_urls=[])
    assert data["currency"] == "USD" and data["markets"] == ["Canada"]
    assert "MARKETS (name no other place): Canada" in mo.fakes.prompts[0]
    assert not T.forbidden_terms(data, ["Canada"])
