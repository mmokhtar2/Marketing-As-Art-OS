"""
Round 3 audit (Part D.1/D.2) — _reconcile_competitor_list_against_fact_sheet,
shared by any hub that generates its own competitor list (currently wired
into market_opportunity_analyze; SWOT/Brand DNA already had their own
equivalent reconciliation from Round 2).

THE BUG: Market Opportunity had NO connection to the shared Competitor
Fact Sheet that SWOT/Brand DNA already read/write -- it free-generated its
own competitor_scores every call, with no grounding. Reported live:
"Alpha Athletics" (Market Opportunity) vs "Alphalete Athletics" (the
user's actual stated competitor) and "alo-yoga.com" vs "aloyoga.com"
domain drift, plus the system silently adding an extra competitor (e.g.
Alo Yoga) the user never named, with no disclosure.
"""
import os

import pytest

os.environ.setdefault("SUPABASE_URL", "https://stub.supabase.co")
os.environ.setdefault("SUPABASE_SECRET_KEY", "stub")
os.environ.setdefault("NVIDIA_API_KEY", "stub")
os.environ.setdefault("NEXT_PUBLIC_SUPABASE_URL", "https://stub.supabase.co")
os.environ.setdefault("NEXT_PUBLIC_SUPABASE_ANON_KEY", "stub")
os.environ.setdefault("DODO_PAYMENTS_API_KEY", "stub")
os.environ.setdefault("DODO_PAYMENTS_WEBHOOK_SECRET", "stub")

main = pytest.importorskip(
    "main", reason="main.py runtime deps (fastapi/openai/supabase) not installed here")


FACT_SHEET = {
    "alphalete athletics": {
        "name": "Alphalete Athletics", "source_url": "alphaleteathletics.com",
        "positioning_claim": "Premium performance apparel for serious lifters",
        "price_tier": "Premium", "fetch_status": "sourced",
    },
}


def test_canonical_name_and_domain_overwrite_when_the_name_matches_the_cached_entry():
    """Once a Fact Sheet entry exists under a given name (e.g. because
    SWOT already cached "Alphalete Athletics" for this brand), any later
    hub that returns that SAME name gets its domain/positioning overwritten
    with the canonical cached values -- this is what stops two generators
    that both correctly name the competitor from then disagreeing about
    its domain, price tier or positioning claim."""
    competitors = [{"name": "Alphalete Athletics", "score": 70, "threat_level": "HIGH",
                     "strengths": [], "weaknesses": []}]
    out = main._reconcile_competitor_list_against_fact_sheet(
        competitors, user_named={"alphalete athletics"}, fact_sheet=FACT_SHEET)
    assert out[0]["name"] == "Alphalete Athletics"
    assert out[0]["domain"] == "alphaleteathletics.com"
    assert out[0]["added_by_system"] is False


def test_known_limitation_a_near_miss_spelling_is_not_fuzzy_matched():
    """Honest gap, not silently papered over: _reconcile_competitor_list_
    against_fact_sheet matches by EXACT normalized name
    (plan_validators-style strictness, no fuzzy/similarity matching). If a
    generator invents a near-miss spelling that was NEVER cached under that
    exact key before (e.g. "Alpha Athletics" when the cached entry is
    "Alphalete Athletics"), this reconciler cannot know they are the same
    entity and will instead flag it as added_by_system (since the drifted
    key is in neither the fact sheet nor user_named). The real fix for that
    class of drift is ensuring the FIRST cache-write for a competitor uses
    the user's own stated name (from competitor_urls/interview) rather than
    whatever name the model's own first call happens to choose -- not
    addressed in this change; flagged here rather than claimed fixed."""
    competitors = [{"name": "Alpha Athletics", "score": 70, "threat_level": "HIGH",
                     "strengths": [], "weaknesses": []}]
    out = main._reconcile_competitor_list_against_fact_sheet(
        competitors, user_named={"alphalete athletics"}, fact_sheet=FACT_SHEET)
    assert out[0]["name"] == "Alpha Athletics"  # NOT corrected -- known gap
    assert out[0]["added_by_system"] is True     # mislabeled as system-added -- known gap


def test_domain_drift_is_corrected_to_the_cached_canonical_domain():
    """The alo-yoga.com vs aloyoga.com case, generalized: whatever the
    cached Fact Sheet's source_url is, it wins over the model's own
    spelling every time."""
    fact_sheet = {"alo yoga": {"name": "Alo Yoga", "source_url": "aloyoga.com",
                                "positioning_claim": "Studio-to-street yoga apparel"}}
    competitors = [{"name": "Alo Yoga", "domain": "alo-yoga.com", "score": 50,
                     "threat_level": "MEDIUM", "strengths": [], "weaknesses": []}]
    out = main._reconcile_competitor_list_against_fact_sheet(
        competitors, user_named=set(), fact_sheet=fact_sheet)
    assert out[0]["domain"] == "aloyoga.com"


def test_a_competitor_the_user_never_named_and_has_no_fact_sheet_entry_is_flagged_added_by_system():
    """The user named only Lululemon and Alphalete Athletics (per the
    Gymshark pilot inputs); if a generator introduces Alo Yoga on its own,
    with no cached entry yet, it must be disclosed, never presented as
    something the user stated."""
    competitors = [{"name": "Alo Yoga", "score": 60, "threat_level": "MEDIUM",
                     "strengths": [], "weaknesses": []}]
    out = main._reconcile_competitor_list_against_fact_sheet(
        competitors, user_named={"lululemon", "alphalete athletics"}, fact_sheet={})
    assert out[0]["added_by_system"] is True
    assert out[0]["added_reason"]
    assert "Alo Yoga" in out[0]["added_reason"] or "not named by the user" in out[0]["added_reason"]


def test_forces_added_by_system_true_even_if_the_model_forgot_to_set_it():
    """Deterministic, not merely prompt-requested: even if the model's own
    JSON omits added_by_system entirely, the reconciler sets it from the
    user_named/fact_sheet facts, never trusting the model's self-report."""
    competitors = [{"name": "Some New Competitor", "score": 55, "threat_level": "LOW",
                     "strengths": [], "weaknesses": []}]  # no added_by_system key at all
    out = main._reconcile_competitor_list_against_fact_sheet(
        competitors, user_named={"lululemon"}, fact_sheet={})
    assert out[0]["added_by_system"] is True


def test_a_user_named_competitor_with_no_cached_entry_is_not_flagged():
    """The user DID name this one -- just no SWOT/Brand DNA run has cached
    facts about it yet. Must not be mislabeled as system-added."""
    competitors = [{"name": "Lululemon", "score": 80, "threat_level": "HIGH",
                     "strengths": [], "weaknesses": []}]
    out = main._reconcile_competitor_list_against_fact_sheet(
        competitors, user_named={"lululemon"}, fact_sheet={})
    assert out[0]["added_by_system"] is False


def test_a_domain_the_user_typed_matches_the_models_name_for_the_same_competitor():
    """Independent-review-caught bug: Market Opportunity's competitor_urls
    field (and the interview's "name or website" competitors answer) often
    carries a DOMAIN, not a name -- e.g. the user types
    "alphaleteathletics.com". Before the fix, the caller built user_named
    with _fact_key() (a plain lowercase), so this domain string never
    matched the model's returned name "Alphalete Athletics", and a real
    user-stated competitor was mislabeled added_by_system=True with a
    fabricated "not named by the user" reason -- the opposite of Part
    D.2's intent. user_named here is built the same way the real call site
    builds it: via _competitor_match_key(), not _fact_key()."""
    user_named = {main._competitor_match_key("alphaleteathletics.com")}
    competitors = [{"name": "Alphalete Athletics", "score": 70, "threat_level": "HIGH",
                     "strengths": [], "weaknesses": []}]  # no fact sheet entry yet
    out = main._reconcile_competitor_list_against_fact_sheet(
        competitors, user_named=user_named, fact_sheet={})
    assert out[0]["added_by_system"] is False, (
        "a real user-stated competitor (by domain) must not be mislabeled as added_by_system"
    )


def test_competitor_match_key_normalizes_name_and_domain_to_the_same_token():
    assert main._competitor_match_key("Alo Yoga") == main._competitor_match_key("alo-yoga.com")
    assert main._competitor_match_key("https://www.alphaleteathletics.com/shop") == \
        main._competitor_match_key("Alphalete Athletics")


def test_a_returned_competitors_own_domain_field_is_also_checked_against_user_named():
    """Even if the model's `name` field drifts, if it ALSO returns a
    `domain` field that matches what the user typed, that still counts as
    user-named -- the match should not depend solely on the name field."""
    user_named = {main._competitor_match_key("alo-yoga.com")}
    competitors = [{"name": "Some Totally Different Display Name", "domain": "alo-yoga.com",
                     "score": 40, "threat_level": "LOW", "strengths": [], "weaknesses": []}]
    out = main._reconcile_competitor_list_against_fact_sheet(
        competitors, user_named=user_named, fact_sheet={})
    assert out[0]["added_by_system"] is False


def test_malformed_entries_are_skipped_not_crashed():
    competitors = [{"name": "Lululemon", "score": 80, "threat_level": "HIGH",
                     "strengths": [], "weaknesses": []}, "not-a-dict", None]
    out = main._reconcile_competitor_list_against_fact_sheet(
        competitors, user_named={"lululemon"}, fact_sheet={})
    assert len(out) == 1
