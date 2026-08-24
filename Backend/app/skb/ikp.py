"""
The Insufficient-Knowledge Path (IKP) — spec §9.3.

The shared escape valve for BOTH Phase 1 (KCS < 0.70) and Phase 2 (composite
< 50, or any hard-gate failure). Neither phase may ever silently degrade to an
unvalidated LLM answer instead of routing here.
"""
from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Optional


class IKPReason:
    INSUFFICIENT_SCIENTIFIC_COVERAGE = "INSUFFICIENT_SCIENTIFIC_COVERAGE"
    HARD_GATE_FAILURE = "HARD_GATE_FAILURE"
    COMPOSITE_BELOW_FLOOR = "COMPOSITE_BELOW_FLOOR"
    UNRESOLVED_AUTHORITY_CONFLICT = "UNRESOLVED_AUTHORITY_CONFLICT"


@dataclass
class IKPEnvelope:
    """Structured error envelope returned by the Graceful Intercept Engine.

    `llm_invoked` is always False and is asserted by the test suite: the P0
    requirement is that the model call never HAPPENS below the threshold, not
    merely that its output is hidden.
    """
    status: str = "halted"
    reason: str = IKPReason.INSUFFICIENT_SCIENTIFIC_COVERAGE
    action_required: str = "ESCALATE_TO_KNOWLEDGE_ENGINEER"
    llm_invoked: bool = False
    kcs: Optional[float] = None
    missing_coverage: list[str] = field(default_factory=list)
    failed_gates: list[str] = field(default_factory=list)
    correlation_id: str = field(default_factory=lambda: uuid.uuid4().hex[:12])
    logged_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    # Copy shown to a self-serve client (spec §9.4). It explains the refusal
    # and protects budget rather than auto-generating on unverified ground.
    guardrail_message: str = (
        "This request sits outside the validated empirical marketing laws in the "
        "knowledge base, so no strategy was generated. Generating one anyway would "
        "mean guessing with your budget. You can narrow the brief to a covered "
        "industry/channel, or book a Knowledge Engineering session to extend "
        "coverage for this case."
    )

    def to_dict(self) -> dict[str, Any]:
        return {
            "status": self.status,
            "reason": self.reason,
            "action_required": self.action_required,
            "llm_invoked": self.llm_invoked,
            "kcs": self.kcs,
            "missing_coverage": self.missing_coverage,
            "failed_gates": self.failed_gates,
            "correlation_id": self.correlation_id,
            "logged_at": self.logged_at,
            "message": self.guardrail_message,
            # Truthfulness contract: an IKP result carries no figures at all.
            "disclosure": "NOT COMPUTED",
        }


def build_knowledge_gap_task(envelope: IKPEnvelope, brief: dict[str, Any]) -> dict[str, Any]:
    """Knowledge Engineering Log entry (spec §9.3).

    Records the exact failed-request schema and the missing node/relation so
    the gap becomes a task to expand the SKB rather than a silent dead end.
    """
    return {
        "correlation_id": envelope.correlation_id,
        "created_at": envelope.logged_at,
        "reason": envelope.reason,
        "kcs": envelope.kcs,
        "missing_nodes": envelope.missing_coverage,
        "failed_gates": envelope.failed_gates,
        "brief": brief,
        "status": "open",
    }
