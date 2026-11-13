"""
Round 3 audit (Part B.1) — the Revenue Impact Simulator must return a
result for the Gymshark pilot on 20 consecutive runs, including with the
primary provider disabled.

This is a mocked-network-boundary proof (no real API keys/egress in this
sandbox — see audit/round3/market-opportunity-root-cause.md for why a live
20-run proof against the real NVIDIA/Groq/OpenRouter accounts could not be
attempted here). It proves the CODE PATH is now deterministic given a
healthy candidate pool: generation_gateway.run() against
_gateway_candidates(), with the full provider set (including the two new
Round 3 rotation keys when configured), never the old brittle
chat_with_fallback + bare regex/json.loads parse that failed on any
malformed response with zero repair attempt.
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


@pytest.fixture(autouse=True)
def _owns_the_pilot_brand(monkeypatch):
    """W7: the simulator resolves the brand through the one brand resolver;
    these tests run without a database, so ownership and the profile are stubbed."""
    async def _owned(user):
        return ["b84f3c7a-91d2-4e89-b210-6c9a3f5a1101"]

    async def _profile(brand_id, owner_id):
        return {"brand_name": "Gymshark", "industry": "Apparel", "audience_geographic": ["UK", "US", "UAE"]}

    async def _no_ledger(owner_id, brand_name):
        return None

    monkeypatch.setattr(main, "_owned_brand_ids", _owned)
    monkeypatch.setattr(main, "_load_brand_profile", _profile)
    monkeypatch.setattr(main, "_load_latest_strategy_ledger", _no_ledger)


def _gymshark_simulate_req():
    return main.SimulateRequest(
        opportunity_title="Gymshark UAE Flagship Launch",
        investment_aed=50000, timeframe_months=6,
        brand_id="b84f3c7a-91d2-4e89-b210-6c9a3f5a1101",
        current_revenue_aed=120000,
    )


def _valid_simulation_json():
    import json
    return json.dumps({
        "projected_revenue_aed": 185000, "roi_percentage": 42, "payback_months": 5,
        "cac_impact": "-8%", "ltv_impact": "+12%",
        "confidence_interval": {"low": 150000, "high": 220000},
        "monthly_breakdown": [{"month": i, "revenue": 10000 * i, "cumulative_roi": i * 2}
                               for i in range(1, 7)],
        "risk_factors": ["Seasonal demand swings", "Competitor response"],
    })


def test_20_consecutive_runs_all_succeed_with_a_healthy_pool(monkeypatch):
    """Simulates 20 consecutive user clicks. Every run must succeed, and
    none may ever fabricate a result -- each one goes through the real
    route function and generation_gateway.run()."""
    monkeypatch.setattr(main, "_alt_providers", lambda: [
        ("groq", "https://api.groq.com/openai/v1", "stub-key", "stub-model"),
    ])

    # `_alt_chat` is a plain (sync) function in main.py — it is invoked via
    # `run_in_executor`, never awaited directly — so the test double must
    # also be sync, or the executor just hands back an unawaited coroutine
    # object instead of the text (a real bug this double would otherwise
    # mask rather than exercise).
    def _alt_ok(prov, messages, max_tokens=1024):
        return _valid_simulation_json()
    monkeypatch.setattr(main, "_alt_chat", _alt_ok)

    async def _nvidia_ok(model, messages, temperature=0.3, max_tokens=1024, extra_body=None):
        return _valid_simulation_json()
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_ok)

    successes = 0
    for i in range(20):
        result = run(main.market_opportunity_simulate(
            _gymshark_simulate_req(), current_user={"id": "pilot-gymshark"}))
        assert result["success"] is True, f"run {i + 1}/20 failed: {result}"
        # W7: the simulator's numbers are computed from the Plan Ledger, not typed
        # by the model, so they no longer echo the stubbed model reply.
        assert result["projected_revenue_aed"] == result["revenue"] > 0
        assert result["roi"] == pytest.approx(
            (result["revenue"] * (1 - result["cogs_rate"]) - result["investment"]) / result["investment"], abs=1e-3)
        successes += 1
    assert successes == 20


def test_20_consecutive_runs_all_succeed_with_primary_provider_disabled(monkeypatch):
    """Part B.1's explicit second requirement: 20 consecutive successes
    with the PRIMARY provider disabled (every alt/Groq-OpenRouter candidate
    fails; only the NVIDIA backup models in _gateway_candidates() answer).
    This is exactly the scenario generation_gateway's per-candidate
    failover exists for."""
    monkeypatch.setattr(main, "_alt_providers", lambda: [
        ("groq", "https://api.groq.com/openai/v1", "stub-key", "stub-model"),
    ])

    def _alt_down(prov, messages, max_tokens=1024):
        raise RuntimeError("groq: primary provider disabled for this test")
    monkeypatch.setattr(main, "_alt_chat", _alt_down)

    # Primary NVIDIA model (MODEL_MAIN) also down -- only the backups
    # (MODEL_FAST, MODEL_DEEPSEEK_FAST) actually configured for this
    # endpoint answer, proving failover beyond just the alt-provider layer.
    async def _nvidia_primary_down_backups_ok(model, messages, temperature=0.3,
                                               max_tokens=1024, extra_body=None):
        if model == main.MODEL_MAIN:
            raise RuntimeError(f"{model}: primary provider disabled for this test")
        return _valid_simulation_json()
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_primary_down_backups_ok)

    successes = 0
    for i in range(20):
        result = run(main.market_opportunity_simulate(
            _gymshark_simulate_req(), current_user={"id": "pilot-gymshark"}))
        assert result["success"] is True, (
            f"run {i + 1}/20 failed with primary provider disabled: {result}"
        )
        assert "NOT COMPUTED" != result.get("disclosure")
        successes += 1
    assert successes == 20


def test_malformed_json_on_first_attempt_is_repaired_not_an_immediate_failure(monkeypatch):
    """The old implementation's bare `_re_sim.search` + `json.loads` had NO
    repair step: one malformed response from the model was an immediate,
    total failure even though the model DID answer. generation_gateway's
    one-automatic-repair-attempt must now recover from this instead."""
    attempts = {"n": 0}

    async def _first_malformed_then_valid(model, messages, temperature=0.3,
                                           max_tokens=1024, extra_body=None):
        attempts["n"] += 1
        if attempts["n"] == 1:
            return "Sure! Here's the analysis: projected_revenue_aed is about 185000 but I forgot the braces"
        return _valid_simulation_json()

    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _first_malformed_then_valid)

    result = run(main.market_opportunity_simulate(
        _gymshark_simulate_req(), current_user={"id": "pilot-gymshark"}))
    assert result["success"] is True
    assert attempts["n"] >= 2, "expected a repair/retry attempt after the first malformed response"
