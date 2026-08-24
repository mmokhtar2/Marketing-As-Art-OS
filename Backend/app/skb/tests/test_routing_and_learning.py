"""
Routing tests — the "SKB is first reference IF objectives match" contract.

The single most important property: an out-of-domain brief is NEVER blocked,
in any mode. The product keeps working; the SKB simply has no claim over it.
"""
import os
import pytest

from app.skb import (
    classify_objective, compute_kcs, run_phase1, decide_route,
    Route, OutputTag, Objective,
)
from app.skb import learning


FULL = dict(objective_mapped=True, framework_brain_present=True,
            decision_rules_present=True, evidence_present=True,
            authority_in_hierarchy=True, ontology_path_exists=True)
THIN = dict(objective_mapped=True, framework_brain_present=False,
            decision_rules_present=False, evidence_present=False,
            authority_in_hierarchy=False, ontology_path_exists=False)

IN_DOMAIN = "grow penetration by reaching light buyers and non-buyers"
OUT_OF_DOMAIN = "write me a poem about the sea"


def _route(brief, cov_kwargs, strict=False, monkeypatch=None):
    if monkeypatch is not None:
        monkeypatch.setenv("SKB_STRICT", "1" if strict else "0")
    cls = classify_objective(brief)
    cov = p1 = None
    if cls.matched:
        cov = compute_kcs(**cov_kwargs)
        p1 = run_phase1(cov, objective_alignment=cls.confidence,
                        standards_alignment=1.0 if cov_kwargs["decision_rules_present"] else 0.0,
                        authority_conflict_pass_rate=1.0)
    return decide_route(cls, cov, p1)


# ── objective matched + covered -> GOVERNED ─────────────────────────────────

def test_matched_and_covered_is_governed(monkeypatch):
    d = _route(IN_DOMAIN, FULL, monkeypatch=monkeypatch)
    assert d.route is Route.GOVERNED
    assert d.tag is OutputTag.SKB_VALIDATED
    assert d.governed is True and d.may_generate is True
    assert d.objective is Objective.BRAND_PENETRATION


# ── objective matched + thin coverage -> ADVISORY (still generates) ─────────

def test_matched_but_uncovered_is_advisory_and_still_generates(monkeypatch):
    d = _route(IN_DOMAIN, THIN, strict=False, monkeypatch=monkeypatch)
    assert d.route is Route.ADVISORY
    assert d.tag is OutputTag.SKB_PARTIAL
    assert d.may_generate is True, "product must keep working"
    assert d.governed is False, "must not claim SKB validation"
    assert d.learning_priority == "high"


def test_strict_mode_turns_advisory_into_ikp(monkeypatch):
    d = _route(IN_DOMAIN, THIN, strict=True, monkeypatch=monkeypatch)
    assert d.route is Route.IKP
    assert d.may_generate is False


# ── objective NOT matched -> UNGOVERNED, never blocked ─────────────────────

def test_out_of_domain_generates_ungoverned(monkeypatch):
    d = _route(OUT_OF_DOMAIN, FULL, monkeypatch=monkeypatch)
    assert d.route is Route.UNGOVERNED
    assert d.tag is OutputTag.OUTSIDE_SKB_DOMAIN
    assert d.may_generate is True
    assert d.governed is False
    assert d.objective is None, "no objective may be forced onto an out-of-domain brief"


def test_out_of_domain_is_never_blocked_even_in_strict_mode(monkeypatch):
    """The contract: strict mode tightens IN-DOMAIN coverage. It must never
    refuse a brief the SKB has no claim over."""
    d = _route(OUT_OF_DOMAIN, FULL, strict=True, monkeypatch=monkeypatch)
    assert d.route is Route.UNGOVERNED
    assert d.may_generate is True


# ── output tagging is exhaustive ────────────────────────────────────────────

def test_every_route_carries_a_tag(monkeypatch):
    for brief, cov, strict in ((IN_DOMAIN, FULL, False), (IN_DOMAIN, THIN, False),
                               (IN_DOMAIN, THIN, True), (OUT_OF_DOMAIN, FULL, False)):
        d = _route(brief, cov, strict=strict, monkeypatch=monkeypatch)
        assert d.tag is not None
        assert d.to_dict()["tag"]
        assert d.rationale, "every routing decision must explain itself"


# ── learning loop ───────────────────────────────────────────────────────────

def test_coverage_gap_is_high_priority(monkeypatch):
    d = _route(IN_DOMAIN, THIN, monkeypatch=monkeypatch)
    sig = learning.build_signal(d, correlation_id="c1", brief_text=IN_DOMAIN)
    assert sig.signal_type == "coverage_gap"
    assert sig.priority == "high"
    assert sig.missing_nodes, "a gap must name what was missing"


def test_out_of_domain_becomes_a_domain_candidate(monkeypatch):
    d = _route(OUT_OF_DOMAIN, FULL, monkeypatch=monkeypatch)
    sig = learning.build_signal(d, correlation_id="c2", brief_text=OUT_OF_DOMAIN)
    assert sig.signal_type == "domain_candidate"
    assert sig.priority == "medium"
    assert "poem" in sig.brief_terms


def test_term_extraction_drops_stopwords():
    terms = learning.extract_terms("we need to grow the penetration of our brand")
    assert "penetration" in terms and "brand" in terms
    for stop in ("we", "need", "the", "our", "to"):
        assert stop not in terms


def test_gap_prioritisation_ranks_by_blocked_volume():
    rows = [
        {"signal_type": "coverage_gap", "objective": "roi",
         "missing_nodes": ["decision_rules_present"]},
        {"signal_type": "coverage_gap", "objective": "roi",
         "missing_nodes": ["decision_rules_present"]},
        {"signal_type": "coverage_gap", "objective": "mental_availability",
         "missing_nodes": ["evidence_present"]},
    ]
    top = learning.prioritise_coverage_gaps(rows)
    assert top[0]["objective"] == "roi"
    assert top[0]["blocked_requests"] == 2


def test_domain_expansion_requires_repeated_support():
    rows = [{"signal_type": "domain_candidate", "brief_terms": ["podcast"]} for _ in range(5)]
    rows += [{"signal_type": "domain_candidate", "brief_terms": ["oneoff"]}]
    props = learning.propose_domain_expansion(rows, min_support=5)
    terms = [p["term"] for p in props]
    assert "podcast" in terms
    assert "oneoff" not in terms, "a single occurrence is noise, not a domain signal"


def test_strict_mode_readiness_is_evidence_based():
    all_governed = [{"route": "governed"} for _ in range(10)]
    rep = learning.governance_coverage_report(all_governed)
    assert rep["strict_mode_ready"] is True
    assert rep["governed_pct"] == 100.0

    mixed = all_governed + [{"route": "advisory"}]
    rep2 = learning.governance_coverage_report(mixed)
    assert rep2["strict_mode_ready"] is False, \
        "strict mode must not be declared ready while in-domain requests fall back"

    # Out-of-domain traffic must not stop strict mode being ready.
    with_ungoverned = all_governed + [{"route": "ungoverned"} for _ in range(20)]
    rep3 = learning.governance_coverage_report(with_ungoverned)
    assert rep3["strict_mode_ready"] is True
    assert rep3["in_domain_governed_pct"] == 100.0
