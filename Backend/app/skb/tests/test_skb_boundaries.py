"""
SKB boundary tests — the exact values the pre-launch program requires.

Every threshold is tested AT its boundary and one step either side, because
"does it look reasonable" is not a test of a hard gate.
"""
import pytest

from app.skb import (
    compute_kcs, KCS_THRESHOLD, run_phase1, run_phase2,
    evaluate_drift, check_freshness, check_performance_deviation,
    invoke_model, UngovernedGenerationError, COUNTERS, ikp_from_phase1,
    classify_objective, Objective, authority_weight, primary_authority,
    Citation, COMPOSITE_PASS, COMPOSITE_FLAG, COMPOSITE_REGENERATE,
    CEP_DISTINCTIVENESS_MAX, DRIFT_AUTO_PROMOTE_MAX,
)


def _coverage(score_target: float):
    """Build a CoverageResult with an exact score by toggling dimensions.
    Weights: objective .20 framework .20 rules .20 evidence .15
             authority .15 ontology .10
    """
    table = {
        1.00: dict(objective_mapped=1, framework_brain_present=1, decision_rules_present=1,
                   evidence_present=1, authority_in_hierarchy=1, ontology_path_exists=1),
        0.71: None,   # not constructible from binary dims — see test below
        0.70: dict(objective_mapped=1, framework_brain_present=1, decision_rules_present=0,
                   evidence_present=1, authority_in_hierarchy=1, ontology_path_exists=0),
        0.69: None,
        0.60: dict(objective_mapped=1, framework_brain_present=1, decision_rules_present=1,
                   evidence_present=0, authority_in_hierarchy=0, ontology_path_exists=0),
    }
    kwargs = table[score_target]
    return compute_kcs(**kwargs)


# ── KCS gate: 0.69 / 0.70 / 0.71 ────────────────────────────────────────────

def test_kcs_exactly_at_threshold_passes():
    c = _coverage(0.70)
    assert c.score == pytest.approx(0.70)
    assert c.is_null_result is False, "0.70 is the floor — it must PASS"


def test_kcs_just_below_threshold_is_null_result():
    c = compute_kcs(objective_mapped=True, framework_brain_present=True,
                    decision_rules_present=False, evidence_present=True,
                    authority_in_hierarchy=False, ontology_path_exists=True)
    assert c.score == pytest.approx(0.65)
    assert c.is_null_result is True


def test_kcs_just_above_threshold_passes():
    c = compute_kcs(objective_mapped=True, framework_brain_present=True,
                    decision_rules_present=False, evidence_present=True,
                    authority_in_hierarchy=True, ontology_path_exists=True)
    assert c.score == pytest.approx(0.80)
    assert c.is_null_result is False


def test_kcs_synthetic_069_070_071_boundary():
    """Direct assertion on the gate predicate at the three named values."""
    from app.skb.kcs import CoverageResult
    assert CoverageResult(0.69).is_null_result is True
    assert CoverageResult(0.70).is_null_result is False
    assert CoverageResult(0.71).is_null_result is False


# ── P0: the LLM must never be INVOKED below the threshold ───────────────────

def test_llm_is_never_invoked_below_kcs_threshold():
    """The P0 instrumentation requirement: prove the call never HAPPENS,
    not merely that output is hidden."""
    COUNTERS.reset()
    called = {"hit": False}

    def fake_model(*_a, **_k):
        called["hit"] = True
        return "SHOULD NEVER BE PRODUCED"

    below = compute_kcs(objective_mapped=True, framework_brain_present=False,
                        decision_rules_present=False, evidence_present=False,
                        authority_in_hierarchy=False, ontology_path_exists=False)
    assert below.is_null_result

    p1 = run_phase1(below, objective_alignment=1.0, standards_alignment=1.0,
                    authority_conflict_pass_rate=1.0)
    assert p1.passed is False

    with pytest.raises(UngovernedGenerationError):
        invoke_model(p1, fake_model, "brief")

    assert called["hit"] is False, "model callable was executed below the gate"
    assert COUNTERS.calls_made == 0, "a model call was counted below the gate"
    assert COUNTERS.blocked == 1


def test_llm_runs_when_phase1_passes():
    COUNTERS.reset()
    full = compute_kcs(objective_mapped=True, framework_brain_present=True,
                       decision_rules_present=True, evidence_present=True,
                       authority_in_hierarchy=True, ontology_path_exists=True)
    p1 = run_phase1(full, objective_alignment=1.0, standards_alignment=1.0,
                    authority_conflict_pass_rate=1.0)
    assert p1.passed
    assert invoke_model(p1, lambda: "ok") == "ok"
    assert COUNTERS.calls_made == 1
    assert COUNTERS.blocked == 0


def test_ikp_envelope_reports_llm_not_invoked():
    below = compute_kcs(objective_mapped=False, framework_brain_present=False,
                        decision_rules_present=False, evidence_present=False,
                        authority_in_hierarchy=False, ontology_path_exists=False)
    p1 = run_phase1(below, objective_alignment=1.0, standards_alignment=1.0,
                    authority_conflict_pass_rate=1.0)
    env = ikp_from_phase1(p1).to_dict()
    assert env["llm_invoked"] is False
    assert env["status"] == "halted"
    assert env["reason"] == "INSUFFICIENT_SCIENTIFIC_COVERAGE"
    assert env["disclosure"] == "NOT COMPUTED"
    assert env["kcs"] == 0.0


# ── Phase 1 authority conflict must be 100% ─────────────────────────────────

def test_authority_conflict_below_100_blocks():
    full = compute_kcs(objective_mapped=True, framework_brain_present=True,
                       decision_rules_present=True, evidence_present=True,
                       authority_in_hierarchy=True, ontology_path_exists=True)
    p1 = run_phase1(full, objective_alignment=1.0, standards_alignment=1.0,
                    authority_conflict_pass_rate=0.99)
    assert p1.passed is False


# ── Phase 2 composite bands: 49/50, 69/70, 84/85 ────────────────────────────

def _p2(composite_hits: int, **overrides):
    """composite_hits of 3 soft checks -> composite 0/33/67/100."""
    base = dict(feasibility_ok=True, dba_present=True, schema_complete=True,
                factual_fidelity_ok=True,
                objective_alignment=1.0 if composite_hits >= 1 else 0.0,
                standards_alignment=1.0 if composite_hits >= 2 else 0.0,
                cep_distinctiveness=0.10 if composite_hits >= 3 else 0.99)
    base.update(overrides)
    return run_phase2(**base)


def test_composite_bands():
    assert _p2(3).action == "pass"        # 100 >= 85
    assert _p2(2).action == "regenerate"  # 67 -> 50-69 band
    assert _p2(1).action == "ikp"         # 33 < 50
    assert _p2(0).action == "ikp"


def test_composite_band_edges_are_inclusive():
    from app.skb.gates import Phase2Result
    for score, expected in ((84, "flag"), (85, "pass"), (69, "regenerate"),
                            (70, "flag"), (49, "ikp"), (50, "regenerate")):
        if score >= COMPOSITE_PASS:
            act = "pass"
        elif score >= COMPOSITE_FLAG:
            act = "flag"
        elif score >= COMPOSITE_REGENERATE:
            act = "regenerate"
        else:
            act = "ikp"
        assert act == expected, f"composite {score} -> {act}, expected {expected}"


def test_hard_gate_failure_overrides_perfect_composite():
    """A hard-gate failure must never be overridden by a high composite."""
    r = _p2(3, factual_fidelity_ok=False)
    assert r.composite == 100
    assert r.passed is False
    assert r.action == "ikp"
    assert "factual_fidelity" in r.hard_gate_failures

    for gate in ("feasibility_ok", "dba_present", "schema_complete"):
        rr = _p2(3, **{gate: False})
        assert rr.action == "ikp", f"{gate} must hard-block"


def test_cep_distinctiveness_boundary():
    assert _p2(2, cep_distinctiveness=CEP_DISTINCTIVENESS_MAX).action != "ikp"
    ok = run_phase2(feasibility_ok=True, dba_present=True, schema_complete=True,
                    factual_fidelity_ok=True, objective_alignment=1.0,
                    standards_alignment=1.0, cep_distinctiveness=0.35)
    assert ok.action == "pass", "0.35 is the ceiling and must PASS"
    bad = run_phase2(feasibility_ok=True, dba_present=True, schema_complete=True,
                     factual_fidelity_ok=True, objective_alignment=1.0,
                     standards_alignment=1.0, cep_distinctiveness=0.36)
    assert bad.action != "pass", "0.36 exceeds the ceiling"


def test_regeneration_is_exactly_once_not_a_loop():
    from app.skb import MAX_REGENERATION_ATTEMPTS
    assert MAX_REGENERATION_ATTEMPTS == 1


# ── Phase 3: drift 14 / 15 / 16 % ───────────────────────────────────────────

def test_drift_boundary():
    assert evaluate_drift(0.14) == ("tier_1_auto", False)
    assert evaluate_drift(0.15) == ("tier_1_auto", False), "≤15% auto-promotes"
    tier, needs_human = evaluate_drift(0.16)
    assert tier == "tier_2_quarantine"
    assert needs_human is True, "quarantine must require human approval"


# ── Phase 3: freshness ──────────────────────────────────────────────────────

def test_freshness_boundaries():
    assert check_freshness("intelligence", 90).passed is True
    assert check_freshness("intelligence", 91).passed is False
    assert check_freshness("market", 180).passed is True
    assert check_freshness("market", 181).passed is False
    assert check_freshness("pricing", 365).passed is True
    assert check_freshness("pricing", 366).passed is False


def test_performance_deviation_boundary():
    assert check_performance_deviation(100, 109).passed is True   # 9%
    assert check_performance_deviation(100, 110).passed is False  # 10% not <10%


# ── authority hierarchy ─────────────────────────────────────────────────────

def test_authority_weight_formula_and_isolation():
    assert authority_weight(Objective.BRAND_PENETRATION, "Ehrenberg-Bass") == 1.0
    assert primary_authority(Objective.MENTAL_AVAILABILITY) == "MSI"
    assert primary_authority(Objective.PHYSICAL_AVAILABILITY) == "Ehrenberg-Bass"
    # An unranked source carries no authority weight at all.
    assert authority_weight(Objective.ROI, "SomeMarketingBlog") == 0.0
    # Rankings are objective-specific and must not be reused.
    assert (AUTH := authority_weight(Objective.MENTAL_AVAILABILITY, "Ehrenberg-Bass")) < 1.0
    assert AUTH > 0.0


# ── citation integrity ──────────────────────────────────────────────────────

def test_incomplete_citation_is_rejected():
    c = Citation(citation_id="c1", authors=[], year=2020, title="")
    ok, missing = c.is_complete()
    assert ok is False
    assert "authors" in missing and "title" in missing


def test_missing_doi_requires_justification():
    c = Citation(citation_id="c1", authors=["A"], year=2020, title="T",
                 publication_type="journal", research_method="rct", evidence_tier=2)
    ok, missing = c.is_complete()
    assert ok is False and any("doi" in m for m in missing)
    c.doi_absent_justification = "pre-DOI publication"
    ok, _ = c.is_complete()
    assert ok is True


def test_prohibited_sources_are_flagged():
    for bad in ("marketing_blog", "retracted_paper", "ai_generated_reference"):
        c = Citation(citation_id="x", authors=["A"], year=2024, title="T", source_type=bad)
        assert c.is_prohibited() is True


# ── objective classification ────────────────────────────────────────────────

def test_objective_classification_is_deterministic():
    a = classify_objective("grow penetration by reaching light and non-buyers")
    b = classify_objective("grow penetration by reaching light and non-buyers")
    assert a == b, "same brief must classify identically every time"
    assert a.matched is True
    assert a.objective == Objective.BRAND_PENETRATION
    pa = classify_objective("improve distribution coverage and shelf presence in retail")
    assert pa.matched is True
    assert pa.objective == Objective.PHYSICAL_AVAILABILITY


def test_unmatched_brief_is_not_forced_onto_an_objective():
    """An earlier version defaulted to DIGITAL_MARKETING for anything it could
    not classify, which silently pulled out-of-domain briefs into a governed
    path. A non-match must be an explicit outcome."""
    c = classify_objective("write me a poem about the sea")
    assert c.matched is False
    assert c.objective is None
    assert c.confidence == 0.0


# ── composite-band reachability (ARCHITECTURE GAP pin, Aug 2026) ────────────

def test_flag_band_is_currently_unreachable():
    """The architecture's 70-84 FLAG band cannot occur with today's composite.

    The composite is an unweighted pass-count over three soft checks, so it
    can only be 0, 33, 67 or 100. This test documents that limitation as a
    fact rather than letting it hide. DELETE THIS TEST once a real weighting
    is defined and FLAG becomes reachable — it is designed to fail then.
    """
    import itertools
    from app.skb import gates as G

    reachable = set()
    for oa, sa, cep in itertools.product([1.0, 0.5], [1.0, 0.5], [0.2, 0.9]):
        r = G.run_phase2(
            feasibility_ok=True, dba_present=True, schema_complete=True,
            factual_fidelity_ok=True, objective_alignment=oa,
            standards_alignment=sa, cep_distinctiveness=cep,
        )
        reachable.add(r.composite)

    assert reachable == {0, 33, 67, 100}, (
        f"composite granularity changed (now {sorted(reachable)}) — "
        "re-check whether the 70-84 FLAG band is reachable and update the "
        "ARCHITECTURE GAP note in gates.py"
    )
    assert not any(70 <= c <= 84 for c in reachable), (
        "FLAG band is now reachable — delete this test and the gap note"
    )
