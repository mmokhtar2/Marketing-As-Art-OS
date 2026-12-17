"""Found live: slow providers used the whole budget and the fast backup was never tried."""
import asyncio
from types import SimpleNamespace

import main


def test_last_attempt_goes_to_groq(monkeypatch):
    tried = []

    def candidate(name, family, delay):
        async def call():
            tried.append(name)
            await asyncio.sleep(delay)
            return "answer"
        return SimpleNamespace(label=name, account=name, family=family, model=name, call=call)

    monkeypatch.setattr(main, "_ordered_text_candidates", lambda *a: [
        candidate("nvidia", "nvidia", 5), candidate("openrouter", "openrouter", 5), candidate("groq", "groq", 0)])
    monkeypatch.setattr(main, "_MIN_ATTEMPT_SECS", 0.3)
    monkeypatch.setattr(main, "ENGINE_TIME_BUDGET", 1.0)
    monkeypatch.setattr(main.token_budget.BUDGET, "remaining", lambda *a: None)

    text = asyncio.run(main.chat_with_fallback([{"role": "user", "content": "hi"}], per_call_timeout=1.0))
    assert text == "answer"
    assert tried == ["nvidia", "groq"]
