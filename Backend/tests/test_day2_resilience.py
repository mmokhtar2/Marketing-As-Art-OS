"""
MAA OS — Day 2 test suite (plan step 2.1/2.3/2.6): resilience fallback chain,
per-model rate limiting, prompt cache, and complexity classification.
No network — call_fn / classifier call_fn are stubbed.
"""
from __future__ import annotations

import asyncio
import sys
import os

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from ml_infrastructure.resilience import (
    call_with_fallback,
    AllModelsFailedError,
    TokenBucket,
    ModelRateLimiter,
    PromptCache,
)
from ml_infrastructure.complexity_classifier import ComplexityClassifier
from ml_infrastructure.model_router import ModelRouter
from ml_infrastructure.config import ml_config


# ══════════════════════════════════════════════════════════════════════════════
# call_with_fallback
# ══════════════════════════════════════════════════════════════════════════════

class ForcedError(Exception):
    pass


@pytest.mark.asyncio
async def test_fallback_chain_triggers_on_forced_failure():
    """Primary model raises (simulated 500); chain[0] should be used instead."""
    calls = []

    async def call_fn(model, messages, temperature, max_tokens, extra_body):
        calls.append(model)
        if model == "primary-model":
            raise ForcedError("simulated 500")
        return {"text": f"ok from {model}"}

    result = await call_with_fallback(
        primary="primary-model",
        chain=["fallback-model-1", "fallback-model-2"],
        call_fn=call_fn,
        messages=[{"role": "user", "content": "hi"}],
        retries=0,
        use_cache=False,
    )
    assert result["model_used"] == "fallback-model-1"
    assert result["result"]["text"] == "ok from fallback-model-1"
    assert calls[0] == "primary-model"
    assert calls[1] == "fallback-model-1"


@pytest.mark.asyncio
async def test_fallback_chain_retries_before_moving_on():
    attempts_for_primary = []

    async def call_fn(model, messages, temperature, max_tokens, extra_body):
        if model == "primary-model":
            attempts_for_primary.append(1)
            raise ForcedError("timeout")
        return {"text": "ok"}

    result = await call_with_fallback(
        primary="primary-model",
        chain=["fallback-model"],
        call_fn=call_fn,
        messages=[{"role": "user", "content": "hi"}],
        retries=2,
        use_cache=False,
    )
    # 1 initial + 2 retries = 3 attempts against primary before falling back
    assert len(attempts_for_primary) == 3
    assert result["model_used"] == "fallback-model"


@pytest.mark.asyncio
async def test_all_models_failed_raises():
    async def call_fn(model, messages, temperature, max_tokens, extra_body):
        raise ForcedError("down")

    with pytest.raises(AllModelsFailedError):
        await call_with_fallback(
            primary="a", chain=["b", "c"], call_fn=call_fn,
            messages=[], retries=0, use_cache=False,
        )


@pytest.mark.asyncio
async def test_cache_hit_skips_call_fn():
    call_count = {"n": 0}

    async def call_fn(model, messages, temperature, max_tokens, extra_body):
        call_count["n"] += 1
        return {"text": "fresh"}

    cache = PromptCache(ttl_seconds=60)
    import ml_infrastructure.resilience as resilience_mod
    original_cache = resilience_mod.prompt_cache
    resilience_mod.prompt_cache = cache
    try:
        r1 = await call_with_fallback("m", [], call_fn, messages=[{"role": "user", "content": "x"}], use_cache=True)
        r2 = await call_with_fallback("m", [], call_fn, messages=[{"role": "user", "content": "x"}], use_cache=True)
        assert call_count["n"] == 1
        assert r2["cache_hit"] is True
    finally:
        resilience_mod.prompt_cache = original_cache


# ══════════════════════════════════════════════════════════════════════════════
# Token bucket / rate limiter
# ══════════════════════════════════════════════════════════════════════════════

@pytest.mark.asyncio
async def test_token_bucket_enforces_capacity():
    bucket = TokenBucket(capacity=2, period_seconds=60.0)
    assert await bucket.acquire() is True
    assert await bucket.acquire() is True
    assert await bucket.acquire() is False  # 3rd immediate call exhausts the bucket


@pytest.mark.asyncio
async def test_rate_limiter_is_per_model():
    limiter = ModelRateLimiter(capacity=1, period_seconds=60.0)
    assert await limiter.acquire("model-a", max_wait_seconds=0.1) is True
    assert await limiter.acquire("model-a", max_wait_seconds=0.1) is False
    # A different model has its own independent bucket
    assert await limiter.acquire("model-b", max_wait_seconds=0.1) is True


# ══════════════════════════════════════════════════════════════════════════════
# Complexity classifier
# ══════════════════════════════════════════════════════════════════════════════

@pytest.mark.asyncio
async def test_classifier_deep_task_type_heuristic():
    classifier = ComplexityClassifier(call_fn=None)
    label = await classifier.classify("Write a 12-week strategy", task_type="strategy")
    assert label == "deep"


@pytest.mark.asyncio
async def test_classifier_simple_task_type_heuristic():
    classifier = ComplexityClassifier(call_fn=None)
    label = await classifier.classify("Translate this line", task_type="translate")
    assert label == "simple"


@pytest.mark.asyncio
async def test_classifier_uses_model_when_call_fn_present():
    class FakeChoice:
        def __init__(self, content):
            self.message = type("M", (), {"content": content})()

    class FakeResponse:
        def __init__(self, content):
            self.choices = [FakeChoice(content)]

    async def fake_call_fn(model, messages, temperature, max_tokens, extra_body):
        assert model == "nvidia/nemotron-3-nano-30b-a3b"
        return FakeResponse("deep")

    classifier = ComplexityClassifier(call_fn=fake_call_fn)
    label = await classifier.classify("Some ambiguous long task description that needs judgement " * 5)
    assert label == "deep"


@pytest.mark.asyncio
async def test_classifier_falls_back_to_heuristic_on_model_error():
    async def failing_call_fn(model, messages, temperature, max_tokens, extra_body):
        raise ForcedError("model down")

    classifier = ComplexityClassifier(call_fn=failing_call_fn)
    label = await classifier.classify("x", task_type="strategy")
    assert label == "deep"  # heuristic still fires despite model failure


# ══════════════════════════════════════════════════════════════════════════════
# Champion/challenger routing (2.3)
# ══════════════════════════════════════════════════════════════════════════════

class FakeSupabase:
    def table(self, name):
        raise RuntimeError("not used in this test")


@pytest.mark.asyncio
async def test_champion_challenger_picks_real_second_model(monkeypatch):
    router = ModelRouter(FakeSupabase())
    router.routing_table = {
        "content": [("champion-model", 0.95), ("challenger-model", 0.80)],
    }
    router.last_refresh = __import__("datetime").datetime.now()  # skip refresh

    monkeypatch.setattr("random.random", lambda: 0.99)  # force challenger branch (>= 0.95 split)
    selected = await router.champion_challenger_split("content")
    assert selected == "challenger-model"

    monkeypatch.setattr("random.random", lambda: 0.10)  # force champion branch
    selected = await router.champion_challenger_split("content")
    assert selected == "champion-model"
