"""
Tests for the Part A1 deterministic numbers ledger (plan_ledger.py) and its
validators (plan_validators.py).

Goals (per the task spec):
  1. Each validator actually catches the specific Gymshark-pilot
     contradictions when fed a deliberately-broken ledger-like dict.
  2. Each validator passes a correctly-constructed ledger.
  3. budget-line-sum, leads×CPL, and channel-mix-consistency are enforced
     BY CONSTRUCTION (build_plan_ledger never produces a ledger that fails
     them), not merely caught after the fact by the validator.
"""

from datetime import date

import pytest

from app.engines.plan_ledger import (
    build_plan_ledger,
    parse_budget_string,
    resolve_markets,
    commercial_moments_in_window,
    ledger_facts_block,
)
from app.engines.plan_validators import (
    validate_weekly_sum,
    validate_budget_lines_sum,
    validate_leads_cpl_within_budget,
    validate_roas_matches_revenue_spend,
    validate_channel_mix_consistent,
    validate_benchmark_band,
    validate_targets_vs_baseline,
    validate_markets_subset_of_geography,
    validate_no_duplicate_conflicting_metrics,
    run_all_validators,
    quality_gate_from_ledger,
)


# ---------------------------------------------------------------------------
# Helpers — a minimal, otherwise-valid ledger dict to mutate per test.
# ---------------------------------------------------------------------------

def _good_ledger_dict() -> dict:
    ledger = build_plan_ledger(
        total_budget_raw="500000 AED",
        requested_markets=["UAE", "UK"],
        brand_geography=["UAE", "UK", "US", "Global"],
        baseline={"leads_per_month": 45, "revenue_monthly": 50000},
    )
    return ledger.to_dict()


# ---------------------------------------------------------------------------
# parse_budget_string
# ---------------------------------------------------------------------------

def test_parse_budget_string_variants():
    assert parse_budget_string("500k AED") == (500_000.0, "AED")
    assert parse_budget_string("AED 50,000") == (50_000.0, "AED")
    assert parse_budget_string("$10,000") == (10_000.0, "USD")
    assert parse_budget_string("2.5M USD") == (2_500_000.0, "USD")
    assert parse_budget_string("") == (0.0, "USD")
    assert parse_budget_string("not a number", default_currency="AED") == (0.0, "AED")


# ---------------------------------------------------------------------------
# commercial moments — only real, computed dates
# ---------------------------------------------------------------------------

def test_commercial_moments_black_friday_cyber_monday_in_window():
    # 2026-11-27 is the 4th Friday of November 2026 (verified: Nov 2026
    # starts on a Sunday, so Fridays fall on 6, 13, 20, 27).
    moments = commercial_moments_in_window(date(2026, 11, 24), date(2026, 11, 30))
    names = {m["name"] for m in moments}
    assert "Black Friday" in names
    assert "Cyber Monday" in names
    for m in moments:
        assert m["verified"] is True


def test_commercial_moments_empty_outside_window():
    moments = commercial_moments_in_window(date(2026, 6, 1), date(2026, 6, 7))
    assert moments == []


# ---------------------------------------------------------------------------
# resolve_markets — geography subset enforcement
# ---------------------------------------------------------------------------

def test_resolve_markets_filters_outside_geography():
    markets, excluded, flagged = resolve_markets(
        ["UAE", "GCC", "Narnia"], brand_geography=["UK", "US", "UAE", "Global"],
    )
    assert "UAE" in markets
    assert "Narnia" not in markets
    assert any(e["market"] == "Narnia" for e in excluded)
    assert flagged is False


def test_resolve_markets_allows_explicit_expansion():
    markets, excluded, flagged = resolve_markets(
        ["UAE", "Narnia"], brand_geography=["UK", "US", "UAE"], allow_expansion=True,
    )
    assert "Narnia" in markets
    assert excluded == []
    assert flagged is True


# ---------------------------------------------------------------------------
# BY CONSTRUCTION guarantees (build_plan_ledger itself, not just validators)
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("budget", [500_000, 333_333, 1, 999, 1_234_567.89, 7])
def test_budget_lines_sum_enforced_by_construction(budget):
    ledger = build_plan_ledger(total_budget_raw=budget, currency_hint="AED")
    d = ledger.to_dict()
    assert validate_budget_lines_sum(d).passed
    assert round(sum(d["budget_lines"].values()), 2) == round(budget, 2)


@pytest.mark.parametrize("budget", [500_000, 333_333, 1, 999, 1_234_567.89, 7])
def test_weekly_sum_enforced_by_construction(budget):
    ledger = build_plan_ledger(total_budget_raw=budget, currency_hint="AED")
    d = ledger.to_dict()
    assert validate_weekly_sum(d).passed
    assert len(d["weeks"]) == 12


@pytest.mark.parametrize("mix", [
    None,
    {"meta": 1, "tiktok": 1, "google_search": 1},   # unnormalized, equal weights
    {"meta": 7, "instagram": 3},                      # odd ratio
    {"linkedin": 0.33, "tiktok": 0.33, "meta": 0.34},
])
def test_channel_mix_consistent_by_construction(mix):
    ledger = build_plan_ledger(total_budget_raw="123456 AED", channel_mix_input=mix)
    d = ledger.to_dict()
    assert validate_channel_mix_consistent(d).passed
    assert round(sum(d["channel_mix"].values()), 4) == 1.0


@pytest.mark.parametrize("budget", [500_000, 333_333, 50, 1_234_567.89])
def test_leads_times_cpl_enforced_by_construction(budget):
    ledger = build_plan_ledger(total_budget_raw=budget, currency_hint="AED")
    d = ledger.to_dict()
    assert validate_leads_cpl_within_budget(d).passed


def test_roas_matches_revenue_over_spend_by_construction():
    ledger = build_plan_ledger(total_budget_raw="500000 AED")
    d = ledger.to_dict()
    assert validate_roas_matches_revenue_spend(d).passed


def test_full_validator_suite_passes_on_well_formed_ledger():
    d = _good_ledger_dict()
    results = run_all_validators(d, brand_geography=["UAE", "UK", "US", "Global"])
    failed = [r for r in results if r.status == "fail"]
    assert failed == [], f"unexpected failures: {failed}"


def test_quality_gate_passes_clean_ledger():
    d = _good_ledger_dict()
    gate = quality_gate_from_ledger(d, brand_geography=["UAE", "UK", "US", "Global"])
    assert gate["passed"] is True
    assert gate["scoring_method"] == "deterministic_validators"
    assert gate["overall_score"] >= 6.0


# ---------------------------------------------------------------------------
# Each validator CATCHES the specific observed Gymshark-pilot contradiction
# ---------------------------------------------------------------------------

def test_catches_three_different_total_budgets_weekly_mismatch():
    """UI vs PDF vs weekly-sum: weekly allocations don't add up to the
    stated total_budget."""
    d = _good_ledger_dict()
    d["weeks"][0]["budget"] = d["weeks"][0]["budget"] + 999_999  # inflate one week
    result = validate_weekly_sum(d)
    assert result.status == "fail"
    assert "weekly allocations sum" in result.reason


def test_catches_budget_lines_not_summing_to_total():
    d = _good_ledger_dict()
    d["budget_lines"]["contingency"] += 50_000  # now lines overshoot total
    result = validate_budget_lines_sum(d)
    assert result.status == "fail"


def test_catches_impossible_roas_against_tiny_budget():
    """$100M revenue target against a 500k AED budget while claiming 250%
    ROAS: revenue/spend must equal the stated ROAS by definition, so an
    inflated revenue number with the old (low, accurate) ROAS left in
    place is caught."""
    d = _good_ledger_dict()
    d["kpis"]["revenue_total"] = 100_000_000  # inflate revenue only
    # roas left unchanged -> now mismatches revenue/spend
    result = validate_roas_matches_revenue_spend(d)
    assert result.status == "fail"
    assert "stated ROAS" in result.reason


def test_catches_leads_disagreeing_with_cpl_and_budget():
    """leads figures disagreeing 10-600x across the same plan: inflating
    leads_total far beyond what cost_per_lead_overall x spend supports."""
    d = _good_ledger_dict()
    d["kpis"]["leads_total"] = d["kpis"]["leads_total"] * 500  # 300k/month style blowout
    result = validate_leads_cpl_within_budget(d)
    assert result.status == "fail"
    assert "exceeds" in result.reason


def test_catches_cpl_stated_two_different_values():
    """CPL of 15 AED in one place, 18.36 elsewhere."""
    d = _good_ledger_dict()
    # Duplicate the overall CPL under a sibling key with a different value
    # to simulate "two different places in the plan state the CPL".
    d["kpis"]["cost_per_lead_overall"] = 15.0
    d["summary_section"] = {"cost_per_lead_overall": 18.36}
    result = validate_no_duplicate_conflicting_metrics(d)
    assert result.status == "fail"
    assert "cost_per_lead_overall" in result.reason


def test_catches_cpm_reach_mismatch_missing_benchmark():
    """'CPM stabilized at 200 AED' mathematically incompatible with claimed
    reach — modeled here as a channel_line with no cited benchmark at all,
    which is what lets a figure like that appear ungrounded in the first
    place."""
    d = _good_ledger_dict()
    d["channel_lines"][0]["benchmark_source"] = ""
    result = validate_benchmark_band(d)
    assert result.status == "fail"
    assert "no benchmark_source" in result.reason


def test_catches_channel_mix_differing_between_sections():
    """40/35/25 in one section vs 40/40/20 in another."""
    d = _good_ledger_dict()
    first_channel = d["channel_lines"][0]["channel"]
    d["channel_lines"][0]["budget_percent"] = 0.90  # diverges from channel_mix[first_channel]
    result = validate_channel_mix_consistent(d)
    assert result.status == "fail"
    assert first_channel in result.reason


def test_catches_engagement_rate_stated_twice_differently():
    """engagement rate stated as both 3.5% and 4%."""
    d = _good_ledger_dict()
    d["kpis"]["engagement_rate"] = 0.035
    d["executive_summary_metrics"] = {"engagement_rate": 0.04}
    result = validate_no_duplicate_conflicting_metrics(d)
    assert result.status == "fail"
    assert "engagement_rate" in result.reason


def test_catches_markets_outside_stated_geography():
    """markets listed with geographic overlaps (GCC and UAE) that also
    don't match the brand's stated geography (UK/US/UAE/global)."""
    d = _good_ledger_dict()
    d["markets"] = ["GCC", "UAE"]
    d["market_expansion_flagged"] = False
    result = validate_markets_subset_of_geography(d, brand_geography=["UK", "US", "UAE", "Global"])
    assert result.status == "fail"
    assert "GCC" in result.reason


def test_targets_vs_baseline_flags_not_fails_when_wildly_off():
    d = _good_ledger_dict()
    d["kpis"]["revenue_total"] = d["baseline"]["revenue_monthly"] * 1000
    result = validate_targets_vs_baseline(d)
    assert result.status == "flag"  # flagged, not a hard failure, per spec
    assert "revenue target" in result.reason


def test_targets_vs_baseline_passes_without_baseline_but_flags_unknown():
    d = _good_ledger_dict()
    d["baseline"] = None
    result = validate_targets_vs_baseline(d)
    assert result.status == "flag"


# ---------------------------------------------------------------------------
# Quality gate: a plan containing these impossible numbers must NOT score
# as a good plan (the "Nemotron 8.1 A rated an impossible plan as good" bug)
# ---------------------------------------------------------------------------

def test_quality_gate_fails_hard_on_broken_plan():
    d = _good_ledger_dict()
    d["kpis"]["revenue_total"] = 100_000_000  # breaks ROAS consistency
    d["kpis"]["leads_total"] = d["kpis"]["leads_total"] * 500  # breaks leads x CPL
    gate = quality_gate_from_ledger(d, brand_geography=["UAE", "UK", "US", "Global"])
    assert gate["passed"] is False
    assert gate["overall_score"] <= 3.9
    assert gate["grade"] in ("D", "F")
    assert gate["scoring_method"] == "deterministic_validators"
    assert len(gate["failed_validators"]) >= 2


def test_ledger_facts_block_contains_all_key_numbers():
    ledger = build_plan_ledger(total_budget_raw="500000 AED", requested_markets=["UAE"])
    block = ledger_facts_block(ledger)
    assert "Total budget" in block
    assert "Channel mix" in block
    assert "ROAS" in block
    assert str(ledger.to_dict()["total_budget"]) .split(".")[0] in block.replace(",", "")
