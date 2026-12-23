"""/api/brand/vision with a mocked provider chain (live outage 2026-12-23: every scan was a 502)."""
import asyncio
import os

import pytest

for _k in ("SUPABASE_SECRET_KEY", "NVIDIA_API_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY",
           "DODO_PAYMENTS_API_KEY", "DODO_PAYMENTS_WEBHOOK_SECRET"):
    os.environ.setdefault(_k, "stub")
os.environ.setdefault("SUPABASE_URL", "https://stub.supabase.co")
os.environ.setdefault("NEXT_PUBLIC_SUPABASE_URL", "https://stub.supabase.co")

main = pytest.importorskip("main", reason="main.py runtime deps not installed here")

from fastapi import HTTPException  # noqa: E402

from app.services import generation_gateway as gw  # noqa: E402


class _HttpError(Exception):
    def __init__(self, status_code, text):
        super().__init__(f"Error code: {status_code} - {text}")
        self.status_code = status_code


@pytest.fixture(autouse=True)
def _chain(monkeypatch):
    """One OpenRouter key and one NVIDIA key; no network, no database."""
    gw.default_breaker.reset()
    for k in ("GROQ_API_KEY", "GROQ_API_KEY_2", "GROQ_VISION_MODEL", "OPENROUTER_API_KEY_2",
              "OPENROUTER_VISION_MODEL", "OPENROUTER_VISION_MODEL_BACKUP"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setenv("OPENROUTER_API_KEY", "stub")
    monkeypatch.setattr(main, "nvidia_client_2", None)
    monkeypatch.setattr(main, "log_event", lambda *a, **k: None)
    yield
    gw.default_breaker.reset()


def _scan():
    return asyncio.run(main.brand_vision(main.BrandVisionRequest(base64="ZmFrZQ=="),
                                         current_user={"id": "user-1"}))


def _mock(monkeypatch, openrouter, nvidia):
    calls = []

    def _alt(prov, messages, max_tokens=1024):
        calls.append((prov[0], prov[3], max_tokens))
        if isinstance(openrouter, Exception):
            raise openrouter
        return openrouter

    async def _nvidia(model, messages, temperature=0.3, max_tokens=1024, extra_body=None, client=None):
        calls.append(("nvidia", model, max_tokens))
        assert client is None or client.timeout >= 75   # the model takes 14-70s
        if isinstance(nvidia, Exception):
            raise nvidia
        return nvidia

    monkeypatch.setattr(main, "_alt_chat", _alt)
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia)
    return calls


def test_openrouter_answers_first_and_nvidia_is_not_called(monkeypatch):
    calls = _mock(monkeypatch, " Red kangaroo on white. ", "unused")
    assert _scan() == {"status": "SUCCESS", "analysis": "Red kangaroo on white."}
    assert [c[0] for c in calls] == ["openrouter"]


@pytest.mark.parametrize("openrouter", [_HttpError(503, "Provider returned error"), ""])
def test_nvidia_vision_model_answers_when_openrouter_fails(monkeypatch, openrouter):
    calls = _mock(monkeypatch, openrouter, "Red kangaroo on white.")
    assert _scan()["analysis"] == "Red kangaroo on white."
    assert [(c[0], c[1]) for c in calls] == [
        ("openrouter", "nvidia/nemotron-3.5-super-vl:free"), ("nvidia", main.MODEL_VISION)]
    assert main.MODEL_VISION in main.VISION_MODELS    # never swapped for a text-only model
    assert all(4096 <= c[2] <= 8192 for c in calls)   # room to answer after reasoning


def test_every_provider_failing_returns_a_typed_error_after_one_try_each(monkeypatch):
    calls = _mock(monkeypatch, _HttpError(503, "Provider returned error"), _HttpError(400, "nvidia says no"))
    with pytest.raises(HTTPException) as exc:
        _scan()
    assert exc.value.status_code == 502
    detail = exc.value.detail
    assert detail["error"] == "vision_unavailable"
    assert detail["message"] == "Visual scan unavailable, DNA still works."
    assert detail["correlation_id"]
    assert "nvidia says no" not in str(detail)
    assert len(calls) == 2


def test_no_default_openrouter_backup_but_env_can_add_one(monkeypatch):
    assert [p[0] for p in main._alt_vision_providers()] == ["openrouter"]
    monkeypatch.setenv("OPENROUTER_VISION_MODEL_BACKUP", "some/live-vl:free")
    assert [p[3] for p in main._alt_vision_providers()][-1] == "some/live-vl:free"
