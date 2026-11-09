"""
Tests for Backend/app/services/generation_gateway.py (Round 2 audit, Part C2).

This module is intentionally provider-agnostic (no NVIDIA/Groq/OpenRouter
SDK calls, no FastAPI/Supabase imports), so these tests run against fake
`Candidate.call` coroutines only — no network, no stubbed env vars needed,
and no dependency on `main.py` importing successfully.
"""
import asyncio
import logging
import time

import pytest

from app.services import generation_gateway as gw


def _run(coro):
    return asyncio.get_event_loop_policy().new_event_loop().run_until_complete(coro)


def _ok_candidate(provider="p", model="m", text="hello", calls=None):
    async def _call(messages, max_tokens, temperature):
        if calls is not None:
            calls.append(1)
        return text
    return gw.Candidate(provider=provider, model=model, call=_call)


def _failing_candidate(provider="p", model="m", calls=None, exc_factory=None, delay=0.0):
    async def _call(messages, max_tokens, temperature):
        if calls is not None:
            calls.append(1)
        if delay:
            await asyncio.sleep(delay)
        raise (exc_factory() if exc_factory else RuntimeError(f"{provider}:{model} unavailable"))
    return gw.Candidate(provider=provider, model=model, call=_call)


# ---------------------------------------------------------------------------
# 1. Circuit breaker: opens after N failures, recovers after cooldown.
# ---------------------------------------------------------------------------

def test_circuit_breaker_opens_after_threshold_and_half_opens_after_cooldown():
    breaker = gw.CircuitBreaker(failure_threshold=2, cooldown_seconds=0.05)
    key = "unit-test-provider:unit-test-model"

    assert breaker.is_open(key) is False

    breaker.record_failure(key)
    assert breaker.is_open(key) is False, "must not open before reaching the threshold"

    breaker.record_failure(key)
    assert breaker.is_open(key) is True, "must open once the threshold is reached"

    time.sleep(0.06)
    assert breaker.is_open(key) is False, "cooldown elapsed — half-open trial must be allowed through"

    breaker.record_success(key)
    assert breaker.is_open(key) is False
    assert breaker._states[key].consecutive_failures == 0, "a success must reset the failure count"


def test_circuit_breaker_reopens_if_the_half_open_trial_also_fails():
    breaker = gw.CircuitBreaker(failure_threshold=1, cooldown_seconds=0.05)
    key = "flaky:model"

    breaker.record_failure(key)
    assert breaker.is_open(key) is True

    time.sleep(0.06)
    assert breaker.is_open(key) is False  # half-open trial window

    breaker.record_failure(key)  # the trial itself fails
    assert breaker.is_open(key) is True, "a failed half-open trial must re-open the breaker"


def test_run_skips_an_open_circuit_candidate_without_calling_it():
    breaker = gw.CircuitBreaker(failure_threshold=1, cooldown_seconds=10.0)
    calls: list = []
    candidate = _failing_candidate(provider="only", model="one", calls=calls)

    # First call: candidate is tried, fails, breaker opens (threshold=1).
    result1 = _run(gw.run([{"role": "user", "content": "hi"}], [candidate],
                          total_deadline=5.0, max_retries_per_candidate=0, breaker=breaker))
    assert result1.success is False
    assert len(calls) == 1

    # Second call: breaker is open and cooldown (10s) has not elapsed, so the
    # candidate must be skipped entirely -- call count must NOT increase.
    result2 = _run(gw.run([{"role": "user", "content": "hi"}], [candidate],
                          total_deadline=5.0, max_retries_per_candidate=0, breaker=breaker))
    assert result2.success is False
    assert len(calls) == 1, "an open-circuit candidate must be skipped, not invoked again"


# ---------------------------------------------------------------------------
# 2. Total deadline is respected regardless of candidate count.
# ---------------------------------------------------------------------------

def test_total_deadline_is_respected_with_four_plus_failing_candidates():
    """Four slow, always-failing candidates with a short total deadline must
    finish close to ONE deadline window, not sum to 4x the per-candidate
    delay -- proving the budget is shared across candidates, not
    per-model-times-N."""
    candidates = [
        _failing_candidate(provider=f"prov{i}", model=f"model{i}", delay=5.0)
        for i in range(5)
    ]

    async def _run_it():
        start = time.monotonic()
        result = await gw.run(
            [{"role": "user", "content": "hi"}], candidates,
            total_deadline=0.3, max_retries_per_candidate=0,
            breaker=gw.CircuitBreaker(),
        )
        return result, time.monotonic() - start

    result, elapsed = _run(_run_it())
    assert result.success is False
    assert elapsed < 1.0, (
        f"took {elapsed:.2f}s for 5 candidates each with a 5s delay and a 0.3s "
        f"total deadline -- the budget is not being shared across candidates"
    )


def test_total_deadline_stops_trying_further_candidates_once_exhausted():
    """A second, fast-failing candidate must not even be attempted once the
    shared deadline is already spent on the first one."""
    calls_a: list = []
    calls_b: list = []
    slow = _failing_candidate(provider="slow", model="a", calls=calls_a, delay=0.3)
    fast = _failing_candidate(provider="fast", model="b", calls=calls_b, delay=0.0)

    result = _run(gw.run(
        [{"role": "user", "content": "hi"}], [slow, fast],
        total_deadline=0.1, max_retries_per_candidate=0,
        breaker=gw.CircuitBreaker(),
    ))
    assert result.success is False
    assert len(calls_a) == 1
    assert len(calls_b) == 0, "deadline was already exhausted -- the second candidate must not be tried"


# ---------------------------------------------------------------------------
# 3. Malformed JSON triggers one repair attempt, then falls over.
# ---------------------------------------------------------------------------

def test_malformed_json_triggers_one_repair_attempt_then_falls_over():
    calls: list = []

    async def _always_malformed(messages, max_tokens, temperature):
        calls.append(messages)
        return "this is not json at all"

    candidate = gw.Candidate(provider="p", model="m", call=_always_malformed)
    validator = gw.make_json_validator(required_keys=("foo",))

    result = _run(gw.run(
        [{"role": "user", "content": "hi"}], [candidate],
        total_deadline=5.0, max_retries_per_candidate=0,
        schema_validator=validator, repair=True,
        breaker=gw.CircuitBreaker(),
    ))

    assert result.success is False
    assert result.disclosure == "NOT COMPUTED"
    # One normal attempt + exactly one repair attempt -- never more.
    assert len(calls) == 2, f"expected exactly one repair attempt, got {len(calls) - 1} repair call(s)"

    recent = [a for a in gw.recent_attempts(50) if a["correlation_id"] == result.correlation_id]
    outcomes = [a["outcome"] for a in recent]
    assert "malformed_output" in outcomes
    assert "repair_failed" in outcomes


def test_repair_success_is_returned_and_marked_repaired():
    attempt = {"n": 0}

    async def _bad_then_fixed(messages, max_tokens, temperature):
        attempt["n"] += 1
        if attempt["n"] == 1:
            return "not json"
        return '{"foo": "bar"}'

    candidate = gw.Candidate(provider="p", model="m", call=_bad_then_fixed)
    validator = gw.make_json_validator(required_keys=("foo",))

    result = _run(gw.run(
        [{"role": "user", "content": "hi"}], [candidate],
        total_deadline=5.0, max_retries_per_candidate=0,
        schema_validator=validator, repair=True,
    ))

    assert result.success is True
    assert result.repaired is True
    assert result.parsed == {"foo": "bar"}


def test_valid_json_on_first_try_is_not_repaired():
    async def _good(messages, max_tokens, temperature):
        return '{"foo": "bar"}'

    candidate = gw.Candidate(provider="p", model="m", call=_good)
    validator = gw.make_json_validator(required_keys=("foo",))

    result = _run(gw.run(
        [{"role": "user", "content": "hi"}], [candidate],
        total_deadline=5.0, schema_validator=validator,
    ))

    assert result.success is True
    assert result.repaired is False
    assert result.parsed == {"foo": "bar"}


# ---------------------------------------------------------------------------
# 4. A correlation id appears in the structured log for every attempt.
# ---------------------------------------------------------------------------

def test_correlation_id_present_for_every_attempt(caplog):
    calls: list = []
    failing = _failing_candidate(provider="p1", model="m1", calls=calls)
    succeeding = _ok_candidate(provider="p2", model="m2", text="hi there", calls=calls)

    with caplog.at_level(logging.INFO, logger="generation_gateway"):
        result = _run(gw.run(
            [{"role": "user", "content": "hi"}], [failing, succeeding],
            total_deadline=5.0, max_retries_per_candidate=0,
            breaker=gw.CircuitBreaker(),
        ))

    assert result.success is True
    cid = result.correlation_id
    assert cid

    # Every record this run wrote to the ring buffer carries the same id.
    recent = [a for a in gw.recent_attempts(50) if a["correlation_id"] == cid]
    assert len(recent) == 2, "expected one attempt record for the failing candidate and one for the succeeding one"
    for record in recent:
        assert record["correlation_id"] == cid
        assert record["provider"] in ("p1", "p2")
        assert "latency_ms" in record

    # And the correlation id shows up in the actual structured log lines too.
    cid_in_logs = [r for r in caplog.records if cid in r.getMessage()]
    assert len(cid_in_logs) >= 2


def test_failure_object_has_no_fabricated_fields():
    """On total failure the gateway must return the typed NOT-COMPUTED
    object -- never a result that looks like a successful generation."""
    failing = _failing_candidate(provider="only", model="one")

    result = _run(gw.run(
        [{"role": "user", "content": "hi"}], [failing],
        total_deadline=1.0, max_retries_per_candidate=0,
    ))

    d = result.to_dict()
    assert d["success"] is False
    assert d["disclosure"] == "NOT COMPUTED"
    assert "text" not in d
    assert "parsed" not in d


def test_no_candidates_configured_returns_clean_failure_not_a_hang():
    result = _run(gw.run([{"role": "user", "content": "hi"}], [], total_deadline=1.0))
    assert result.success is False
    assert result.disclosure == "NOT COMPUTED"


def test_run_raising_raises_gateway_exhausted_on_total_failure():
    failing = _failing_candidate(provider="only", model="one")
    with pytest.raises(gw.GatewayExhausted):
        _run(gw.run_raising(
            [{"role": "user", "content": "hi"}], [failing],
            total_deadline=1.0, max_retries_per_candidate=0,
        ))


# ---------------------------------------------------------------------------
# Failure classification helpers
# ---------------------------------------------------------------------------

def test_classify_exception_recognizes_common_shapes():
    class _HTTPError(Exception):
        def __init__(self, status_code):
            self.status_code = status_code

    assert gw.classify_exception(_HTTPError(429)) == gw.FailureKind.RATE_LIMIT
    assert gw.classify_exception(_HTTPError(401)) == gw.FailureKind.AUTH_OR_QUOTA
    assert gw.classify_exception(_HTTPError(503)) == gw.FailureKind.SERVER_ERROR
    assert gw.classify_exception(asyncio.TimeoutError()) == gw.FailureKind.TIMEOUT
    assert gw.classify_exception(RuntimeError("connection refused")) == gw.FailureKind.NETWORK_ERROR


def test_classify_output_flags_empty_and_refusal_and_truncated():
    assert gw.classify_output("") == gw.FailureKind.EMPTY_OUTPUT
    assert gw.classify_output("   ") == gw.FailureKind.EMPTY_OUTPUT
    assert gw.classify_output("I cannot assist with that request.") == gw.FailureKind.REFUSAL
    assert gw.classify_output("partial output", finish_reason="length") == gw.FailureKind.TRUNCATED
    assert gw.classify_output("a perfectly fine response") is None
