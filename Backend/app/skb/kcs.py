"""
Knowledge Coverage Score (KCS) and the Tc = 0.70 coverage gate.

Spec §9.2. Every retrieval pass returns a KCS in [0,1]:

    KCS = w1*objective_mapped + w2*framework_brain_present
        + w3*decision_rules_for(industry x channel) + w4*evidence_present
        + w5*authority_in_hierarchy + w6*ontology_path_exists

Any result with KCS < 0.70 is a Null-Result: the SKB lacks explicit rules,
laws or institutional viewpoints for the requested industry/channel pair.
0.85 is the IDEAL target, not the gate — the gate is 0.70.

THIS MODULE MAKES NO MODEL CALLS AND MUST NEVER MAKE ONE.
"""
from __future__ import annotations

from dataclasses import dataclass, field

# Coverage threshold. Below this the LLM never runs (spec §9.2/§9.3).
KCS_THRESHOLD: float = 0.70
# Aspirational target used for reporting only — never as a gate.
KCS_IDEAL: float = 0.85

# Dimension weights. They sum to exactly 1.0 so KCS is bounded in [0,1].
KCS_WEIGHTS: dict[str, float] = {
    "objective_mapped": 0.20,
    "framework_brain_present": 0.20,
    "decision_rules_present": 0.20,
    "evidence_present": 0.15,
    "authority_in_hierarchy": 0.15,
    "ontology_path_exists": 0.10,
}
assert abs(sum(KCS_WEIGHTS.values()) - 1.0) < 1e-9, "KCS weights must sum to 1.0"


@dataclass
class CoverageResult:
    score: float
    dimensions: dict[str, float] = field(default_factory=dict)
    missing: list[str] = field(default_factory=list)

    @property
    def is_null_result(self) -> bool:
        """True => the SKB does not cover this request => IKP, no LLM."""
        return self.score < KCS_THRESHOLD

    @property
    def meets_ideal(self) -> bool:
        return self.score >= KCS_IDEAL


def compute_kcs(
    *,
    objective_mapped: bool,
    framework_brain_present: bool,
    decision_rules_present: bool,
    evidence_present: bool,
    authority_in_hierarchy: bool,
    ontology_path_exists: bool,
) -> CoverageResult:
    """Deterministic, reproducible, and side-effect free.

    Each dimension is binary by design: the spec describes coverage of the
    request's dimensions, and a partial-credit scheme would let a request
    creep over the threshold without any single dimension actually being
    covered. Binary keeps the gate honest and the score explainable.
    """
    raw = {
        "objective_mapped": objective_mapped,
        "framework_brain_present": framework_brain_present,
        "decision_rules_present": decision_rules_present,
        "evidence_present": evidence_present,
        "authority_in_hierarchy": authority_in_hierarchy,
        "ontology_path_exists": ontology_path_exists,
    }
    dims = {k: (KCS_WEIGHTS[k] if v else 0.0) for k, v in raw.items()}
    # Round to 4dp so 0.69/0.70/0.71 boundary tests are exact and float noise
    # can never nudge a request across the gate.
    score = round(sum(dims.values()), 4)
    missing = [k for k, v in raw.items() if not v]
    return CoverageResult(score=score, dimensions=dims, missing=missing)
