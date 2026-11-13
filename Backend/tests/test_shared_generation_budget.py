"""
Live-testing incident follow-up (2026-11-09): after the first root-cause
fix for the 504 on POST /api/audience/personas (the blocking auth
dependency, see test_auth_verify_timeout.py), a second, independent bug of
the SAME class was found by re-reading build_personas() itself:

THE GAP: /api/audience/personas's `_once()` helper (main.py) can be
called TWICE sequentially -- the initial attempt, then one correction
retry if `_validate_personas`/`_validate_input_distribution` flag
problems -- and each call used to get its own independent
`per_call_timeout=25.0` passed to `chat_with_fallback`. Worst case (both
calls use their full budget) was ~50s+ before this endpoint's own
`except asyncio.TimeoutError: raise HTTPException(504, ...)` ever fires.
The exact same shape exists in `_generate_with_tenant_guard` (shared by
/api/brand/analyze, max_attempts=2, and /api/swot/analyze,
max_attempts=3) -- worst case up to 3 * 25s = 75s for SWOT. Any
proxy/Render-level request timeout shorter than that would cut the
connection first with a bare infra-level 504, before the app's own honest
timeout message ever reaches the client -- indistinguishable from the
504 a live user hit on the Gymshark pilot.

THE FIX: both call sites now draw every attempt from ONE shared
wall-clock budget (_TOTAL_BUDGET / total_budget=25.0) and skip starting a
further attempt once too little of that budget remains
(_MIN_RETRY_BUDGET / the 8.0s floor in _generate_with_tenant_guard) --
shipping the best result obtained so far instead of risking a second
full-length call pushing the whole request past whatever the real infra
ceiling turns out to be.

These tests prove the skip actually fires (not just exists in a comment)
by controlling `time.monotonic()` directly -- no real sleeping, so the
suite stays fast -- and that the normal multi-attempt path is unchanged
when the budget is NOT under pressure (regression check against the
existing test_build_personas_regenerates_when_one_category_dominates in
test_brand_dna_audience_remediation.py, which already asserts exactly 2
calls happen in the healthy-budget case).
"""
import asyncio
import json as _json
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
    monkeypatch.setattr(main, "log_event", lambda *a, **k: None)
    return profile


def _frozen_clock(monkeypatch, start: float = 1_000.0):
    """Replace time.monotonic() everywhere main.py sees it with a
    controllable fake clock, so tests can simulate elapsed wall time
    without any real sleeping."""
    clock = {"t": start}
    monkeypatch.setattr(main.time, "monotonic", lambda: clock["t"])
    return clock


# ═════════════════════════════════════════════════════════════════════════
# build_personas() (/api/audience/personas) — the endpoint hit live.
# ═════════════════════════════════════════════════════════════════════════

def _dominating_persona_batch():
    return {"personas": [
        {"name": f"Persona{i}", "age": 25, "occupation": "x", "location": "UK",
         "device_behavior": "mobile", "motivations": ["m"], "objections": ["o"],
         "purchase_triggers": ["t"], "pain_points": ["sizing"], "ranked_channels": ["Instagram"],
         "price_tier": "mid-market", "content_preferences": "video", "messaging_angle": "x",
         "day_in_the_life": "y",
         "inputs_used": ["Pain points", "Channels", "Geographic markets"]}
        for i in range(5)
    ]}


def test_build_personas_skips_correction_retry_when_shared_budget_exhausted(monkeypatch):
    """The first attempt fails validation (one category dominates, see
    _validate_input_distribution), which would normally trigger a
    correction retry. Here the first attempt is simulated to have
    consumed nearly the whole 25s shared budget (e.g. every provider was
    slow but still answered just under its own per_call_timeout) -- the
    retry must be skipped, and the (clamped) first result shipped with an
    honest warning, rather than risking a second ~25s call."""
    profile = {"brand_name": "Gymshark", "target_market": "18-34"}
    monkeypatch.setattr(main, "ENGINE_TIME_BUDGET", 25.0)  # this test models a 25s budget; production default is 55s
    _no_op_profile(monkeypatch, profile=profile)
    clock = _frozen_clock(monkeypatch)

    call_count = {"n": 0}

    async def _fake_chat(messages, **kwargs):
        call_count["n"] += 1
        clock["t"] += 24.0  # consumes nearly all of the 25s shared budget
        return _json.dumps(_dominating_persona_batch())
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)

    req = main.AudienceRequest(
        industry="E-Commerce & Retail", product_service="activewear",
        target_description="young athletes 18-34",
        customer_drivers=["Desire for status"], geographic=["United Kingdom"],
        channels=["Social media"],
    )
    result = run(main.build_personas(req, current_user={"id": "user-gymshark"}))

    assert call_count["n"] == 1, "no correction retry should start once the shared budget is exhausted"
    assert any("budget" in w.lower() for w in result["validation_warnings"]), (
        f"expected a budget-skip warning, got: {result['validation_warnings']}")


def test_build_personas_still_retries_once_when_budget_is_healthy(monkeypatch):
    """Regression guard: when the first attempt is fast (plenty of shared
    budget left), a validation failure must still trigger exactly one
    correction retry, same as before this fix."""
    profile = {"brand_name": "Gymshark", "target_market": "18-34"}
    _no_op_profile(monkeypatch, profile=profile)
    clock = _frozen_clock(monkeypatch)

    call_count = {"n": 0}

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
        clock["t"] += 0.01  # fast provider response -- budget barely touched
        return _json.dumps(_dominating_persona_batch() if call_count["n"] == 1 else _balanced_batch())
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)

    req = main.AudienceRequest(
        industry="E-Commerce & Retail", product_service="activewear",
        target_description="young athletes 18-34",
        customer_drivers=["Desire for status"], geographic=["United Kingdom"],
        channels=["Social media"],
    )
    result = run(main.build_personas(req, current_user={"id": "user-gymshark"}))

    assert call_count["n"] == 2, "a dominating category on the first attempt must still trigger one retry"
    assert result["input_distribution_warnings"] == []


# ═════════════════════════════════════════════════════════════════════════
# _generate_with_tenant_guard() — shared by /api/brand/analyze
# (max_attempts=2) and /api/swot/analyze (max_attempts=3).
# ═════════════════════════════════════════════════════════════════════════

def test_tenant_guard_skips_further_attempts_when_shared_budget_exhausted(monkeypatch):
    clock = _frozen_clock(monkeypatch)
    call_count = {"n": 0}

    async def _always_violating_generate(timeout):
        call_count["n"] += 1
        clock["t"] += 24.0  # each simulated attempt eats nearly the whole budget
        return {"some": "result"}

    def _force_violation(*a, **k):
        return ["forced violation for test"]
    monkeypatch.setattr(main, "_validate_tenant_output", _force_violation)

    result, violations = run(main._generate_with_tenant_guard(
        _always_violating_generate, "Acme", "user-1", "test_feature",
        max_attempts=3, total_budget=25.0))

    assert call_count["n"] == 1, "no second/third attempt should start once the shared budget is exhausted"
    assert violations == ["forced violation for test"]
    assert result == {"some": "result"}


def test_tenant_guard_still_retries_across_max_attempts_when_budget_is_healthy(monkeypatch):
    clock = _frozen_clock(monkeypatch)
    call_count = {"n": 0}

    async def _generate(timeout):
        call_count["n"] += 1
        clock["t"] += 0.01  # fast attempts -- budget barely touched
        return {"attempt": call_count["n"]}

    def _force_violation(*a, **k):
        return ["still violating"]
    monkeypatch.setattr(main, "_validate_tenant_output", _force_violation)

    result, violations = run(main._generate_with_tenant_guard(
        _generate, "Acme", "user-1", "test_feature", max_attempts=3, total_budget=25.0))

    assert call_count["n"] == 3, "every attempt should run when the shared budget is healthy throughout"
    assert violations == ["still violating"]


def test_tenant_guard_passes_remaining_budget_to_each_attempt(monkeypatch):
    """Each attempt must be told how much of the shared budget is left, so
    it can bound its own chat_with_fallback per_call_timeout accordingly —
    not a fixed ~25s regardless of how much time earlier attempts used."""
    clock = _frozen_clock(monkeypatch)
    timeouts_seen = []

    async def _generate(timeout):
        timeouts_seen.append(timeout)
        clock["t"] += 10.0
        return {"ok": True}

    def _force_violation(*a, **k):
        return ["violating"]
    monkeypatch.setattr(main, "_validate_tenant_output", _force_violation)

    run(main._generate_with_tenant_guard(
        _generate, "Acme", "user-1", "test_feature", max_attempts=2, total_budget=25.0))

    assert len(timeouts_seen) == 2
    assert timeouts_seen[0] == pytest.approx(25.0, abs=0.5)
    # Second attempt should see roughly 15s left (25 - 10), not a fresh 25s.
    assert timeouts_seen[1] == pytest.approx(15.0, abs=0.5)
