"""
The three-phase validation matrix (spec §15 / architecture-facts §6).

  Phase 1  Authority Validation   — PRE-model-call gate
  Phase 2  Decision Validation    — post-generation gate on the output
  Phase 3  Runtime Evaluation     — continuous, on live/deployed output

Checks 5, 6, 8 and 9 are HARD GATES: any single failure auto-blocks the
output regardless of the composite score. A hard-gate failure must never be
overridden by a high composite.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Optional

from .kcs import CoverageResult, KCS_THRESHOLD
from .schema import (
    Citation, KnowledgeObject, ScientificConsensus,
    RUNTIME_FRESHNESS_DAYS,
)

# ── Phase 1 thresholds ──────────────────────────────────────────────────────
OBJECTIVE_ALIGNMENT_PRIMARY = 0.95     # ≥95% primary
OBJECTIVE_ALIGNMENT_SECONDARY = 0.90   # ≥90% secondary
STANDARDS_ALIGNMENT_PRIMARY = 0.95
STANDARDS_ALIGNMENT_SECONDARY = 0.90
AUTHORITY_CONFLICT_PASS = 1.0          # must be 100%

# ── Phase 2 thresholds ──────────────────────────────────────────────────────
CEP_DISTINCTIVENESS_MAX = 0.35         # ≤0.35
COMPOSITE_PASS = 85                    # ≥85 ships
COMPOSITE_FLAG = 70                    # 70-84 ships flagged
COMPOSITE_REGENERATE = 50              # 50-69 exactly one regeneration
                                       # <50 or any hard-gate failure -> IKP
MAX_REGENERATION_ATTEMPTS = 1          # "exactly one", not a loop

# ── Phase 3 thresholds ──────────────────────────────────────────────────────
PERFORMANCE_DEVIATION_MAX = 0.10       # <10% vs prediction
DRIFT_AUTO_PROMOTE_MAX = 0.15          # ≤15% auto-promote, >15% quarantine


@dataclass
class GateResult:
    name: str
    passed: bool
    is_hard_gate: bool = False
    score: Optional[float] = None
    detail: str = ""


@dataclass
class Phase1Result:
    """Pre-model-call. If `passed` is False the LLM MUST NOT be invoked."""
    passed: bool
    coverage: CoverageResult
    gates: list[GateResult] = field(default_factory=list)

    @property
    def blocking_reason(self) -> str:
        if self.coverage.is_null_result:
            return f"KCS {self.coverage.score} < {KCS_THRESHOLD}"
        failed = [g.name for g in self.gates if not g.passed]
        return "; ".join(failed) if failed else ""


@dataclass
class Phase2Result:
    passed: bool
    composite: int
    hard_gate_failures: list[str] = field(default_factory=list)
    gates: list[GateResult] = field(default_factory=list)
    action: str = "pass"      # pass | flag | regenerate | ikp

    @property
    def requires_regeneration(self) -> bool:
        return self.action == "regenerate"


def run_phase1(
    coverage: CoverageResult,
    *,
    objective_alignment: float,
    standards_alignment: float,
    authority_conflict_pass_rate: float,
    is_primary_objective: bool = True,
) -> Phase1Result:
    """Authority Validation. Runs BEFORE any model call.

    The coverage gate is evaluated first and is decisive: a Null-Result short-
    circuits everything downstream, because there is nothing legitimate to
    validate against.
    """
    obj_min = OBJECTIVE_ALIGNMENT_PRIMARY if is_primary_objective else OBJECTIVE_ALIGNMENT_SECONDARY
    std_min = STANDARDS_ALIGNMENT_PRIMARY if is_primary_objective else STANDARDS_ALIGNMENT_SECONDARY

    gates = [
        GateResult("coverage_kcs", not coverage.is_null_result, True, coverage.score,
                   f"KCS {coverage.score} vs floor {KCS_THRESHOLD}"),
        GateResult("objective_alignment", objective_alignment >= obj_min, False,
                   objective_alignment, f"min {obj_min}"),
        GateResult("standards_alignment", standards_alignment >= std_min, False,
                   standards_alignment, f"min {std_min}"),
        GateResult("authority_conflict", authority_conflict_pass_rate >= AUTHORITY_CONFLICT_PASS,
                   True, authority_conflict_pass_rate, "must be 100%"),
    ]
    return Phase1Result(passed=all(g.passed for g in gates), coverage=coverage, gates=gates)


def run_phase2(
    *,
    feasibility_ok: bool,
    dba_present: bool,
    schema_complete: bool,
    factual_fidelity_ok: bool,
    objective_alignment: float,
    standards_alignment: float,
    cep_distinctiveness: float,
    confidence_calibration_deviation: Optional[float] = None,
) -> Phase2Result:
    """Decision Validation on the generated output.

    HARD GATES (100% / zero tolerance, automatic block):
      5 feasibility/budget · 6 DBA presence · 8 schema completeness ·
      9 factual fidelity
    Everything else feeds the soft composite.

    NOTE on check 10, Confidence Calibration ("0 deviation"): the architecture
    states a literal zero, which is untestable for probabilistic output. It is
    therefore recorded but NOT enforced, and is reported as an explicit
    architecture gap rather than silently assigned an invented tolerance.
    """
    hard = [
        GateResult("feasibility_budget", feasibility_ok, True),
        GateResult("dba_presence", dba_present, True),
        GateResult("schema_completeness", schema_complete, True),
        GateResult("factual_fidelity", factual_fidelity_ok, True),
    ]
    hard_failures = [g.name for g in hard if not g.passed]

    soft = [
        GateResult("objective_alignment", objective_alignment >= OBJECTIVE_ALIGNMENT_SECONDARY,
                   False, objective_alignment),
        GateResult("standards_alignment", standards_alignment >= STANDARDS_ALIGNMENT_SECONDARY,
                   False, standards_alignment),
        GateResult("cep_distinctiveness", cep_distinctiveness <= CEP_DISTINCTIVENESS_MAX,
                   False, cep_distinctiveness, f"max {CEP_DISTINCTIVENESS_MAX}"),
    ]
    # Composite over the soft checks, 0-100.
    #
    # ARCHITECTURE GAP — TESTABILITY UNKNOWN (found by boundary probe, Aug 2026)
    # ---------------------------------------------------------------------
    # The architecture specifies FOUR composite bands:
    #     >=85 PASS | 70-84 FLAG | 50-69 REGENERATE ONCE | <50 IKP
    # but it never defines how the composite is computed. This implementation
    # scores it as an unweighted pass-count over the three soft checks, so the
    # only reachable values are 0, 33, 67 and 100 — which means:
    #
    #     composite   0 -> ikp
    #     composite  33 -> ikp
    #     composite  67 -> regenerate
    #     composite 100 -> pass
    #
    # The 70-84 FLAG band is therefore UNREACHABLE: output that the
    # architecture says should ship flagged for human review either ships
    # clean or is regenerated. `test_flag_band_is_currently_unreachable`
    # pins this so the gap cannot be forgotten, and will fail the moment a
    # real weighting makes FLAG reachable — at which point delete it.
    #
    # Deliberately NOT fixed here by inventing weights: the correct per-check
    # weighting is a product/architecture decision, not a QA guess, and a
    # made-up weighting would make the score look precise while being
    # arbitrary. Escalated instead.
    composite = int(round(100 * sum(1 for g in soft if g.passed) / len(soft)))

    gates = hard + soft
    if confidence_calibration_deviation is not None:
        gates.append(GateResult(
            "confidence_calibration", True, False, confidence_calibration_deviation,
            "ARCHITECTURE GAP — TESTABILITY UNKNOWN: spec says '0 deviation', "
            "which is untestable for probabilistic output. Recorded, not enforced.",
        ))

    # A hard-gate failure routes to IKP regardless of composite.
    if hard_failures:
        return Phase2Result(False, composite, hard_failures, gates, action="ikp")
    if composite >= COMPOSITE_PASS:
        return Phase2Result(True, composite, [], gates, action="pass")
    if composite >= COMPOSITE_FLAG:
        return Phase2Result(True, composite, [], gates, action="flag")
    if composite >= COMPOSITE_REGENERATE:
        return Phase2Result(False, composite, [], gates, action="regenerate")
    return Phase2Result(False, composite, [], gates, action="ikp")


# ── Phase 3 ─────────────────────────────────────────────────────────────────

def evaluate_drift(drift_ratio: float) -> tuple[str, bool]:
    """≤15% auto-promote · >15% quarantine to Tier 2.

    Returns (tier, requires_human_approval). The quarantine path must not be
    bypassable without a human approval gate — the risk register lists a
    manually-bypassed quarantine as a Critical, launch-blocking risk.
    """
    if drift_ratio <= DRIFT_AUTO_PROMOTE_MAX:
        return ("tier_1_auto", False)
    return ("tier_2_quarantine", True)


def check_freshness(kind: str, age_days: int) -> GateResult:
    """Intelligence ≤90d · Market ≤180d · Pricing ≤365d."""
    limit = RUNTIME_FRESHNESS_DAYS.get(kind)
    if limit is None:
        return GateResult(f"freshness_{kind}", True, False, float(age_days),
                          "no limit defined for this data kind")
    return GateResult(f"freshness_{kind}", age_days <= limit, False, float(age_days),
                      f"max {limit} days")


def check_performance_deviation(predicted: float, actual: float) -> GateResult:
    if predicted == 0:
        return GateResult("performance_deviation", False, False, None,
                          "predicted is zero — deviation undefined")
    dev = abs(actual - predicted) / abs(predicted)
    return GateResult("performance_deviation", dev < PERFORMANCE_DEVIATION_MAX, False,
                      round(dev, 4), f"max {PERFORMANCE_DEVIATION_MAX}")
