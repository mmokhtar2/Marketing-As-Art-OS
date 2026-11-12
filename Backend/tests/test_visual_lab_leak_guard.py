"""
Round 3 audit (Part A) — regression tests for the Visual Lab brand-context
leak and the new blocking leak guard on /api/vision/analyze.

THE BUG (reported live): Brand Alignment output said "Strong alignment for
AI tech, or cybersecurity brands, specifically for a product named 'Agent
Core' (Flagged as Brand Context Leak)". Root cause
(audit/round3/visual-lab-root-cause.md): the endpoint sent the model NO
brand identity at all (no brand_id, name, colors, or platform), and had NO
leak-detection guard of any kind — the system's own "detected" label was
just the model noticing its own confusion inline in the JSON text, with
nothing stopping that text from reaching the user.

These tests prove, against the real `main.analyze_vision` route function
with only the network call and Supabase stubbed out:
  1. The prompt sent to the model is grounded in the real, tenant-scoped
     brand name/colors/platform when a brand_id is given.
  2. A leaked/contaminated response (wrong-brand language, or missing the
     real brand's name) is BLOCKED, retried, and never shown to the caller
     — the endpoint fails with an honest "NOT COMPUTED" error instead.
  3. A clean response states which creative and which brand colors were
     used as reference, and carries 0-100 platform_fit scores for exactly
     the 7 required platforms.
  4. Two different brands' analyses never cross-contaminate (two-brand
     isolation, Part A.3).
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

from app.services import generation_gateway as gw  # noqa: E402


def run(coro):
    return asyncio.get_event_loop_policy().new_event_loop().run_until_complete(coro)


@pytest.fixture(autouse=True)
def _reset_default_breaker():
    gw.default_breaker.reset()
    yield
    gw.default_breaker.reset()


_FULL_PLATFORM_FIT = (
    '{"instagram": {"score": 85, "reason": "strong visual fit"}, '
    '"tiktok": {"score": 60, "reason": "needs motion"}, '
    '"facebook": {"score": 55, "reason": "ok"}, '
    '"linkedin": {"score": 20, "reason": "too casual for B2B"}, '
    '"x": {"score": 50, "reason": "ok"}, '
    '"snapchat": {"score": 45, "reason": "ok"}, '
    '"youtube": {"score": 40, "reason": "ok"}}'
)


def _clean_gymshark_response() -> str:
    return (
        '{"design_quality_score": 8, "overall_verdict": "Strong Gymshark branding", '
        '"brand_alignment": "Consistent with Gymshark black/white palette", '
        '"visual_hierarchy": "ok", "color_effectiveness": "ok", "text_readability": "ok", '
        '"cta_effectiveness": "ok", "improvements": [{"text": "Raise the CTA contrast", "location": "CTA button", "sub_score": "cta_effectiveness", "expected_impact": "clearer call to action"}], '
        '"platform_fit": ' + _FULL_PLATFORM_FIT + '}'
    )


def _leaked_agent_core_response() -> str:
    """The literal defect shape reported live, reproduced for the test."""
    return (
        '{"design_quality_score": 6, '
        '"overall_verdict": "Analyzed as a generic tech product", '
        '"brand_alignment": "Strong alignment for AI tech, or cybersecurity brands, '
        'specifically for a product named \\"Agent Core\\" (Flagged as Brand Context Leak)", '
        '"visual_hierarchy": "ok", "color_effectiveness": "ok", "text_readability": "ok", '
        '"cta_effectiveness": "ok", "improvements": [{"text": "Raise the CTA contrast", "location": "CTA button", "sub_score": "cta_effectiveness", "expected_impact": "clearer call to action"}], '
        '"platform_fit": ' + _FULL_PLATFORM_FIT + '}'
    )


def _stub_vision_candidates(monkeypatch, response_text: str):
    """Forces generation_gateway.run() to succeed with exactly `response_text`
    as the single candidate's output, regardless of provider configuration."""
    async def _call(messages, max_tokens, temperature):
        return response_text
    candidate = gw.Candidate(provider="test-vision", model="test-model", call=_call)
    monkeypatch.setattr(main, "_gateway_vision_candidates", lambda models: [candidate])


def _vision_req(brand_id=None, creative_name=None):
    return main.VisionRequest(image_base64="ZmFrZQ==", context="a banner ad",
                               brand_id=brand_id, creative_name=creative_name)


def _profiles(by_brand_id: dict):
    async def _load(brand_id, owner_id):
        return by_brand_id.get(brand_id, {})
    return _load


# ── 1. Prompt grounding ─────────────────────────────────────────────────────

def test_prompt_is_grounded_in_the_real_brand_name_and_colors(monkeypatch):
    monkeypatch.setattr(main, "_load_brand_profile", _profiles({
        "brand-gymshark": {"brand_name": "Gymshark", "colors": ["#000000", "#FFFFFF"],
                            "primary_platform": "instagram"},
    }))
    captured = {}

    async def _call(messages, max_tokens, temperature):
        captured["messages"] = messages
        return _clean_gymshark_response()
    candidate = gw.Candidate(provider="test-vision", model="test-model", call=_call)
    monkeypatch.setattr(main, "_gateway_vision_candidates", lambda models: [candidate])

    result = run(main.analyze_vision(_vision_req(brand_id="brand-gymshark", creative_name="banner.png"),
                                      current_user={"id": "user-gymshark"}))

    assert result["status"] == "SUCCESS"
    assert result["brand_name"] == "Gymshark"
    assert result["brand_colors_used"] == ["#000000", "#FFFFFF"]
    assert result["brand_profile_linked"] is True
    assert result["creative_reference"] == "banner.png"
    prompt_text = captured["messages"][0]["content"][1]["text"]
    assert "Gymshark" in prompt_text
    assert "#000000" in prompt_text and "#FFFFFF" in prompt_text


def test_no_brand_id_is_honestly_unlinked_not_fabricated(monkeypatch):
    monkeypatch.setattr(main, "_load_brand_profile", _profiles({}))
    _stub_vision_candidates(monkeypatch, _clean_gymshark_response())

    # W6 (VL1): with no linked brand the creative is not scored at all. This
    # is stricter than the old "unlinked, generic" result and still proves the
    # original point: no brand identity is ever fabricated.
    from fastapi import HTTPException
    with pytest.raises(HTTPException) as exc_info:
        run(main.analyze_vision(_vision_req(), current_user={"id": "user-gymshark"}))
    assert exc_info.value.status_code == 409
    assert "Gymshark" not in str(exc_info.value.detail)


# ── 2. Blocking leak guard ───────────────────────────────────────────────────

def test_leaked_other_brand_response_is_blocked_never_shown_to_caller(monkeypatch):
    """The literal reported defect: every attempt returns the Agent-Core-
    shaped leak. The guard must retry (still leaking every time) and then
    fail CLEANLY — the leaked text must never appear in the raised error."""
    from fastapi import HTTPException

    monkeypatch.setattr(main, "_load_brand_profile", _profiles({
        "brand-gymshark": {"brand_name": "Gymshark", "colors": ["#000000", "#FFFFFF"]},
    }))
    monkeypatch.setattr(main, "log_event", lambda *a, **k: None)
    _stub_vision_candidates(monkeypatch, _leaked_agent_core_response())

    with pytest.raises(HTTPException) as exc_info:
        run(main.analyze_vision(_vision_req(brand_id="brand-gymshark"),
                                 current_user={"id": "user-gymshark"}))

    detail = exc_info.value.detail
    assert exc_info.value.status_code == 502
    assert detail["disclosure"] == "NOT COMPUTED"
    assert "Agent Core" not in str(detail)
    assert "cybersecurity" not in str(detail)


def test_leak_guard_logs_a_security_event(monkeypatch):
    logged = []
    monkeypatch.setattr(main, "_load_brand_profile", _profiles({
        "brand-gymshark": {"brand_name": "Gymshark"},
    }))
    monkeypatch.setattr(main, "log_event",
                         lambda event_type, content, status, user_id=None:
                         logged.append((event_type, status, user_id)))
    _stub_vision_candidates(monkeypatch, _leaked_agent_core_response())

    from fastapi import HTTPException
    with pytest.raises(HTTPException):
        run(main.analyze_vision(_vision_req(brand_id="brand-gymshark"),
                                 current_user={"id": "user-gymshark"}))

    assert any(e[0] == "security_visual_lab_leak" and e[1] == "BLOCKED" for e in logged)


def test_a_clean_response_after_the_leak_would_be_accepted(monkeypatch):
    """Sanity check that the guard is not simply always-failing: a response
    that legitimately names the brand and has full platform_fit passes."""
    monkeypatch.setattr(main, "_load_brand_profile", _profiles({
        "brand-gymshark": {"brand_name": "Gymshark", "colors": ["#000000"]},
    }))
    monkeypatch.setattr(main, "log_event", lambda *a, **k: None)
    _stub_vision_candidates(monkeypatch, _clean_gymshark_response())

    result = run(main.analyze_vision(_vision_req(brand_id="brand-gymshark"),
                                      current_user={"id": "user-gymshark"}))
    assert result["status"] == "SUCCESS"


def test_missing_platform_fit_platforms_is_blocked(monkeypatch):
    """A response with only the old 4-platform boolean shape (no scores,
    missing x/snapchat/youtube) must be rejected by the guard, not silently
    accepted as "good enough"."""
    from fastapi import HTTPException
    monkeypatch.setattr(main, "_load_brand_profile", _profiles({
        "brand-x": {"brand_name": "Gymshark", "colors": ["#000000", "#FFFFFF"]}}))
    monkeypatch.setattr(main, "log_event", lambda *a, **k: None)
    old_shape = (
        '{"design_quality_score": 7, "overall_verdict": "ok", '
        '"platform_fit": {"instagram": true, "tiktok": true, "linkedin": true, "facebook": true}}'
    )
    _stub_vision_candidates(monkeypatch, old_shape)

    with pytest.raises(HTTPException) as exc_info:
        run(main.analyze_vision(_vision_req(brand_id="brand-x"), current_user={"id": "user-x"}))
    assert exc_info.value.status_code == 502


# ── 3. Two-brand isolation ───────────────────────────────────────────────────

def test_two_brands_never_see_each_others_colors_or_name(monkeypatch):
    profiles = {
        "brand-gymshark": {"brand_name": "Gymshark", "colors": ["#000000", "#FFFFFF"],
                            "primary_platform": "instagram"},
        "brand-lululemon-tenant": {"brand_name": "ZenFlow Athletics", "colors": ["#2E7D32", "#FFF8E1"],
                                    "primary_platform": "tiktok"},
    }
    monkeypatch.setattr(main, "_load_brand_profile", _profiles(profiles))

    prompts = {}

    def _make_candidate_factory(tag):
        async def _call(messages, max_tokens, temperature):
            prompts[tag] = messages[0]["content"][1]["text"]
            name = profiles[tag]["brand_name"]
            colors = profiles[tag]["colors"]
            return (
                f'{{"design_quality_score": 8, "overall_verdict": "Matches {name}", '
                f'"brand_alignment": "{name} palette {colors[0]}", '
                f'"visual_hierarchy": "ok", "color_effectiveness": "ok", "text_readability": "ok", '
                f'"cta_effectiveness": "ok", "improvements": [{{"text": "Raise the CTA contrast", "location": "CTA button", "sub_score": "cta_effectiveness", "expected_impact": "clearer call to action"}}], "platform_fit": {_FULL_PLATFORM_FIT}}}'
            )
        return _call

    # Run request A
    monkeypatch.setattr(main, "_gateway_vision_candidates",
                         lambda models: [gw.Candidate(provider="t", model="m",
                                                       call=_make_candidate_factory("brand-gymshark"))])
    result_a = run(main.analyze_vision(_vision_req(brand_id="brand-gymshark"),
                                        current_user={"id": "user-a"}))

    # Run request B
    monkeypatch.setattr(main, "_gateway_vision_candidates",
                         lambda models: [gw.Candidate(provider="t", model="m",
                                                       call=_make_candidate_factory("brand-lululemon-tenant"))])
    result_b = run(main.analyze_vision(_vision_req(brand_id="brand-lululemon-tenant"),
                                        current_user={"id": "user-b"}))

    assert result_a["brand_name"] == "Gymshark"
    assert result_a["brand_colors_used"] == ["#000000", "#FFFFFF"]
    assert result_b["brand_name"] == "ZenFlow Athletics"
    assert result_b["brand_colors_used"] == ["#2E7D32", "#FFF8E1"]

    # Neither tenant's prompt or result leaks the other's identity.
    assert "ZenFlow" not in prompts["brand-gymshark"]
    assert "Gymshark" not in prompts["brand-lululemon-tenant"]
    assert "ZenFlow" not in str(result_a)
    assert "Gymshark" not in str(result_b)


def test_unowned_brand_id_resolves_to_no_profile_not_another_tenants(monkeypatch):
    """_load_brand_profile already filters by owner_id in main.py; this just
    proves analyze_vision honestly degrades to brand_profile_linked=False
    rather than crashing or guessing when the loader returns {} (which is
    exactly what happens for a brand_id the caller does not own)."""
    monkeypatch.setattr(main, "_load_brand_profile", _profiles({}))  # simulates "not owned" -> {}
    _stub_vision_candidates(monkeypatch, _clean_gymshark_response())

    # W6 (VL1): a brand id the caller does not own resolves to no profile, so
    # the request is refused (409) instead of being scored generically.
    from fastapi import HTTPException
    with pytest.raises(HTTPException) as exc_info:
        run(main.analyze_vision(_vision_req(brand_id="someone-elses-brand"),
                                current_user={"id": "user-attacker"}))
    assert exc_info.value.status_code == 409
