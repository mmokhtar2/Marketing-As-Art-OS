"""Launch blocker (Dec 2026): strategy took ~148 s because a slow NVIDIA was waited on for 90 s, then tried
again for 45 s inside the backup chain, then a retired model (410), before Groq answered in under 10 s."""
import asyncio

import pytest
import requests

import main
from app.services import llm_router, provider_cooldown

RETIRED = ("mistralai/mistral-nemotron", "meta/llama3-8b-instruct")


@pytest.fixture(autouse=True)
def clean(monkeypatch):
    provider_cooldown.STATE.reset()
    for k in ("NVIDIA_API_KEY_2", "GROQ_API_KEY_2", "OPENROUTER_API_KEY", "OPENROUTER_API_KEY_2"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setenv("NVIDIA_API_KEY", "n")
    monkeypatch.setenv("GROQ_API_KEY", "g")
    yield
    provider_cooldown.STATE.reset()


def _slow_nvidia(monkeypatch):
    seen = {"primary": [], "backup": []}

    def post(url, **kw):
        seen["primary"].append(kw["timeout"])
        raise requests.exceptions.ReadTimeout("slow")

    async def call_one(provider, model, *a, **k):
        seen["backup"].append((provider["name"], model))
        return {"ok": True, "provider": provider["name"], "model": model, "elapsed": 1.0, "content": "done"}

    monkeypatch.setattr(requests, "post", post)
    monkeypatch.setattr(llm_router, "_call_one", call_one)
    return seen


def _ask():
    return llm_router.nim_chat_with_backup(
        "nvidia/nemotron-3-ultra-550b-a55b", [{"role": "user", "content": "x"}], timeout=90)


def test_primary_wait_is_capped_and_not_repeated_by_the_backup_chain(monkeypatch):
    seen = _slow_nvidia(monkeypatch)
    assert _ask()["choices"][0]["message"]["content"] == "done"
    assert seen["primary"] == [llm_router.PRIMARY_ATTEMPT_SECS] and llm_router.PRIMARY_ATTEMPT_SECS <= 30
    assert seen["backup"][0][0] == "groq"


def test_a_repeatedly_slow_primary_is_skipped_while_cooling(monkeypatch):
    seen = _slow_nvidia(monkeypatch)
    for _ in range(3):
        _ask()
    assert len(seen["primary"]) == provider_cooldown.MODEL_TIMEOUT_THRESHOLD


def test_no_retired_model_is_in_any_default_chain():
    ids = [m for p in llm_router.PROVIDERS for m in p["models"]]
    assert not set(ids) & set(RETIRED)
    from app.engines import content, strategy
    assert content.MODEL_FALLBACK not in RETIRED
    assert strategy.StrategyEngine.MODEL_FALLBACK not in RETIRED


@pytest.mark.parametrize("exc, code", [
    (asyncio.TimeoutError(), "provider_timeout"),
    (RuntimeError("Error code: 429 - Provider returned error"), "provider_capacity"),
    (RuntimeError("Rate limit reached: tokens per day"), "quota_exhausted"),
    (ValueError("not JSON"), "bad_output"),
    (None, "provider_capacity"),
])
def test_total_failure_names_its_cause(exc, code):
    detail = main._provider_down_http(main._FallbackExhausted(exc)).detail
    assert detail["error"] == code and detail["correlation_id"]


def test_an_engine_that_runs_too_long_returns_a_typed_timeout(monkeypatch):
    monkeypatch.setattr(main, "ENGINE_DEADLINE_SECS", 0.05)

    @main.engine_deadline
    async def slow():
        await asyncio.sleep(2)

    with pytest.raises(main.HTTPException) as e:
        asyncio.run(slow())
    assert e.value.status_code == 504 and e.value.detail["error"] == "provider_timeout"
