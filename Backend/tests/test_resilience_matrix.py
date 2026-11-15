"""
Round 2 audit, Part C5 — automated resilience test matrix.

Proves, with every external call mocked (no network, no real API keys),
that the gateway-backed/fallback-backed endpoints named in the completion
gate behave resiliently under provider failure:

    /api/sentiment/score              (app/services/generation_gateway.py)
    /api/automation/create-sequence   (app/services/generation_gateway.py)
    /api/content/generate             (chat_with_fallback, main.py)
    /api/market-opportunity/simulate  (app/services/generation_gateway.py — migrated
                                        in Round 3, Part B; was chat_with_fallback)
    /api/swot/analyze                 (chat_with_fallback, main.py)
    /api/brand/analyze (Brand DNA)    (chat_with_fallback, main.py)

Two different resilience architectures are exercised here, and tests are
written to the ACTUAL semantics of each rather than one assumed shape:

  * generation_gateway.run() (sentiment, automation, and — since Round 3's
    Part B migration — market-opportunity/simulate) tries candidates
    SEQUENTIALLY, with a circuit breaker, bounded retries, and one
    JSON-repair attempt per candidate before giving up on it. "primary /
    backup / second backup" maps directly onto candidate order.

  * chat_with_fallback() (content, swot, brand/analyze) RACES every
    candidate in one asyncio.gather and returns the first candidate, IN
    LIST ORDER, whose result is a non-empty string — it has no schema/JSON
    awareness at all. This matters: a malformed-but-non-empty response
    from the first-listed candidate is accepted as a "success" by
    chat_with_fallback itself, even if a later candidate in the same race
    would have returned valid JSON. The malformed-JSON failure only
    surfaces one layer up, when the caller's own `parse_json_response`
    rejects it — which is an honest, clean failure (never a crash, never a
    fabricated result), but it is NOT the same thing as "failing over to a
    backup that returns valid JSON", and this file says so explicitly
    rather than asserting a resilience property that the code does not
    have. market-opportunity/simulate used to be in this bucket too (see
    git history / audit/round3/market-opportunity-root-cause.md for why it
    was moved) -- its own schema_validator now gives it the sequential
    try-next-candidate-on-malformed-JSON property the other generation_
    gateway endpoints already have.

Patterns reused from the existing suite (not reinvented):
  - env-var stubs + `pytest.importorskip("main", ...)`             (every
    Backend/tests/test_*.py file)
  - calling the route coroutine function directly with a plain
    `current_user` dict, instead of a full TestClient               (test_
    tenant_isolation.py, test_resilience_fallback.py)
  - monkeypatching `main._alt_providers` / `main.call_nvidia_async` /
    `main._alt_chat` / `main.chat_with_fallback` directly             (test_
    resilience_fallback.py, test_tenant_isolation.py)
  - timing assertions bounding "all candidates fail" to close to one
    window, not the sum of per-candidate delays                      (test_
    generation_gateway.py, test_resilience_fallback.py)
"""
import asyncio
import json
import os
import time
import unittest.mock as mock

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


def _run(coro):
    return asyncio.get_event_loop_policy().new_event_loop().run_until_complete(coro)


@pytest.fixture(autouse=True)
def _reset_default_breaker():
    """generation_gateway.default_breaker is a process-wide singleton keyed
    by provider:model. Without a reset, failures recorded by one test's
    mocked candidates (e.g. 'nvidia:<MODEL_MAIN>') would bleed into the next
    test that happens to use the same model constant, making pass/fail
    depend on execution order. Reset before AND after every test in this
    module so it never leaks either direction."""
    gw.default_breaker.reset()
    yield
    gw.default_breaker.reset()


class _HTTPErr(Exception):
    """Generic exception carrying a `.status_code`, the shape
    generation_gateway.classify_exception() and chat_with_fallback's own
    provider SDKs both look for."""
    def __init__(self, status_code, msg=None):
        self.status_code = status_code
        super().__init__(msg or f"http {status_code}")


def _nvidia_dispatcher(behavior: dict, calls: dict = None, delay: float = 0.0):
    """Builds a `call_nvidia_async`-compatible async function. `behavior` maps
    model name -> one of "ok" / "fail_500" / "fail_429" / "fail_auth" /
    "fail_timeout" / "fail_malformed" / "fail_empty" / "fail_network", or a
    literal string to return as the "success" text."""
    async def _call(model, messages, temperature=0.3, max_tokens=1024, extra_body=None, client=None):
        if calls is not None:
            calls[model] = calls.get(model, 0) + 1
        if delay:
            await asyncio.sleep(delay)
        kind = behavior.get(model, "ok")
        if kind == "fail_500":
            raise _HTTPErr(500, f"{model}: upstream 500")
        if kind == "fail_429":
            raise _HTTPErr(429, f"{model}: rate limited")
        if kind == "fail_auth":
            raise _HTTPErr(401, f"{model}: unauthorized")
        if kind == "fail_timeout":
            raise asyncio.TimeoutError(f"{model}: timed out")
        if kind == "fail_network":
            raise RuntimeError(f"{model}: connection refused")
        if kind == "fail_malformed":
            return "this is not valid json at all, just prose"
        if kind == "fail_empty":
            return ""
        if kind == "ok":
            return '{"sentiment_score": 7, "sentiment_label": "Positive", "sequence_name": "seq", "steps": [{"step": 1}]}'
        return kind  # literal success text supplied by the test
    return _call


# ═══════════════════════════════════════════════════════════════════════════
# 1. /api/sentiment/score — app.services.generation_gateway, 3 NVIDIA
#    candidates in order: MODEL_MAIN (primary), MODEL_FAST (backup 1),
#    MODEL_DEEPSEEK_FAST (backup 2). Alt (Groq/OpenRouter) providers are
#    disabled for these tests via `_alt_providers` -> [] so the candidate
#    set is exactly the 3 NVIDIA models the endpoint configures, letting
#    "primary / backup 1 / backup 2" map onto a controllable, deterministic
#    sequence.
# ═══════════════════════════════════════════════════════════════════════════

def _sentiment_req():
    return main.SentimentRequest(brand_name="Gymshark", industry="E-Commerce", recent_mentions="great reviews")


def test_sentiment_happy_path_primary_succeeds(monkeypatch):
    """(a) happy path: primary provider succeeds, no failover needed."""
    calls = {}
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_MAIN: "ok"}, calls=calls))

    result = _run(main.score_sentiment(_sentiment_req(), current_user={"id": "user-gymshark"}))

    assert result["status"] == "SUCCESS"
    assert result["sentiment"]["sentiment_score"] == 7
    assert calls == {main.MODEL_MAIN: 1}, "backup models must not be called when the primary succeeds"


@pytest.mark.parametrize("failure_kind", [
    "fail_500", "fail_timeout", "fail_429", "fail_malformed", "fail_empty", "fail_auth",
])
def test_sentiment_primary_failure_kind_fails_over_to_backup(monkeypatch, failure_kind):
    """(b) primary returns 500 / times out / 429 / malformed JSON / empty
    text / auth-error -> a backup succeeds and the endpoint returns a valid
    result, never a hang and never an unhandled exception."""
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({
        main.MODEL_MAIN: failure_kind,
        main.MODEL_FAST: "ok",
        main.MODEL_DEEPSEEK_FAST: "ok",
    }))

    result = _run(main.score_sentiment(_sentiment_req(), current_user={"id": "user-gymshark"}))

    assert result["status"] == "SUCCESS"
    assert result["sentiment"]["sentiment_score"] == 7


def test_sentiment_primary_and_first_backup_fail_second_backup_succeeds(monkeypatch):
    """(c) primary AND first backup both fail -> second backup succeeds."""
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({
        main.MODEL_MAIN: "fail_500",
        main.MODEL_FAST: "fail_timeout",
        main.MODEL_DEEPSEEK_FAST: "ok",
    }))

    result = _run(main.score_sentiment(_sentiment_req(), current_user={"id": "user-gymshark"}))

    assert result["status"] == "SUCCESS"
    assert result["sentiment"]["sentiment_score"] == 7


def test_sentiment_all_providers_down_is_clean_typed_failure_and_then_recovers(monkeypatch):
    """(d) all providers down -> a clean, typed 502 "NOT COMPUTED" failure,
    never a crash, never a fabricated sentiment score -- and a SUBSEQUENT
    call, once providers are "restored", succeeds again (no persistent
    broken state such as a stuck-open circuit breaker)."""
    from fastapi import HTTPException

    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({
        main.MODEL_MAIN: "fail_500", main.MODEL_FAST: "fail_500", main.MODEL_DEEPSEEK_FAST: "fail_500",
    }))

    with pytest.raises(HTTPException) as exc_info:
        _run(main.score_sentiment(_sentiment_req(), current_user={"id": "user-gymshark"}))
    assert exc_info.value.status_code == 502
    assert exc_info.value.detail["disclosure"] == "NOT COMPUTED"
    assert "sentiment_score" not in str(exc_info.value.detail)

    # "Restore" the providers -- a fresh call must succeed, proving the
    # all-down run left no broken state behind (open circuit, poisoned
    # cache, etc.) for the next request.
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_MAIN: "ok"}))
    result = _run(main.score_sentiment(_sentiment_req(), current_user={"id": "user-gymshark"}))
    assert result["status"] == "SUCCESS"


def test_sentiment_all_down_wall_clock_is_bounded_not_hanging(monkeypatch):
    """(e) all-down sequence must stay bounded -- a handful of fast, failing
    attempts plus their small backoff windows, never anywhere close to the
    45s total_deadline the endpoint configures, and never an unbounded
    hang."""
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({
        main.MODEL_MAIN: "fail_500", main.MODEL_FAST: "fail_500", main.MODEL_DEEPSEEK_FAST: "fail_500",
    }, delay=0.02))

    async def _run_it():
        from fastapi import HTTPException
        start = time.monotonic()
        with pytest.raises(HTTPException):
            await main.score_sentiment(_sentiment_req(), current_user={"id": "user-gymshark"})
        return time.monotonic() - start

    elapsed = _run(_run_it())
    assert elapsed < 5.0, (
        f"all-down sentiment call took {elapsed:.2f}s -- expected a few fast "
        f"failures plus bounded backoff, nowhere near the 45s total_deadline"
    )


def test_sentiment_oversized_input_is_sent_unmodified_no_trimming_exists(monkeypatch):
    """(f) honest check of actual behavior: SentimentRequest.recent_mentions
    has no max_length and score_sentiment performs no truncation/chunking
    before embedding it in the prompt. This test proves that (not a
    fabricated 'trims large input' feature) -- the resilience property that
    DOES hold is that the call still completes, bounded by the gateway's
    total_deadline, same as any other request; a true provider-side
    context-window rejection would surface as one of the ordinary failure
    kinds already covered by test_sentiment_primary_failure_kind_fails_over_
    to_backup, which already proves failover works for exactly that case."""
    captured_messages = {}

    async def _capture(model, messages, temperature=0.3, max_tokens=1024, extra_body=None):
        captured_messages["messages"] = messages
        return '{"sentiment_score": 5, "sentiment_label": "Neutral"}'

    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _capture)

    huge_mentions = "x" * 500_000
    req = main.SentimentRequest(brand_name="Gymshark", industry="E-Commerce", recent_mentions=huge_mentions)
    result = _run(main.score_sentiment(req, current_user={"id": "user-gymshark"}))

    assert result["status"] == "SUCCESS"
    sent_prompt = captured_messages["messages"][-1]["content"]
    assert huge_mentions in sent_prompt, (
        "GAP (documented, not fixed here): score_sentiment performs no size "
        "limiting -- the full oversized input is forwarded to the provider "
        "verbatim"
    )


def test_sentiment_duplicate_rapid_calls_each_trigger_their_own_generation_known_gap(monkeypatch):
    """(g) idempotency gap, documented honestly: SentimentRequest has no
    idempotency key and score_sentiment has no dedup/in-flight-coalescing
    logic, so two rapid, identical calls (simulated here with
    asyncio.gather, the way the task asks concurrent tenant calls to be
    tested) each trigger their OWN provider call -- there is no caching or
    coalescing to assert on, and this test proves that absence rather than
    inventing a passing idempotency test for a feature that doesn't exist."""
    calls = {"n": 0}

    async def _count(model, messages, temperature=0.3, max_tokens=1024, extra_body=None):
        calls["n"] += 1
        return '{"sentiment_score": 7, "sentiment_label": "Positive"}'

    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _count)

    async def _run_both():
        req = _sentiment_req()
        return await asyncio.gather(
            main.score_sentiment(req, current_user={"id": "user-gymshark"}),
            main.score_sentiment(req, current_user={"id": "user-gymshark"}),
        )

    r1, r2 = _run(_run_both())
    assert r1["status"] == "SUCCESS" and r2["status"] == "SUCCESS"
    assert calls["n"] == 2, (
        "GAP (documented, not fixed here): no idempotency/dedup exists, so "
        "two identical concurrent calls make two independent provider calls"
    )


# ═══════════════════════════════════════════════════════════════════════════
# 2. /api/automation/create-sequence — generation_gateway, 2 NVIDIA
#    candidates only: MODEL_AUTOMATION (primary), MODEL_FAST (the only
#    backup). Scenario (c) ("primary AND first backup both fail -> SECOND
#    backup succeeds") does not apply here -- there is no second backup
#    configured for this endpoint; this is recorded as N/A in
#    matrix-results.md, not faked.
# ═══════════════════════════════════════════════════════════════════════════

def _automation_req():
    return main.AutomationRequest(campaign_name="Launch", goals="awareness", budget="5000", platforms="Instagram")


def test_automation_happy_path_primary_succeeds(monkeypatch):
    """(a) happy path."""
    calls = {}
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_AUTOMATION: "ok"}, calls=calls))

    result = _run(main.create_automation(_automation_req(), current_user={"id": "user-gymshark"}))

    assert result["status"] == "SUCCESS"
    assert result["sequence"]["sequence_name"] == "seq"
    assert calls == {main.MODEL_AUTOMATION: 1}


@pytest.mark.parametrize("failure_kind", [
    "fail_500", "fail_timeout", "fail_429", "fail_malformed", "fail_empty", "fail_auth",
])
def test_automation_primary_failure_kind_fails_over_to_only_backup(monkeypatch, failure_kind):
    """(b) primary fails each way -> the one configured backup succeeds."""
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({
        main.MODEL_AUTOMATION: failure_kind, main.MODEL_FAST: "ok",
    }))

    result = _run(main.create_automation(_automation_req(), current_user={"id": "user-gymshark"}))
    assert result["status"] == "SUCCESS"


def test_automation_all_providers_down_is_clean_typed_failure_and_then_recovers(monkeypatch):
    """(d) all down -> clean 502 NOT COMPUTED; then recovers.

    FINDING surfaced by this test: MODEL_AUTOMATION and MODEL_FAST both
    default to the identical underlying model string ("openai/gpt-oss-20b"),
    so generation_gateway's circuit breaker -- keyed by "provider:model" --
    treats them as the SAME key. A real outage therefore opens one breaker
    that blocks BOTH of this endpoint's candidates at once, and recovery is
    gated by the breaker's cooldown (30s by default), not by the provider
    simply coming back -- unlike /api/sentiment/score, whose 3 candidates
    are 3 genuinely different underlying models/keys. The explicit
    `default_breaker.reset()` below stands in for that 30s cooldown elapsing
    (this suite does not sleep 30s to prove the same point); it does not
    change the finding that automation's "primary" and "backup" are not
    actually diverse providers today.
    """
    from fastapi import HTTPException

    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({
        main.MODEL_AUTOMATION: "fail_500", main.MODEL_FAST: "fail_500",
    }))

    with pytest.raises(HTTPException) as exc_info:
        _run(main.create_automation(_automation_req(), current_user={"id": "user-gymshark"}))
    assert exc_info.value.status_code == 502
    assert exc_info.value.detail["disclosure"] == "NOT COMPUTED"

    gw.default_breaker.reset()  # stand-in for the breaker's cooldown elapsing
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_AUTOMATION: "ok"}))
    result = _run(main.create_automation(_automation_req(), current_user={"id": "user-gymshark"}))
    assert result["status"] == "SUCCESS"


def test_automation_all_down_wall_clock_is_bounded(monkeypatch):
    """(e) bounded wall-clock, not a hang."""
    from fastapi import HTTPException

    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({
        main.MODEL_AUTOMATION: "fail_500", main.MODEL_FAST: "fail_500",
    }, delay=0.02))

    async def _run_it():
        start = time.monotonic()
        with pytest.raises(HTTPException):
            await main.create_automation(_automation_req(), current_user={"id": "user-gymshark"})
        return time.monotonic() - start

    elapsed = _run(_run_it())
    assert elapsed < 5.0


def test_automation_oversized_input_is_sent_unmodified_no_trimming_exists(monkeypatch):
    """(f) honest gap check, same shape as sentiment's."""
    captured = {}

    async def _capture(model, messages, temperature=0.3, max_tokens=1024, extra_body=None):
        captured["messages"] = messages
        return '{"sequence_name": "s", "steps": [{"step": 1}]}'

    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _capture)

    huge_goals = "y" * 500_000
    req = main.AutomationRequest(campaign_name="Launch", goals=huge_goals, budget="5000", platforms="Instagram")
    result = _run(main.create_automation(req, current_user={"id": "user-gymshark"}))

    assert result["status"] == "SUCCESS"
    assert huge_goals in captured["messages"][-1]["content"]


def test_automation_duplicate_rapid_calls_each_trigger_their_own_generation_known_gap(monkeypatch):
    """(g) idempotency gap, documented honestly -- same as sentiment's."""
    calls = {"n": 0}

    async def _count(model, messages, temperature=0.3, max_tokens=1024, extra_body=None):
        calls["n"] += 1
        return '{"sequence_name": "s", "steps": [{"step": 1}]}'

    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _count)

    async def _run_both():
        req = _automation_req()
        return await asyncio.gather(
            main.create_automation(req, current_user={"id": "user-gymshark"}),
            main.create_automation(req, current_user={"id": "user-gymshark"}),
        )

    r1, r2 = _run(_run_both())
    assert r1["status"] == "SUCCESS" and r2["status"] == "SUCCESS"
    assert calls["n"] == 2, "GAP: no idempotency/dedup exists for this endpoint either"


# ═══════════════════════════════════════════════════════════════════════════
# 3. chat_with_fallback-based endpoints — shared setup.
#
# chat_with_fallback races every alt provider + every listed NVIDIA model in
# ONE asyncio.gather and returns the first-in-list-order candidate whose
# result is a non-empty string. There is no per-candidate circuit breaker,
# no retry, and -- the key architectural difference from
# generation_gateway -- NO schema/JSON validation at this layer: a
# malformed-but-non-empty response from whichever candidate is listed first
# is accepted as "the" result.
# ═══════════════════════════════════════════════════════════════════════════

def _alt_provider_tuple(name, model="fake-alt-model"):
    return (name, f"https://{name}.example", "fake-key", model)


def test_chat_with_fallback_accepts_first_listed_malformed_success_over_a_later_valid_one(monkeypatch):
    """Architectural finding, proven directly against chat_with_fallback
    (used by SWOT/Brand DNA/Content/Market-Opportunity-Simulate): a
    malformed-but-non-empty response from the FIRST-LISTED candidate wins
    even though a LATER candidate in the very same race would have
    returned valid JSON. This is why 'malformed JSON' does not get the same
    failover treatment on these four endpoints that it gets on
    generation_gateway-backed endpoints (sentiment/automation) -- there is
    no schema awareness in chat_with_fallback at all. Documented as a gap
    in matrix-results.md, not silently treated as "equivalent" resilience."""
    def _fake_alt_chat_executor(prov, messages, max_tokens=1024):
        # NOTE: _alt_chat is a SYNC function run via loop.run_in_executor by
        # chat_with_fallback -- it must not be a coroutine function, or the
        # executor just hands back an un-awaited coroutine object.
        return "not valid json, just prose"

    monkeypatch.setattr(main, "_alt_providers", lambda: [_alt_provider_tuple("alt1")])
    monkeypatch.setattr(main, "_alt_chat", _fake_alt_chat_executor)
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_MAIN: '{"ok": true}'}))

    text = _run(main.chat_with_fallback(
        [{"role": "user", "content": "hi"}], models=(main.MODEL_MAIN,), per_call_timeout=5.0,
    ))
    assert text == "not valid json, just prose", (
        "chat_with_fallback picked the first-listed candidate's malformed "
        "text instead of the later, well-formed NVIDIA response -- proving "
        "it has no JSON/schema awareness"
    )


# ═══════════════════════════════════════════════════════════════════════════
# 4. /api/swot/analyze
# ═══════════════════════════════════════════════════════════════════════════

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


from tests._swot_fixture import complete as _complete_swot  # noqa: E402

GYMSHARK_SWOT = _complete_swot(GYMSHARK_SWOT, "Gymshark")  # W10 contract


def _swot_no_op(monkeypatch):
    async def _load(*a, **k):
        return {}
    async def _save(*a, **k):
        return {}
    async def _get_or_create(owner_id, name_hint=""):
        return f"brand-{owner_id}"
    async def _verify(*a, **k):
        return None
    async def _fetch(url, max_chars=2500):
        return {"url": url, "fetched": False, "text": "", "reason": "stubbed in test"}
    monkeypatch.setattr(main, "_load_brand_profile", _load)
    monkeypatch.setattr(main, "_save_brand_profile", _save)
    monkeypatch.setattr(main, "_get_or_create_brand_id", _get_or_create)
    monkeypatch.setattr(main, "_verify_brand_owner", _verify)
    monkeypatch.setattr(main, "_fetch_public_page_text", _fetch)
    monkeypatch.setattr(main, "db_upsert_async", _save)
    monkeypatch.setattr(main, "supabase_request", lambda *a, **k: None)
    monkeypatch.setattr(main, "log_event", lambda *a, **k: None)


def _swot_req():
    return main.SWOTRequest(brand_name="Gymshark", industry="Testing",
                             competitors=[{"name": "Lululemon", "url": ""}])


def test_swot_happy_path_primary_candidate_succeeds(monkeypatch):
    """(a) happy path."""
    _swot_no_op(monkeypatch)

    async def _fake_chat(messages, **kwargs):
        return json.dumps(GYMSHARK_SWOT)
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)

    result = _run(main.swot_analyze(_swot_req(), current_user={"id": "user-gymshark"}))
    assert "gymshark" in str(result["data"]).lower()


def test_swot_some_candidates_failing_still_succeeds_via_the_race(monkeypatch):
    """(b)/(c): proves the race tolerates some candidates failing as long as
    one (in this case the last-listed NVIDIA model) succeeds -- exercised at
    the chat_with_fallback layer directly, which is what swot_analyze calls."""
    monkeypatch.setattr(main, "_alt_providers", lambda: [_alt_provider_tuple("alt1"), _alt_provider_tuple("alt2")])

    def _failing_alt_chat(prov, messages, max_tokens=1024):
        raise RuntimeError(f"{prov[0]} unavailable")
    monkeypatch.setattr(main, "_alt_chat", _failing_alt_chat)
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({
        main.MODEL_MAIN: "fail_500", main.MODEL_FAST: "fail_timeout", main.MODEL_DEEPSEEK_FAST: json.dumps(GYMSHARK_SWOT),
    }))

    _swot_no_op(monkeypatch)
    result = _run(main.swot_analyze(_swot_req(), current_user={"id": "user-gymshark"}))
    assert "gymshark" in str(result["data"]).lower()


def test_swot_all_providers_down_is_clean_failure_never_a_crash_and_then_recovers(monkeypatch):
    """(d) all down -> honest failure (already the P0-A regression guard in
    test_tenant_isolation.py); this adds the "then recovers" half, proving
    no persistent broken state across calls."""
    _swot_no_op(monkeypatch)

    async def _always_fails(messages, **kwargs):
        raise main._FallbackExhausted(RuntimeError("all providers down"))
    monkeypatch.setattr(main, "chat_with_fallback", _always_fails)

    with pytest.raises(Exception):
        _run(main.swot_analyze(_swot_req(), current_user={"id": "user-gymshark"}))

    async def _now_succeeds(messages, **kwargs):
        return json.dumps(GYMSHARK_SWOT)
    monkeypatch.setattr(main, "chat_with_fallback", _now_succeeds)

    result = _run(main.swot_analyze(_swot_req(), current_user={"id": "user-gymshark"}))
    assert "gymshark" in str(result["data"]).lower()


def test_swot_all_down_wall_clock_is_bounded(monkeypatch):
    """(e) bounded wall-clock for an all-down race."""
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({
        main.MODEL_MAIN: "fail_500", main.MODEL_FAST: "fail_500", main.MODEL_DEEPSEEK_FAST: "fail_500",
    }, delay=0.05))
    _swot_no_op(monkeypatch)

    async def _run_it():
        start = time.monotonic()
        with pytest.raises(Exception):
            await main.swot_analyze(_swot_req(), current_user={"id": "user-gymshark"})
        return time.monotonic() - start

    elapsed = _run(_run_it())
    assert elapsed < 2.0, f"all-down SWOT race took {elapsed:.2f}s -- candidates are raced, not summed"


def test_swot_oversized_competitor_research_is_embedded_unmodified_no_trimming_exists(monkeypatch):
    """(f) honest check: the competitor research snippet is truncated to
    900 chars per competitor (`r["text"][:900]`, a real, existing limit),
    but the REQUEST's own free-text fields (brand_name/industry) are not
    size-limited at all. Proves the actual behavior rather than asserting a
    blanket "oversized input is handled" claim."""
    _swot_no_op(monkeypatch)
    captured = {}

    async def _fake_chat(messages, **kwargs):
        captured["prompt"] = messages[-1]["content"]
        return json.dumps(GYMSHARK_SWOT)
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)

    huge_industry = "z" * 200_000
    req = main.SWOTRequest(brand_name="Gymshark", industry=huge_industry,
                            competitors=[{"name": "Lululemon", "url": ""}])
    result = _run(main.swot_analyze(req, current_user={"id": "user-gymshark"}))
    assert "gymshark" in str(result["data"]).lower()
    assert huge_industry in captured["prompt"], (
        "GAP (documented, not fixed here): SWOTRequest.industry has no size "
        "limit and is embedded in the prompt unmodified"
    )


def test_swot_duplicate_rapid_calls_each_regenerate_known_gap(monkeypatch):
    """(g) idempotency gap for SWOT."""
    _swot_no_op(monkeypatch)
    calls = {"n": 0}

    async def _fake_chat(messages, **kwargs):
        calls["n"] += 1
        return json.dumps(GYMSHARK_SWOT)
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)

    async def _run_both():
        req = _swot_req()
        return await asyncio.gather(
            main.swot_analyze(req, current_user={"id": "user-gymshark"}),
            main.swot_analyze(req, current_user={"id": "user-gymshark"}),
        )
    r1, r2 = _run(_run_both())
    assert calls["n"] == 2, "GAP: SWOT has no idempotency key / dedup, each call regenerates"


# ═══════════════════════════════════════════════════════════════════════════
# 5. Brand DNA — /api/brand/analyze
# ═══════════════════════════════════════════════════════════════════════════

def _brand_dna_payload():
    return {
        "positioning_statement": "Gymshark leads community-led activewear.",
        "brand_voice": "Energetic", "tagline_alternatives": [{"text": "Unleash Your Strength", "rationale": "x"}],
        "brand_archetype": {"primary": "Hero", "primary_rationale": "x", "secondary": "Everyman", "secondary_rationale": "y"},
        "key_differentiators": [{"text": "Creator-led drops", "evidence": "inferred"}],
        "tone_descriptors": ["kinetic", "community-first"],
        "target_persona_summary": "Young athletes", "competitive_advantage": "Community",
        "competitor_context_note": "known", "voice_guide": {"dos": ["a"] * 5, "donts": ["b"] * 5,
        "sample_captions": ["c"] * 3, "preferred_vocabulary": [], "avoided_vocabulary": [], "emoji_hashtag_rules": "x"},
        "platform_strategy": {"platform": "Instagram", "strategy": "x", "note": "not fetched"},
    }


def _brand_dna_no_op(monkeypatch):
    async def _load(*a, **k):
        return {}
    async def _save(*a, **k):
        return {}
    async def _get_or_create(owner_id, name_hint=""):
        return f"brand-{owner_id}"
    async def _verify(*a, **k):
        return None
    async def _fetch(url, max_chars=2500):
        return {"url": url, "fetched": False, "text": "", "reason": "stubbed in test"}
    monkeypatch.setattr(main, "_load_brand_profile", _load)
    monkeypatch.setattr(main, "_save_brand_profile", _save)
    monkeypatch.setattr(main, "_get_or_create_brand_id", _get_or_create)
    monkeypatch.setattr(main, "_verify_brand_owner", _verify)
    monkeypatch.setattr(main, "_fetch_public_page_text", _fetch)
    monkeypatch.setattr(main, "db_upsert_async", _save)
    monkeypatch.setattr(main, "log_event", lambda *a, **k: None)


def _brand_dna_req():
    return main.BrandDNARequest(
        brand_name="Gymshark", industry="E-Commerce & Retail", tone="Energetic & Youthful",
        colors=["#000000", "#FFFFFF"], product_service="activewear", target_market="18-34",
        slogan="Be a visionary.", known_competitors=[{"name": "Lululemon", "url": ""}],
    )


def test_brand_dna_happy_path_primary_succeeds(monkeypatch):
    """(a) happy path."""
    _brand_dna_no_op(monkeypatch)

    async def _fake_chat(messages, **kwargs):
        return json.dumps(_brand_dna_payload())
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)

    result = _run(main.analyze_brand(_brand_dna_req(), current_user={"id": "user-gymshark"}))
    assert result["status"] == "SUCCESS"
    assert result["brand_dna"]["slogan"] == "Be a visionary."


def test_brand_dna_some_candidates_failing_still_succeeds_via_the_race(monkeypatch):
    """(b)/(c): mirrors the SWOT race test -- two of three candidates fail,
    the third (last-listed NVIDIA model) succeeds."""
    _brand_dna_no_op(monkeypatch)
    monkeypatch.setattr(main, "_alt_providers", lambda: [_alt_provider_tuple("alt1")])

    def _failing_alt_chat(prov, messages, max_tokens=1024):
        raise RuntimeError("alt1 unavailable")
    monkeypatch.setattr(main, "_alt_chat", _failing_alt_chat)
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({
        main.MODEL_FAST: "fail_500", main.MODEL_MAIN: "fail_429", main.MODEL_DEEPSEEK_FAST: json.dumps(_brand_dna_payload()),
    }))

    result = _run(main.analyze_brand(_brand_dna_req(), current_user={"id": "user-gymshark"}))
    assert result["status"] == "SUCCESS"


def test_brand_dna_all_providers_down_raises_cleanly_and_then_recovers(monkeypatch):
    """(d) all down -> clean failure (502 via safe_error, not a crash, not a
    fabricated brand DNA); then recovers on the next call."""
    from fastapi import HTTPException
    _brand_dna_no_op(monkeypatch)

    async def _always_fails(messages, **kwargs):
        raise main._FallbackExhausted(RuntimeError("all providers down"))
    monkeypatch.setattr(main, "chat_with_fallback", _always_fails)

    with pytest.raises(HTTPException) as exc_info:
        _run(main.analyze_brand(_brand_dna_req(), current_user={"id": "user-gymshark"}))
    assert exc_info.value.status_code in (500, 502)

    async def _now_succeeds(messages, **kwargs):
        return json.dumps(_brand_dna_payload())
    monkeypatch.setattr(main, "chat_with_fallback", _now_succeeds)

    result = _run(main.analyze_brand(_brand_dna_req(), current_user={"id": "user-gymshark"}))
    assert result["status"] == "SUCCESS"


def test_brand_dna_all_down_wall_clock_is_bounded(monkeypatch):
    """(e) bounded wall-clock."""
    _brand_dna_no_op(monkeypatch)
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({
        main.MODEL_FAST: "fail_500", main.MODEL_MAIN: "fail_500", main.MODEL_DEEPSEEK_FAST: "fail_500",
    }, delay=0.05))

    async def _run_it():
        start = time.monotonic()
        with pytest.raises(Exception):
            await main.analyze_brand(_brand_dna_req(), current_user={"id": "user-gymshark"})
        return time.monotonic() - start

    elapsed = _run(_run_it())
    assert elapsed < 2.0


def test_brand_dna_oversized_social_links_are_embedded_unmodified_no_trimming_exists(monkeypatch):
    """(f) honest gap check: BrandDNARequest.social_media_links / slogan are
    free text with no size limit, embedded in the prompt as-is."""
    _brand_dna_no_op(monkeypatch)
    captured = {}

    async def _fake_chat(messages, **kwargs):
        captured["prompt"] = messages[-1]["content"]
        return json.dumps(_brand_dna_payload())
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)

    huge_slogan = "w" * 200_000
    req = main.BrandDNARequest(
        brand_name="Gymshark", industry="E-Commerce & Retail", tone="Energetic", colors=["#000"],
        product_service="activewear", target_market="18-34", slogan=huge_slogan,
    )
    result = _run(main.analyze_brand(req, current_user={"id": "user-gymshark"}))
    assert result["status"] == "SUCCESS"
    assert huge_slogan in captured["prompt"], (
        "GAP (documented, not fixed here): slogan has no size limit and is "
        "embedded in the prompt unmodified"
    )


def test_brand_dna_duplicate_rapid_calls_each_regenerate_known_gap(monkeypatch):
    """(g) idempotency gap for Brand DNA."""
    _brand_dna_no_op(monkeypatch)
    calls = {"n": 0}

    async def _fake_chat(messages, **kwargs):
        calls["n"] += 1
        return json.dumps(_brand_dna_payload())
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)

    async def _run_both():
        req = _brand_dna_req()
        return await asyncio.gather(
            main.analyze_brand(req, current_user={"id": "user-gymshark"}),
            main.analyze_brand(req, current_user={"id": "user-gymshark"}),
        )
    _run(_run_both())
    assert calls["n"] == 2, "GAP: Brand DNA has no idempotency key / dedup, each call regenerates"


# ═══════════════════════════════════════════════════════════════════════════
# 6. /api/content/generate — chat_with_fallback wrapped in the governed
#    pipeline (app/pipeline.py). Scenarios are proven by stubbing
#    `app.pipeline.run` to invoke `generate()` the way the real pipeline
#    does (same technique as the existing flaky-reputation test in
#    test_resilience_fallback.py), isolating the content-generation wiring
#    from the SKB governance stack.
# ═══════════════════════════════════════════════════════════════════════════

def _content_req():
    return main.ContentRequest(platform="Instagram", brand_voice="Energetic",
                                product_service="Resistance bands", campaign_goal="Awareness")


def _content_no_op(monkeypatch):
    async def _get_or_create(owner_id, name_hint=""):
        return f"brand-{owner_id}"
    async def _fold(*a, **k):
        return "", []
    monkeypatch.setattr(main, "_get_or_create_brand_id", _get_or_create)
    monkeypatch.setattr(main, "_fold_interview_context", _fold)
    monkeypatch.setattr(main, "_format_category_for_prompt", lambda *a, **k: "")
    monkeypatch.setattr(main, "log_event", lambda *a, **k: None)


class _FakeGov:
    def __init__(self, output):
        self.output = output
        self.blocked = False
        self.judge_score = None
        self.validation_action = "not_evaluated"
        self.escalation_reason = None
        self.request_id = "req-1"

    def public(self):
        return {"skb_status": "test", "validation": self.validation_action}


def test_content_generate_happy_path_primary_succeeds(monkeypatch):
    """(a) happy path, isolated from the real SKB governance stack."""
    from app import pipeline as pipeline_mod
    _content_no_op(monkeypatch)

    async def _fake_pipeline_run(**kwargs):
        parsed, _raw = await kwargs["generate"](kwargs["default_main"])
        return _FakeGov(parsed)
    monkeypatch.setattr(pipeline_mod, "run", _fake_pipeline_run)
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({
        main.MODEL_MAIN: '{"content_pieces": [{"type": "post", "caption": "hi"}]}',
    }))

    result = _run(main.generate_content(_content_req(), current_user={"id": "user-gymshark"}))
    assert result["status"] == "SUCCESS"
    assert result["content"]["content_pieces"][0]["caption"] == "hi"


def test_content_generate_nvidia_fails_alt_provider_backup_succeeds(monkeypatch):
    """(b)/(c): the router-selected NVIDIA model fails, an alt (Groq/
    OpenRouter-style) provider in the same race succeeds."""
    from app import pipeline as pipeline_mod
    _content_no_op(monkeypatch)

    async def _fake_pipeline_run(**kwargs):
        parsed, _raw = await kwargs["generate"](kwargs["default_main"])
        return _FakeGov(parsed)
    monkeypatch.setattr(pipeline_mod, "run", _fake_pipeline_run)

    monkeypatch.setattr(main, "_alt_providers", lambda: [_alt_provider_tuple("alt1")])

    def _ok_alt_chat(prov, messages, max_tokens=1024):
        return '{"content_pieces": [{"type": "post", "caption": "from alt"}]}'
    monkeypatch.setattr(main, "_alt_chat", _ok_alt_chat)
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_MAIN: "fail_500"}))

    result = _run(main.generate_content(_content_req(), current_user={"id": "user-gymshark"}))
    assert result["status"] == "SUCCESS"
    assert result["content"]["content_pieces"][0]["caption"] == "from alt"


# (d)/(e) for content/generate are already covered by
# test_content_generate_all_providers_down_is_bounded_and_clean_not_a_hang
# in test_resilience_fallback.py. This adds the "then recovers" half only,
# since that existing test does not check a subsequent call.
def test_content_generate_all_providers_down_then_recovers(monkeypatch):
    from app import pipeline as pipeline_mod
    from fastapi import HTTPException
    _content_no_op(monkeypatch)

    async def _fake_pipeline_run_failing(**kwargs):
        await kwargs["generate"](kwargs["default_main"])
        raise AssertionError("generate() should have raised")

    async def _fake_pipeline_run_ok(**kwargs):
        parsed, _raw = await kwargs["generate"](kwargs["default_main"])
        return _FakeGov(parsed)

    monkeypatch.setattr(pipeline_mod, "run", _fake_pipeline_run_failing)
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_MAIN: "fail_500"}))

    with pytest.raises(HTTPException):
        _run(main.generate_content(_content_req(), current_user={"id": "user-gymshark"}))

    monkeypatch.setattr(pipeline_mod, "run", _fake_pipeline_run_ok)
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({
        main.MODEL_MAIN: '{"content_pieces": [{"type": "post", "caption": "recovered"}]}',
    }))

    result = _run(main.generate_content(_content_req(), current_user={"id": "user-gymshark"}))
    assert result["status"] == "SUCCESS"
    assert result["content"]["content_pieces"][0]["caption"] == "recovered"


def test_content_generate_oversized_product_description_is_embedded_unmodified_no_trimming_exists(monkeypatch):
    """(f) honest gap check for Content Generator."""
    from app import pipeline as pipeline_mod
    _content_no_op(monkeypatch)
    captured = {}

    async def _fake_pipeline_run(**kwargs):
        parsed, _raw = await kwargs["generate"](kwargs["default_main"])
        return _FakeGov(parsed)
    monkeypatch.setattr(pipeline_mod, "run", _fake_pipeline_run)
    monkeypatch.setattr(main, "_alt_providers", lambda: [])

    async def _capture(model, messages, temperature=0.3, max_tokens=1024, extra_body=None):
        captured["messages"] = messages
        return '{"content_pieces": [{"type": "post", "caption": "ok"}]}'
    monkeypatch.setattr(main, "call_nvidia_async", _capture)

    huge_product = "p" * 200_000
    req = main.ContentRequest(platform="Instagram", brand_voice="Energetic",
                               product_service=huge_product, campaign_goal="Awareness")
    result = _run(main.generate_content(req, current_user={"id": "user-gymshark"}))
    assert result["status"] == "SUCCESS"
    assert huge_product in captured["messages"][-1]["content"], (
        "GAP (documented, not fixed here): product_service has no size "
        "limit and is embedded in the prompt unmodified"
    )


def test_content_generate_duplicate_rapid_calls_each_regenerate_known_gap(monkeypatch):
    """(g) idempotency gap for Content Generator."""
    from app import pipeline as pipeline_mod
    _content_no_op(monkeypatch)
    calls = {"n": 0}

    async def _fake_pipeline_run(**kwargs):
        parsed, _raw = await kwargs["generate"](kwargs["default_main"])
        return _FakeGov(parsed)
    monkeypatch.setattr(pipeline_mod, "run", _fake_pipeline_run)
    monkeypatch.setattr(main, "_alt_providers", lambda: [])

    async def _count(model, messages, temperature=0.3, max_tokens=1024, extra_body=None):
        calls["n"] += 1
        return '{"content_pieces": [{"type": "post", "caption": "ok"}]}'
    monkeypatch.setattr(main, "call_nvidia_async", _count)

    async def _run_both():
        req = _content_req()
        return await asyncio.gather(
            main.generate_content(req, current_user={"id": "user-gymshark"}),
            main.generate_content(req, current_user={"id": "user-gymshark"}),
        )
    _run(_run_both())
    assert calls["n"] == 2, "GAP: Content Generator has no idempotency key / dedup"


# ═══════════════════════════════════════════════════════════════════════════
# 7. /api/market-opportunity/simulate — app.services.generation_gateway, 3
#    NVIDIA candidates in order: MODEL_MAIN (primary), MODEL_FAST (backup
#    1), MODEL_DEEPSEEK_FAST (backup 2). Migrated in Round 3 (Part B) off
#    the bare chat_with_fallback() + brittle regex/json.loads parse --
#    audit/round3/market-opportunity-root-cause.md. (d)/(e)/two-tenant-
#    isolation are already covered thoroughly in test_resilience_fallback.py
#    (test_market_opportunity_simulate_all_providers_down_returns_not_
#    computed, test_market_opportunity_simulate_all_providers_failing_stays_
#    bounded, test_market_opportunity_simulate_two_tenants_get_independent_
#    results); this section adds (a), (b)/(c), (f) and (g) only, to avoid
#    duplicating already-good coverage. See
#    test_market_opportunity_simulate_reliability.py for the dedicated
#    20-consecutive-run and primary-provider-disabled reliability proof.
# ═══════════════════════════════════════════════════════════════════════════

def _valid_simulation_json():
    return json.dumps({
        "projected_revenue_aed": 10000, "roi_percentage": 5, "payback_months": 4,
        "cac_impact": "a", "ltv_impact": "b", "confidence_interval": {"low": 1, "high": 2},
        "monthly_breakdown": [], "risk_factors": [],
    })


def test_market_opportunity_simulate_happy_path_succeeds(monkeypatch):
    """(a) happy path."""
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_MAIN: _valid_simulation_json()}))

    result = _run(main.market_opportunity_simulate(main.SimulateRequest(), current_user={"id": "user-gymshark"}))
    assert result["success"] is True
    # W7: the simulator's numbers are computed from the Plan Ledger, not typed
    # by the model, so they no longer echo the stubbed model reply.
    assert result["projected_revenue_aed"] == result["revenue"] != 10000
    assert len(result["provider_chain"]) == 2, "the ledger plus the provider that wrote the risk notes"


def test_market_opportunity_simulate_some_candidates_failing_still_succeeds(monkeypatch):
    """(b)/(c): the primary NVIDIA model fails, generation_gateway tries
    the next candidate in order (MODEL_FAST), which succeeds."""
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({
        main.MODEL_MAIN: "fail_500", main.MODEL_FAST: _valid_simulation_json(),
    }))

    result = _run(main.market_opportunity_simulate(main.SimulateRequest(), current_user={"id": "user-gymshark"}))
    assert result["success"] is True
    # W7: the simulator's numbers are computed from the Plan Ledger, not typed
    # by the model, so they no longer echo the stubbed model reply.
    assert result["projected_revenue_aed"] == result["revenue"] != 10000
    assert len(result["provider_chain"]) == 2, "the ledger plus the provider that wrote the risk notes"


def test_market_opportunity_simulate_oversized_opportunity_title_is_embedded_unmodified(monkeypatch):
    """(f) honest gap check."""
    captured = {}

    async def _capture(model, messages, temperature=0.3, max_tokens=1024, extra_body=None):
        captured["prompt"] = messages[-1]["content"]
        return _valid_simulation_json()
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _capture)

    huge_title = "t" * 200_000
    req = main.SimulateRequest(opportunity_title=huge_title)
    result = _run(main.market_opportunity_simulate(req, current_user={"id": "user-gymshark"}))
    assert result["success"] is True
    assert huge_title in captured["prompt"], (
        "GAP (documented, not fixed here): opportunity_title has no size "
        "limit and is embedded in the prompt unmodified"
    )


def test_market_opportunity_simulate_duplicate_rapid_calls_each_regenerate_known_gap(monkeypatch):
    """(g) idempotency gap. Note: this endpoint is NOT cached (confirmed: no
    _cache_get/_cache_set call in market_opportunity_simulate), but the
    flip side of "no caching" is confirmed here: there is also no
    idempotency key, so even the SAME caller's duplicate rapid call
    regenerates from scratch rather than being coalesced or deduped."""
    calls = {"n": 0}

    async def _count(model, messages, temperature=0.3, max_tokens=1024, extra_body=None):
        calls["n"] += 1
        return _valid_simulation_json()
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _count)

    async def _run_both():
        req = main.SimulateRequest()
        return await asyncio.gather(
            main.market_opportunity_simulate(req, current_user={"id": "user-gymshark"}),
            main.market_opportunity_simulate(req, current_user={"id": "user-gymshark"}),
        )
    _run(_run_both())
    assert calls["n"] == 2, "GAP: no idempotency key / dedup for this endpoint"
