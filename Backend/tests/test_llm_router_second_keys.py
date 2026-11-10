"""
Round 3 audit (Part G.4, continued) — app/services/llm_router.py is a
SEPARATE provider pool from main.py's _alt_providers()/_gateway_candidates(),
used exclusively by Strategy Engine (app/engines/strategy.py). It was
discovered during this session that the three new rotation keys
(GROQ_API_KEY_2/OPENROUTER_API_KEY_2/NVIDIA_API_KEY_2), already wired into
main.py's pool, did nothing for Strategy Engine -- this module had no
knowledge of them at all, so Strategy would have kept the exact thin-pool
starvation problem the background investigation diagnosed for every other
hub. These tests prove the three "-2" provider entries added to PROVIDERS
pick up the keys correctly and are no-ops when unset.
"""
import os

import pytest

importorskip_reason = "llm_router runtime deps not installed here"
httpx = pytest.importorskip("httpx", reason=importorskip_reason)

import importlib  # noqa: E402

_SECOND_KEY_VARS = ("GROQ_API_KEY_2", "OPENROUTER_API_KEY_2", "NVIDIA_API_KEY_2")


@pytest.fixture
def llm_router(monkeypatch):
    """Fresh import per test so module-level PROVIDERS (built at import
    time from os.environ) reflects exactly this test's env, not whatever
    ran before it in the same process."""
    for v in _SECOND_KEY_VARS:
        monkeypatch.delenv(v, raising=False)
    import app.services.llm_router as mod
    return importlib.reload(mod)


def test_providers_list_has_exactly_six_entries_three_primary_three_second_key(llm_router):
    names = [p["name"] for p in llm_router.PROVIDERS]
    assert names == ["nvidia", "groq", "openrouter", "nvidia-2", "groq-2", "openrouter-2"]


def test_second_key_providers_are_skipped_when_unset(llm_router):
    configured_names = [p["name"] for p in llm_router.configured_providers()]
    assert "nvidia-2" not in configured_names
    assert "groq-2" not in configured_names
    assert "openrouter-2" not in configured_names


def test_second_key_providers_become_configured_once_their_key_is_set(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY_2", "stub-groq-2")
    monkeypatch.setenv("OPENROUTER_API_KEY_2", "stub-openrouter-2")
    monkeypatch.setenv("NVIDIA_API_KEY_2", "stub-nvidia-2")
    import app.services.llm_router as mod
    mod = importlib.reload(mod)
    try:
        configured_names = [p["name"] for p in mod.configured_providers()]
        assert "nvidia-2" in configured_names
        assert "groq-2" in configured_names
        assert "openrouter-2" in configured_names
        # Each uses its OWN key, never silently falling back to the primary's.
        by_name = {p["name"]: p for p in mod.PROVIDERS}
        assert os.getenv(by_name["groq-2"]["key_env"]) == "stub-groq-2"
        assert by_name["groq-2"]["key_env"] != by_name["groq"]["key_env"]
    finally:
        for v in _SECOND_KEY_VARS:
            monkeypatch.delenv(v, raising=False)
        importlib.reload(mod)


def test_second_key_model_lists_default_to_the_primarys_resolved_models(monkeypatch):
    monkeypatch.delenv("GROQ_MODELS_2", raising=False)
    monkeypatch.delenv("GROQ_MODELS", raising=False)
    import app.services.llm_router as mod
    mod = importlib.reload(mod)
    by_name = {p["name"]: p for p in mod.PROVIDERS}
    assert by_name["groq-2"]["models"] == by_name["groq"]["models"]


def test_second_key_model_override_is_independent_of_the_primary(monkeypatch):
    monkeypatch.setenv("GROQ_MODELS_2", "some/other-model")
    import app.services.llm_router as mod
    mod = importlib.reload(mod)
    try:
        by_name = {p["name"]: p for p in mod.PROVIDERS}
        assert by_name["groq-2"]["models"] == ["some/other-model"]
        assert by_name["groq"]["models"] != ["some/other-model"]
    finally:
        monkeypatch.delenv("GROQ_MODELS_2", raising=False)
        importlib.reload(mod)
