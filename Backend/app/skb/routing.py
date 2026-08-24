"""
Governance routing — decides HOW MUCH authority the SKB has over a request.

The rule, stated plainly:

    The SKB is the FIRST REFERENCE **only when the brief matches one of the
    core objectives.** When it does not match, the AI still generates — the
    product must keep working — but the output is tagged as ungoverned and
    the gap is fed to the learning loop so coverage grows toward a strict
    brain in a later version.

Three routes:

  GOVERNED   objective matched AND KCS >= 0.70
             -> SKB constrains generation. Laws, rules and authority apply.
             -> output tagged SKB_VALIDATED.

  ADVISORY   objective matched BUT KCS < 0.70
             -> in-domain, but the SKB does not yet cover this
                industry/channel combination. Generation proceeds so the
                product keeps working, output is tagged SKB_PARTIAL, and a
                HIGH-priority knowledge gap is logged — this is the single
                most valuable learning signal, because we know the request
                belongs to a governed objective and we know we lack the
                knowledge for it.
             -> becomes a hard IKP block once coverage matures (see
                STRICT_MODE below). That is the documented path from
                "first reference" to "strict brain".

  UNGOVERNED objective did not match
             -> outside the SKB's domain entirely. Applying objective
                marketing laws here would be wrong, not safe: the laws were
                derived for specific objectives and must not be stretched
                over a brief they were never about.
             -> generate freely, tag OUTSIDE_SKB_DOMAIN, log for domain
                expansion.

STRICT_MODE (env `SKB_STRICT`, default off) flips ADVISORY -> IKP. It never
affects UNGOVERNED: an out-of-domain brief is never blocked, in any mode,
because the SKB has no legitimate claim over it.
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Optional

from .gates import Phase1Result
from .kcs import CoverageResult
from .objectives import Classification, Objective


class Route(str, Enum):
    GOVERNED = "governed"
    ADVISORY = "advisory"
    UNGOVERNED = "ungoverned"
    IKP = "ikp"


class OutputTag(str, Enum):
    """Every generated output carries exactly one of these. The frontend must
    render the tag — a reader is entitled to know whether what they are looking
    at was validated against marketing science or not."""
    SKB_VALIDATED = "SKB VALIDATED"
    SKB_PARTIAL = "SKB PARTIAL — LIMITED COVERAGE"
    OUTSIDE_SKB_DOMAIN = "OUTSIDE SKB DOMAIN — NOT SCIENCE-VALIDATED"
    UNVALIDATED_BREAK_GLASS = "UNVALIDATED BY MARKETING SCIENCE"


def strict_mode() -> bool:
    """When on, an in-domain request with insufficient coverage is blocked
    instead of generated. Turn this on only once the trace table shows real
    briefs clearing KCS 0.70 — see the rollout note in runtime.py."""
    return os.getenv("SKB_STRICT", "0").strip().lower() in {"1", "true", "yes", "on"}


@dataclass
class RoutingDecision:
    route: Route
    tag: OutputTag
    objective: Optional[Objective]
    classification: Classification
    coverage: Optional[CoverageResult] = None
    phase1: Optional[Phase1Result] = None
    governed: bool = False           # do SKB laws/rules constrain generation?
    may_generate: bool = True        # is the model allowed to run at all?
    learning_priority: str = "low"   # low | medium | high
    rationale: str = ""

    def to_dict(self) -> dict[str, Any]:
        return {
            "route": self.route.value,
            "tag": self.tag.value,
            "objective": self.objective.value if self.objective else None,
            "objective_matched": self.classification.matched,
            "objective_confidence": self.classification.confidence,
            "kcs": self.coverage.score if self.coverage else None,
            "governed": self.governed,
            "may_generate": self.may_generate,
            "learning_priority": self.learning_priority,
            "rationale": self.rationale,
        }


def decide_route(
    classification: Classification,
    coverage: Optional[CoverageResult],
    phase1: Optional[Phase1Result],
) -> RoutingDecision:
    """Pure function — no I/O, no model calls, fully unit-testable."""

    # ── objective did NOT match -> outside the governed domain ──────────────
    if not classification.matched:
        return RoutingDecision(
            route=Route.UNGOVERNED,
            tag=OutputTag.OUTSIDE_SKB_DOMAIN,
            objective=None,
            classification=classification,
            coverage=coverage,
            governed=False,
            may_generate=True,
            learning_priority="medium",
            rationale=(
                f"No core objective matched ({classification.reason}). The SKB "
                "governs the seven core objectives only; applying its marketing "
                "laws to a brief outside them would misapply them. Generating "
                "ungoverned and logging for domain expansion."
            ),
        )

    # ── objective matched: the SKB has authority here ───────────────────────
    kcs_ok = bool(coverage and not coverage.is_null_result)
    phase1_ok = bool(phase1 and phase1.passed)

    if kcs_ok and phase1_ok:
        return RoutingDecision(
            route=Route.GOVERNED,
            tag=OutputTag.SKB_VALIDATED,
            objective=classification.objective,
            classification=classification,
            coverage=coverage,
            phase1=phase1,
            governed=True,
            may_generate=True,
            learning_priority="low",
            rationale=(
                f"Objective '{classification.objective.value}' matched and the SKB "
                f"covers it (KCS {coverage.score}). Generation is constrained by the "
                "retrieved laws, rules and authority hierarchy."
            ),
        )

    # In-domain but under-covered.
    if strict_mode():
        return RoutingDecision(
            route=Route.IKP,
            tag=OutputTag.SKB_PARTIAL,
            objective=classification.objective,
            classification=classification,
            coverage=coverage,
            phase1=phase1,
            governed=True,
            may_generate=False,
            learning_priority="high",
            rationale=(
                f"Objective '{classification.objective.value}' matched but coverage is "
                f"insufficient (KCS {coverage.score if coverage else 'n/a'} < 0.70) and "
                "SKB_STRICT is on. Halting rather than generating unvalidated strategy "
                "for a governed objective."
            ),
        )

    return RoutingDecision(
        route=Route.ADVISORY,
        tag=OutputTag.SKB_PARTIAL,
        objective=classification.objective,
        classification=classification,
        coverage=coverage,
        phase1=phase1,
        governed=False,
        may_generate=True,
        learning_priority="high",
        rationale=(
            f"Objective '{classification.objective.value}' matched but the SKB does not "
            f"yet cover this case (KCS {coverage.score if coverage else 'n/a'} < 0.70). "
            "Generating so the product keeps working, tagging the output as partially "
            "covered, and logging a HIGH-priority knowledge gap — this is exactly the "
            "signal that grows the SKB toward strict enforcement."
        ),
    )
