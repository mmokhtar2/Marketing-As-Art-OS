"""Live 2026-12-19: Groq returned malformed SWOT JSON; object prompts now use JSON mode."""
from types import SimpleNamespace

import openai

import main


def _sent(monkeypatch, provider, prompt):
    seen = {}

    def create(**kw):
        seen.update(kw)
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content="{}"))], usage=None)

    client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
    monkeypatch.setattr(openai, "OpenAI", lambda **kw: client)
    main._alt_chat((provider, "http://x", "k", "some-model"), [{"role": "user", "content": prompt}], 100)
    return seen


def test_json_mode_only_for_groq_object_prompts(monkeypatch):
    ask = 'Return ONLY valid JSON: {"a": []}'
    assert _sent(monkeypatch, "groq", ask)["response_format"] == {"type": "json_object"}
    assert "response_format" not in _sent(monkeypatch, "groq", "Write a caption.")
    assert "response_format" not in _sent(monkeypatch, "openrouter", ask)
