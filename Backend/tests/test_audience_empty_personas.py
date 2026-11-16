"""Live finding from evals/test_audience.py (2026-11-16): Gymshark's audience call answered HTTP 200 SUCCESS with
`personas: []`. Every provider's reply was cut off at the output cap before one complete persona, and the last-resort
JSON repair keeps only complete elements, so it produced an empty array that passed validation."""
import json

import pytest
from fastapi import HTTPException

from tests._route_harness import Fakes, USERS, main, run


def _req():
    return main.AudienceRequest(industry="E-Commerce & Retail", product_service="Seamless workout apparel",
                                target_description="Men and women 18-34 who train")


def test_no_personas_is_a_502_with_retry_never_a_success(monkeypatch):
    fakes = Fakes(monkeypatch)
    fakes.reply({"personas": []})
    with pytest.raises(HTTPException) as e:
        run(main.build_personas(_req(), current_user=USERS["gymshark"]))
    assert e.value.status_code == 502
    assert e.value.detail["retry"] is True and "try again" in e.value.detail["message"].lower()


def test_the_prompt_asks_for_a_reply_that_fits_and_the_budget_is_larger(monkeypatch):
    fakes = Fakes(monkeypatch)
    seen = {}

    async def _chat(messages, **kw):
        seen.setdefault("max_tokens", kw.get("max_tokens"))
        seen.setdefault("prompt", messages[-1]["content"])
        return json.dumps({"personas": []})

    monkeypatch.setattr(main, "chat_with_fallback", _chat)
    with pytest.raises(HTTPException):
        run(main.build_personas(_req(), current_user=USERS["gymshark"]))
    assert seen["max_tokens"] >= 4096
    assert "never cut off before the last persona" in seen["prompt"]
    assert "2 to 3 items of under 12 words" in seen["prompt"]
