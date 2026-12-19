import asyncio
from types import SimpleNamespace

import main


def test_a_swot_call_asks_groq_first_and_other_calls_do_not(monkeypatch):
    asked = []

    def candidates(*_a):
        def one(family):
            async def call():
                asked.append(family)
                return '{"strengths": ["a"]}'
            return SimpleNamespace(label=family, account=f"t-{family}", family=family, model="m", call=call)
        return [one("nvidia"), one("groq")]

    monkeypatch.setattr(main, "_ordered_text_candidates", candidates)
    asyncio.run(main._swot_quadrant_call(
        main.chat_with_fallback, "strengths", brand_name="B", industry="I", comp_names="C", have=[],
        need=1, context="", models=("m",), temperature=0.2, cap=20, avoid_labels=()))
    asyncio.run(main.chat_with_fallback([{"role": "user", "content": "hi"}], models=("m",)))
    assert asked == ["groq", "nvidia"]
