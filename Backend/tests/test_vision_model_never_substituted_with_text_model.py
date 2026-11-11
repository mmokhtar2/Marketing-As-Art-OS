"""
Live-found bug (Round 3) — discovered by actually testing the deployed
Visual Lab against production after this round's own fixes shipped:
`GET /health` on the live server showed

    "retirement": {
        "retired": ["meta/llama-3.2-11b-vision-instruct", ...],
        "substitutions": {"meta/llama-3.2-11b-vision-instruct": "openai/gpt-oss-20b", ...}
    }

i.e. the SAME _MODEL_SUBSTITUTIONS mechanism built for TEXT models and
_TEXT_MODEL_CHAIN had already silently routed every NVIDIA vision call on
that running process to "openai/gpt-oss-20b" -- a TEXT-ONLY model that
cannot read the image_url content block a vision call sends it at all.
This is a live, currently-active contributor to Visual Lab's "no provider
returned a usable result" failures (reproduced live: 3/3 attempts 502'd
against production, both before AND after this round's provider-pool and
leak-guard fixes were deployed).

These tests prove the fix: a model in VISION_MODELS is never substituted
with a text-chain model, whether or not a bad substitution was already
recorded for it (simulating the exact live state found above), and the
candidate instead fails cleanly so the gateway can try the next candidate
(Groq/OpenRouter vision models) rather than silently calling a model that
cannot see the image.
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


class _RetiredErr(Exception):
    def __init__(self, status_code):
        self.status_code = status_code
        super().__init__(f"http {status_code}: model has reached its end of life")


@pytest.fixture(autouse=True)
def _reset_model_state():
    """_DEAD_MODELS / _MODEL_SUBSTITUTIONS are process-global and persist
    across calls by design (that is the whole point of the mechanism) --
    reset around every test so one test's simulated retirement can't leak
    into another."""
    main._DEAD_MODELS.clear()
    main._MODEL_SUBSTITUTIONS.clear()
    yield
    main._DEAD_MODELS.clear()
    main._MODEL_SUBSTITUTIONS.clear()


def _fake_client(fail_models: set):
    calls = []

    class _Client:
        class chat:
            class completions:
                @staticmethod
                def create(**kwargs):
                    calls.append(kwargs["model"])
                    if kwargs["model"] in fail_models:
                        raise _RetiredErr(410)
                    class _Resp:
                        class _Choice:
                            class _Msg:
                                content = "ok"
                            message = _Msg()
                        choices = [_Choice()]
                    return _Resp()
    return _Client(), calls


def test_a_retired_vision_model_is_never_substituted_with_a_text_chain_model(monkeypatch):
    client, calls = _fake_client(fail_models={main.MODEL_VISION})
    with pytest.raises(_RetiredErr):
        main.call_nvidia(main.MODEL_VISION, [{"role": "user", "content": "hi"}], client=client)
    # Exactly one attempt -- the vision model itself -- never a text-chain substitute.
    assert calls == [main.MODEL_VISION]
    assert main.MODEL_VISION not in main._MODEL_SUBSTITUTIONS


def test_reproduces_the_exact_live_bug_state_and_proves_it_no_longer_misroutes(monkeypatch):
    """Simulates the EXACT state /health showed on the live deployment:
    a bad substitution already recorded for MODEL_VISION from a previous
    (pre-fix) retirement event in this process's lifetime. Even with that
    stale, bad mapping present, a new vision call must NOT be routed
    through it."""
    main._MODEL_SUBSTITUTIONS[main.MODEL_VISION] = "openai/gpt-oss-20b"  # the exact live bad state
    client, calls = _fake_client(fail_models=set())  # the vision model itself would succeed if actually called
    result = main.call_nvidia(main.MODEL_VISION, [{"role": "user", "content": "hi"}], client=client)
    assert result.choices[0].message.content == "ok"
    # Must have called the REAL vision model, not the stale bad substitute.
    assert calls == [main.MODEL_VISION]
    assert "openai/gpt-oss-20b" not in calls


def test_text_models_are_unaffected_still_substitute_normally(monkeypatch):
    """Sanity check this fix didn't disable the (correct, working)
    text-model-retirement fallback for ordinary text models."""
    assert main.MODEL_MAIN not in main.VISION_MODELS
    live_alternative = next(m for m in main._TEXT_MODEL_CHAIN if m != main.MODEL_MAIN)
    client, calls = _fake_client(fail_models={main.MODEL_MAIN})
    result = main.call_nvidia(main.MODEL_MAIN, [{"role": "user", "content": "hi"}], client=client)
    assert result.choices[0].message.content == "ok"
    assert calls == [main.MODEL_MAIN, live_alternative]
    assert main._MODEL_SUBSTITUTIONS[main.MODEL_MAIN] == live_alternative


def test_vision_models_set_contains_model_vision():
    assert main.MODEL_VISION in main.VISION_MODELS
