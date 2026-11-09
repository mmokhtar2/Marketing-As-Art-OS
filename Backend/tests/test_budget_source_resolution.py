"""
Round 2 (Part D2) remediation: precedence between a Strategy Engine
request's own `budget` field and the onboarding interview's
`budgets.monthly_budget` answer.

THE GAP (confirmed by an independent judge pass, audit/round2/judge-pass.md):
`_build_ledger_for_request` (app/engines/strategy.py) and its inline mirror
in main.py computed `budget_raw = data.get("budget") or
budgets_cat.get("monthly_budget") or 0` -- i.e. the interview value was
used ONLY when the request body's `budget` was falsy. `StrategyRequest.budget`
is a REQUIRED string field that the frontend's Strategy form always
pre-fills (from the older `user_profiles` table the new guided interview
never writes to -- see Frontend/hooks/useUserProfile.ts), so in the
dominant real-world path the interview-stated budget was silently
unreachable: the stale/unrelated legacy number always won.

THE FIX (documented in app/engines/plan_ledger.py:resolve_budget_source):
the interview-derived budget now wins whenever it is present and
non-trivial, on the grounds that it is the user's deliberate,
feature-specific answer, while the request body's value can be a stale
auto-fill the user never actually typed for this call. The two are never
silently reconciled when they disagree: a `conflict` warning is produced
(the same "detect, never auto-resolve invisibly" shape as
`main.py:_detect_signup_conflicts`), surfaced up through both the engine
and inline code paths as `result["budget_conflict"]`, and at the
`/api/strategy/generate` response's top level as `budget_conflict`.

This file proves (a) the resolution function's own precedence/conflict
logic in isolation, and (b) that both real call sites (the primary
StrategyEngine path and the inline fallback) actually use it end-to-end --
i.e. the ledger's numbers come from the interview value, not the request
body, when they differ.
"""
import json

from app.engines.plan_ledger import resolve_budget_source, resolve_channel_source, parse_budget_string


# ---------------------------------------------------------------------------
# Unit tests: resolve_budget_source in isolation
# ---------------------------------------------------------------------------

def test_interview_budget_wins_over_a_differing_request_body_budget():
    """The documented decision: when both are present and differ
    meaningfully, the INTERVIEW value is what feeds the ledger -- it is
    never silently dropped in favor of the (possibly stale) request body."""
    resolution = resolve_budget_source(
        request_budget_raw="10,000 AED",       # e.g. a stale legacy-table auto-fill
        interview_budget_raw="50,000 AED",      # what the user actually stated in the interview
    )
    assert resolution["source"] == "interview"
    assert resolution["budget_raw"] == "50,000 AED"
    assert resolution["conflict"] is not None
    assert resolution["conflict"]["type"] == "strategy_budget_source_conflict"
    assert resolution["conflict"]["chosen_source"] == "interview"
    # Neither number is silently lost — both are still visible in the
    # warning object for the user to confirm/correct.
    assert resolution["conflict"]["request_body_budget"] == "10,000 AED"
    assert resolution["conflict"]["interview_budget"] == "50,000 AED"


def test_request_body_budget_used_only_when_interview_has_none():
    """No interview answer at all (never answered, or parses to 0) ->
    falls back to the request body, with no conflict raised (there is
    nothing to reconcile against)."""
    resolution = resolve_budget_source(request_budget_raw="20,000 AED", interview_budget_raw=None)
    assert resolution["source"] == "request_body"
    assert resolution["budget_raw"] == "20,000 AED"
    assert resolution["conflict"] is None

    resolution_zero = resolve_budget_source(request_budget_raw="20,000 AED", interview_budget_raw="0")
    assert resolution_zero["source"] == "request_body"
    assert resolution_zero["conflict"] is None


def test_no_conflict_when_both_sources_effectively_agree():
    """Same amount expressed differently (whitespace/commas) must not be
    flagged as a disagreement — only a MEANINGFUL difference is a conflict."""
    resolution = resolve_budget_source(request_budget_raw="50000 AED", interview_budget_raw="50,000 AED")
    assert resolution["source"] == "interview"
    assert resolution["conflict"] is None


def test_neither_source_present_resolves_to_falsy_with_no_conflict():
    resolution = resolve_budget_source(request_budget_raw=None, interview_budget_raw=None)
    assert not resolution["budget_raw"]
    assert resolution["conflict"] is None


# ---------------------------------------------------------------------------
# Integration: the primary StrategyEngine path
# (app/engines/strategy.py:_build_ledger_for_request)
# ---------------------------------------------------------------------------

def test_engine_path_builds_the_ledger_from_the_interview_budget_not_the_stale_request_body(monkeypatch):
    """End-to-end through the REAL (non-mocked) ledger-building function:
    proves the deterministic numbers a user actually sees come from the
    interview's stated budget when the request body disagrees — not
    silently dropping the interview value, per the decision documented
    above."""
    import app.engines.strategy as strategy_mod

    data = {
        "brand_name": "Acme", "industry": "fitness",
        "budget": "10,000 AED",  # the stale/legacy request-body value
        "goals": "grow", "channels": "Meta",
        "target_market": "UAE",
        "interview_profile": {
            "budgets": {"monthly_budget": "80,000 AED"},  # the real, user-stated answer
        },
    }
    ledger, brand_geography, budget_resolution, channel_resolution = strategy_mod._build_ledger_for_request(data)

    assert budget_resolution["source"] == "interview"
    assert budget_resolution["conflict"] is not None
    expected_amount, _ = parse_budget_string("80,000 AED")
    assert ledger.total_budget == expected_amount
    # The stale request-body figure must NOT be what the ledger was built
    # from (that's the exact defect: the interview answer being silently
    # unreachable).
    stale_amount, _ = parse_budget_string("10,000 AED")
    assert ledger.total_budget != stale_amount


def test_engine_generate_strategy_surfaces_the_budget_conflict_without_dropping_either_value(monkeypatch):
    """Full generate_strategy() call (LLM mocked, no network) — proves the
    conflict warning and the interview-fed ledger both reach the object a
    caller actually returns to the user, not just the internal builder."""
    import app.engines.strategy as strategy_mod

    def _fake_nim_chat(model, messages, temperature=0.3, max_tokens=2048, timeout=60, extra=None):
        payload = {
            "strategy_title": "Test", "executive_summary": "x",
            "institutional_grounding": {"mena_adaptation": "x"},
            "week_by_week_actions": [], "channel_tactics": [], "content_pillars": [],
            "budget_breakdown": {}, "kpi_targets": {}, "quick_wins_first_week": [],
            "risk_factors": [], "competitor_gaps_to_exploit": [], "institutional_citations": [],
            "dominance_radar": {},
        }
        return {"choices": [{"message": {"content": json.dumps(payload)}}]}

    monkeypatch.setattr(strategy_mod, "_nim_chat", _fake_nim_chat)

    result = strategy_mod.strategy_engine.generate_strategy({
        "brand_name": "Acme", "industry": "fitness",
        "budget": "10,000 AED",
        "goals": "grow", "channels": "Meta", "target_market": "UAE",
        "interview_profile": {"budgets": {"monthly_budget": "80,000 AED"}},
    })

    assert result["_budget_resolution"]["source"] == "interview"
    assert "budget_conflict" in result
    assert result["budget_conflict"]["request_body_budget"] == "10,000 AED"
    assert result["budget_conflict"]["interview_budget"] == "80,000 AED"
    expected_amount, _ = parse_budget_string("80,000 AED")
    assert result["_ledger"]["total_budget"] == expected_amount


# ---------------------------------------------------------------------------
# Integration: the inline fallback (main.py:_build_ledger_for_strategy_request)
# ---------------------------------------------------------------------------

def test_inline_fallback_path_also_prefers_the_interview_budget():
    """Before this fix, main.py's inline fallback didn't even look at the
    interview's budget category at all (worse than the primary path, which
    at least fell back to it when the request body was empty) — this
    proves the mirror path now agrees with the engine path."""
    import os
    os.environ.setdefault("SUPABASE_URL", "https://stub.supabase.co")
    os.environ.setdefault("SUPABASE_SECRET_KEY", "stub")
    os.environ.setdefault("NVIDIA_API_KEY", "stub")
    os.environ.setdefault("NEXT_PUBLIC_SUPABASE_URL", "https://stub.supabase.co")
    os.environ.setdefault("NEXT_PUBLIC_SUPABASE_ANON_KEY", "stub")
    os.environ.setdefault("DODO_PAYMENTS_API_KEY", "stub")
    os.environ.setdefault("DODO_PAYMENTS_WEBHOOK_SECRET", "stub")
    import pytest
    main = pytest.importorskip(
        "main", reason="main.py runtime deps (fastapi/openai/supabase) not installed here")

    req = main.StrategyRequest(
        brand_name="Acme", industry="fitness", budget="10,000 AED", goals="grow",
        target_market="UAE",
    )
    interview_ctx = {"budgets": {"monthly_budget": "80,000 AED"}}

    ledger, brand_geography, budget_resolution, channel_resolution = main._build_ledger_for_strategy_request(req, interview_ctx)

    assert budget_resolution["source"] == "interview"
    assert budget_resolution["conflict"] is not None
    expected_amount, _ = parse_budget_string("80,000 AED")
    assert ledger.total_budget == expected_amount


# ---------------------------------------------------------------------------
# Channel-side twin of the above: precedence between a Strategy Engine
# request's own `channels` field and the onboarding interview's
# `channels.active_channels` answer.
#
# THE GAP (identical shape to the budget bug): StrategyRequest.channels
# (main.py) carries a non-empty DEFAULT ("Instagram, TikTok, LinkedIn")
# mirrored by Frontend/app/(dashboard)/strategy-engine/page.tsx's initial
# form state, so `channel_names = _split(data.get("channels")) or
# _split(channels_cat.get("active_channels"))` almost never fell through to
# the interview's deliberate active_channels answer -- the request's
# channels field is essentially never empty in practice.
#
# THE FIX (documented in app/engines/plan_ledger.py:resolve_channel_source):
# the interview-derived active_channels now wins whenever present and
# non-trivial; a non-blocking `conflict` is raised (never silently dropped)
# when both are present and differ, surfaced as `channel_conflict` the same
# way `budget_conflict` is.
# ---------------------------------------------------------------------------

def test_interview_channels_win_over_a_differing_request_body_default():
    """The documented decision: when both are present and differ, the
    INTERVIEW active_channels is what feeds the ledger's channel mix --
    never silently dropped in favor of the (almost-always-present) request
    body default."""
    resolution = resolve_channel_source(
        request_channels_raw="Instagram, TikTok, LinkedIn",  # the ever-present frontend default
        interview_active_channels_raw="Google Search, Email",  # what the user actually stated
    )
    assert resolution["source"] == "interview"
    assert resolution["channels"] == ["Google Search", "Email"]
    assert resolution["conflict"] is not None
    assert resolution["conflict"]["type"] == "strategy_channel_source_conflict"
    assert resolution["conflict"]["chosen_source"] == "interview"
    # Neither value is silently lost — both are still visible in the
    # warning object for the user to confirm/correct.
    assert resolution["conflict"]["request_body_channels"] == "Instagram, TikTok, LinkedIn"
    assert resolution["conflict"]["interview_channels"] == "Google Search, Email"


def test_request_body_channels_used_only_when_interview_has_none():
    """No interview active_channels answer at all -> falls back to the
    request body, with no conflict raised (nothing to reconcile against)."""
    resolution = resolve_channel_source(request_channels_raw="Meta, TikTok", interview_active_channels_raw=None)
    assert resolution["source"] == "request_body"
    assert resolution["channels"] == ["Meta", "TikTok"]
    assert resolution["conflict"] is None

    resolution_empty = resolve_channel_source(request_channels_raw="Meta, TikTok", interview_active_channels_raw="")
    assert resolution_empty["source"] == "request_body"
    assert resolution_empty["conflict"] is None


def test_no_channel_conflict_when_both_sources_agree_as_sets():
    """Same channels in a different order/case must not be flagged as a
    disagreement — only an actual difference in the set of channels is a
    conflict."""
    resolution = resolve_channel_source(
        request_channels_raw="meta, TikTok",
        interview_active_channels_raw="TikTok, Meta",
    )
    assert resolution["source"] == "interview"
    assert resolution["conflict"] is None


def test_neither_channel_source_present_resolves_to_empty_with_no_conflict():
    resolution = resolve_channel_source(request_channels_raw=None, interview_active_channels_raw=None)
    assert resolution["channels"] == []
    assert resolution["conflict"] is None


def test_engine_path_builds_channel_mix_from_interview_channels_not_the_stale_default(monkeypatch):
    """End-to-end through the REAL (non-mocked) ledger-building function:
    proves the deterministic channel mix a user actually sees comes from
    the interview's stated active_channels when the request body's
    (default-populated) channels field disagrees."""
    import app.engines.strategy as strategy_mod

    data = {
        "brand_name": "Acme", "industry": "fitness",
        "budget": "50,000 AED",
        "goals": "grow",
        "channels": "Instagram, TikTok, LinkedIn",  # the ever-present frontend default
        "target_market": "UAE",
        "interview_profile": {
            "channels": {"active_channels": "Google Search, Email"},  # the real, user-stated answer
        },
    }
    ledger, brand_geography, budget_resolution, channel_resolution = strategy_mod._build_ledger_for_request(data)

    assert channel_resolution["source"] == "interview"
    assert channel_resolution["conflict"] is not None
    assert set(ledger.channel_mix.keys()) == {"google_search", "email"}


def test_engine_generate_strategy_surfaces_the_channel_conflict_without_dropping_either_value(monkeypatch):
    """Full generate_strategy() call (LLM mocked, no network) — proves the
    channel conflict warning and the interview-fed channel mix both reach
    the object a caller actually returns to the user."""
    import app.engines.strategy as strategy_mod

    def _fake_nim_chat(model, messages, temperature=0.3, max_tokens=2048, timeout=60, extra=None):
        payload = {
            "strategy_title": "Test", "executive_summary": "x",
            "institutional_grounding": {"mena_adaptation": "x"},
            "week_by_week_actions": [], "channel_tactics": [], "content_pillars": [],
            "budget_breakdown": {}, "kpi_targets": {}, "quick_wins_first_week": [],
            "risk_factors": [], "competitor_gaps_to_exploit": [], "institutional_citations": [],
            "dominance_radar": {},
        }
        return {"choices": [{"message": {"content": json.dumps(payload)}}]}

    monkeypatch.setattr(strategy_mod, "_nim_chat", _fake_nim_chat)

    result = strategy_mod.strategy_engine.generate_strategy({
        "brand_name": "Acme", "industry": "fitness",
        "budget": "50,000 AED",
        "goals": "grow",
        "channels": "Instagram, TikTok, LinkedIn",
        "target_market": "UAE",
        "interview_profile": {"channels": {"active_channels": "Google Search, Email"}},
    })

    assert result["_channel_resolution"]["source"] == "interview"
    assert "channel_conflict" in result
    assert result["channel_conflict"]["request_body_channels"] == "Instagram, TikTok, LinkedIn"
    assert result["channel_conflict"]["interview_channels"] == "Google Search, Email"
    assert set(result["_ledger"]["channel_mix"].keys()) == {"google_search", "email"}


# ---------------------------------------------------------------------------
# Integration: the inline fallback also prefers the interview channels
# (main.py:_build_ledger_for_strategy_request)
# ---------------------------------------------------------------------------

def test_inline_fallback_path_also_prefers_the_interview_channels():
    """Before this fix, main.py's inline fallback had the identical
    `_split(req.channels) or _split(...)` gap as the engine path — this
    proves the mirror path now agrees with the engine path."""
    import os
    os.environ.setdefault("SUPABASE_URL", "https://stub.supabase.co")
    os.environ.setdefault("SUPABASE_SECRET_KEY", "stub")
    os.environ.setdefault("NVIDIA_API_KEY", "stub")
    os.environ.setdefault("NEXT_PUBLIC_SUPABASE_URL", "https://stub.supabase.co")
    os.environ.setdefault("NEXT_PUBLIC_SUPABASE_ANON_KEY", "stub")
    os.environ.setdefault("DODO_PAYMENTS_API_KEY", "stub")
    os.environ.setdefault("DODO_PAYMENTS_WEBHOOK_SECRET", "stub")
    import pytest
    main = pytest.importorskip(
        "main", reason="main.py runtime deps (fastapi/openai/supabase) not installed here")

    req = main.StrategyRequest(
        brand_name="Acme", industry="fitness", budget="50,000 AED", goals="grow",
        target_market="UAE", channels="Instagram, TikTok, LinkedIn",
    )
    interview_ctx = {"channels": {"active_channels": "Google Search, Email"}}

    ledger, brand_geography, budget_resolution, channel_resolution = main._build_ledger_for_strategy_request(req, interview_ctx)

    assert channel_resolution["source"] == "interview"
    assert channel_resolution["conflict"] is not None
    assert set(ledger.channel_mix.keys()) == {"google_search", "email"}
