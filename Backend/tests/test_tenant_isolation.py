"""
Regression tests for the signup-flow tenant-bleed audit (P0-A) and the
shared-BrandProfile / validator rebuild that went with it (2026-11-08).

THE BUG (P0-A)
    /api/swot/analyze had no Groq/OpenRouter fallback (unlike /api/brand/
    analyze and /api/audience/personas). When the NVIDIA account was down,
    BOTH model attempts failed to parse, and the code fell through to a
    HARDCODED SWOT object describing Marketing As Art itself — "MENA",
    "Arabic-first", "blue ocean", "3x faster than agencies" — returned with
    a 200 OK for whatever brand the caller actually asked about. That is a
    tenant-bleed bug: a real tenant's screen showed another tenant's (this
    product's own) content.

THESE TESTS prove, against the real route functions with only the network
call and the Supabase client stubbed out:
  1. Two different brands generating SWOT/DNA/audience output never see
     each other's content (no cross-contamination).
  2. A generated SWOT/DNA always names the brand it is about.
  3. Forbidden other-tenant language (MAA's own marketing copy — the exact
     defect class) never reaches the response, on a configurable list.
  4. When every provider fails, the endpoint raises an honest error —
     never the old hardcoded fallback object. This is the literal
     regression guard for the root cause.

They skip when main.py's runtime deps are absent, same convention as the
rest of Backend/tests/.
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


# ── shared test doubles ─────────────────────────────────────────────────────

def _no_op_profile(monkeypatch):
    """Brand profile storage is irrelevant to these tests; keep it inert."""
    async def _load(*a, **k):
        return {}
    async def _save(*a, **k):
        return {}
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


def _no_research(monkeypatch):
    async def _fetch(url, max_chars=2500):
        return {"url": url, "fetched": False, "text": "", "reason": "stubbed in test"}
    monkeypatch.setattr(main, "_fetch_public_page_text", _fetch)


GYMSHARK_SWOT = {
    "competitors": [{"name": "Lululemon", "strengths": ["Premium retail footprint"],
                      "weaknesses": ["Higher price point"], "threat_level": "HIGH",
                      "threat_rationale": "Direct premium athleisure overlap with Gymshark"}],
    "strengths": [{"text": "Gymshark's creator-led community drives organic reach", "source": "inferred"}],
    "weaknesses": [{"text": "Gymshark has a narrower size range than some rivals", "source": "inferred"}],
    "opportunities": [{"text": "Gymshark can expand its drop model into new regions", "source": "inferred"}],
    "threats": [{"text": "Lululemon's retail footprint pressures Gymshark online-only model",
                 "impact": 4, "likelihood": 3, "source": "inferred"}],
    "insights": [{"text": "Gymshark should lean further into creator-led drops versus Lululemon's retail scale",
                  "source": "inferred"}],
    "counter_strategies": [{"text": "Double down on limited drops", "owner_role": "Head of Growth",
                             "kpi": "sell-through rate", "timeframe": "90 days"}],
    "recommended_positioning": "Gymshark should own the creator-led performance-wear niche against Lululemon.",
    "market_gap": "Gymshark can out-pace Lululemon on creator-led product drops.",
}

RIVALCO_SWOT = {
    "competitors": [{"name": "GenericCRM", "strengths": ["Large install base"],
                      "weaknesses": ["Dated UI"], "threat_level": "MEDIUM",
                      "threat_rationale": "Overlaps RivalCo's SMB segment"}],
    "strengths": [{"text": "RivalCo's self-serve onboarding beats GenericCRM's sales-led motion", "source": "inferred"}],
    "weaknesses": [{"text": "RivalCo lacks enterprise SSO", "source": "inferred"}],
    "opportunities": [{"text": "RivalCo can target GenericCRM's SMB churn", "source": "inferred"}],
    "threats": [{"text": "GenericCRM could undercut RivalCo on price", "impact": 3, "likelihood": 3, "source": "inferred"}],
    "insights": [{"text": "RivalCo should target GenericCRM's SMB churn with self-serve onboarding", "source": "inferred"}],
    "counter_strategies": [{"text": "Launch a self-serve migration tool", "owner_role": "PM",
                             "kpi": "migration conversion", "timeframe": "60 days"}],
    "recommended_positioning": "RivalCo should win SMBs migrating off GenericCRM.",
    "market_gap": "RivalCo can win GenericCRM's underserved SMB tier.",
}


from tests._swot_fixture import complete as _complete_swot  # noqa: E402

GYMSHARK_SWOT = _complete_swot(GYMSHARK_SWOT, "Gymshark")  # W10 contract
RIVALCO_SWOT = _complete_swot(RIVALCO_SWOT, "RivalCo")


def _swot_req(brand_name, competitors):
    return main.SWOTRequest(brand_name=brand_name, industry="Testing", competitors=competitors)


# ── 1 & 2: two tenants, no cross-contamination, brand always named ─────────

def test_two_brands_produce_distinct_non_contaminating_swot(monkeypatch):
    _no_op_profile(monkeypatch)
    _no_research(monkeypatch)

    responses = {"Gymshark": GYMSHARK_SWOT, "RivalCo": RIVALCO_SWOT}

    async def _fake_chat(messages, **kwargs):
        # route based on which brand name is in the prompt, the way two
        # different real tenant requests would hit two different generations
        user_msg = messages[-1]["content"]
        for brand, payload in responses.items():
            if brand in user_msg:
                import json as _json
                return _json.dumps(payload)
        raise AssertionError("prompt did not contain a known brand name")

    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)

    gymshark = run(main.swot_analyze(
        _swot_req("Gymshark", [{"name": "Lululemon", "url": ""}]),
        current_user={"id": "user-gymshark"}))
    rivalco = run(main.swot_analyze(
        _swot_req("RivalCo", [{"name": "GenericCRM", "url": ""}]),
        current_user={"id": "user-rivalco"}))

    gym_blob = str(gymshark["data"]).lower()
    riv_blob = str(rivalco["data"]).lower()

    assert "gymshark" in gym_blob
    assert "gymshark" not in riv_blob, "RivalCo's SWOT must never mention Gymshark"
    assert "rivalco" in riv_blob
    assert "rivalco" not in gym_blob, "Gymshark's SWOT must never mention RivalCo"
    assert "lululemon" not in riv_blob
    assert "genericcrm" not in gym_blob


def test_swot_always_names_the_brand_it_is_about(monkeypatch):
    _no_op_profile(monkeypatch)
    _no_research(monkeypatch)

    async def _fake_chat(messages, **kwargs):
        import json as _json
        return _json.dumps(GYMSHARK_SWOT)
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)

    result = run(main.swot_analyze(
        _swot_req("Gymshark", [{"name": "Lululemon", "url": ""}]),
        current_user={"id": "user-gymshark"}))
    assert "gymshark" in str(result["data"]).lower()
    # Competitor Map must carry the real named competitor through, distinctly.
    assert result["data"]["competitors"][0]["name"] == "Lululemon"


def test_swot_competitor_map_is_distinct_per_competitor(monkeypatch):
    """Guards the audit finding that Lululemon and Alphalete got identical
    'Strong market presence / Limited AI integration' entries."""
    _no_op_profile(monkeypatch)
    _no_research(monkeypatch)

    two_distinct = dict(GYMSHARK_SWOT, competitors=[
        {"name": "Lululemon", "strengths": ["Premium retail footprint"], "weaknesses": ["Higher price point"],
         "threat_level": "HIGH", "threat_rationale": "a"},
        {"name": "Alphalete Athletics", "strengths": ["Strong influencer-led launches"],
         "weaknesses": ["Smaller distribution network"], "threat_level": "MEDIUM", "threat_rationale": "b"},
    ])

    async def _fake_chat(messages, **kwargs):
        import json as _json
        return _json.dumps(two_distinct)
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)

    result = run(main.swot_analyze(
        _swot_req("Gymshark", [{"name": "Lululemon", "url": ""}, {"name": "Alphalete Athletics", "url": ""}]),
        current_user={"id": "user-gymshark"}))
    comps = result["data"]["competitors"]
    assert comps[0]["strengths"] != comps[1]["strengths"]
    assert comps[0]["weaknesses"] != comps[1]["weaknesses"]


# ── 3: forbidden other-tenant language never reaches the response ──────────

def test_forbidden_other_tenant_language_is_caught(monkeypatch):
    _no_op_profile(monkeypatch)
    _no_research(monkeypatch)

    bled = dict(GYMSHARK_SWOT, insights=[{"text": "Gymshark's AI-powered marketing automation dominates MENA", "source": "inferred"}])

    async def _fake_chat(messages, **kwargs):
        import json as _json
        return _json.dumps(bled)
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)

    with pytest.raises(Exception):
        run(main.swot_analyze(
            _swot_req("Gymshark", [{"name": "Lululemon", "url": ""}]),
            current_user={"id": "user-gymshark"}))


def test_validation_failures_report_502_not_a_flattened_500(monkeypatch):
    """Regression for a bug found during this rebuild: the validation-failure
    raise in analyze_brand/build_personas originally lived INSIDE the same
    try/except that ends with `except Exception: raise safe_error(e, 500)`,
    so that generic handler immediately re-caught the HTTPException it had
    just raised and flattened a specific 502 ("did not pass validation")
    into an undifferentiated 500. Both were moved outside their try blocks;
    this asserts the status code that proves it."""
    from fastapi import HTTPException
    _no_op_profile(monkeypatch)
    _no_research(monkeypatch)

    bled = dict(GYMSHARK_SWOT, insights=[{"text": "Gymshark's AI-powered marketing automation dominates MENA", "source": "inferred"}])

    async def _fake_chat(messages, **kwargs):
        import json as _json
        return _json.dumps(bled)
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)

    with pytest.raises(HTTPException) as exc_info:
        run(main.swot_analyze(
            _swot_req("Gymshark", [{"name": "Lululemon", "url": ""}]),
            current_user={"id": "user-gymshark"}))
    assert exc_info.value.status_code == 502

    async def _fake_chat_audience(messages, **kwargs):
        import json as _json
        return _json.dumps({"personas": [
            {"name": "Alex", "age": 25, "occupation": "x", "location": "UK", "device_behavior": "mobile",
             "motivations": [], "objections": [], "purchase_triggers": [], "pain_points": [],
             "ranked_channels": [], "content_preferences": "x", "messaging_angle": "x",
             "day_in_the_life": "x", "inputs_used": ["a", "b", "c"]}
        ], "extra_marker": "Deep MENA market expertise"})
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat_audience)
    with pytest.raises(HTTPException) as exc_info2:
        run(main.build_personas(
            main.AudienceRequest(industry="x", product_service="y", target_description="z"),
            current_user={"id": "user-gymshark"}))
    assert exc_info2.value.status_code == 502


def test_contains_forbidden_terms_is_configurable():
    hit = main._contains_forbidden_terms({"a": "Project Phoenix is our codename"}, extra_terms=["project phoenix"])
    assert hit == ["project phoenix"]


# ── Pure deterministic helpers (not model-dependent) ────────────────────────
# These back the after-scorecard's claims with committed tests rather than
# the ad-hoc interactive checks run during development.

def test_rank_threats_orders_by_impact_times_likelihood():
    ranked = main._rank_threats([
        {"text": "t1", "impact": 5, "likelihood": 4},   # score 20
        {"text": "t2", "impact": 2, "likelihood": 2},   # score 4
        {"text": "t3", "impact": 3, "likelihood": 3},   # score 9
    ])
    assert [t["text"] for t in ranked] == ["t1", "t3", "t2"]
    assert ranked[0]["score"] == 20


def test_color_usage_rules_matches_real_wcag_math_on_the_pilot_palette():
    """Gymshark's actual 4 hex colours — asserts the real contrast ratios,
    not just that a number comes back."""
    rules = main._color_usage_rules(["#000000", "#FFFFFF", "#4A5568", "#E2E8F0"])
    by_pair = {(r["foreground"], r["background"]): r for r in rules}
    assert by_pair[("#000000", "#FFFFFF")]["contrast_ratio"] == 21.0
    assert by_pair[("#000000", "#FFFFFF")]["wcag_level"] == "AAA"
    assert by_pair[("#000000", "#4A5568")]["wcag_level"] == "fail"
    assert by_pair[("#FFFFFF", "#4A5568")]["contrast_ratio"] == 7.53
    assert by_pair[("#4A5568", "#E2E8F0")]["wcag_level"] == "AA"


def test_parse_age_range_matches_the_pilot_target_market_text():
    assert main._parse_age_range(
        "young athletes, gym enthusiasts and fitness culture followers aged 18–34 worldwide"
    ) == (18, 34)
    assert main._parse_age_range("no age mentioned here") is None


# ── 4: THE regression guard — all providers down must never fall back ─────

def test_all_providers_failing_raises_instead_of_hardcoded_fallback(monkeypatch):
    """The literal P0-A regression test: previously, when every model failed
    to produce parseable JSON, the endpoint returned a 200 with a hardcoded
    object describing Marketing As Art itself. It must now raise."""
    _no_op_profile(monkeypatch)
    _no_research(monkeypatch)

    async def _always_fails(messages, **kwargs):
        raise main._FallbackExhausted(ValueError("all providers down"))
    monkeypatch.setattr(main, "chat_with_fallback", _always_fails)

    with pytest.raises(Exception) as exc_info:
        run(main.swot_analyze(
            _swot_req("Gymshark", [{"name": "Lululemon", "url": ""}]),
            current_user={"id": "user-gymshark"}))

    # The old bug returned 200 with MAA's own copy. Assert that specific
    # content is nowhere in whatever the exception carries.
    detail = str(getattr(exc_info.value, "detail", exc_info.value)).lower()
    assert "mena" not in detail
    assert "arabic" not in detail
    assert "blue ocean" not in detail


def test_swot_uses_fallback_chain_not_nvidia_only():
    """The endpoint must call the shared chat_with_fallback (Groq/OpenRouter
    + NVIDIA chain), not a bare NVIDIA-only loop — that absence of a
    fallback chain is why NVIDIA being down guaranteed the hardcoded path.
    (The function's docstring legitimately discusses NVIDIA history, so this
    checks for the removed direct-call pattern, not the word "nvidia".)"""
    import inspect
    src = inspect.getsource(main._swot_analyze_core)   # swot_analyze itself is the keep-previous wrapper
    assert "chat_with_fallback" in src
    assert "call_nvidia_with_cache" not in src
    assert "for model in [MODEL_MAIN, MODEL_FAST]" not in src


# ── Brand DNA: slogan is authoritative, never overwritten by the model ────

def test_brand_dna_never_overrides_the_founders_slogan(monkeypatch):
    _no_op_profile(monkeypatch)
    _no_research(monkeypatch)

    async def _fake_chat(messages, **kwargs):
        import json as _json
        # Model tries to invent a different tagline — must be ignored.
        return _json.dumps({
            "positioning_statement": "Gymshark leads community-led activewear.",
            "brand_voice": "Energetic", "tagline_alternatives": [{"text": "Unleash Your Strength", "rationale": "x"}],
            "brand_archetype": {"primary": "Hero", "primary_rationale": "x", "secondary": "Everyman", "secondary_rationale": "y"},
            "key_differentiators": [{"text": "Creator-led drops", "evidence": "inferred"}],
            "tone_descriptors": ["kinetic", "community-first"],
            "target_persona_summary": "Young athletes", "competitive_advantage": "Community",
            "competitor_context_note": "known", "voice_guide": {"dos": ["a"]*5, "donts": ["b"]*5,
            "sample_captions": ["c"]*3, "preferred_vocabulary": [], "avoided_vocabulary": [], "emoji_hashtag_rules": "x"},
            "platform_strategy": {"platform": "Instagram", "strategy": "x", "note": "not fetched"},
        })
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)

    req = main.BrandDNARequest(
        brand_name="Gymshark", industry="E-Commerce & Retail", tone="Energetic & Youthful",
        colors=["#000000", "#FFFFFF"], product_service="activewear", target_market="18-34",
        slogan="Be a visionary.", known_competitors=[{"name": "Lululemon", "url": ""}],
    )
    result = run(main.analyze_brand(req, current_user={"id": "user-gymshark"}))
    assert result["brand_dna"]["slogan"] == "Be a visionary."
    assert result["brand_dna"]["tagline"] == "Be a visionary."
    assert result["brand_dna"]["tagline_alternatives"][0]["text"] == "Unleash Your Strength"


# ── Audience: hard age-range validation ─────────────────────────────────────

def test_audience_personas_are_clamped_into_the_target_age_range(monkeypatch):
    _no_op_profile(monkeypatch)

    async def _load_with_age(*a, **k):
        return {"brand_name": "Gymshark", "target_market": "18-34"}
    monkeypatch.setattr(main, "_load_brand_profile", _load_with_age)

    async def _fake_chat(messages, **kwargs):
        import json as _json
        return _json.dumps({"personas": [
            {"name": "Alex Rivera", "age": 55, "occupation": "Retiree", "location": "UK",
             "device_behavior": "mobile-first", "motivations": ["fit"], "objections": ["price"],
             "purchase_triggers": ["drop"], "pain_points": ["sizing"], "ranked_channels": ["Instagram"],
             "content_preferences": "short video", "messaging_angle": "x", "day_in_the_life": "y",
             "inputs_used": ["Customer drivers", "Geographic markets", "Channels"]},
        ]})
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)

    req = main.AudienceRequest(
        industry="E-Commerce & Retail", product_service="activewear", target_description="young athletes 18-34",
        customer_drivers=["Desire for status"], geographic=["United Kingdom"], channels=["Social media"],
    )
    result = run(main.build_personas(req, current_user={"id": "user-gymshark"}))
    persona = result["personas"]["personas"][0]
    assert 18 <= persona["age"] <= 34, "age must be clamped into the target range"
    assert result["validation_warnings"] == []   # clamp notes are internal, never shown


# ═══════════════════════════════════════════════════════════════════════════
# ROUND 2 (2026-11-09), Part C5 step 2 — two-tenant isolation under
# CONCURRENT, PARTIALLY-FAILING load.
#
# Everything above proves isolation for sequential calls. These tests prove
# the same property when brand A's call fails over through the shared
# resilience infrastructure WHILE brand B's call succeeds, run concurrently
# via asyncio.gather (not two isolated instances — the real shared module
# state: `main._alt_providers`/`main.call_nvidia_async` for chat_with_
# fallback, and `generation_gateway.default_breaker` +
# `generation_gateway._RECENT_ATTEMPTS` for the newer gateway-backed
# endpoints). The mocked provider functions below are shared by BOTH
# concurrent branches, exactly like the real NVIDIA/Groq/OpenRouter client
# functions are shared by every concurrent request in production — nothing
# here is isolated per-call except by the brand name present in the prompt,
# the same way two real concurrent users' requests would only differ by
# their own request bodies.
# ═══════════════════════════════════════════════════════════════════════════

def test_two_brands_concurrent_one_swot_call_fails_over_one_succeeds_no_leak(monkeypatch):
    """Brand A's (Gymshark) first-listed SWOT candidate (MODEL_MAIN) fails
    and must fail over to a later candidate in the SAME chat_with_fallback
    race, while brand B's (RivalCo) call succeeds on its first candidate --
    both run concurrently via asyncio.gather. Proves neither brand's SWOT
    ever contains the other's content, even though both calls are driven by
    the same shared `call_nvidia_async`/`_alt_providers` functions running
    at the same time."""
    import json as _json

    _no_op_profile(monkeypatch)
    _no_research(monkeypatch)
    monkeypatch.setattr(main, "_alt_providers", lambda: [])

    async def _dispatch(model, messages, temperature=0.3, max_tokens=1024, extra_body=None):
        prompt = messages[-1]["content"]
        if "Gymshark" in prompt:
            if model == main.MODEL_MAIN:
                # Primary fails for Gymshark only -- must fail over within
                # this same race, not bleed into RivalCo's concurrent call.
                raise RuntimeError("primary provider unavailable (simulated)")
            return _json.dumps(GYMSHARK_SWOT)
        if "RivalCo" in prompt:
            # RivalCo's call succeeds immediately on its first candidate.
            return _json.dumps(RIVALCO_SWOT)
        raise AssertionError(f"prompt matched neither tenant: {prompt[:120]!r}")

    monkeypatch.setattr(main, "call_nvidia_async", _dispatch)

    async def _run_both():
        return await asyncio.gather(
            main.swot_analyze(_swot_req("Gymshark", [{"name": "Lululemon", "url": ""}]),
                               current_user={"id": "user-gymshark"}),
            main.swot_analyze(_swot_req("RivalCo", [{"name": "GenericCRM", "url": ""}]),
                               current_user={"id": "user-rivalco"}),
        )

    gymshark_result, rivalco_result = run(_run_both())

    gym_blob = str(gymshark_result["data"]).lower()
    riv_blob = str(rivalco_result["data"]).lower()
    assert "gymshark" in gym_blob and "rivalco" not in gym_blob
    assert "rivalco" in riv_blob and "gymshark" not in riv_blob
    assert "lululemon" not in riv_blob
    assert "genericcrm" not in gym_blob


def test_two_tenants_concurrent_through_generation_gateway_no_breaker_or_ring_buffer_leak(monkeypatch):
    """Same concurrent-failover-vs-success shape as the SWOT test above, but
    against a generation_gateway-backed endpoint (/api/sentiment/score),
    which — unlike chat_with_fallback — has its own shared process-wide
    state: `generation_gateway.default_breaker` (per provider:model) and
    the `_RECENT_ATTEMPTS` ring buffer. Proves:
      1. tenant A's (Gymshark) content never reaches tenant B's (RivalCo)
         result and vice versa, even though A's primary candidate fails
         over to a backup WHILE B's call succeeds, concurrently;
      2. the ring buffer entries written by both concurrent calls carry no
         brand/prompt content at all (metadata only, by design — see
         generation_gateway.py's own `recent_attempts()` docstring), so
         there is no way for one tenant's prompt to leak into another
         tenant's observability surface even in principle;
      3. the circuit breaker bookkeeping from tenant A's failure does not
         corrupt tenant B's concurrently-running, independently-keyed call.
    """
    import json as _json
    from app.services import generation_gateway as gw

    gw.default_breaker.reset()

    async def _dispatch(model, messages, temperature=0.3, max_tokens=1024, extra_body=None):
        prompt = messages[-1]["content"]
        if "Gymshark" in prompt:
            if model == main.MODEL_MAIN:
                raise RuntimeError("upstream provider unavailable (simulated, no brand content)")
            return _json.dumps({"sentiment_score": 9, "sentiment_label": "Positive",
                                 "community_resonance": "gymshark_marker_9f3a"})
        if "RivalCo" in prompt:
            return _json.dumps({"sentiment_score": 4, "sentiment_label": "Neutral",
                                 "community_resonance": "rivalco_marker_7e21"})
        raise AssertionError(f"prompt matched neither tenant: {prompt[:120]!r}")

    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _dispatch)

    req_gymshark = main.SentimentRequest(brand_name="Gymshark", industry="E-Commerce", recent_mentions="buzz")
    req_rivalco = main.SentimentRequest(brand_name="RivalCo", industry="SaaS", recent_mentions="buzz")

    async def _run_both():
        return await asyncio.gather(
            main.score_sentiment(req_gymshark, current_user={"id": "user-gymshark"}),
            main.score_sentiment(req_rivalco, current_user={"id": "user-rivalco"}),
        )

    result_gymshark, result_rivalco = run(_run_both())

    # 1. No cross-contamination in the actual results.
    assert result_gymshark["sentiment"]["community_resonance"] == "gymshark_marker_9f3a"
    assert result_rivalco["sentiment"]["community_resonance"] == "rivalco_marker_7e21"
    assert "rivalco" not in str(result_gymshark).lower()
    assert "gymshark" not in str(result_rivalco).lower()

    # 2. Ring buffer carries no brand/prompt content for either call.
    recent = gw.recent_attempts(50)
    assert recent, "expected attempt records from both concurrent calls"
    expected_keys = {"correlation_id", "provider", "model", "outcome", "latency_ms", "usage", "error", "ts"}
    for record in recent:
        assert set(record.keys()) == expected_keys
        blob = str(record).lower()
        assert "gymshark" not in blob and "rivalco" not in blob
        assert "marker_9f3a" not in blob and "marker_7e21" not in blob

    # 3. Both calls succeeded despite sharing one breaker instance and one
    # tenant's candidate failing -- the breaker's per-key bookkeeping did
    # not block or corrupt the other tenant's independently-succeeding call.
    assert result_gymshark["status"] == "SUCCESS"
    assert result_rivalco["status"] == "SUCCESS"
