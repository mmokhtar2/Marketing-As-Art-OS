"""W1 foundations: Brand Profile, canonical markets, one sentiment method,
public Plan Ledger view and the Quality Gate. Pure code, no network."""
import asyncio
import json

import pytest

from app.engines.plan_ledger import build_plan_ledger
from app.engines.plan_validators import quality_gate_from_ledger
from app.foundations import brand, contract, ledger_view, markets, quality_gate, sentiment

GYMSHARK_CTX = {
    "brand_name": "Gymshark", "slogan": "Be a visionary.", "industry": "E-Commerce & Retail",
    "tone": "Energetic & Youthful", "colors": ["#000000", "#FFFFFF", "#4A5568", "#E2E8F0"],
    "product_service": "Seamless workout apparel for men and women", "target_market": "18-34 worldwide",
    "audience_geographic": ["UK", "US", "UAE", "global", "urban/metropolitan"],
    "competitors": [{"name": "Lululemon", "url": "https://lululemon.com"},
                    {"name": "Alphalete Athletics", "url": "https://www.alphaleteathletics.com/"}],
}


def _profile(ctx=GYMSHARK_CTX, request=None):
    return brand.from_ai_context(ctx, "b-1", request)


def test_canonical_markets_signup_wins_and_drops_descriptors():
    assert markets.canonical_markets(GYMSHARK_CTX, "MENA") == ["UK", "US", "UAE", "Global"]


def test_interview_answer_outranks_signup():
    ctx = {**GYMSHARK_CTX, "interview": {"target_markets": {"value": "Canada, United States"}}}
    assert markets.canonical_markets(ctx) == ["Canada", "US"]


def test_no_stated_geography_means_no_default_region():
    assert markets.canonical_markets({}, None) == []
    assert markets.canonical_markets({}, "Business owners 35-60 in Canada") == ["Canada"]


def test_market_fields_rewritten_and_outsiders_labelled_suggested():
    out = {"personas": [{"name": "A", "location": "London, UK"}, {"name": "B", "location": "Riyadh"}],
           "plan": {"markets": ["United States", "Germany", "worldwide"]}}
    suggested = markets.enforce(out, ["UK", "US", "UAE", "Global"])
    assert out["personas"][0]["location"] == "UK" and out["personas"][0]["location_detail"] == "London, UK"
    assert out["personas"][1]["location"] is None
    assert out["plan"]["markets"] == ["US", "Global"]
    assert suggested == ["Riyadh", "Germany"]


def test_profile_reads_user_inputs_unchanged_and_request_never_overrides():
    p = _profile(request={"brand_name": "Someone Else", "slogan": "Other", "target_market": "MENA"})
    assert (p.name, p.slogan, p.age_range) == ("Gymshark", "Be a visionary.", (18, 34))
    assert p.markets == ["UK", "US", "UAE", "Global"] and p.market_source == "signup.audience_geographic"
    assert [c["domain"] for c in p.competitors] == ["lululemon.com", "alphaleteathletics.com"]
    assert "brand_profile.slogan" in p.inputs_used() and "audience.geographic" in p.inputs_used()


def test_sentiment_is_not_computed_without_sources_and_shows_no_number():
    out = {"sentiment": {"overall_score": 0.4, "label": "Positive", "key_themes": ["fit"]},
           "nested": {"sentiment_score": 72}}
    assert sentiment.enforce(out) == 2
    assert out["sentiment"]["status"] == "not computed" and "overall_score" not in out["sentiment"]
    assert out["sentiment"]["themes_unverified"] == ["fit"]
    assert out["nested"]["sentiment_score"] == {"status": "not computed", "reason": out["sentiment"]["reason"]}


def test_sentiment_computed_only_from_sources_read():
    s = sentiment.compute([{"source_url": "https://example.com/r1", "text": "Love the fit, great quality"},
                           {"source_url": "https://example.com/r2", "text": "Terrible delivery, asked for a refund"},
                           {"text": "no source, ignored"}])
    assert s["status"] == "computed" and s["sample_size"] == 2 and len(s["sources"]) == 2 and s["timestamp"]
    assert sentiment.is_valid(s) and sentiment.compute([])["status"] == "not computed"


def _ledger():
    led = build_plan_ledger("50000 USD", requested_markets=["UK", "US"], brand_geography=["UK", "US"],
                            channel_mix_input={"instagram": 1.0, "tiktok": 1.0})
    return led.to_dict()


def test_public_ledger_arithmetic_and_single_fx_constant():
    d = _ledger()
    v = ledger_view.public_ledger(d, {})
    assert v["usd_aed"] == 3.6725
    assert abs(sum(w["spend"] for w in v["weekly_allocation"]) - v["total_budget"]) <= 0.005 * v["total_budget"]
    assert abs(sum(b["amount"] for b in v["budget_lines"]) - v["total_budget"]) <= 0.005 * v["total_budget"]
    assert "paid spend" in v["roas_definition"]
    assert abs(v["revenue"] / v["paid_spend"] - v["roas"]) <= 0.01 * max(1, v["roas"])
    assert v["leads"] * v["cpl"] <= v["paid_spend"] * 1.001
    assert v["roi"] == pytest.approx((v["revenue"] * (1 - v["cogs_rate"]) - v["investment"]) / v["investment"], abs=1e-3)
    assert v["ledger_id"] == ledger_view.public_ledger(d, {})["ledger_id"]


def test_cogs_rate_comes_from_the_brand_profile_when_set():
    assert ledger_view.public_ledger(_ledger(), {"cogs_rate": 0.55})["cogs_rate"] == 0.55


def test_gate_blocks_forbidden_terms_internal_tokens_and_out_of_market_framing():
    out = {"summary": "Gymshark is a blue ocean brand. Engine: not reported.",
           "body": "A campaign built for Riyadh shoppers and the wider MENA region this season."}
    g = quality_gate.evaluate("strategy", out, brand_name="Gymshark", markets=["UK", "US"],
                              require_brand_name=True)
    assert g["blocked"] and {"G2", "G4", "G9"} <= set(g["critical_failures"])
    assert "overall_score" not in g and "grade" not in g


def test_repair_omits_invented_statistics_but_keeps_the_ledger():
    out = {"caption": "Join 10,000+ athletes today. Built for your next session.",
           "ledger": {"note": "12K+ is a real ledger string"}}
    assert quality_gate.repair(out) == 1
    assert out["caption"] == "Built for your next session." and "12K+" in out["ledger"]["note"]


def test_finalize_strategy_output_passes_gate_and_carries_trace():
    d = _ledger()
    out = {"strategy_title": "Gymshark 90-day plan", "executive_summary": "Grow conversion for Gymshark.",
           "sentiment": 0.7, "channels": [{"channel": "instagram", "region": "Dubai"}], "_ledger": d,
           "_quality_gate": quality_gate_from_ledger(d, ["UK", "US"])}
    gate = contract.finalize("strategy", out, _profile(), request_inputs=("request.budget",), ledger=d,
                             ai_context=GYMSHARK_CTX, require_brand_name=True, ledger_gate=out["_quality_gate"])
    assert gate["blocked"] is False, gate["critical_failures"]
    assert out["quality_gate"]["checks"] and out["ledger"]["usd_aed"] == 3.6725
    assert out["markets"] == ["UK", "US", "UAE", "Global"] and out["channels"][0]["region"] == "UAE"
    assert "request.budget" in out["inputs_used"] and out["sentiment"]["status"] == "not computed"
    assert "self_score" not in json.dumps(out) and "nemotron_score" not in json.dumps(out)


def test_generate_gated_retries_twice_then_blocks():
    calls = []

    async def produce(correction):
        calls.append(correction)
        return {"summary": "A blue ocean brand"}

    def fin(out):
        return contract.finalize("brand_dna", out, _profile())

    with pytest.raises(quality_gate.GateBlocked) as e:
        asyncio.run(contract.generate_gated(produce, fin))
    assert len(calls) == 3 and calls[0] == "" and "CORRECTION REQUIRED" in calls[1]
    detail = e.value.http_detail()
    assert detail["retry"] is True and "try again" in detail["message"].lower()


def test_generate_gated_returns_first_passing_attempt():
    seq = [{"summary": "blue ocean"}, {"summary": "Gymshark plan"}]

    async def produce(correction):
        return seq.pop(0)

    out, gate = asyncio.run(contract.generate_gated(produce, lambda o: contract.finalize("swot", o, _profile())))
    assert out["summary"] == "Gymshark plan" and gate["attempts"] == 2


def test_competitors_use_fact_sheet_names_when_only_a_domain_was_given():
    ctx = {"brand_name": "Gymshark", "competitor_fact_sheet": {
        "alphalete athletics": {"name": "Alphalete Athletics", "source_url": "https://alphaleteathletics.com"}}}
    p = brand.from_ai_context(ctx, "b-1", {"competitor_urls": ["https://lululemon.com",
                                                               "https://www.alphaleteathletics.com/"]})
    assert [c["name"] for c in p.competitors] == ["lululemon", "Alphalete Athletics"]
    assert all(c["origin"] == "user-supplied" for c in p.competitors)
    assert "request.competitors" in p.inputs_used()


def test_finalize_attaches_the_fact_sheet_competitor_set():
    out = {"insights": ["Gymshark can lean on community."]}
    contract.finalize("intelligence", out, _profile(), attach_competitors=True, require_brand_name=True)
    assert [c["name"] for c in out["competitors"]] == ["Lululemon", "Alphalete Athletics"]
    assert out["competitors"][1]["domain"] == "alphaleteathletics.com"
