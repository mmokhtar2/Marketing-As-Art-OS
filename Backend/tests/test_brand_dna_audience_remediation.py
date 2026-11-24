"""
Regression tests for the Brand DNA / Audience defect remediation pass
(2026-11-09), following up on the audit scorecard that flagged:

  Brand DNA (7.2/10): differentiators with zero/weak proof points; AI
  tagline alternatives missing a stated rationale; an awkward "community
  center" phrase and an unbacked "democratizes" claim; a colour system that
  didn't assign roles or mark failing pairings as banned; thin/missing
  platform strategy for the other 6 supplied social URLs.

  Audience (4.5/10): personas outside the stated 18-34 age target (the
  "Marcus is 41" class of bug); a handful of input categories
  (sustainability/subscription/privacy) structurally dominating every
  persona instead of a weighted synthesis across all 10 real inputs; no
  detection of a plausible real-world mismatch among the brand's own
  stated inputs (subscription model + sustainability-focused D2C apparel).

These tests exercise the real deterministic helper functions directly
(pure, non-model-dependent — the validators that actually reject/regenerate
bad output, not just prompt instructions), plus two end-to-end calls
through the real route functions with only the network call and the
Supabase client stubbed out, same convention as test_tenant_isolation.py.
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


def _no_op_profile(monkeypatch, profile=None):
    profile = profile if profile is not None else {}

    async def _load(*a, **k):
        return profile

    async def _save(*a, **k):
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


# ═════════════════════════════════════════════════════════════════════════
# B2.1 — age-range validator actually catches the Marcus-41 / Elena-34-edge
# class of bug, not just theoretically.
# ═════════════════════════════════════════════════════════════════════════

def test_age_out_of_range_personas_are_rejected_by_the_validator():
    personas = [
        {"name": "Marcus", "age": 41, "inputs_used": ["Customer drivers", "Channels", "Geographic markets"]},
        {"name": "Elena", "age": 34, "inputs_used": ["Customer drivers", "Channels", "Geographic markets"]},
        {"name": "Priya", "age": 24, "inputs_used": ["Customer drivers", "Channels", "Geographic markets"]},
    ]
    problems = main._validate_personas(personas, (18, 34))
    flagged = {p["index"] for p in problems}
    assert 0 in flagged, "Marcus (41) must be flagged as outside the 18-34 target range"
    assert 1 not in flagged, "Elena (34) is the inclusive upper edge and must NOT be flagged"
    assert 2 not in flagged, "Priya (24) is cleanly in-range and must NOT be flagged"
    assert any("age 41" in r for r in problems[0]["reasons"])


def test_build_personas_actually_rejects_and_clamps_an_out_of_range_persona(monkeypatch):
    """End-to-end: the real /api/audience/personas route function, with a
    model response containing a 41-year-old persona against an 18-34 target,
    must not ship age=41 — the validator triggers a regeneration attempt and
    then a hard clamp, exactly the behavior the audit's "Marcus is 41" defect
    says is missing."""
    profile = {"brand_name": "Gymshark", "target_market": "18-34"}
    _no_op_profile(monkeypatch, profile=profile)

    async def _fake_chat(messages, **kwargs):
        import json as _json
        return _json.dumps({"personas": [
            {"name": "Marcus", "age": 41, "occupation": "Consultant", "location": "UK",
             "device_behavior": "mobile-first", "motivations": ["status"], "objections": ["price"],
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
    assert 18 <= persona["age"] <= 34, "age=41 must never reach the client unclamped"
    assert result["validation_warnings"] == [], "validation notes are internal and never returned for display"


# ═════════════════════════════════════════════════════════════════════════
# B2.2 — weighted-synthesis validator: no single input category may be the
# stated basis for more than ~2 of 5 personas.
# ═════════════════════════════════════════════════════════════════════════

def test_input_distribution_validator_catches_a_dominating_category():
    """5 personas, 'Pain points' cited by 4 of them — must be flagged as
    structurally dominating, exactly the sustainability/subscription/
    privacy over-anchoring class of bug."""
    personas = [
        {"inputs_used": ["Pain points", "Channels", "Geographic markets"]},
        {"inputs_used": ["Pain points", "Customer drivers", "Goals"]},
        {"inputs_used": ["Pain points", "Offer", "Technographics"]},
        {"inputs_used": ["Pain points", "Business type", "Buying behavior"]},
        {"inputs_used": ["Customer type", "Channels", "Goals"]},
    ]
    problems = main._validate_input_distribution(personas)
    categories = {p["category"] for p in problems}
    assert "Pain points" in categories
    hit = next(p for p in problems if p["category"] == "Pain points")
    assert hit["count"] == 4
    assert hit["max_allowed"] == 2


def test_input_distribution_validator_passes_a_representative_balanced_generation():
    """A representative generation across all 10 real categories, each used
    by at most 2 of 5 personas, must NOT be flagged — proving the validator
    doesn't cry wolf on a genuinely weighted synthesis."""
    personas = [
        {"inputs_used": ["Customer type", "Geographic markets", "Channels"]},
        {"inputs_used": ["Business type", "Offer", "Goals"]},
        {"inputs_used": ["Customer drivers", "Pain points", "Technographics"]},
        {"inputs_used": ["Buying behavior", "Geographic markets", "Goals"]},
        {"inputs_used": ["Offer", "Pain points", "Customer type"]},
    ]
    problems = main._validate_input_distribution(personas)
    assert problems == [], f"expected a balanced distribution to pass clean, got: {problems}"


def test_build_personas_regenerates_when_one_category_dominates(monkeypatch):
    """End-to-end: the real route must actually call the model a second time
    (not just warn) when a single category structurally dominates the first
    attempt's personas."""
    profile = {"brand_name": "Gymshark", "target_market": "18-34"}
    _no_op_profile(monkeypatch, profile=profile)

    import json as _json
    call_count = {"n": 0}

    def _dominating_batch():
        return {"personas": [
            {"name": f"Persona{i}", "age": 25, "occupation": "x", "location": "UK",
             "device_behavior": "mobile", "motivations": ["m"], "objections": ["o"],
             "purchase_triggers": ["t"], "pain_points": ["sizing"], "ranked_channels": ["Instagram"],
             "price_tier": "mid-market", "content_preferences": "video", "messaging_angle": "x",
             "day_in_the_life": "y",
             "inputs_used": ["Pain points", "Channels", "Geographic markets"]}
            for i in range(5)
        ]}

    def _balanced_batch():
        cats = [
            ["Customer type", "Geographic markets", "Channels"],
            ["Business type", "Offer", "Goals"],
            ["Customer drivers", "Pain points", "Technographics"],
            ["Buying behavior", "Geographic markets", "Goals"],
            ["Offer", "Pain points", "Customer type"],
        ]
        return {"personas": [
            {"name": f"Persona{i}", "age": 25, "occupation": "x", "location": "UK",
             "device_behavior": "mobile", "motivations": ["m"], "objections": ["o"],
             "purchase_triggers": ["t"], "pain_points": ["sizing"], "ranked_channels": ["Instagram"],
             "price_tier": "mid-market", "content_preferences": "video", "messaging_angle": "x",
             "day_in_the_life": "y", "inputs_used": cats[i]}
            for i in range(5)
        ]}

    async def _fake_chat(messages, **kwargs):
        call_count["n"] += 1
        return _json.dumps(_dominating_batch() if call_count["n"] == 1 else _balanced_batch())
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)

    req = main.AudienceRequest(
        industry="E-Commerce & Retail", product_service="activewear", target_description="young athletes 18-34",
        customer_drivers=["Desire for status"], geographic=["United Kingdom"], channels=["Social media"],
    )
    result = run(main.build_personas(req, current_user={"id": "user-gymshark"}))
    assert call_count["n"] == 2, "a dominating category on the first attempt must trigger exactly one regeneration"
    assert result["input_distribution_warnings"] == []


# ═════════════════════════════════════════════════════════════════════════
# B2.4 — signup-conflict detection: fires on the known subscription +
# sustainability mismatch, does NOT fire on a clean input set.
# ═════════════════════════════════════════════════════════════════════════

def test_signup_conflict_detector_fires_on_subscription_plus_sustainable_d2c_apparel():
    profile = {
        "business_type": "subscription-based service model",
        "industry": "D2C apparel",
        "product_service": "sustainability-focused activewear",
        "target_market": "18-34",
    }
    conflicts = main._detect_signup_conflicts(profile)
    assert len(conflicts) == 1
    assert conflicts[0]["type"] == "subscription_vs_sustainable_d2c_apparel"
    assert conflicts[0]["severity"] == "warning"
    assert "business_type" in conflicts[0]["fields"] or "product_service" in conflicts[0]["fields"]


def test_signup_conflict_detector_does_not_fire_on_a_clean_input_set():
    profile = {
        "business_type": "D2C e-commerce apparel brand",
        "industry": "E-Commerce & Retail",
        "product_service": "performance activewear, one-time purchase",
        "target_market": "18-34",
    }
    assert main._detect_signup_conflicts(profile) == []


def test_build_personas_surfaces_signup_conflicts_without_auto_resolving(monkeypatch):
    profile = {
        "brand_name": "Gymshark", "target_market": "18-34",
        "business_type": "subscription-based service model",
        "industry": "D2C apparel", "product_service": "sustainability-focused activewear",
    }
    _no_op_profile(monkeypatch, profile=profile)

    async def _fake_chat(messages, **kwargs):
        import json as _json
        return _json.dumps({"personas": [
            {"name": "Priya", "age": 24, "occupation": "x", "location": "UK",
             "device_behavior": "mobile", "motivations": ["m"], "objections": ["o"],
             "purchase_triggers": ["t"], "pain_points": ["sizing"], "ranked_channels": ["Instagram"],
             "price_tier": "mid-market", "content_preferences": "video", "messaging_angle": "x",
             "day_in_the_life": "y", "inputs_used": ["Customer type", "Channels", "Geographic markets"]},
        ]})
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)

    req = main.AudienceRequest(
        industry="D2C apparel", product_service="sustainability-focused activewear",
        target_description="young athletes 18-34",
    )
    result = run(main.build_personas(req, current_user={"id": "user-gymshark"}))
    assert len(result["signup_conflicts"]) == 1
    assert result["signup_conflicts"][0]["type"] == "subscription_vs_sustainable_d2c_apparel"
    # Never auto-resolved: the personas themselves are untouched by the conflict.
    assert result["personas"]["personas"][0]["name"] == "Priya"


# ═════════════════════════════════════════════════════════════════════════
# B1.5 — colour system: roles (60/30/10) + deterministic WCAG allowed/banned
# marking, verified against known reference ratios.
# ═════════════════════════════════════════════════════════════════════════

PILOT_COLORS = ["#000000", "#FFFFFF", "#4A5568", "#E2E8F0"]


def test_color_usage_rules_bans_pairings_that_fail_wcag_even_if_they_look_fine():
    """black-on-#4A5568 is the explicit example from the audit: it must be
    evaluated against the real WCAG formula and marked banned when it
    fails, not kept just because dark-on-dark-gray 'looks fine'."""
    rules = main._color_usage_rules(PILOT_COLORS)
    by_pair = {(r["foreground"], r["background"]): r for r in rules}
    black_on_slate = by_pair[("#000000", "#4A5568")]
    assert black_on_slate["wcag_level"] == "fail"
    assert black_on_slate["allowed"] is False
    assert black_on_slate["recommended_usage"] == []
    assert black_on_slate["banned_reason"] is not None

    # Known reference ratios, verified by hand against the real relative-
    # luminance formula:
    white_on_black = by_pair[("#000000", "#FFFFFF")]
    assert white_on_black["contrast_ratio"] == 21.0          # max possible ratio
    assert white_on_black["allowed"] is True
    assert white_on_black["recommended_usage"] == ["body_text", "cta_button_text", "background_pair", "large_heading"]

    white_on_slate = by_pair[("#FFFFFF", "#4A5568")]
    assert white_on_slate["contrast_ratio"] == 7.53
    assert white_on_slate["allowed"] is True

    slate_on_light_gray = by_pair[("#4A5568", "#E2E8F0")]
    assert slate_on_light_gray["wcag_level"] == "AA"
    assert slate_on_light_gray["allowed"] is True


def test_assign_color_roles_covers_all_4_supplied_colours_with_60_30_10_logic():
    roles = main._assign_color_roles(PILOT_COLORS)
    assert set(roles.keys()) == set(PILOT_COLORS), "every supplied colour must get an explicit role"
    assert roles["#000000"]["role"] == "primary"       # darkest
    assert roles["#000000"]["usage_share"] == "60%"
    assert roles["#FFFFFF"]["role"] == "secondary"      # lightest
    assert roles["#FFFFFF"]["usage_share"] == "30%"
    remaining_roles = {roles["#4A5568"]["role"], roles["#E2E8F0"]["role"]}
    assert remaining_roles == {"accent", "neutral"}


# ═════════════════════════════════════════════════════════════════════════
# B1.1 — a key differentiator must never ship with zero support.
# ═════════════════════════════════════════════════════════════════════════

def test_differentiator_proof_points_backstop_never_leaves_zero_support():
    differentiators = [
        {"text": "Creator-led drops"},  # no evidence/proof_points at all
        {"text": "Gym-performance credibility", "evidence": "inferred"},
        {"text": "Real source", "proof_points": [
            {"url": "https://instagram.com/gymshark", "reasoning": "active creator partnerships visible"},
        ]},
    ]
    source_urls = ["https://instagram.com/gymshark"]
    fixed = main._ensure_differentiator_proof_points(differentiators, source_urls)
    for d in fixed:
        assert len(d["proof_points"]) >= 2, f"{d['text']} shipped with fewer than 2 proof points"
        for pp in d["proof_points"]:
            assert pp.get("url") or pp.get("inferred") is True, f"{d['text']} has a proof point with no url and no inferred flag"
        assert d.get("evidence"), "legacy `evidence` string must stay populated for frontend backward-compat"

    # The one with a real, known-source URL must keep it verbatim.
    real_source_diff = next(d for d in fixed if d["text"] == "Real source")
    assert any(pp.get("url") == "https://instagram.com/gymshark" for pp in real_source_diff["proof_points"])


def test_differentiator_proof_points_rejects_unverified_claimed_urls():
    """A model-claimed URL that was never actually supplied/fetched for this
    generation must not be presented as a verified source."""
    differentiators = [
        {"text": "x", "proof_points": [{"url": "https://made-up-source.example.com", "reasoning": "y"}]},
    ]
    fixed = main._ensure_differentiator_proof_points(differentiators, source_urls=["https://real-source.example.com"])
    pp = fixed[0]["proof_points"][0]
    assert pp.get("inferred") is True
    assert "unverified" in pp["reasoning"]


# ═════════════════════════════════════════════════════════════════════════
# B1.3 — copy defects: "community center" rewritten, unbacked "democratizes"
# claim stripped.
# ═════════════════════════════════════════════════════════════════════════

def test_scrub_unbacked_copy_claims_rewrites_community_center_phrase():
    parsed = {"positioning_statement": "Gymshark is the community center for athletes everywhere."}
    scrubbed = main._scrub_unbacked_copy_claims(parsed, has_pricing_evidence=False)
    assert "community center" not in scrubbed["positioning_statement"].lower()
    assert "community-center" not in scrubbed["positioning_statement"].lower()


def test_scrub_unbacked_copy_claims_strips_democratizes_without_pricing_backing():
    parsed = {"competitive_advantage": "Gymshark democratizes premium performance wear."}
    scrubbed = main._scrub_unbacked_copy_claims(parsed, has_pricing_evidence=False)
    assert "democrati" not in scrubbed["competitive_advantage"].lower()


def test_scrub_unbacked_copy_claims_keeps_democratizes_when_pricing_evidence_exists():
    parsed = {"competitive_advantage": "Gymshark democratizes premium performance wear."}
    scrubbed = main._scrub_unbacked_copy_claims(parsed, has_pricing_evidence=True)
    assert "democrati" in scrubbed["competitive_advantage"].lower()


# ═════════════════════════════════════════════════════════════════════════
# B1.6 — platform strategy: structured primary strategy + one concrete line
# per other supplied platform, honestly labeled fetched vs inferred.
# ═════════════════════════════════════════════════════════════════════════

def test_ensure_platform_strategy_covers_all_6_other_platforms():
    parsed = {"platform_strategy": {"platform": "Instagram", "strategy": "post reels", "note": ""}}
    social_links = {
        "facebook": "https://facebook.com/Gymshark", "linkedin": "https://linkedin.com/company/gymshark",
        "twitter": "https://x.com/Gymshark", "tiktok": "https://tiktok.com/@gymshark",
        "snapchat": "https://snapchat.com/add/gymshark", "youtube": "https://youtube.com/user/GymSharkTV",
    }
    ps = main._ensure_platform_strategy(parsed, "Instagram", social_links,
                                         platform_url="https://instagram.com/gymshark",
                                         fetched_platform={"fetched": False, "reason": "robots.txt disallow"})
    assert ps["grounding"] == "inferred"
    assert "could not be fetched" in ps["note"]
    for key in ("facebook", "linkedin", "twitter", "tiktok", "snapchat", "youtube"):
        assert key in ps["other_platforms"]
        assert social_links[key] in ps["other_platforms"][key], f"{key} line must cite its real supplied URL"


def test_ensure_platform_strategy_honestly_labels_a_missing_url_as_inferred_not_fabricated():
    parsed = {"platform_strategy": {"platform": "Instagram", "strategy": "x"}}
    ps = main._ensure_platform_strategy(parsed, "Instagram", social_links={},
                                         platform_url=None, fetched_platform=None)
    assert ps["grounding"] == "inferred"
    assert "no url" in ps["other_platforms"]["snapchat"].lower() or "inferred" in ps["other_platforms"]["snapchat"].lower()


# ═════════════════════════════════════════════════════════════════════════
# Round 3 audit (Part E1) — Brand DNA's own prompt asked for a
# `competitor_context_note` field that produced internal/system-sounding
# text ("Competitors were known at generation time"), rendered VERBATIM by
# Frontend/app/brand-dna/page.tsx. The same leak class applies to
# sample_captions stating an internal targeting bracket ("Built for the
# 18-34 generation") as if it were public ad copy.
# ═════════════════════════════════════════════════════════════════════════

def test_looks_like_internal_leak_catches_the_literal_reported_phrase():
    assert main._looks_like_internal_leak(
        "Competitors Lululemon and Alphalete Athletics were known at generation time.")


def test_looks_like_internal_leak_catches_age_bracket_paired_with_targeting_language():
    assert main._looks_like_internal_leak("Built for the 18-34 generation.")
    assert main._looks_like_internal_leak("Speaks directly to our 18-34 target audience.")


def test_looks_like_internal_leak_does_not_flag_an_unrelated_hyphenated_number():
    """An age bracket alone, with no targeting word nearby, must not be
    treated as a leak -- e.g. a promo code or a size range."""
    assert not main._looks_like_internal_leak("Use code FIT18-34 at checkout for 10% off.")
    assert not main._looks_like_internal_leak("Available in sizes 18-34 (waist, inches).")


def test_looks_like_internal_leak_does_not_flag_ordinary_brand_copy():
    assert not main._looks_like_internal_leak("Be a visionary. Train harder than yesterday.")


def test_scrub_replaces_leaked_competitor_context_note_with_an_honest_fallback():
    parsed = {"competitor_context_note": "Competitors were known at generation time."}
    warnings = main._scrub_brand_dna_public_copy_leaks(parsed)
    assert warnings, "expected a warning describing what was scrubbed"
    assert "generation time" not in parsed["competitor_context_note"].lower()
    assert "the model" not in parsed["competitor_context_note"].lower()


def test_scrub_keeps_a_clean_competitor_context_note_untouched():
    parsed = {"competitor_context_note": "This positioning is grounded in a direct contrast with Lululemon."}
    warnings = main._scrub_brand_dna_public_copy_leaks(parsed)
    assert warnings == []
    assert parsed["competitor_context_note"] == "This positioning is grounded in a direct contrast with Lululemon."


def test_scrub_removes_only_the_leaked_caption_keeps_the_clean_ones():
    parsed = {"voice_guide": {"sample_captions": [
        "Be a visionary. Shop the new drop now.",
        "Built for the 18-34 generation of lifters.",
        "Train different. Train Gymshark.",
    ]}}
    warnings = main._scrub_brand_dna_public_copy_leaks(parsed)
    assert len(warnings) == 1
    captions = parsed["voice_guide"]["sample_captions"]
    assert len(captions) == 2
    assert "18-34" not in " ".join(captions)
    assert "Be a visionary. Shop the new drop now." in captions
    assert "Train different. Train Gymshark." in captions


def test_scrub_is_a_no_op_on_a_fully_clean_payload():
    parsed = {
        "competitor_context_note": "No competitors have been named for this brand yet.",
        "voice_guide": {"sample_captions": ["Be a visionary.", "Train harder.", "Shop now."]},
    }
    warnings = main._scrub_brand_dna_public_copy_leaks(parsed)
    assert warnings == []
    assert len(parsed["voice_guide"]["sample_captions"]) == 3
