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


def test_no_personas_is_a_friendly_retryable_error_never_a_success(monkeypatch):
    fakes = Fakes(monkeypatch)
    fakes.reply({"personas": []})
    with pytest.raises(HTTPException) as e:
        run(main.build_personas(_req(), current_user=USERS["gymshark"]))
    assert e.value.status_code in (502, 503) and e.value.status_code != 504
    assert e.value.detail["retry"] is True and "try again" in e.value.detail["message"].lower()
    assert len(fakes.prompts) <= 3          # empty replies stop the loop; they do not burn the whole budget


def _first_prompt(monkeypatch, req):
    fakes = Fakes(monkeypatch)
    fakes.reply({"personas": []})
    with pytest.raises(HTTPException):
        run(main.build_personas(req, current_user=USERS["gymshark"]))
    return fakes.prompts[0]


def test_a_brand_with_no_structured_inputs_can_cite_its_core_inputs(monkeypatch):
    # Live finding (second brand): all ten categories read "(not provided)", so inputs_used came back empty (AU2/AU4).
    p = _first_prompt(monkeypatch, _req())
    assert "CORE BRAND INPUTS" in p
    # the saved Brand Profile wins over the request (as for the other prompt fields)
    assert "- Product or service: High-performance seamless workout apparel" in p and "- Target customers:" in p


def test_a_brand_with_most_structured_inputs_is_not_given_the_core_block(monkeypatch):
    full = main.AudienceRequest(
        industry="E-Commerce & Retail", product_service="Seamless workout apparel", target_description="18-34 who train",
        customer_type=["a"], business_type=["b"], offer=["c"], geographic=["UK"], customer_drivers=["d"],
        pain_points=["e"], goals=["f"])
    assert "CORE BRAND INPUTS" not in _first_prompt(monkeypatch, full)


def test_core_inputs_cannot_dominate_the_distribution_rule():
    ps = [{"inputs_used": ["Industry", "Product or service", f"Goals {i}"]} for i in range(4)]
    assert main._validate_input_distribution(ps) == []
    ps = [{"inputs_used": ["Goals", "Offer", f"x{i}"]} for i in range(4)]
    assert [d["category"] for d in main._validate_input_distribution(ps)] == ["Goals", "Offer"]


def test_each_call_asks_for_one_persona_that_fits_in_600_tokens(monkeypatch):
    fakes = Fakes(monkeypatch)
    seen = {}

    async def _chat(messages, **kw):
        seen.setdefault("max_tokens", kw.get("max_tokens"))
        seen.setdefault("prompt", messages[-1]["content"])
        return json.dumps({"personas": []})

    monkeypatch.setattr(main, "chat_with_fallback", _chat)
    with pytest.raises(HTTPException):
        run(main.build_personas(_req(), current_user=USERS["gymshark"]))
    assert seen["max_tokens"] <= 600
    assert "Build ONE persona" in seen["prompt"] and "under about 450 tokens" in seen["prompt"]
    assert "2 items of under 8 words" in seen["prompt"]
