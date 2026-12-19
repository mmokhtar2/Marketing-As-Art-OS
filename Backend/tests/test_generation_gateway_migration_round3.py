"""
Round 2 audit, Part C2 (continued) — regression tests for the batch of
previously-raw, NVIDIA-single-provider endpoints migrated onto
app.services.generation_gateway in this session.

audit/round2/generation-inventory.md §6-7 listed these as having ZERO
cross-provider fallback, no circuit breaker and no bounded retry: a single
NVIDIA outage broke each of them outright while sibling features already
routed through chat_with_fallback/generation_gateway kept working. This file
proves, for every endpoint migrated in this batch, that:

  (a) the happy path still returns the endpoint's unchanged success shape,
      and
  (b) when every candidate fails, the endpoint returns a clean, honest
      failure — "NOT COMPUTED"/fail-open/fail-quiet exactly as each
      endpoint's own pre-existing product contract specifies — never a
      crash, never a fabricated result, and never an unbounded hang.

Follows the exact patterns already established in test_resilience_matrix.py
(same env stubs, same `_nvidia_dispatcher` helper shape, same
`_reset_default_breaker` autouse fixture, same "call the route coroutine
directly with a plain current_user dict" style) rather than reinventing a
different test style for this batch.
"""
import asyncio
import os
import time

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
    """Same rationale as test_resilience_matrix.py: generation_gateway's
    process-wide default_breaker is keyed by provider:model, so without a
    reset a failure recorded by one test here would bleed into the next
    test that reuses the same model constant."""
    gw.default_breaker.reset()
    yield
    gw.default_breaker.reset()


class _HTTPErr(Exception):
    """Carries a `.status_code`, the shape generation_gateway.classify_exception()
    and chat_with_fallback's own provider SDKs both look for."""
    def __init__(self, status_code, msg=None):
        self.status_code = status_code
        super().__init__(msg or f"http {status_code}")


def _nvidia_dispatcher(behavior: dict, calls: dict = None, delay: float = 0.0):
    """Builds a `call_nvidia_async`-compatible async function. `behavior` maps
    model name -> "ok" (returns a generic JSON-ish success string) / a
    failure kind / a literal success string."""
    async def _call(model, messages, temperature=0.3, max_tokens=1024, extra_body=None, client=None):
        if calls is not None:
            calls[model] = calls.get(model, 0) + 1
        if delay:
            await asyncio.sleep(delay)
        kind = behavior.get(model, "ok")
        if kind == "fail_500":
            raise _HTTPErr(500, f"{model}: upstream 500")
        if kind == "fail_timeout":
            raise asyncio.TimeoutError(f"{model}: timed out")
        if kind == "ok":
            # Round 3 audit (Part A): platform_fit (all 7 platforms, each a
            # {score, reason} object) is now a required key for
            # /api/vision/analyze's schema validator AND its blocking leak
            # guard (_validate_visual_lab_output) -- included here so this
            # shared "ok" fixture still satisfies both old callers (which
            # ignore the extra key) and the vision tests below.
            return ('{"design_quality_score": 8, "overall_verdict": "A strong Gymshark creative.", '
                    '"improvements": [{"text": "Raise the CTA contrast", "location": "CTA button", '
                    '"sub_score": "cta_effectiveness", "expected_impact": "clearer call to action"}], '
                    '"name": "Rule A", "rule_type": "ab_testing", '
                    '"is_safe": true, "safety_score": 95, '
                    '"platform_fit": {'
                    '"instagram": {"score": 80, "reason": "strong visual fit"}, '
                    '"tiktok": {"score": 60, "reason": "needs motion"}, '
                    '"facebook": {"score": 55, "reason": "ok"}, '
                    '"linkedin": {"score": 30, "reason": "too casual"}, '
                    '"x": {"score": 50, "reason": "ok"}, '
                    '"snapchat": {"score": 40, "reason": "ok"}, '
                    '"youtube": {"score": 45, "reason": "ok"}}}')
        return kind
    return _call


# ═══════════════════════════════════════════════════════════════════════════
# /api/vision/analyze — vision candidates (_alt_vision_providers + MODEL_VISION)
# ═══════════════════════════════════════════════════════════════════════════

def _vision_req():
    # W6 (VL1): scoring needs a linked brand profile.
    return main.VisionRequest(image_base64="ZmFrZQ==", context="a banner ad", brand_id="brand-1")


async def _linked_profile(brand_id, owner_id):
    return {"brand_name": "Gymshark", "colors": ["#000000", "#FFFFFF"]}


def test_vision_happy_path_succeeds(monkeypatch):
    monkeypatch.setattr(main, "_load_brand_profile", _linked_profile)
    monkeypatch.setattr(main, "_alt_vision_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_VISION: "ok"}))

    result = _run(main.analyze_vision(_vision_req(), current_user={"id": "user-gymshark"}))

    assert result["status"] == "SUCCESS"
    assert result["analysis"]["design_quality_score"] == 8


def test_vision_all_providers_down_returns_not_computed(monkeypatch):
    from fastapi import HTTPException

    monkeypatch.setattr(main, "_load_brand_profile", _linked_profile)
    monkeypatch.setattr(main, "_alt_vision_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_VISION: "fail_500"}))

    with pytest.raises(HTTPException) as exc_info:
        _run(main.analyze_vision(_vision_req(), current_user={"id": "user-gymshark"}))
    assert exc_info.value.status_code == 502
    assert exc_info.value.detail["disclosure"] == "NOT COMPUTED"


# ═══════════════════════════════════════════════════════════════════════════
# /api/automation/rules (POST) — create_automation_rule
# ═══════════════════════════════════════════════════════════════════════════

def test_automation_rule_create_happy_path_succeeds(monkeypatch):
    class _Table:
        def insert(self, row):
            return self

        def execute(self):
            return None

    monkeypatch.setattr(main.supabase, "table", lambda name: _Table())
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_AUTOMATION: "ok"}))

    result = _run(main.create_automation_rule(
        main.AutomationRuleCreate(description="pause underperforming ads"),
        current_user={"id": "user-gymshark"}))

    assert result["rule"]["name"] == "Rule A"
    assert result["rule"]["user_id"] == "user-gymshark"


def test_automation_rule_create_all_providers_down_returns_not_computed(monkeypatch):
    from fastapi import HTTPException

    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({
        main.MODEL_AUTOMATION: "fail_500", main.MODEL_FAST: "fail_500",
    }))

    with pytest.raises(HTTPException) as exc_info:
        _run(main.create_automation_rule(
            main.AutomationRuleCreate(description="pause underperforming ads"),
            current_user={"id": "user-gymshark"}))
    assert exc_info.value.status_code == 502
    assert exc_info.value.detail["disclosure"] == "NOT COMPUTED"


# ═══════════════════════════════════════════════════════════════════════════
# /api/optimize/score — score_strategies (raw text contract, no JSON schema)
# ═══════════════════════════════════════════════════════════════════════════

def test_optimize_score_happy_path_succeeds(monkeypatch):
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_REWARD: "8.5/10"}))

    result = _run(main.score_strategies(
        main.EvolutionRequest(strategy_a="A", strategy_b="B"), current_user={"id": "u"}))

    assert result == {"status": "SUCCESS", "reward_score": "8.5/10"}


def test_optimize_score_all_providers_down_returns_not_computed(monkeypatch):
    from fastapi import HTTPException

    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_REWARD: "fail_500"}))

    with pytest.raises(HTTPException) as exc_info:
        _run(main.score_strategies(
            main.EvolutionRequest(strategy_a="A", strategy_b="B"), current_user={"id": "u"}))
    assert exc_info.value.status_code == 502
    assert exc_info.value.detail["disclosure"] == "NOT COMPUTED"


# ═══════════════════════════════════════════════════════════════════════════
# /api/research/deep — deep_research (raw text contract)
# ═══════════════════════════════════════════════════════════════════════════

def test_research_deep_happy_path_succeeds(monkeypatch):
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_RESEARCH: "findings here"}))

    result = _run(main.deep_research(
        main.DeepResearchRequest(query="market size", brand_name="Gymshark", industry="apparel"),
        current_user={"id": "u"}))

    assert result["status"] == "SUCCESS"
    assert result["research"] == "findings here"


def test_research_deep_all_providers_down_returns_not_computed(monkeypatch):
    from fastapi import HTTPException

    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_RESEARCH: "fail_timeout"}))

    with pytest.raises(HTTPException) as exc_info:
        _run(main.deep_research(
            main.DeepResearchRequest(query="market size"), current_user={"id": "u"}))
    assert exc_info.value.status_code == 502
    assert exc_info.value.detail["disclosure"] == "NOT COMPUTED"


# ═══════════════════════════════════════════════════════════════════════════
# /api/safety/check — check_content_safety. Intentional product decision:
# FAILS OPEN (never NOT COMPUTED) when every candidate fails -- content
# moderation degrading to "blocked" would stop every post; this is
# unchanged by the migration, only verified it still holds.
# ═══════════════════════════════════════════════════════════════════════════

def test_safety_check_happy_path_returns_classifier_result(monkeypatch):
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_SAFETY: "ok"}))

    result = _run(main.check_content_safety(
        main.ContentModerationRequest(content="great new sale!"), current_user={"id": "u"}))

    assert result["status"] == "SUCCESS"
    assert result["safe"] is True
    assert result["safety"]["is_safe"] is True


def test_safety_check_all_providers_down_fails_open_not_closed(monkeypatch):
    """THE PRODUCT DECISION (unchanged): every candidate failing must still
    fail OPEN (safe=True, content allowed), not NOT COMPUTED/blocked -- a
    sustained classifier outage must never silently disable publishing."""
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_SAFETY: "fail_500"}))

    result = _run(main.check_content_safety(
        main.ContentModerationRequest(content="great new sale!"), current_user={"id": "u"}))

    assert result == {"status": "SUCCESS", "safe": True, "filtered": None, "safety": {}}


# ═══════════════════════════════════════════════════════════════════════════
# /api/quick/task and /api/agent/reason — raw text contracts
# ═══════════════════════════════════════════════════════════════════════════

def test_quick_task_happy_path_succeeds(monkeypatch):
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_FAST: "done"}))

    result = _run(main.quick_task(
        main.QuickTaskRequest(task="summarize", context="x"), current_user={"id": "u"}))
    assert result == {"status": "SUCCESS", "result": "done"}


def test_quick_task_all_providers_down_returns_not_computed(monkeypatch):
    from fastapi import HTTPException

    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_FAST: "fail_500"}))

    with pytest.raises(HTTPException) as exc_info:
        _run(main.quick_task(main.QuickTaskRequest(task="summarize"), current_user={"id": "u"}))
    assert exc_info.value.status_code == 502
    assert exc_info.value.detail["disclosure"] == "NOT COMPUTED"


def test_agent_reason_happy_path_succeeds(monkeypatch):
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_REASONING: "step 1, step 2"}))

    result = _run(main.agent_reason(
        main.QuickTaskRequest(task="plan a launch"), current_user={"id": "u"}))
    assert result == {"status": "SUCCESS", "reasoning": "step 1, step 2"}


def test_agent_reason_all_providers_down_returns_not_computed(monkeypatch):
    from fastapi import HTTPException

    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_REASONING: "fail_500"}))

    with pytest.raises(HTTPException) as exc_info:
        _run(main.agent_reason(main.QuickTaskRequest(task="plan a launch"), current_user={"id": "u"}))
    assert exc_info.value.status_code == 502
    assert exc_info.value.detail["disclosure"] == "NOT COMPUTED"


# ═══════════════════════════════════════════════════════════════════════════
# /api/insights/briefing — daily_briefing
# ═══════════════════════════════════════════════════════════════════════════

def test_insights_briefing_happy_path_succeeds(monkeypatch):
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_STRATEGY: "top priorities..."}))

    result = _run(main.daily_briefing(current_user={"id": "u"}))
    assert result["briefing"] == "top priorities..."
    assert "date" in result


def test_insights_briefing_all_providers_down_returns_not_computed(monkeypatch):
    from fastapi import HTTPException

    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_STRATEGY: "fail_500"}))

    with pytest.raises(HTTPException) as exc_info:
        _run(main.daily_briefing(current_user={"id": "u"}))
    assert exc_info.value.status_code == 502
    assert exc_info.value.detail["disclosure"] == "NOT COMPUTED"


# ═══════════════════════════════════════════════════════════════════════════
# /api/metrics/score — score_metrics. Intentional product decision: FAILS
# QUIETLY to [] (never raises, never NOT COMPUTED) when every candidate
# fails -- a KPI alert feed degrading to "no alerts" rather than surfacing
# an error banner on the dashboard. Unchanged by the migration.
# ═══════════════════════════════════════════════════════════════════════════

def test_metrics_score_happy_path_returns_parsed_array(monkeypatch):
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async",
                         _nvidia_dispatcher({main.MODEL_FAST: '[{"kpi": "CAC", "alert": "rising"}]'}))

    result = _run(main.score_metrics(
        main.MetricsScoringRequest(kpis={"cac": {"value": 10, "delta": 5.0}}),
        current_user={"id": "u"}))
    assert result == [{"kpi": "CAC", "alert": "rising"}]


def test_metrics_score_all_providers_down_fails_quietly_to_empty_list(monkeypatch):
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_FAST: "fail_500"}))

    result = _run(main.score_metrics(
        main.MetricsScoringRequest(kpis={"cac": {"value": 10, "delta": 5.0}}),
        current_user={"id": "u"}))
    assert result == []


# ═══════════════════════════════════════════════════════════════════════════
# /api/v1/neural/generate — generate_legacy
# ═══════════════════════════════════════════════════════════════════════════

def test_neural_generate_legacy_happy_path_succeeds(monkeypatch):
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_MAIN: "generated content"}))

    result = _run(main.generate_legacy(
        main.MissionRequest(name="m", platform="Instagram", objective="grow awareness"),
        current_user={"id": "u"}))
    assert result == {"status": "SUCCESS", "content": "generated content"}


def test_neural_generate_legacy_all_providers_down_returns_not_computed(monkeypatch):
    from fastapi import HTTPException

    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_MAIN: "fail_500"}))

    with pytest.raises(HTTPException) as exc_info:
        _run(main.generate_legacy(
            main.MissionRequest(name="m", platform="Instagram", objective="grow awareness"),
            current_user={"id": "u"}))
    assert exc_info.value.status_code == 502
    assert exc_info.value.detail["disclosure"] == "NOT COMPUTED"


# ═══════════════════════════════════════════════════════════════════════════
# /api/chat/message — streaming SSE endpoint
# ═══════════════════════════════════════════════════════════════════════════

async def _collect_sse(req, current_user):
    resp = await main.chat_message(req, current_user=current_user)
    chunks = []
    async for chunk in resp.body_iterator:
        chunks.append(chunk if isinstance(chunk, str) else chunk.decode())
    return "".join(chunks)


def test_chat_message_happy_path_streams_content(monkeypatch):
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_FAST: "Hello from MAA AI"}))

    body = _run(_collect_sse(main.ChatRequest(message="hi"), {"id": "u"}))
    assert "Hello from MAA AI" in body
    assert "[DONE]" in body
    assert '"error"' not in body


def test_chat_message_all_providers_down_streams_honest_error_event(monkeypatch):
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_FAST: "fail_500"}))

    body = _run(_collect_sse(main.ChatRequest(message="hi"), {"id": "u"}))
    assert '"error"' in body
    assert "NOT COMPUTED" in body
    assert "correlation_id" in body
    assert "[DONE]" in body


def test_chat_message_all_down_wall_clock_is_bounded(monkeypatch):
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async",
                         _nvidia_dispatcher({main.MODEL_FAST: "fail_500"}, delay=0.02))

    start = time.monotonic()
    _run(_collect_sse(main.ChatRequest(message="hi"), {"id": "u"}))
    elapsed = time.monotonic() - start
    assert elapsed < 5.0, f"chat/message all-down took {elapsed:.2f}s -- looks like a hang, not a bounded failure"


# ═══════════════════════════════════════════════════════════════════════════
# /api/competitor/analyze — _run_swot_job background task
# ═══════════════════════════════════════════════════════════════════════════

def _competitor_req():
    return main.CompetitorRequest(
        competitors=[main.CompetitorEntry(name="RivalCo", url="https://rival.example.com")],
        brand_name="Gymshark", industry="Fitness apparel",
    )


async def _fake_intel_always_empty(name, url=None):
    return ""


def test_competitor_analyze_job_happy_path_marks_done(monkeypatch):
    job_id = "job-happy"
    main._jobs[job_id] = {"status": "running", "stage": "starting", "result": None,
                           "error": None, "owner_id": "u"}
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "fetch_competitor_intel", _fake_intel_always_empty)
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({
        main.MODEL_COMPETITOR: '{"competitors": [{"name": "RivalCo"}], "opportunities": [], '
                                '"threats": [], "recommended_positioning": "", '
                                '"counter_strategy": "", "market_gap": ""}',
    }))

    async def _fake_db_insert(table, row):
        return None

    monkeypatch.setattr(main, "db_insert_async", _fake_db_insert)

    _run(main._run_swot_job(job_id, _competitor_req(), "u"))

    assert main._jobs[job_id]["status"] == "done"
    # W3: the radar result now carries Fact Sheet fields and six scored axes
    # per competitor; the competitor set is still exactly the one requested.
    comps = main._jobs[job_id]["result"]["competitors"]
    assert [(c["name"], c["origin"]) for c in comps] == [("RivalCo", "user-supplied")]
    assert len(comps[0]["scores"]) == 6


def test_competitor_analyze_job_all_providers_down_marks_error_not_done(monkeypatch):
    """THE BUG this guards against: a total model failure must mark the job
    'error' with an honest message, never 'done' with an empty-looking
    result that could be misread as 'no competitors found'."""
    job_id = "job-down"
    main._jobs[job_id] = {"status": "running", "stage": "starting", "result": None,
                           "error": None, "owner_id": "u"}
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "fetch_competitor_intel", _fake_intel_always_empty)
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia_dispatcher({main.MODEL_COMPETITOR: "fail_500"}))

    _run(main._run_swot_job(job_id, _competitor_req(), "u"))

    assert main._jobs[job_id]["status"] == "error"
    # W3.5: the user-facing error is one friendly, retryable line; the
    # technical detail (provider failure, correlation id) goes to the log.
    assert main._jobs[job_id]["error"] == "We couldn't load the competitor assessment. Try again."
    assert main._jobs[job_id]["retry"] is True and main._jobs[job_id]["result"] is None
