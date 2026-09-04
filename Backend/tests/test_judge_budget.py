"""
Regression tests for the judge token-budget fix (2026-09-04).

THE BUG
    MODEL_JUDGE is openai/gpt-oss-20b, a REASONING model. It was called with
    max_tokens=8 on the assumption that emitting "0.72" needs almost no budget.
    A reasoning model spends tokens thinking before it emits visible content, so
    the whole allowance went to reasoning and `message.content` came back empty.
    Production logged, on every single request:

        [quality_gate] judge returned no parsable score: ''

    Zero judge scores were ever produced, which is why no threshold could be
    calibrated -- n was 0, not small.

These tests exercise the real `_judge_score`, with the model call stubbed, so
they prove the behaviour rather than asserting on source text. They skip when
main.py's runtime dependencies are absent, because a test that can only run with
production credentials installed is a test nobody runs.
"""
import asyncio
import os

import pytest

os.environ.setdefault("SUPABASE_URL", "https://stub.supabase.co")
os.environ.setdefault("SUPABASE_SECRET_KEY", "stub")
os.environ.setdefault("NVIDIA_API_KEY", "stub")

main = pytest.importorskip(
    "main", reason="main.py runtime deps (fastapi/openai/supabase) not installed here")


def run(coro):
    return asyncio.get_event_loop_policy().new_event_loop().run_until_complete(coro)


class _Msg:
    def __init__(self, content):
        self.content = content


class _Choice:
    def __init__(self, content):
        self.message = _Msg(content)


class _Completion:
    def __init__(self, content):
        self.choices = [_Choice(content)]


def _stub(content, capture=None):
    async def _call(**kwargs):
        if capture is not None:
            capture.update(kwargs)
        return _Completion(content)
    return _call


# ── the fix itself ──────────────────────────────────────────────────────────

def test_judge_budget_is_no_longer_starving():
    """8 tokens is the defect. The value must be large enough for a reasoning
    model to think and still emit the number."""
    assert main._JUDGE_MAX_TOKENS >= 256, (
        f"judge budget {main._JUDGE_MAX_TOKENS} is too small for a reasoning model")


def test_judge_passes_the_budget_to_the_model_call(monkeypatch):
    captured = {}
    monkeypatch.setattr(main, "call_nvidia_with_timeout", _stub("0.71", captured))
    run(main._judge_score("a prompt", "a response"))
    assert captured["max_tokens"] == main._JUDGE_MAX_TOKENS, \
        "the budget constant must actually reach the model call"


def test_judge_returns_a_parsable_score(monkeypatch):
    """The headline guarantee: given a normal reply, a score comes back."""
    monkeypatch.setattr(main, "call_nvidia_with_timeout", _stub("0.72"))
    assert run(main._judge_score("p", "r")) == 0.72


@pytest.mark.parametrize("reply,expected", [
    ("0.00", 0.0),
    ("1.0", 1.0),
    ("0.5", 0.5),
    ("  0.83  ", 0.83),
    ("Score: 0.64", 0.64),
])
def test_judge_parses_the_shapes_a_model_actually_returns(monkeypatch, reply, expected):
    monkeypatch.setattr(main, "call_nvidia_with_timeout", _stub(reply))
    assert run(main._judge_score("p", "r")) == expected


# ── what must NOT have changed ──────────────────────────────────────────────

def test_empty_content_still_fails_closed(monkeypatch):
    """The exact starvation shape. It must still refuse rather than invent a
    number -- the fix removes the cause, it does not paper over the symptom."""
    monkeypatch.setattr(main, "call_nvidia_with_timeout", _stub(""))
    with pytest.raises(ValueError, match="no parsable score"):
        run(main._judge_score("p", "r"))


def test_scorer_returns_none_not_a_number_when_the_judge_fails(monkeypatch):
    """End to end through _nemotron_score: an unavailable judge yields None,
    never a fabricated score."""
    async def _boom(**kwargs):
        raise RuntimeError("judge down")
    monkeypatch.setattr(main, "call_nvidia_with_timeout", _boom)
    assert run(main._nemotron_score("p", "r")) is None


def test_independence_guard_still_refuses_to_self_score(monkeypatch):
    """If retirement substitution collapses the judge onto the generator, the
    judge must refuse. The budget fix must not have loosened this."""
    monkeypatch.setattr(main, "judge_is_independent", lambda: False)
    monkeypatch.setattr(main, "call_nvidia_with_timeout", _stub("0.9"))
    with pytest.raises(ValueError, match="refusing to self-score"):
        run(main._judge_score("p", "r"))


def test_quality_threshold_was_not_touched():
    """0.35 stays exactly where it was and stays PROVISIONAL. Calibration is a
    later, evidence-based decision -- not a side effect of a budget fix."""
    import inspect
    sig = inspect.signature(main._with_quality_gate)
    assert sig.parameters["threshold"].default == 0.35


def test_judge_identity_is_still_independent_by_default():
    assert main.MODEL_JUDGE != main.MODEL_MAIN
