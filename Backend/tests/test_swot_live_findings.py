"""Live findings from evals/test_swot.py (2026-11-16): SW1-SW3 for the second brand and SW4 for both."""
import json

from tests._route_harness import main, run
from tests._swot_fixture import complete as _complete_swot


def test_ordinary_sme_language_is_not_tenant_bleed():
    # A legal-services brand serving small businesses was blocked (HTTP 502, "sme segment") by the leak guard.
    out = {"opportunities": [{"text": "Target the SME segment with fixed-fee contract review"}]}
    assert main._contains_forbidden_terms(out) == []


def test_phrases_specific_to_this_products_own_copy_are_still_blocked():
    leaked = {"strengths": [{"text": "An Arabic-first AI marketing operating system for the GCC/MENA region"}]}
    hits = main._contains_forbidden_terms(leaked)
    assert "arabic-first" in hits and "gcc/mena" in hits


def test_swot_prompt_says_an_opportunity_is_something_the_brand_does_not_already_do(monkeypatch):
    prompts = []

    async def _noop(*a, **k):
        return {}

    async def _profile(brand_id, owner_id):
        return {"product_service": "Seamless workout apparel", "audience_offer": ["sustainability-focused product"],
                "audience_geographic": ["UK", "US"]}

    async def _brand(owner_id, name_hint=""):
        return f"brand-{owner_id}"

    async def _fetch(url, max_chars=2500):
        return {"url": url, "fetched": False, "text": "", "reason": "stubbed in test"}

    async def _chat(messages, **kw):
        prompts.append(messages[-1]["content"])
        return json.dumps(_complete_swot({}, "Gymshark"))

    monkeypatch.setattr(main, "_load_brand_profile", _profile)
    monkeypatch.setattr(main, "_save_brand_profile", _noop)
    monkeypatch.setattr(main, "_get_or_create_brand_id", _brand)
    monkeypatch.setattr(main, "_verify_brand_owner", _noop)
    monkeypatch.setattr(main, "_fetch_public_page_text", _fetch)
    monkeypatch.setattr(main, "db_upsert_async", _noop)
    monkeypatch.setattr(main, "supabase_request", lambda *a, **k: None)
    monkeypatch.setattr(main, "log_event", lambda *a, **k: None)
    monkeypatch.setattr(main, "chat_with_fallback", _chat)
    req = main.SWOTRequest(brand_name="Gymshark", industry="Apparel", competitors=[{"name": "Lululemon", "url": ""}])
    try:
        run(main.swot_analyze(req, current_user={"id": "user-gymshark"}))
    except Exception:  # the answer is not what is under test; the prompt is
        pass
    assert prompts, "the model was never asked"
    # each quadrant is its own small call; the opportunities call carries the rule
    p = next(x for x in prompts if 'Return ONLY valid JSON: {"opportunities"' in x)
    assert "An opportunity is something Gymshark does NOT do or own today" in p
    assert "never something it already has" in p
    # the brand's own profile is listed as already true, so the model cannot offer it back as an opportunity
    assert "ALREADY TRUE FOR THIS BRAND" in p
    assert "- What it sells: Seamless workout apparel" in p
    assert "- Offer: sustainability-focused product" in p and "- Geographic: UK, US" in p
