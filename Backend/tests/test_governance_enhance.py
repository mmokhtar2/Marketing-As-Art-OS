"""
Governance in ENHANCE mode (launch decision, 2026-10-02): the SKB gates are
enforced as an output-enhancement layer — they act on their verdict by
improving a weak draft, and they never withhold an answer.
"""
import asyncio

from app import pipeline

MAIN, FAST = "main-model", "fast-model"


def run(coro):
    return asyncio.get_event_loop().run_until_complete(coro)


def _pipeline(generate, **kw):
    return run(pipeline.run(
        supabase=None, user_id="u1", feature="strategy", task_type="strategy",
        brief_text="90-day growth strategy for a Dubai real-estate brand",
        brief={}, generate=generate, default_main=MAIN, default_fast=FAST, **kw))


def test_enhance_is_the_launch_default():
    assert pipeline.governance_mode() in pipeline._VALID_MODES
    assert pipeline._VALID_MODES == ("shadow", "enhance", "enforce")


def test_unknown_mode_falls_back_to_enhance(monkeypatch):
    monkeypatch.setattr(pipeline, "_MODE", "nonsense")
    assert pipeline.governance_mode() == "enhance"


def test_weak_draft_is_regenerated_once_with_guidance_and_better_one_ships(monkeypatch):
    monkeypatch.setattr(pipeline, "_MODE", "enhance")
    calls = []

    async def generate(model, feedback=""):
        calls.append(feedback)
        return ({"draft": len(calls)}, f"draft {len(calls)}")

    scores = iter([40, 90])        # first draft FAIL band, second PASS band
    monkeypatch.setattr(pipeline, "composite_score", lambda *a, **k: next(scores))

    res = _pipeline(generate)
    assert len(calls) == 2, "exactly one enhancement attempt"
    assert calls[0] == "" and calls[1], "the rewrite carries the gate's guidance"
    assert res.output == {"draft": 2}
    assert res.enhanced is True
    assert res.enhancement == {"attempted": True, "adopted": True, "initial_score": 40,
                               "initial_validation": "fail", "final_score": 90}
    assert res.validation_action == "pass"
    assert res.blocked is False
    assert res.public()["enhanced"] is True


def test_first_draft_is_kept_when_the_rewrite_is_not_better(monkeypatch):
    monkeypatch.setattr(pipeline, "_MODE", "enhance")
    n = {"calls": 0}

    async def generate(model, feedback=""):
        n["calls"] += 1
        return ({"draft": n["calls"]}, "text")

    scores = iter([60, 55])
    monkeypatch.setattr(pipeline, "composite_score", lambda *a, **k: next(scores))
    res = _pipeline(generate)
    assert res.output == {"draft": 1}
    assert res.enhanced is False and res.enhancement["adopted"] is False
    assert res.composite == 60


def test_enhance_never_blocks_even_on_an_outright_fail(monkeypatch):
    monkeypatch.setattr(pipeline, "_MODE", "enhance")

    async def generate(model):
        return ({"x": 1}, "text")

    monkeypatch.setattr(pipeline, "composite_score", lambda *a, **k: 10)
    res = _pipeline(generate)
    assert res.blocked is False and res.output is not None
    assert res.validation_action == "fail", "the verdict is still disclosed"


def test_good_draft_is_not_regenerated(monkeypatch):
    monkeypatch.setattr(pipeline, "_MODE", "enhance")
    n = {"calls": 0}

    async def generate(model):
        n["calls"] += 1
        return ({"x": 1}, "text")

    monkeypatch.setattr(pipeline, "composite_score", lambda *a, **k: 92)
    res = _pipeline(generate)
    assert n["calls"] == 1 and res.enhancement == {}


def test_flag_band_ships_without_a_second_call(monkeypatch):
    """FLAG means 'ship, but mark for review' — it does not spend a rewrite."""
    monkeypatch.setattr(pipeline, "_MODE", "enhance")
    n = {"calls": 0}

    async def generate(model):
        n["calls"] += 1
        return ({"x": 1}, "text")

    monkeypatch.setattr(pipeline, "composite_score", lambda *a, **k: pipeline.BAND_FLAG)
    _pipeline(generate)
    assert n["calls"] == 1


def test_hard_gate_failure_is_not_rewritten(monkeypatch):
    """A hard gate is a fact about the request, not the wording."""
    monkeypatch.setattr(pipeline, "_MODE", "enhance")
    n = {"calls": 0}

    async def generate(model):
        n["calls"] += 1
        return ({"x": 1}, "text")

    res = _pipeline(generate, schema_complete=False)
    assert n["calls"] == 1 and res.blocked is False
    assert "schema_completeness" in res.hard_gate_failures


def test_a_failing_rewrite_never_costs_the_user_the_first_draft(monkeypatch):
    monkeypatch.setattr(pipeline, "_MODE", "enhance")
    n = {"calls": 0}

    async def generate(model):
        n["calls"] += 1
        if n["calls"] == 2:
            raise RuntimeError("provider down")
        return ({"draft": 1}, "text")

    monkeypatch.setattr(pipeline, "composite_score", lambda *a, **k: 30)
    res = _pipeline(generate)
    assert res.output == {"draft": 1}
    assert res.enhancement["error"] == "RuntimeError"


def test_shadow_mode_still_makes_exactly_one_call(monkeypatch):
    monkeypatch.setattr(pipeline, "_MODE", "shadow")
    n = {"calls": 0}

    async def generate(model):
        n["calls"] += 1
        return ({"x": 1}, "text")

    monkeypatch.setattr(pipeline, "composite_score", lambda *a, **k: 10)
    _pipeline(generate)
    assert n["calls"] == 1
