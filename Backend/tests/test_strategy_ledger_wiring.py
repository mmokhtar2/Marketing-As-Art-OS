"""
Proves the Part A1 ledger is actually WIRED into StrategyEngine, not just
defined as a standalone module. Mocks the LLM call (`_nim_chat`) so no
network access is required, and asserts:
  - generate_strategy() attaches `_ledger` and `_quality_gate`.
  - its structured numeric fields (budget_breakdown, channel_tactics,
    kpi_targets) are overwritten with the ledger's computed numbers even
    when the mocked LLM response states different, contradictory numbers.
  - score_strategy() uses the deterministic validators (not a fresh LLM
    self-score) when a `_ledger` is present, and the hard ceiling applies
    when the ledger is broken.
"""

import json

import app.engines.strategy as strategy_mod


def _fake_nim_chat_factory(payload: dict):
    def _fake(model, messages, temperature=0.3, max_tokens=2048, timeout=60, extra=None):
        return {"choices": [{"message": {"content": json.dumps(payload)}}]}
    return _fake


def test_generate_strategy_attaches_ledger_and_overwrites_numbers(monkeypatch):
    # The mocked LLM deliberately returns A DIFFERENT, contradictory budget
    # split and channel mix from whatever the ledger will compute — this is
    # exactly the "LLM invents its own numbers" failure mode being fixed.
    contradictory_llm_response = {
        "strategy_title": "Test Strategy",
        "executive_summary": "x",
        "institutional_grounding": {"mena_adaptation": "x"},
        "week_by_week_actions": [{"week": 1, "focus": "x", "actions": ["x"], "budget_this_week": "999 AED", "expected_output": "x"}],
        "channel_tactics": [
            {"channel": "meta", "budget_percent": 90, "specific_content_types": [], "posting_frequency": "3/week", "target_metric": "999999 leads", "first_30_day_action": "x", "institutional_basis": "fabricated"},
        ],
        "content_pillars": [],
        "budget_breakdown": {"paid_ads": "999999 AED (999%)"},
        "kpi_targets": {"month_1": {"reach": "99999999", "engagement_rate": "400%", "leads": "300000", "cost_per_lead": "15 AED"},
                        "month_3": {"reach": "1", "engagement_rate": "4%", "revenue_target": "100000000 AED", "roi": "9999%"}},
        "quick_wins_first_week": [],
        "risk_factors": [],
        "competitor_gaps_to_exploit": [],
        "institutional_citations": [],
        "dominance_radar": {},
    }
    monkeypatch.setattr(strategy_mod, "_nim_chat", _fake_nim_chat_factory(contradictory_llm_response))

    result = strategy_mod.strategy_engine.generate_strategy({
        "brand_name": "Acme", "industry": "fitness", "budget": "500000 AED",
        "goals": "grow", "channels": "Meta, TikTok", "target_market": "UAE, UK",
        "interview_profile": {},
    })

    assert "_ledger" in result
    assert "_quality_gate" in result
    ledger = result["_ledger"]

    # The structured fields must reflect the LEDGER's numbers, not the
    # fabricated LLM ones above (999% budget_percent, 300000 leads, etc.)
    for line in result["channel_tactics"]:
        assert 0 <= line["budget_percent"] <= 100
    total_pct = sum(c["budget_percent"] for c in result["channel_tactics"])
    assert abs(total_pct - 100) < 1.0

    assert result["kpi_targets"]["month_3"]["revenue_target"] == f"{ledger['kpis']['revenue_total']:,.2f} AED"
    assert "99999999" not in json.dumps(result["kpi_targets"])

    # Budget breakdown lines must sum to the ledger's total_budget.
    lines_sum = sum(ledger["budget_lines"].values())
    assert abs(lines_sum - ledger["total_budget"]) < 0.01

    # The quality gate attached at generation time must have run the real
    # validators, not an LLM self-score.
    assert result["_quality_gate"]["scoring_method"] == "deterministic_validators"


def test_score_strategy_uses_validators_when_ledger_present(monkeypatch):
    # score_strategy's qualitative-dimension LLM call should still work;
    # mock it to avoid network access.
    monkeypatch.setattr(
        strategy_mod, "_nim_chat",
        _fake_nim_chat_factory({"Strategic Clarity": 8.0, "Channel Fit": 8.0, "Actionability": 8.0, "Risk Management": 8.0}),
    )
    from app.engines.plan_ledger import build_plan_ledger
    good_ledger = build_plan_ledger(total_budget_raw="500000 AED").to_dict()

    scored = strategy_mod.strategy_engine.score_strategy({"_ledger": good_ledger})
    assert scored["scoring_method"] == "hybrid_validators+llm"
    assert scored["numerically_validated"] is True
    assert scored["validator_passed"] is True
    assert any(d["label"] == "Numerical Consistency" for d in scored["dimensions"])


def test_score_strategy_hard_caps_score_on_broken_ledger(monkeypatch):
    monkeypatch.setattr(
        strategy_mod, "_nim_chat",
        _fake_nim_chat_factory({"Strategic Clarity": 9.5, "Channel Fit": 9.5, "Actionability": 9.5, "Risk Management": 9.5}),
    )
    from app.engines.plan_ledger import build_plan_ledger
    broken_ledger = build_plan_ledger(total_budget_raw="500000 AED").to_dict()
    broken_ledger["kpis"]["revenue_total"] = 100_000_000  # breaks ROAS consistency

    scored = strategy_mod.strategy_engine.score_strategy({"_ledger": broken_ledger})
    # Even though every LLM-judged "qualitative" dimension is 9.5, a broken
    # ledger must cap the score — this is the direct fix for "Nemotron 8.1 A
    # rated an impossible plan as good".
    assert scored["overall_score"] <= 3.9
    assert scored["grade"] in ("D", "F")
    assert scored["validator_passed"] is False
    assert any("BLOCKING" in r for r in scored["recommendations"])


def test_score_strategy_falls_back_to_llm_only_without_ledger(monkeypatch):
    monkeypatch.setattr(
        strategy_mod, "_nim_chat",
        _fake_nim_chat_factory({"overall_score": 8.1, "grade": "A", "confidence": 88, "dimensions": []}),
    )
    scored = strategy_mod.strategy_engine.score_strategy({"strategy_title": "no ledger here"})
    assert scored["scoring_method"] == "llm_self_assessment_unverified"
    assert scored["numerically_validated"] is False
