"""Changing an input changes the request key; a saved result is only reused for the same key."""
import asyncio

import main

BASE = dict(brand_name="Acme", industry="Coffee", target_market="UAE", competitors=["a.com", "b.com"])


def test_every_input_and_the_workspace_change_the_key():
    key = main._input_key("w1", **BASE)
    assert main._input_key("w2", **BASE) != key
    for field, other in (("brand_name", "Beta"), ("industry", "Tea"), ("target_market", "UK"),
                         ("competitors", ["a.com"])):
        assert main._input_key("w1", **{**BASE, field: other}) != key, field


def test_case_spacing_and_order_are_the_same_request():
    assert main._input_key("w1", **BASE) == main._input_key(
        "w1", **{**BASE, "brand_name": "  acme ", "competitors": ["b.com", "A.com"]})


def test_previous_swot_for_other_inputs_is_not_offered(monkeypatch):
    rows = [{"created_at": "2026-12-01T00:00:00", "swot_data": {"input_key": "old", "strengths": []}},
            {"created_at": "2026-11-01T00:00:00", "swot_data": {"strengths": []}}]
    monkeypatch.setattr(main, "supabase_request", lambda *a, **k: rows)
    for key in ("new", ""):
        assert asyncio.run(main._swot_previous_valid("b", "o", [], None, input_key=key)) is None


def test_what_the_user_types_beats_the_saved_brand():
    saved = {"brand_name": "Acme", "target_market": "UAE",
             "interview": {"target_markets": {"value": ["UAE"]}}}
    req = main.MarketOpportunityRequest(brand_name="Acme", target_market="United Kingdom")
    profile = main.fnd_brand.from_ai_context(main._with_typed_inputs(saved, main._typed_inputs(req)), "b", req.dict())
    assert [m.lower() for m in profile.markets] in (["uk"], ["united kingdom"])
