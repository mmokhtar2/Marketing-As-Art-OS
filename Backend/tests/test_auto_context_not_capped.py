"""Caps apply to what a user types, not to context the app loads for them.

Tester report 2026-12-19: Strategy failed 3/3 with "entry too long" because the
page sends auto-loaded brand context and a built prompt along with the brief.
"""
import pytest
from fastapi import HTTPException

from app.services.input_caps import CONTEXT_MAX, check_input_lengths

DNA = "x" * 5000


def test_strategy_payload_with_5000_char_brand_dna_is_accepted():
    check_input_lengths({
        "brand_name": "Acme", "industry": DNA, "budget": DNA, "target_market": DNA,
        "goals": "200 new clients", "channels": "Instagram", "current_challenges": "",
        "intelligence_context": DNA, "persona_context": DNA,
        "custom_prompt_override": DNA * 2,
    })


def test_generated_results_sent_back_for_scoring_are_accepted():
    check_input_lengths({"brand_name": "Acme", "strategy": {"competitor_gaps": [DNA]},
                         "analysis": {"market_summary": DNA}})


@pytest.mark.parametrize("field,size", [("goals", 2001), ("current_challenges", 2001),
                                        ("channels", 2001), ("competitor_name", 201)])
def test_typed_fields_stay_capped(field, size):
    with pytest.raises(HTTPException) as e:
        check_input_lengths({field: "x" * size})
    assert e.value.status_code == 422 and e.value.detail["field"] == field


def test_context_is_still_bounded():
    with pytest.raises(HTTPException):
        check_input_lengths({"intelligence_context": "x" * (CONTEXT_MAX + 1)})
