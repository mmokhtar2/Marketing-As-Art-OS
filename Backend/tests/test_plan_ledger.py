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
    USD_TO_AED,
    convert_currency,
)
from app.engines.plan_validators import (
    validate_currency_conversion,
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


def test_commercial_moments_christmas_and_boxing_day_are_included():
    """Round 3 audit (Part C.3): these were missing entirely before -- a
    plan window spanning late December had no commercial moments at all
    besides Black Friday/Cyber Monday, even though Christmas/Boxing Day are
    fixed, unambiguous dates exactly like New Year's Day already was."""
    moments = commercial_moments_in_window(date(2026, 12, 20), date(2026, 12, 31))
    names = {m["name"] for m in moments}
    assert "Christmas Day" in names
    assert "Boxing Day" in names
    for m in moments:
        if m["name"] in ("Christmas Day", "Boxing Day"):
            assert m["verified"] is True


def test_commercial_moments_new_year_fitness_peak_is_a_flagged_seasonal_window():
    moments = commercial_moments_in_window(date(2026, 1, 1), date(2026, 1, 10))
    fitness = [m for m in moments if "Fitness Peak" in m["name"]]
    assert len(fitness) == 1
    # Explicitly NOT presented as a verified, sourced single date.
    assert fitness[0]["verified"] is False


def test_commercial_moments_ramadan_included_only_for_the_two_sourced_years():
    """Round 3 audit (Part C.3): Ramadan's lunar start date was verified via
    web search (Gulf News / calendardate.com / truecalendar.com) for 2026
    and 2027 ONLY ahead of this change -- it must appear, marked
    unverified (moon-sighting dependent), for a window covering those
    years, and must NOT appear for a year this table does not cover
    (fabricating a date for an uncovered year would be worse than omitting
    it)."""
    moments_2026 = commercial_moments_in_window(date(2026, 2, 1), date(2026, 2, 28))
    ramadan_2026 = [m for m in moments_2026 if "Ramadan" in m["name"]]
    assert len(ramadan_2026) == 1
    assert ramadan_2026[0]["verified"] is False

    moments_2030 = commercial_moments_in_window(date(2030, 2, 1), date(2030, 2, 28))
    assert not any("Ramadan" in m["name"] for m in moments_2030), (
        "must never guess a Ramadan date for a year not in the sourced table"
    )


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


# ---------------------------------------------------------------------------
# Currency conversion — ONE canonical peg (Part C.1)
# ---------------------------------------------------------------------------

def test_usd_to_aed_is_the_real_fixed_peg_not_3_6667():
    """THE BUG: a previously generated plan used 3.6667 somewhere in its
    own prose for a USD<->AED conversion -- not from any constant in this
    codebase (there was none). The real, UAE-Central-Bank fixed peg since
    1997 is 3.6725."""
    assert USD_TO_AED == 3.6725
    assert USD_TO_AED != 3.6667


def test_convert_currency_round_trips_through_the_peg():
    aed = convert_currency(1000, "USD", "AED")
    assert aed == round(1000 * 3.6725, 2)
    back = convert_currency(aed, "AED", "USD")
    assert abs(back - 1000) < 0.01


def test_convert_currency_same_currency_is_a_no_op():
    assert convert_currency(500, "aed", "AED") == 500.0


def test_convert_currency_rejects_unsupported_pairs():
    with pytest.raises(ValueError):
        convert_currency(100, "USD", "GBP")


def test_validate_currency_conversion_passes_with_no_fx_pair_present():
    """The common case: a plan denominated in one currency throughout
    carries no dual-currency figure at all, and that must not be treated
    as a violation."""
    result = validate_currency_conversion(_good_ledger_dict())
    assert result.status == "pass"


def test_validate_currency_conversion_passes_when_the_canonical_peg_was_used():
    d = _good_ledger_dict()
    d["fx_check"] = {"usd_value": 50000, "aed_value": convert_currency(50000, "USD", "AED")}
    result = validate_currency_conversion(d)
    assert result.status == "pass"


def test_validate_currency_conversion_fails_on_the_literal_3_6667_defect():
    """Reproduces the exact reported shape: a figure converted at 3.6667
    instead of the real 3.6725 peg."""
    d = _good_ledger_dict()
    d["fx_check"] = {"usd_value": 50000, "aed_value": 50000 * 3.6667}
    result = validate_currency_conversion(d)
    assert result.status == "fail"
    assert "3.6725" in result.reason


def test_build_plan_ledger_actually_populates_fx_check_for_a_usd_budget():
    """Independent review finding: the original validator only fired on a
    hand-built test dict -- build_plan_ledger() never populated fx_check
    at all, so nothing in the real generation path could ever trip the
    validator. This proves the real builder now sets it for real."""
    ledger = build_plan_ledger(total_budget_raw="$50000", requested_markets=["UAE"])
    d = ledger.to_dict()
    assert d["fx_check"] is not None
    assert d["fx_check"]["usd_value"] == 50000.0
    assert d["fx_check"]["aed_value"] == round(50000 * USD_TO_AED, 2)


def test_build_plan_ledger_actually_populates_fx_check_for_an_aed_budget():
    ledger = build_plan_ledger(total_budget_raw="AED 183625", requested_markets=["UAE"])
    d = ledger.to_dict()
    assert d["fx_check"] is not None
    assert d["fx_check"]["aed_value"] == 183625.0
    assert d["fx_check"]["usd_value"] == round(183625 / USD_TO_AED, 2)


def test_build_plan_ledger_leaves_fx_check_none_for_a_non_usd_aed_currency():
    ledger = build_plan_ledger(total_budget_raw="EUR 10000", requested_markets=["UAE"])
    assert ledger.to_dict()["fx_check"] is None


def test_a_real_ledger_from_build_plan_ledger_passes_the_currency_validator():
    """End-to-end: a real ledger built the normal way must pass its own
    currency-consistency check -- the validator is no longer only
    exercisable via a hand-built dict."""
    ledger = build_plan_ledger(total_budget_raw="$50000", requested_markets=["UAE"])
    result = validate_currency_conversion(ledger.to_dict())
    assert result.status == "pass"


def test_ledger_facts_block_quotes_the_canonical_dual_currency_figure():
    """Closes the actual reported root cause: the LLM is now handed a
    ready-made, correct USD/AED figure in the facts block it is instructed
    to copy verbatim, instead of being left to compute (and get wrong) its
    own conversion in free-form prose."""
    ledger = build_plan_ledger(total_budget_raw="$50000", requested_markets=["UAE"])
    block = ledger_facts_block(ledger)
    assert "3.6667" not in block
    assert f"{USD_TO_AED:.2f}" in block or "183,625.00" in block  # the computed AED figure appears
    assert "USD 50,000.00" in block and "AED 183,625.00" in block


def test_currency_conversion_is_a_hard_fail_in_the_quality_gate():
    d = _good_ledger_dict()
    d["fx_check"] = {"usd_value": 50000, "aed_value": 50000 * 3.6667}
    gate = quality_gate_from_ledger(d, brand_geography=["UAE", "UK", "US", "Global"])
    assert gate["passed"] is False
    assert any(f["name"] == "currency_conversion_uses_canonical_peg" for f in gate["failed_validators"])
