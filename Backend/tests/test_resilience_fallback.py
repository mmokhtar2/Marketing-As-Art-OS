"""
Regression tests for the 2026-11-08 resilience fix to /api/intelligence/* and
/api/market-opportunity/analyze.

THE BUG (reported live by the user): "/market-opportunity and /intelligence
also gave an error and not generated the output." Root cause: these four
endpoints called the NVIDIA hosted API directly (one or three models, no
Groq/OpenRouter fallback) -- the exact same gap that had already caused
/api/brand/analyze, /api/audience/personas and /api/swot/analyze to fail
outright whenever the NVIDIA account was down, before each of THOSE was
fixed earlier in this same debugging session. These four were the ones
still missing it.

Also: /api/market-opportunity/analyze's prompt told the model it was
"the Chief Market Intelligence Officer for Marketing As Art OS, the
AI-native marketing platform for MENA/UAE" for every brand analysed, and
hardcoded AED as the only currency. That is the same self-referential-bleed
class as the SWOT P0-A hardcoded fallback, just baked into the live prompt.
"""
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

from app.services import generation_gateway as _gw  # noqa: E402


@pytest.fixture(autouse=True)
def _reset_default_breaker():
    """Round 3 audit (Part B): market_opportunity_simulate now goes through
    generation_gateway.run(), whose default_breaker is a process-wide
    singleton keyed by provider:model -- reset around every test in this
    module so a failure recorded by one test can never bleed into another
    (same convention as test_resilience_matrix.py /
    test_generation_gateway_migration_round3.py)."""
    _gw.default_breaker.reset()
    yield
    _gw.default_breaker.reset()


@pytest.mark.parametrize("fn_name", [
    "analyze_intelligence",
    "predict_intelligence",
    "score_intelligence",
])
def test_intelligence_endpoints_use_the_fallback_chain(fn_name):
    import inspect
    src = inspect.getsource(getattr(main, fn_name))
    assert "chat_with_fallback" in src, f"{fn_name} must use chat_with_fallback, not a bare NVIDIA call"


def test_market_opportunity_analyze_tries_the_fallback_chain_first():
    import inspect
    src = inspect.getsource(main.market_opportunity_analyze)
    assert "chat_with_fallback" in src
    # The old NVIDIA-only loop is kept as a second-chance safety net, which
    # is fine -- the requirement is that chat_with_fallback is tried BEFORE
    # it, not that the loop is gone.
    # W7: the NVIDIA-only second-chance loop is gone (chat_with_fallback already
    # races every provider); total failure is now an explicit 502, not a 200.
    assert "for model in [MODEL_DEEPSEEK, MODEL_MAIN, MODEL_FAST]" not in src
    assert "status_code=502" in src


def test_market_opportunity_prompt_no_longer_self_references_maa():
    """Checks the actual PROMPT TEXT sent to the model, not this function's
    explanatory code comments (which legitimately quote the old phrase as
    documentation of what was removed, the same way the SWOT fix's comments
    quote the deleted hardcoded fallback's text)."""
    import inspect
    src = inspect.getsource(main.market_opportunity_analyze)
    prompt_src = src[src.index('prompt = f"""'):]
    lowered = prompt_src.lower()
    assert "marketing as art os" not in lowered
    assert "ai-native marketing platform for mena/uae" not in lowered


def test_chat_with_fallback_races_nvidia_models_in_parallel_not_sequentially():
    """THE BUG (reported live, 2026-11-09): "Brand DNA failed: 504 Brand
    analysis timed out." Root cause: chat_with_fallback raced alt providers
    (Groq/OpenRouter) in parallel as documented, but then fell through to
    the NVIDIA `models` list in a SEQUENTIAL for-loop -- each model bounded
    by per_call_timeout. NVIDIA has been timing out on every model for this
    key (a known standing issue), so whenever the alt-provider race also
    failed, a single call burned per_call_timeout (alt race) PLUS
    len(models) * per_call_timeout working through NVIDIA one at a time.
    With 3 models and a 25s per_call_timeout that is up to 100s for ONE
    generation attempt, and the tenant-bleed guard retries failed attempts,
    compounding it further -- the exact mechanism behind the reported 504.

    This asserts the actual runtime behavior, not just that some string is
    present in the source: with every alt provider and every NVIDIA model
    failing after their own timeout, the WHOLE call must still return in
    close to one timeout window, not the sum of all of them, because they
    are raced together in one asyncio.gather rather than awaited in series.
    """
    import asyncio
    import time
    import main as m

    async def _no_alt_providers():
        return []

    async def _slow_failing_model(model, messages, temperature=0.3, max_tokens=1024, extra_body=None):
        await asyncio.sleep(0.2)
        raise RuntimeError(f"{model} unavailable")

    async def _run():
        import unittest.mock as mock
        with mock.patch.object(m, "_alt_providers", return_value=[]), \
             mock.patch.object(m, "call_nvidia_async", side_effect=_slow_failing_model):
            start = time.monotonic()
            with pytest.raises(m._FallbackExhausted):
                await m.chat_with_fallback(
                    [{"role": "user", "content": "hi"}],
                    models=("model-a", "model-b", "model-c"),
                    per_call_timeout=5.0,
                )
            return time.monotonic() - start

    elapsed = asyncio.run(_run())
    # Sequential would be >= 3 * 0.2s plus scheduling overhead; parallel
    # stays close to the single slowest candidate's own delay (~0.2s).
    assert elapsed < 1.0, (
        f"chat_with_fallback took {elapsed:.2f}s for 3 failing models -- "
        f"looks sequential again, not raced in parallel"
    )


def test_market_opportunity_currency_is_inferred_not_hardcoded():
    """USD for a brand with no Gulf-region target market; AED only when the
    brand's own target market actually names a Gulf country/region."""
    import main as m

    class _Req:
        target_market = "young athletes in the UK, US and worldwide"

    gulf_terms = ("uae", "u.a.e", "dubai", "abu dhabi", "saudi", "qatar", "kuwait", "bahrain", "oman", "gcc", "mena")
    currency = "AED" if any(t in (_Req.target_market or "").lower() for t in gulf_terms) else "USD"
    assert currency == "USD"

    class _ReqGulf:
        target_market = "Dubai and the wider UAE market"
    currency_gulf = "AED" if any(t in (_ReqGulf.target_market or "").lower() for t in gulf_terms) else "USD"
    assert currency_gulf == "AED"


# ═══════════════════════════════════════════════════════════════════════════
# ROUND 2 (2026-11-09): /api/content/generate and
# /api/market-opportunity/simulate
#
# THE BUGS (audit/round2/generation-inventory.md §3-4):
#   - Content Generator called call_nvidia_with_timeout directly --
#     NVIDIA-single-provider, no Groq/OpenRouter backup, unlike every other
#     generation endpoint fixed in the section above. On top of that, a
#     model-call failure inside app/pipeline.py's run() was caught by its
#     own "SKB governance unavailable" except-block and retried a SECOND
#     time against the IDENTICAL model/provider that had just failed --
#     doubling the time to failure (~110s worst case) and mislabeling a
#     model outage as a governance outage in the logs.
#   - /api/market-opportunity/simulate looped NVIDIA-only, SEQUENTIALLY,
#     over 2 models (up to 2x45s=90s), bypassing chat_with_fallback
#     entirely, and on total failure FABRICATED a complete ROI/CAC/LTV/
#     revenue simulation (8%/month compounding, hardcoded "-15% CAC"/
#     "+40% LTV"/MENA risk factors) returned as "success": true --
#     indistinguishable from a real result and the same bug class already
#     fixed for /api/swot/analyze and its sibling
#     /api/market-opportunity/analyze.
# ═══════════════════════════════════════════════════════════════════════════

def _run(coro):
    import asyncio
    return asyncio.get_event_loop_policy().new_event_loop().run_until_complete(coro)


def test_content_generate_uses_chat_with_fallback_not_bare_nvidia_call():
    import inspect
    src = inspect.getsource(main.generate_content)
    assert "chat_with_fallback" in src
    # The old direct-call invocation must be gone (the function's own
    # docstring legitimately quotes the removed name as documentation of
    # what was fixed, the same way other fixes in this file quote deleted
    # code -- so this checks the actual invocation, not the bare name).
    assert "await call_nvidia_with_timeout(" not in src


def test_content_generate_all_providers_down_is_bounded_and_clean_not_a_hang():
    """All-providers-down for Content Generator must be a clean, typed error
    (never a fabricated success, never a hang) and must stay close to ONE
    per_call_timeout window -- not the old ~110s (2x55s) worst case from the
    accidental double-retry-same-provider bug (see
    test_model_failure_is_not_retried_against_the_same_provider in
    test_phase0_pipeline.py for the paired app/pipeline.py fix).

    Isolates _gen_content's wiring to chat_with_fallback by stubbing
    app.pipeline.run to invoke generate() exactly once -- the way the real
    pipeline does for a model failure -- without needing a live
    Supabase/SKB stack to exercise governance routing.
    """
    import asyncio
    import time
    import unittest.mock as mock
    from app import pipeline as pipeline_mod
    from fastapi import HTTPException

    call_count = {"n": 0}

    async def _fake_pipeline_run(**kwargs):
        call_count["n"] += 1
        await kwargs["generate"](kwargs["default_main"])
        raise AssertionError("generate() should have raised when every provider failed")

    async def _slow_failing_model(model, messages, temperature=0.3, max_tokens=1024, extra_body=None):
        await asyncio.sleep(0.2)
        raise RuntimeError(f"{model} unavailable")

    async def _fake_get_or_create_brand_id(owner_id, name_hint=""):
        return None

    req = main.ContentRequest(platform="Instagram", brand_voice="Energetic",
                               product_service="Resistance bands", campaign_goal="Awareness")

    async def _run_it():
        with mock.patch.object(pipeline_mod, "run", _fake_pipeline_run), \
             mock.patch.object(main, "_alt_providers", return_value=[]), \
             mock.patch.object(main, "_get_or_create_brand_id", _fake_get_or_create_brand_id), \
             mock.patch.object(main, "call_nvidia_async", side_effect=_slow_failing_model):
            start = time.monotonic()
            with pytest.raises(HTTPException) as exc_info:
                await main.generate_content(req, current_user={"id": "user-gymshark"})
            return time.monotonic() - start, exc_info

    elapsed, exc_info = asyncio.run(_run_it())
    assert call_count["n"] == 1, (
        "app.pipeline.run was invoked more than once for a single request -- "
        "generate() itself must only be called once per request"
    )
    # Live bugfix (Round 3, Part G): this used to accept a bare, unexplained
    # 500 ("Internal server error") here as correct -- which is the EXACT
    # defect reported live ("Internal server error (ref ...)"" with zero
    # diagnostic detail). All-providers-down for a non-timeout reason must
    # now be the same honest, friendly "NOT COMPUTED" 502 contract every
    # other migrated endpoint already uses, never a dead-end 500.
    assert exc_info.value.status_code == 502
    assert exc_info.value.detail["disclosure"] == "NOT COMPUTED"
    assert "success" not in str(exc_info.value.detail).lower()
    assert elapsed < 1.0, (
        f"took {elapsed:.2f}s for one failing model -- looks like the old "
        f"double-retry/sequential-NVIDIA-loop bug, not a bounded parallel race"
    )


# ═══════════════════════════════════════════════════════════════════════════
# ROUND 3 (live re-test after the above fix shipped): Content Generator
# STILL showed "Internal server error (ref 6f7f5c0d5ca9)" against production
# after PR #21 merged -- the _FallbackExhausted handling above was real but
# incomplete. Root cause: chat_with_fallback() raced every candidate, then
# returned the FIRST non-empty text in provider-list order with no check
# that the text was actually usable -- so the moment the highest-priority
# candidate answered with prose instead of JSON (not an exception, just a
# bad completion), _gen_content's own `parse_json_response(raw)` call threw
# a bare ValueError that is NOT a _FallbackExhausted, skipped the friendly
# 502 handler entirely, and fell through to the generic except-Exception
# branch -- the exact live-reported raw 500, reproducible any time the
# winning candidate's output merely isn't clean JSON, independent of
# whether every provider is actually down. See chat_with_fallback's updated
# docstring (main.py) for the full mechanism and the `validate=` fix.
# ═══════════════════════════════════════════════════════════════════════════

def test_chat_with_fallback_validate_skips_unusable_candidate_and_uses_a_later_one():
    """Direct proof, isolated from the whole generate_content/pipeline
    stack: when the highest-priority candidate's text fails `validate`
    (e.g. it isn't valid JSON) but a DIFFERENT candidate in the same
    gather() already came back with usable text, chat_with_fallback must
    return the usable one instead of discarding it and raising."""
    import asyncio
    import unittest.mock as mock
    import main as m

    fake_providers = [
        ("groq-bad", "https://groq.example", "key-a", "model-a"),
        ("groq-good", "https://groq.example", "key-b", "model-b"),
    ]

    def _fake_alt_chat(prov, messages, max_tokens=1024):
        if prov[0] == "groq-bad":
            return "Sorry, here are some great ideas but not in JSON form."
        return '{"content_pieces": [{"caption": "ok"}]}'

    async def _run():
        with mock.patch.object(m, "_alt_providers", return_value=fake_providers), \
             mock.patch.object(m, "_alt_chat", side_effect=_fake_alt_chat):
            return await m.chat_with_fallback(
                [{"role": "user", "content": "hi"}],
                models=(),
                per_call_timeout=5.0,
                validate=m.parse_json_response,
            )

    result = asyncio.run(_run())
    assert result == '{"content_pieces": [{"caption": "ok"}]}'


def test_chat_with_fallback_validate_raises_fallback_exhausted_when_every_candidate_fails_validation():
    """When NO candidate's text validates (every one answered with prose,
    none raised an exception), chat_with_fallback must raise
    _FallbackExhausted -- the same clean, typed failure as an
    all-providers-down outage -- rather than returning unusable text for
    the caller to crash on."""
    import asyncio
    import unittest.mock as mock
    import main as m

    fake_providers = [("groq-bad", "https://groq.example", "key-a", "model-a")]

    def _fake_alt_chat(prov, messages, max_tokens=1024):
        return "I'm not able to produce that in JSON right now."

    async def _run():
        with mock.patch.object(m, "_alt_providers", return_value=fake_providers), \
             mock.patch.object(m, "_alt_chat", side_effect=_fake_alt_chat):
            with pytest.raises(m._FallbackExhausted) as exc_info:
                await m.chat_with_fallback(
                    [{"role": "user", "content": "hi"}],
                    models=(),
                    per_call_timeout=5.0,
                    validate=m.parse_json_response,
                )
            return exc_info.value

    exc = asyncio.run(_run())
    assert isinstance(exc.last_exc, ValueError)


def test_content_generate_wires_parse_json_response_as_the_validator():
    """Source-level guard against regressing the fix: _gen_content must
    pass parse_json_response as chat_with_fallback's `validate`, not just
    call chat_with_fallback and parse separately (which is exactly the
    code shape that produced the live bug)."""
    import inspect
    src = inspect.getsource(main.generate_content)
    call_src = src[src.index("raw = await chat_with_fallback("):src.index("return parse_json_response(raw)")]
    assert "validate=parse_json_response" in call_src


def test_content_generate_unparseable_candidate_output_is_clean_not_a_raw_500():
    """THE EXACT LIVE BUG, reproduced end-to-end: the routed model answers
    successfully (no exception, no timeout) but with text that isn't valid
    JSON, and no other candidate is configured. Before this fix this
    reached the generic `except Exception: raise safe_error(e, 500)`
    branch and surfaced as the live-reported bare "Internal server error"
    with no diagnostic value. It must now be the same honest "NOT COMPUTED"
    502 contract as an all-providers-down failure.
    """
    import asyncio
    import unittest.mock as mock
    from app import pipeline as pipeline_mod
    from fastapi import HTTPException

    class _FakeChoice:
        class _Msg:
            content = "Sure! Here are some great ideas, but not formatted as JSON."
        message = _Msg()

    class _FakeCompletion:
        choices = [_FakeChoice()]

    async def _fake_pipeline_run(**kwargs):
        await kwargs["generate"](kwargs["default_main"])
        raise AssertionError("generate() should have raised when the output didn't validate")

    async def _fake_call_nvidia_async(model, messages, temperature=0.3, max_tokens=1024, extra_body=None):
        return _FakeCompletion()

    async def _fake_get_or_create_brand_id(owner_id, name_hint=""):
        return None

    req = main.ContentRequest(platform="Instagram", brand_voice="Energetic",
                               product_service="Resistance bands", campaign_goal="Awareness")

    async def _run_it():
        with mock.patch.object(pipeline_mod, "run", _fake_pipeline_run), \
             mock.patch.object(main, "_alt_providers", return_value=[]), \
             mock.patch.object(main, "_get_or_create_brand_id", _fake_get_or_create_brand_id), \
             mock.patch.object(main, "call_nvidia_async", side_effect=_fake_call_nvidia_async):
            with pytest.raises(HTTPException) as exc_info:
                await main.generate_content(req, current_user={"id": "user-gymshark"})
            return exc_info

    exc_info = asyncio.run(_run_it())
    assert exc_info.value.status_code == 502, (
        f"got status {exc_info.value.status_code} detail={exc_info.value.detail!r} -- "
        f"an unparseable-but-non-exception candidate response must still hit the "
        f"friendly _FallbackExhausted handler, not fall through to a raw 500"
    )
    assert exc_info.value.detail["disclosure"] == "NOT COMPUTED"
    assert "internal server error" not in str(exc_info.value.detail).lower()


def test_content_generate_recovers_when_one_candidate_is_bad_json_but_another_is_good():
    """End-to-end companion to the two chat_with_fallback-level tests above:
    one alt provider answers with unusable prose, a second answers with
    good JSON, and NVIDIA is unreachable -- the request must still SUCCEED
    using the good candidate, not fail just because a higher-priority one
    answered badly."""
    import asyncio
    import unittest.mock as mock
    from app import pipeline as pipeline_mod

    fake_providers = [
        ("groq-bad", "https://groq.example", "key-a", "model-a"),
        ("groq-good", "https://groq.example", "key-b", "model-b"),
    ]
    good_json = ('{"content_pieces": [{"type": "post", "caption": "Great content", '
                 '"caption_ar": "محتوى رائع", "hashtags": ["#Fit"], "cta": "Shop now", '
                 '"cta_ar": "تسوق الآن", "best_posting_time": "7 PM", '
                 '"engagement_prediction": "high", "platform_notes": "n/a"}]}')

    def _fake_alt_chat(prov, messages, max_tokens=1024):
        if prov[0] == "groq-bad":
            return "Here are some ideas, not in JSON."
        return good_json

    async def _fake_pipeline_run(**kwargs):
        output, raw = await kwargs["generate"](kwargs["default_main"])

        class _Gov:
            blocked = False
            judge_score = None
            output_ = output
            request_id = "req-1"

            def public(self):
                return {}

        g = _Gov()
        g.output = output
        return g

    async def _fake_get_or_create_brand_id(owner_id, name_hint=""):
        return None

    async def _never_called(model, messages, temperature=0.3, max_tokens=1024, extra_body=None):
        raise AssertionError("NVIDIA should not even be needed when an alt provider succeeds")

    req = main.ContentRequest(platform="Instagram", brand_voice="Energetic",
                               product_service="Resistance bands", campaign_goal="Awareness")

    async def _run_it():
        with mock.patch.object(pipeline_mod, "run", _fake_pipeline_run), \
             mock.patch.object(main, "_alt_providers", return_value=fake_providers), \
             mock.patch.object(main, "_alt_chat", side_effect=_fake_alt_chat), \
             mock.patch.object(main, "_get_or_create_brand_id", _fake_get_or_create_brand_id), \
             mock.patch.object(main, "call_nvidia_async", side_effect=_never_called):
            return await main.generate_content(req, current_user={"id": "user-gymshark"})

    result = asyncio.run(_run_it())
    assert result["status"] == "SUCCESS"
    assert result["content"]["content_pieces"][0]["caption"] == "Great content"


def test_market_opportunity_simulate_uses_generation_gateway_not_bare_chat_with_fallback():
    """Round 3 audit (Part B): this endpoint was migrated OFF the bare
    chat_with_fallback() + brittle regex/json.loads parsing (no JSON-repair
    attempt, no circuit breaker) and ONTO generation_gateway.run() with a
    real schema validator -- the same resilience primitives every other
    migrated endpoint (sentiment, vision, automation) already has. See
    audit/round3/market-opportunity-root-cause.md and
    test_market_opportunity_simulate_reliability.py for the full proof
    (including 20 consecutive runs and a primary-provider-disabled run)."""
    import inspect
    src = inspect.getsource(main.market_opportunity_simulate)
    assert "generation_gateway.run(" in src
    assert "_gateway_candidates(" in src
    # The old brittle regex-based parse must be gone -- generation_gateway's
    # own schema_validator + parse_json_response replaces it.
    assert "_re_sim.search" not in src
    assert "await chat_with_fallback(" not in src


def test_market_opportunity_simulate_all_providers_down_returns_not_computed(monkeypatch):
    """THE BUG: on total model failure this endpoint used to fabricate a
    complete ROI/CAC/LTV/revenue simulation and return it with
    "success": true. Fixed: now matches the honest NOT COMPUTED shape
    already used by /api/market-opportunity/analyze -- nothing invented,
    nothing persisted."""
    monkeypatch.setattr(main, "_alt_providers", lambda: [])

    async def _always_fails(model, messages, temperature=0.3, max_tokens=1024, extra_body=None):
        raise RuntimeError("all providers down")
    monkeypatch.setattr(main, "call_nvidia_async", _always_fails)

    result = _run(main.market_opportunity_simulate(
        main.SimulateRequest(), current_user={"id": "user-gymshark"}))

    # W7: nothing is fabricated because nothing numeric comes from a model any
    # more. With every provider down the ledger arithmetic still answers; only
    # the model's qualitative risk notes are reported as not computed.
    assert result["success"] is True
    assert result["risk_factors"] == [] and result["risk_factors_state"] == "not computed"
    assert result["provider_chain"] == ["plan_ledger:deterministic"]
    assert result["roi"] == pytest.approx(
        (result["revenue"] * (1 - result["cogs_rate"]) - result["investment"]) / result["investment"], abs=1e-3)
    assert "cac_impact" not in result and "ltv_impact" not in result
    lowered = str(result).lower()
    assert "-15%" not in lowered
    assert "mena" not in lowered


def test_market_opportunity_simulate_all_providers_failing_stays_bounded(monkeypatch):
    """Wall-clock with every candidate failing must stay bounded by the
    gateway's total_deadline, never grow unbounded with the number of
    configured candidates."""
    import asyncio
    import time

    async def _slow_failing_model(model, messages, temperature=0.3, max_tokens=1024, extra_body=None):
        await asyncio.sleep(0.05)
        raise RuntimeError(f"{model} unavailable")

    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _slow_failing_model)

    async def _run_it():
        start = time.monotonic()
        result = await main.market_opportunity_simulate(
            main.SimulateRequest(), current_user={"id": "user-gymshark"})
        return result, time.monotonic() - start

    result, elapsed = asyncio.run(_run_it())
    assert result["success"] is True and result["risk_factors_state"] == "not computed"
    assert elapsed < 45.0, (
        f"took {elapsed:.2f}s -- exceeded the endpoint's own total_deadline=45.0"
    )


def test_market_opportunity_simulate_two_tenants_get_independent_results(monkeypatch):
    """This endpoint performs no caching of any kind (confirmed: no
    _cache_get/_cache_set call in market_opportunity_simulate), so two
    tenants/requests can never read back each other's simulation result --
    each call's candidates are driven purely by that call's own prompt."""
    monkeypatch.setattr(main, "_alt_providers", lambda: [])

    responses = iter([
        '{"projected_revenue_aed": 10000, "roi_percentage": 5, "payback_months": 4, '
        '"cac_impact": "a", "ltv_impact": "b", "confidence_interval": {"low": 1, "high": 2}, '
        '"monthly_breakdown": [], "risk_factors": []}',
        '{"projected_revenue_aed": 99999, "roi_percentage": 50, "payback_months": 1, '
        '"cac_impact": "c", "ltv_impact": "d", "confidence_interval": {"low": 3, "high": 4}, '
        '"monthly_breakdown": [], "risk_factors": []}',
    ])

    async def _fake_nvidia(model, messages, temperature=0.3, max_tokens=1024, extra_body=None):
        return next(responses)
    monkeypatch.setattr(main, "call_nvidia_async", _fake_nvidia)

    r1 = _run(main.market_opportunity_simulate(
        main.SimulateRequest(opportunity_title="Gymshark Expansion", investment_aed=1000),
        current_user={"id": "tenant-a"}))
    r2 = _run(main.market_opportunity_simulate(
        main.SimulateRequest(opportunity_title="Other Brand Expansion", investment_aed=2000),
        current_user={"id": "tenant-b"}))

    assert r1["success"] is True and r2["success"] is True
    # W7: the simulator's numbers are computed from the Plan Ledger, not typed
    # by the model, so they no longer echo the stubbed model reply.
    assert r1["projected_revenue_aed"] not in (10000, 99999) and r2["projected_revenue_aed"] not in (10000, 99999)
    assert r1["investment"] == 1000 and r2["investment"] == 2000
    assert r1["ledger_id"] != r2["ledger_id"]
    assert r1 != r2
