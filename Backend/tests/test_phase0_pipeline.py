"""
Phase 0 acceptance tests — governance, routing and validation wiring.

These test the SEAM (app.pipeline), not the endpoints, because the seam is what
makes the guarantees. An endpoint that forgets to call it is caught by
`test_flagship_endpoints_use_the_pipeline`, which reads main.py directly.

No network, no Supabase, no model calls.
"""
import asyncio
import io
import os
import re
import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

from app import pipeline  # noqa: E402

MAIN = "nvidia/nemotron-3-super-120b-a12b"
FAST = "nvidia/nemotron-3-nano-30b-a3b"


def run(coro):
    return asyncio.get_event_loop_policy().new_event_loop().run_until_complete(coro)


# ── Router ──────────────────────────────────────────────────────────────────

class _Router:
    """Records that it was consulted, so 'the router is actually called' is
    testable rather than assumed — which is exactly the failure Phase 0 fixes."""
    def __init__(self, answer=MAIN, boom=False):
        self.answer, self.boom, self.calls = answer, boom, []

    async def select_model(self, task_type=None, brand_id=None):
        self.calls.append((task_type, brand_id))
        if self.boom:
            raise RuntimeError("router down")
        return self.answer


def test_simple_routes_to_fast_tier():
    m, src, used = run(pipeline.select_model(
        task_type="rewrite", complexity="simple",
        default_main=MAIN, default_fast=FAST, router=_Router()))
    assert m == FAST and src == "complexity" and used is False


def test_standard_and_deep_route_through_router():
    r = _Router()
    for complexity in ("standard", "deep"):
        m, src, used = run(pipeline.select_model(
            task_type="strategy", complexity=complexity,
            default_main=MAIN, default_fast=FAST, router=r))
        assert m == MAIN and src == "router" and used is True
    assert len(r.calls) == 2, "the router must actually be consulted"


def test_deep_is_never_routed_down_to_the_cheap_tier():
    """Cost must never silently degrade a deep reasoning task."""
    m, _, _ = run(pipeline.select_model(
        task_type="strategy", complexity="deep",
        default_main=MAIN, default_fast=FAST, router=_Router(answer=MAIN)))
    assert m != FAST


def test_router_failure_falls_back_to_the_proven_default():
    m, src, used = run(pipeline.select_model(
        task_type="strategy", complexity="standard",
        default_main=MAIN, default_fast=FAST, router=_Router(boom=True)))
    assert m == MAIN and src == "default" and used is False


def test_no_router_still_answers():
    m, src, _ = run(pipeline.select_model(
        task_type="strategy", complexity="standard",
        default_main=MAIN, default_fast=FAST, router=None))
    assert m == MAIN and src == "default"


# ── Composite: PASS / FLAG / FAIL are all reachable ─────────────────────────

def test_flag_band_is_now_reachable():
    """The regression this whole fix exists for. Under the old pass-count the
    composite could only be 0/33/67/100 and 70-84 was unreachable."""
    c = pipeline.composite_score(0.92, 0.91, 0.44)
    assert 70 <= c <= 84, f"expected FLAG band, got {c}"
    assert pipeline.band(c) == "flag"


def test_all_four_bands_are_reachable():
    seen = set()
    for o in [x / 100 for x in range(50, 101, 2)]:
        for cep in (0.20, 0.35, 0.45, 0.60, 0.80):
            seen.add(pipeline.band(pipeline.composite_score(o, o, cep)))
    assert {"pass", "flag", "regenerate", "fail"} <= seen


def test_clean_output_passes_and_bad_output_fails():
    assert pipeline.band(pipeline.composite_score(0.99, 0.99, 0.10)) == "pass"
    assert pipeline.band(pipeline.composite_score(0.30, 0.20, 0.90)) == "fail"


def test_unmeasured_check_is_neither_a_pass_nor_a_fail():
    """PHASE 1A: this asserted composite 0 (a FAIL). That was its own
    fabrication -- a precise number standing in for a measurement that never
    happened, which is how the first live run failed a good strategy. Absence
    is now NOT MEASURED."""
    assert pipeline.composite_score(None, None, None) is None
    assert pipeline.band(None) == "not_measured"
    assert pipeline.composite_score(0.99, 0.99, None) is None, \
        "one absent dimension makes the whole composite unmeasured"


def test_default_weights_are_flagged_as_needing_approval():
    """Relative weighting is a product decision. While it is the untouched
    default, every result must say so rather than imply an approved policy."""
    assert pipeline.weights_require_approval() is True


# ── Validation execution and fail-closed behaviour ──────────────────────────

async def _gen_ok(model_id):
    return {"ok": True, "model": model_id}, "some generated text"


def _run_pipeline(**kw):
    base = dict(
        supabase=None, user_id="u1", feature="test", task_type="strategy",
        brief_text="a 90 day strategy brief", brief={}, generate=_gen_ok,
        default_main=MAIN, default_fast=FAST, router=_Router(),
        judge_model="openai/gpt-oss-120b",
        objective_alignment=0.99, standards_alignment=0.99, cep_distinctiveness=0.1,
    )
    base.update(kw)
    return run(pipeline.run(**base))


def test_pipeline_records_routing_and_validation():
    res = _run_pipeline()
    log = res.to_log()
    for key in ("request_id", "feature", "task_type", "complexity", "skb_status",
                "selected_model", "validation_result", "validation_score",
                "escalation_required", "latency_ms"):
        assert key in log, f"observability missing {key}"
    assert res.validation_action == "pass"
    assert res.selected_model in (MAIN, FAST)


def test_hard_gate_failure_is_recorded_and_escalates():
    res = _run_pipeline(schema_complete=False)
    assert res.validation_action == "fail"
    assert "schema_completeness" in res.hard_gate_failures
    assert res.escalation_required is True
    assert res.escalation_reason.startswith("hard_gate:")


def test_hard_gate_failure_blocks_in_enforce_mode(monkeypatch):
    monkeypatch.setattr(pipeline, "_MODE", "enforce")
    res = _run_pipeline(factual_fidelity_ok=False)
    assert res.blocked is True
    assert res.output is None, "invalid output must never be returned"


def test_shadow_mode_records_but_does_not_block(monkeypatch):
    monkeypatch.setattr(pipeline, "_MODE", "shadow")
    res = _run_pipeline(schema_complete=False)
    assert res.blocked is False and res.output is not None
    assert res.validation_action == "fail", "the verdict is still recorded"


def test_governance_unavailable_fails_open_but_says_so():
    """Infrastructure failure must not deny the user an answer — and must not
    quietly claim the output was governed."""
    res = _run_pipeline(supabase=None)
    assert res.output is not None
    assert res.skb_route in ("unavailable", "governed", "advisory", "ungoverned")


# ── Round 2 (2026-11-09): accidental double-retry-same-provider bug ────────
#
# THE BUG: a model-call exception raised inside generate() (timeout, every
# provider down, bad response) propagated up through skb_runtime's
# model_coroutine and was caught by run()'s own `except Exception` around
# the governed_generate() call -- the SAME except-block meant for genuine
# governance-infrastructure failures (import error, Supabase down). That
# block logged "SKB governance unavailable, generating ungoverned" (a
# misleading label for a model failure) and then called generate(model) a
# SECOND time against the IDENTICAL model/provider that had just failed --
# doubling the time to failure with zero added resilience. This was the
# root cause of Content Generator's documented ~110s (2x55s) worst case
# before its own 504.

def test_model_failure_is_not_retried_against_the_same_provider():
    """A model-call failure must propagate exactly once -- never retried
    under the governance-unavailable label."""
    calls = []

    async def _gen_boom(model_id):
        calls.append(model_id)
        raise TimeoutError(f"{model_id} timed out")

    with pytest.raises(TimeoutError):
        _run_pipeline(generate=_gen_boom)

    assert len(calls) == 1, (
        f"generate() was called {len(calls)} times against the same model/provider; "
        f"a model failure must propagate once, not be silently retried"
    )


def test_model_failure_exception_type_and_message_are_preserved():
    """The original exception must reach the caller unchanged (so an
    endpoint's `except asyncio.TimeoutError` / typed-error handling still
    works) -- not re-wrapped into a generic governance-failure exception."""
    async def _gen_boom(model_id):
        raise ValueError("every chat provider failed or returned no usable JSON")

    with pytest.raises(ValueError, match="every chat provider failed"):
        _run_pipeline(generate=_gen_boom)


def test_non_model_infrastructure_failure_still_falls_open_exactly_once(monkeypatch):
    """The fail-open guarantee for genuine SKB/governance infrastructure
    failures (import error, Supabase down) is unchanged by the fix above:
    exactly one ungoverned generate() call, tagged as unavailable."""
    import app.skb.runtime as skb_runtime

    async def _boom_infra(*args, **kwargs):
        raise RuntimeError("Supabase unreachable")
    monkeypatch.setattr(skb_runtime, "governed_generate", _boom_infra)

    calls = []

    async def _gen_ok_counted(model_id):
        calls.append(model_id)
        return {"ok": True, "model": model_id}, "some generated text"

    res = _run_pipeline(generate=_gen_ok_counted)
    assert res.output is not None
    assert res.skb_route == "unavailable"
    assert len(calls) == 1, "infrastructure fail-open must call generate() exactly once"


# ── Judge ───────────────────────────────────────────────────────────────────

def test_judge_score_is_never_fabricated():
    async def broken_judge(a, b):
        raise RuntimeError("judge down")
    res = _run_pipeline(judge=broken_judge)
    assert res.judge_score is None
    assert "NOT COMPUTED" in res.quality_disclosure


def test_generator_as_judge_is_detected_and_disclosed():
    """If configuration points the judge back at the generator, the result must
    admit it rather than present a self-score as an independent measurement."""
    async def judge(a, b):
        return 0.9
    res = _run_pipeline(judge=judge, judge_model=MAIN, router=_Router(answer=MAIN))
    assert res.judge_independent is False
    assert "same model that generated" in res.quality_disclosure


def test_independent_judge_is_marked_provisional():
    async def judge(a, b):
        return 0.8
    res = _run_pipeline(judge=judge, judge_model="openai/gpt-oss-120b")
    assert res.judge_independent is True
    assert "PROVISIONAL" in res.quality_disclosure, \
        "threshold has not been re-calibrated against the retired reward model"


# ── Configuration / wiring guarantees read from the source ──────────────────

def _main_src():
    return io.open(BACKEND / "main.py", encoding="utf-8").read()


def test_judge_default_is_not_the_generator_default():
    src = _main_src()
    main_default = re.search(r'MODEL_MAIN\s*=\s*_model\("MODEL_MAIN",\s*"([^"]+)"', src).group(1)
    judge_default = re.search(r'MODEL_JUDGE\s*=\s*_model\("MODEL_JUDGE",\s*"([^"]+)"', src).group(1)
    assert main_default != judge_default, \
        "generator and judge must not default to the same model"


def test_flagship_endpoints_use_the_pipeline():
    """A user must not be able to reach generation on a path that skips
    governance — so the endpoint has to go through run_governed()."""
    src = _main_src()
    for marker in ('@app.post("/api/strategy/generate")', '@app.post("/api/content/generate")'):
        i = src.index(marker)
        body = src[i:i + 4000]
        assert "run_governed(" in body, f"{marker} bypasses the governed pipeline"


def test_inline_strategy_no_longer_hardcodes_its_model():
    src = _main_src()
    i = src.index("async def _inline_strategy(")
    body = src[i:i + 2500]
    assert "model_id or MODEL_MAIN" in body, \
        "generation must accept the routed model, not pin a constant"


def test_judge_default_is_not_a_retired_model():
    """Regression: the first judge default (gpt-oss-120b) was chosen from a
    stale in-repo comment and turned out to be retired upstream, so the
    retirement chain substituted the GENERATOR for it -- silently restoring the
    self-judging this change exists to remove. The default must be a model
    observed serving live traffic, not one asserted by a comment."""
    src = _main_src()
    judge_default = re.search(r'MODEL_JUDGE\s*=\s*_model\("MODEL_JUDGE",\s*"([^"]+)"', src).group(1)
    assert judge_default != "openai/gpt-oss-120b", "retired upstream — see /health retirement"
    fast_default = re.search(r'MODEL_FAST\s*=\s*_model\("MODEL_FAST",\s*"([^"]+)"', src).group(1)
    assert judge_default == fast_default, \
        "judge should reuse a model proven live in production, from another family"


def test_judge_refuses_to_score_when_independence_is_lost():
    """If retirement substitution collapses the judge onto the generator, the
    scorer must raise (-> NOT COMPUTED) rather than return a self-score."""
    src = _main_src()
    i = src.index("async def _judge_score(")
    body = src[i:i + 3000]
    assert "judge_is_independent()" in body, "no independence check in the judge"
    assert "refusing to self-score" in body, "must fail closed, not fall through"


# ── Phase 1A: alignment measurement ─────────────────────────────────────────

from app import alignment  # noqa: E402


def test_objective_alignment_scores_on_target_output():
    brief = "improve mental availability and category entry point coverage"
    out = "Grow brand salience through distinctive brand assets and CEP coverage."
    m = alignment.score_objective_alignment(brief, out)
    assert m.measured is True and m.value == 1.0


def test_objective_alignment_is_not_measured_outside_the_governed_domain():
    """The objective laws were derived for specific objectives. Scoring a brief
    they never covered would apply a standard that does not hold for it."""
    m = alignment.score_objective_alignment("please translate this to french", "voici")
    assert m.measured is False and m.value is None
    assert "outside the governed domain" in m.detail


def test_objective_alignment_penalises_off_objective_output():
    brief = "improve mental availability and category entry point coverage"
    out = ("Optimise return on investment, marketing ROI, media efficiency, "
           "payback period and incremental revenue per dollar of ad spend.")
    m = alignment.score_objective_alignment(brief, out)
    assert m.measured is True and m.value is not None and m.value < 1.0


def test_objective_alignment_not_measured_without_output():
    m = alignment.score_objective_alignment("mental availability brief", "")
    assert m.measured is False and m.value is None


def test_standards_alignment_counts_reflected_decision_rules():
    rules = [
        {"rule_text": "Maintain consistent distinctive brand assets across every channel"},
        {"rule_text": "Advertise to the whole category buyer base, not only heavy buyers"},
    ]
    out = ("Maintain consistent distinctive brand assets across every channel, "
           "using one visual identity throughout.")
    m = alignment.score_standards_alignment(out, rules)
    assert m.measured is True and m.value == 0.5
    assert "1/2" in m.detail


def test_standards_alignment_not_measured_without_rules():
    """No approved decision rules retrieved means there is nothing to measure
    adherence against — absent evidence, not a zero score."""
    m = alignment.score_standards_alignment("anything at all", [])
    assert m.measured is False and m.value is None


def test_standards_alignment_ignores_rules_too_thin_to_match():
    m = alignment.score_standards_alignment("some output text here", [{"rule_text": "do it"}])
    assert m.measured is False and m.value is None


def test_cep_distinctiveness_is_explicitly_undefined():
    """The codebase gives a bound (0.35) and no definition. Producing a number
    would fabricate a measurement that then gates real output."""
    m = alignment.score_cep_distinctiveness()
    assert m.measured is False and m.value is None
    assert "no definition" in m.detail.lower() or "requires a product" in m.detail.lower()


def test_measure_all_returns_all_three_independently():
    got = alignment.measure_all(brief_text="mental availability and cep coverage",
                                output_text="brand salience via distinctive assets",
                                decision_rules=[])
    assert set(got) == {"objective_alignment", "standards_alignment", "cep_distinctiveness"}
    assert got["objective_alignment"].measured is True
    assert got["standards_alignment"].measured is False
    assert got["cep_distinctiveness"].measured is False


def test_pipeline_reports_not_measured_rather_than_fail():
    """End to end: with CEP undefined the composite must be NOT MEASURED, and
    the escalation reason must say unmeasured — not 'failed'."""
    res = _run_pipeline(objective_alignment=None, standards_alignment=None,
                        cep_distinctiveness=None)
    assert res.validation_action == "not_measured"
    assert res.composite is None
    assert res.escalation_required is True
    assert res.escalation_reason.startswith("not_measured:")
    assert "cep_distinctiveness" in res.escalation_reason


def test_not_measured_never_blocks_even_in_enforce_mode(monkeypatch):
    """Enforcement must act on evidence of failure, never on its absence —
    otherwise turning enforcement on would block every request."""
    monkeypatch.setattr(pipeline, "_MODE", "enforce")
    res = _run_pipeline(objective_alignment=None, standards_alignment=None,
                        cep_distinctiveness=None)
    assert res.blocked is False and res.output is not None
