"""
Round 3 audit (Part F.3 carry-over verification) — two-brand tenant
isolation for the hubs touched/fixed in this session that were not yet
covered by test_tenant_isolation.py (SWOT/Brand DNA/Audience already are):
Market Opportunity analyze (Competitor Fact Sheet reconciliation, Part D)
and Intelligence analyze (trend sorting, Part E4). Visual Lab's own
two-brand isolation test lives in test_visual_lab_leak_guard.py
(test_two_brands_never_see_each_others_colors_or_name); Market
Opportunity simulate's lives in test_resilience_fallback.py
(test_market_opportunity_simulate_two_tenants_get_independent_results).

Per the task's standing rule: tenant isolation is re-verified after every
change to generation, caching or the Brand Profile — this file is that
re-verification for this session's own changes to
market_opportunity_analyze and analyze_intelligence.
"""
import asyncio
import json
import os

import pytest

os.environ.setdefault("SUPABASE_URL", "https://stub.supabase.co")
os.environ.setdefault("SUPABASE_SECRET_KEY", "stub")
os.environ.setdefault("NVIDIA_API_KEY", "stub")
os.environ.setdefault("NEXT_PUBLIC_SUPABASE_URL", "https://stub.supabase.co")
os.environ.setdefault("NEXT_PUBLIC_SUPABASE_ANON_KEY", "stub")
os.environ.setdefault("DODO_PAYMENTS_API_KEY", "stub")
os.environ.setdefault("DODO_PAYMENTS_WEBHOOK_SECRET", "stub")

main = pytest.importorskip(
    "main", reason="main.py runtime deps (fastapi/openai/supabase) not installed here")


def run(coro):
    return asyncio.get_event_loop_policy().new_event_loop().run_until_complete(coro)


def _no_op_interview(monkeypatch):
    async def _fold(brand_id, owner_id):
        return {}, []

    async def _get_or_create(owner_id, name_hint=""):
        return f"brand-{owner_id}"
    monkeypatch.setattr(main, "_fold_interview_context", _fold)
    monkeypatch.setattr(main, "_get_or_create_brand_id", _get_or_create)
    monkeypatch.setattr(main, "log_event", lambda *a, **k: None)
    monkeypatch.setattr(main, "db_insert_async", lambda *a, **k: asyncio.sleep(0))


def test_market_opportunity_analyze_two_brands_never_cross_contaminate_fact_sheets(monkeypatch):
    """Brand A's cached Competitor Fact Sheet (e.g. Gymshark's Lululemon
    entry) must never be read or applied when analyzing Brand B."""
    _no_op_interview(monkeypatch)

    profiles = {
        "brand-a": {"competitor_fact_sheet": {
            "lululemon": {"name": "Lululemon", "source_url": "lululemon.com",
                          "positioning_claim": "Premium studio athleisure"},
        }},
        "brand-b": {"competitor_fact_sheet": {
            "patagonia": {"name": "Patagonia", "source_url": "patagonia.com",
                          "positioning_claim": "Sustainable outdoor gear"},
        }},
    }

    async def _load_profile(brand_id, owner_id):
        return profiles.get(brand_id, {})
    monkeypatch.setattr(main, "_load_brand_profile", _load_profile)

    captured_prompts = {}

    async def _fake_chat(messages, **kwargs):
        prompt = messages[-1]["content"] if isinstance(messages[-1]["content"], str) else str(messages[-1]["content"])
        brand = "brand-a" if "Gymshark" in prompt else "brand-b"
        captured_prompts[brand] = prompt
        return json.dumps({
            "customer_voice": {"top_themes": [], "sentiment_score": 50, "satisfaction_rate": 50},
            # W7 (MO3/MO4): an analysis needs at least 4 pain points and one opportunity.
            "pain_points": [{"text": "Sizing is inconsistent"}, {"text": "Restocks sell out"},
                            {"text": "Returns are slow"}, {"text": "Delivery costs are unclear"}],
            "competitor_scores": [{"name": "SomeCompetitor", "score": 50, "threat_level": "LOW",
                                    "strengths": [], "weaknesses": []}],
            "gap_analysis": {"unmet_needs": [], "market_gap": "x", "urgency": 50},
            "opportunities": [{"id": "opp_1", "title": "Launch a fit guide", "timeline_months": 2}],
            "market_size_aed": 1000, "key_insights": [],
        })
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)
    monkeypatch.setattr(main, "call_nvidia_with_cache",
                         lambda *a, **k: (_ for _ in ()).throw(RuntimeError("quality scoring stubbed out")))

    req_a = main.MarketOpportunityRequest(brand_name="Gymshark", industry="Apparel", brand_id="brand-a")
    req_b = main.MarketOpportunityRequest(brand_name="OtherBrand", industry="Outdoor", brand_id="brand-b")

    result_a = run(main.market_opportunity_analyze(req_a, current_user={"id": "user-a"}))
    result_b = run(main.market_opportunity_analyze(req_b, current_user={"id": "user-b"}))

    assert result_a["success"] is True and result_b["success"] is True
    assert "Lululemon" in captured_prompts["brand-a"]
    assert "Patagonia" not in captured_prompts["brand-a"]
    assert "Patagonia" in captured_prompts["brand-b"]
    assert "Lululemon" not in captured_prompts["brand-b"]


def test_intelligence_analyze_two_brands_get_independently_sorted_trend_lists(monkeypatch):
    """The Part E4 trend-sort fix must sort EACH call's own trends — never
    mix or cache trends across two different brands/requests."""
    monkeypatch.setattr(main, "log_event", lambda *a, **k: None)
    monkeypatch.setattr(main, "db_insert_async", lambda *a, **k: asyncio.sleep(0))

    responses = iter([
        json.dumps({"trends": [{"name": "A-low", "score": 20}, {"name": "A-high", "score": 90}],
                    "sentiment": {}, "insights": [], "competitor_gaps": [], "market_opportunities": []}),
        json.dumps({"trends": [{"name": "B-mid", "score": 55}, {"name": "B-top", "score": 70}],
                    "sentiment": {}, "insights": [], "competitor_gaps": [], "market_opportunities": []}),
    ])

    async def _fake_chat(messages, **kwargs):
        return next(responses)
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)

    req_a = main.IntelligenceAnalyzeRequest(brand_name="Gymshark", industry="Apparel")
    req_b = main.IntelligenceAnalyzeRequest(brand_name="OtherBrand", industry="Outdoor")

    result_a = run(main.analyze_intelligence(req_a, current_user={"id": "user-a"}))
    result_b = run(main.analyze_intelligence(req_b, current_user={"id": "user-b"}))

    assert [t["name"] for t in result_a["trends"]] == ["A-high", "A-low"]
    assert [t["name"] for t in result_b["trends"]] == ["B-top", "B-mid"]


def test_market_opportunity_analyze_end_to_end_does_not_mislabel_a_user_named_domain_competitor(monkeypatch):
    """Independent-review-caught bug, exercised at the real call site (not
    just the isolated helper): the user types a DOMAIN into
    competitor_urls ("alphaleteathletics.com"); the model returns the
    competitor by its real NAME ("Alphalete Athletics"). Before the fix,
    _user_named_competitors was built with _fact_key() and never matched
    the model's name key, so this real user-stated competitor came back
    added_by_system=True with a fabricated reason."""
    _no_op_interview(monkeypatch)
    monkeypatch.setattr(main, "_load_brand_profile", lambda brand_id, owner_id: asyncio.sleep(0, result={}))

    async def _fake_chat(messages, **kwargs):
        return json.dumps({
            "customer_voice": {"top_themes": [], "sentiment_score": 50, "satisfaction_rate": 50},
            # W7 (MO3/MO4): an analysis needs at least 4 pain points and one opportunity.
            "pain_points": [{"text": "Sizing is inconsistent"}, {"text": "Restocks sell out"},
                            {"text": "Returns are slow"}, {"text": "Delivery costs are unclear"}],
            "competitor_scores": [{"name": "Alphalete Athletics", "score": 60, "threat_level": "MEDIUM",
                                    "strengths": [], "weaknesses": []}],
            "gap_analysis": {"unmet_needs": [], "market_gap": "x", "urgency": 50},
            "opportunities": [{"id": "opp_1", "title": "Launch a fit guide", "timeline_months": 2}],
            "market_size_aed": 1000, "key_insights": [],
        })
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)
    monkeypatch.setattr(main, "call_nvidia_with_cache",
                         lambda *a, **k: (_ for _ in ()).throw(RuntimeError("quality scoring stubbed out")))

    req = main.MarketOpportunityRequest(
        brand_name="Gymshark", industry="Apparel", brand_id="brand-gymshark",
        competitor_urls=["alphaleteathletics.com"],
    )
    result = run(main.market_opportunity_analyze(req, current_user={"id": "user-gymshark"}))

    assert result["success"] is True
    comp = result["competitor_scores"][0]
    assert comp["name"] == "Alphalete Athletics"
    assert comp["added_by_system"] is False, (
        f"a competitor the user actually named (by domain) was mislabeled as system-added: {comp}"
    )
