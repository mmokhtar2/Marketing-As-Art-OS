"""
Regression tests for the shared Competitor Fact Sheet (Part B3).

THE BUG: SWOT and Brand DNA each independently researched/invented facts
about the same competitor (price tier, audience, channels, positioning
claim, strengths/weaknesses) for the same brand — so the two modules could,
and did, disagree about the same competitor (e.g. both claiming different
things about Lululemon's "community approach"). Scraping failures also
leaked raw internal tokens/exception text to the end user instead of one
clean fallback sentence.

THE FIX: a single Competitor Fact Sheet, one entry per (brand_id,
competitor), nested inside the same `brands.ai_context` BrandProfile store
already shared by Brand DNA/Audience/SWOT (see main.py's "SHARED BRAND
PROFILE" section), under the key "competitor_fact_sheet". Once an entry
exists it is reused verbatim — never re-derived — by both SWOT and Brand
DNA, so they can no longer contradict each other about the same competitor.

These tests exercise the real route functions (main.swot_analyze,
main.analyze_brand) with only the network call and Supabase client stubbed
out, same convention as test_tenant_isolation.py.
"""
import asyncio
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


def _swot_req(brand_name, competitors):
    return main.SWOTRequest(brand_name=brand_name, industry="D2C Activewear", competitors=competitors)


GYMSHARK_SWOT_SHAPE = {
    "competitors": [{"name": "Lululemon", "price_tier": "Premium", "audience": "Studio/yoga-first",
                      "channels": ["Retail", "Instagram"], "content_cadence": "Daily",
                      "positioning": "Lululemon owns premium studio athleisure",
                      "strengths": ["Premium retail footprint", "Loyal studio community",
                                    "Strong wholesale distribution", "High brand equity"],
                      "weaknesses": ["Higher price point", "Slower drop cadence",
                                     "Less gym-performance credibility", "Limited size-inclusive range"],
                      "threat_level": "HIGH",
                      "threat_rationale": "Direct premium athleisure overlap with Gymshark"}],
    "strengths": [{"text": f"s{i}", "source": "inferred", "reasoning": "r"} for i in range(4)],
    "weaknesses": [{"text": f"w{i}", "source": "inferred", "reasoning": "r"} for i in range(4)],
    "opportunities": [{"text": f"o{i}", "source": "inferred", "reasoning": "r"} for i in range(4)],
    "threats": [{"text": "Lululemon's retail footprint pressures Gymshark's online-only model",
                 "impact": 4, "likelihood": 3, "source": "inferred", "reasoning": "r"}],
    "insights": [{"text": "Gymshark should lean into creator-led drops versus Lululemon's retail scale",
                  "source": "inferred", "reasoning": "r"}],
    "counter_strategies": [{"text": "Double down on limited drops", "owner_role": "Head of Growth",
                             "kpi": "sell-through rate", "timeframe": "90 days"}],
    "recommended_positioning": "Gymshark should own the creator-led performance-wear niche against Lululemon.",
    "market_gap": "Gymshark can out-pace Lululemon on creator-led product drops.",
}


from tests._swot_fixture import complete as _complete_swot  # noqa: E402

GYMSHARK_SWOT_SHAPE = _complete_swot(GYMSHARK_SWOT_SHAPE, "Gymshark")  # W10 contract


def _no_op_profile(monkeypatch, profile=None, captured_saves=None):
    """Same convention as test_tenant_isolation.py's `_no_op_profile`, but
    lets a test supply a pre-populated profile (e.g. with a
    `competitor_fact_sheet` already in it) and capture what gets saved."""
    profile = profile or {}

    async def _load(*a, **k):
        return profile

    async def _save(*a, **k):
        # _save_brand_profile(brand_id, owner_id, patch) and db_upsert_async
        # (table, payload) both route here in these tests — only the former
        # shape carries a fact-sheet-shaped patch worth merging/capturing.
        patch = a[-1] if a else {}
        if isinstance(patch, dict) and ("competitor_fact_sheet" in patch or len(a) == 3):
            if captured_saves is not None:
                captured_saves.append(patch)
            # merge into `profile` so a second call in the same test sees it,
            # mirroring the real _save_brand_profile merge semantics.
            for k2, v in patch.items():
                if v not in (None, "", [], {}):
                    profile[k2] = v
        return profile

    async def _get_or_create(owner_id, name_hint=""):
        return f"brand-{owner_id}"

    async def _verify(*a, **k):
        return None

    monkeypatch.setattr(main, "_load_brand_profile", _load)
    monkeypatch.setattr(main, "_save_brand_profile", _save)
    monkeypatch.setattr(main, "_get_or_create_brand_id", _get_or_create)
    monkeypatch.setattr(main, "_verify_brand_owner", _verify)
    monkeypatch.setattr(main, "db_upsert_async", _save)
    monkeypatch.setattr(main, "supabase_request", lambda *a, **k: None)
    monkeypatch.setattr(main, "log_event", lambda *a, **k: None)
    return profile


def _no_research(monkeypatch, reason="stubbed in test"):
    async def _fetch(url, max_chars=2500):
        return {"url": url, "fetched": False, "text": "", "reason": reason}
    monkeypatch.setattr(main, "_fetch_public_page_text", _fetch)


# ── (a) two SWOT calls reuse the same Competitor Fact Sheet entry ──────────

def test_two_swot_calls_reuse_the_same_fact_sheet_entry_not_reinvented(monkeypatch):
    saves = []
    profile = _no_op_profile(monkeypatch, captured_saves=saves)
    _no_research(monkeypatch)

    call_count = {"n": 0}

    async def _fake_chat(messages, **kwargs):
        import json as _json
        call_count["n"] += 1
        shape = dict(GYMSHARK_SWOT_SHAPE)
        if call_count["n"] == 2:
            # Second call: model tries to invent DIFFERENT facts about the
            # same competitor. The cached entry must win, not this.
            shape = dict(shape, competitors=[{
                "name": "Lululemon", "price_tier": "Mass-market", "audience": "Everyone",
                "channels": ["TikTok only"], "content_cadence": "Hourly",
                "positioning": "A totally different invented claim",
                "strengths": ["made up strength"], "weaknesses": ["made up weakness"],
                "threat_level": "LOW", "threat_rationale": "different this time",
            }])
        return _json.dumps(shape)

    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)

    first = run(main.swot_analyze(
        _swot_req("Gymshark", [{"name": "Lululemon", "url": "https://lululemon.com"}]),
        current_user={"id": "user-gymshark"}))
    second = run(main.swot_analyze(
        _swot_req("Gymshark", [{"name": "Lululemon", "url": "https://lululemon.com"},
                                {"name": "Alphalete Athletics", "url": ""}]),
        current_user={"id": "user-gymshark"}))

    first_entry = first["data"]["competitor_fact_sheet"]["lululemon"]
    second_entry = second["data"]["competitor_fact_sheet"]["lululemon"]
    assert first_entry == second_entry, "the cached fact-sheet entry must be reused verbatim, not re-derived"

    # The competitor dict in the SECOND response must carry the ORIGINAL
    # (first-call) facts, not the model's second, different invention.
    luluemon_in_second = next(c for c in second["data"]["competitors"] if c["name"] == "Lululemon")
    assert luluemon_in_second["positioning"] == "Lululemon owns premium studio athleisure"
    assert luluemon_in_second["price_tier"] == "Premium"


# ── (b) Brand DNA and SWOT never disagree on a shared competitor ───────────

def test_brand_dna_and_swot_never_disagree_on_shared_competitor_positioning(monkeypatch):
    pre_existing_entry = {
        "name": "Lululemon", "price_tier": "Premium", "audience": "Studio/yoga-first",
        "channels": ["Retail", "Instagram"], "posting_cadence": "Daily",
        "positioning_claim": "Lululemon owns premium studio athleisure",
        "strengths": ["Premium retail footprint"], "weaknesses": ["Higher price point"],
        "fetch_date": "2026-11-01", "source_url": "https://lululemon.com",
        "fetch_status": "sourced", "fetch_note": None, "reasoning": None,
    }
    profile = {"competitor_fact_sheet": {"lululemon": pre_existing_entry}}
    _no_op_profile(monkeypatch, profile=profile)
    _no_research(monkeypatch)

    async def _fake_chat_swot(messages, **kwargs):
        import json as _json
        return _json.dumps(GYMSHARK_SWOT_SHAPE)

    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat_swot)
    swot_result = run(main.swot_analyze(
        _swot_req("Gymshark", [{"name": "Lululemon", "url": "https://lululemon.com"}]),
        current_user={"id": "user-gymshark"}))

    async def _fake_chat_dna(messages, **kwargs):
        import json as _json
        return _json.dumps({
            "positioning_statement": "Gymshark wins on creator-led drops versus Lululemon's studio retail scale.",
            "brand_voice": "Energetic", "tagline_alternatives": [{"text": "x", "rationale": "y"}],
            "brand_archetype": {"primary": "Hero", "primary_rationale": "x", "secondary": "Everyman", "secondary_rationale": "y"},
            "key_differentiators": [{"text": "Creator-led drops", "evidence": "inferred"}],
            "tone_descriptors": ["kinetic", "community-first"],
            "target_persona_summary": "Young athletes", "competitive_advantage": "Community",
            "competitor_context_note": "known", "voice_guide": {"dos": ["a"] * 5, "donts": ["b"] * 5,
            "sample_captions": ["c"] * 3, "preferred_vocabulary": [], "avoided_vocabulary": [], "emoji_hashtag_rules": "x"},
            "platform_strategy": {"platform": "Instagram", "strategy": "x", "note": "not fetched"},
        })

    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat_dna)
    dna_req = main.BrandDNARequest(
        brand_name="Gymshark", industry="D2C Activewear", tone="Energetic & Youthful",
        colors=["#000000"], product_service="activewear", target_market="18-34",
        known_competitors=[{"name": "Lululemon", "url": "https://lululemon.com"}],
    )
    dna_result = run(main.analyze_brand(dna_req, current_user={"id": "user-gymshark"}))

    swot_claim = swot_result["data"]["competitor_fact_sheet"]["lululemon"]["positioning_claim"]
    dna_claim = dna_result["brand_dna"]["competitor_facts"]["lululemon"]["positioning_claim"]
    assert swot_claim == dna_claim == "Lululemon owns premium studio athleisure"


# ── (c) a blocked/failed fetch never leaks a raw token ─────────────────────

def test_blocked_fetch_never_leaks_raw_scraper_token(monkeypatch):
    _no_op_profile(monkeypatch)
    _no_research(monkeypatch, reason="fetch failed: ConnectError(\"[Errno -2] Name or service not known\")")

    async def _fake_chat(messages, **kwargs):
        import json as _json
        return _json.dumps(GYMSHARK_SWOT_SHAPE)

    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)
    result = run(main.swot_analyze(
        _swot_req("Gymshark", [{"name": "Lululemon", "url": "https://lululemon.com"}]),
        current_user={"id": "user-gymshark"}))

    provenance = result["data"]["research_provenance"][0]
    assert provenance["fetched"] is False
    # No raw exception repr, errno, or internal class name anywhere in the
    # user-facing reason — only the clean, fixed sentence.
    assert "ConnectError" not in provenance["reason"]
    assert "Errno" not in provenance["reason"]
    assert provenance["reason"] == "This competitor's website could not be reached right now."

    fact_entry = result["data"]["competitor_fact_sheet"]["lululemon"]
    assert fact_entry["fetch_status"] == "blocked"
    assert "ConnectError" not in (fact_entry["fetch_note"] or "")
    assert "Errno" not in (fact_entry["fetch_note"] or "")


def test_clean_fetch_failure_message_never_contains_raw_tokens():
    raw_reasons = [
        "fetch failed: ConnectError(\"[Errno -2] Name or service not known\")",
        "HTTP 403",
        "disallowed by robots.txt",
        "invalid url: Input should be a valid URL",
        None,
        "",
    ]
    for reason in raw_reasons:
        clean = main._clean_fetch_failure_message(reason)
        assert isinstance(clean, str) and clean
        assert "Errno" not in clean
        assert "ConnectError" not in clean
        assert "Traceback" not in clean


# ── pure helper tests for the fact-sheet builders ───────────────────────────

def test_build_fact_sheet_entry_never_fabricates_when_unavailable():
    entry = main._build_fact_sheet_entry({"name": "NoUrlCo"}, None)
    assert entry["fetch_status"] == "unavailable"
    assert entry["source_url"] is None
    assert entry["price_tier"] is None
    assert entry["strengths"] == []
    assert entry["fetch_note"] == "No competitor website was provided."


def test_build_fact_sheet_entry_marks_blocked_fetch_without_raw_reason():
    competitor = {"name": "BlockedCo", "url": "https://blocked.example.com",
                   "price_tier": "Mid", "strengths": ["model-inferred strength"]}
    fetched = {"fetched": False, "reason": "fetch failed: SomeInternalException(0xDEAD)"}
    entry = main._build_fact_sheet_entry(competitor, fetched)
    assert entry["fetch_status"] == "blocked"
    assert "0xDEAD" not in entry["fetch_note"]
    assert "SomeInternalException" not in entry["fetch_note"]
    # Still carries the model's fields (not fabricated by this function —
    # they came from the model's own output) but is honestly labelled.
    assert entry["price_tier"] == "Mid"


def test_apply_cached_fact_sheet_entry_overwrites_facts_keeps_threat_fields():
    competitor = {"name": "Lululemon", "price_tier": "DIFFERENT", "threat_level": "HIGH",
                  "threat_rationale": "brand-specific judgement, not a shared fact"}
    entry = {"price_tier": "Premium", "audience": "Studio-first", "channels": ["Retail"],
              "posting_cadence": "Daily", "positioning_claim": "cached claim",
              "strengths": ["a"], "weaknesses": ["b"], "fetch_status": "sourced",
              "fetch_date": "2026-11-01", "source_url": "https://lululemon.com", "fetch_note": None}
    merged = main._apply_cached_fact_sheet_entry(competitor, entry)
    assert merged["price_tier"] == "Premium"
    assert merged["positioning"] == "cached claim"
    # Brand-specific threat assessment is NOT part of the shared fact sheet.
    assert merged["threat_level"] == "HIGH"
    assert merged["threat_rationale"] == "brand-specific judgement, not a shared fact"
