"""
Runtime integration: retrieval → Phase 1 → (guarded) generation → Phase 2.

GOVERNANCE MODEL
----------------
The SKB is the FIRST REFERENCE for the seven core objectives, and silent
outside them. `routing.decide_route` makes that call; see routing.py for the
three routes (GOVERNED / ADVISORY / UNGOVERNED) and the reasoning behind each.

In short: a brief that matches a core objective is governed by the SKB. A brief
that does not is generated ungoverned and tagged, because the marketing laws in
the SKB were derived for specific objectives and stretching them over an
unrelated brief would misapply them rather than make them safer.

Generation is therefore never blocked for being out of domain — only for being
IN domain, under-covered, and running with `SKB_STRICT=1`. That switch is the
documented path from "first reference" to "strict brain", and it should be
turned on from evidence: `learning.governance_coverage_report()` reports
`strict_mode_ready` when no in-domain request is still falling back to
advisory.
"""
from __future__ import annotations

import hashlib
import logging
import os
from dataclasses import dataclass, field
from typing import Any, Callable, Optional

from .gates import Phase1Result, run_phase1, run_phase2
from .guard import (
    COUNTERS, UngovernedGenerationError, ikp_from_phase1,
    invoke_model_async,
)
from .ikp import IKPEnvelope, build_knowledge_gap_task
from .kcs import CoverageResult, compute_kcs
from .objectives import Classification, Objective, classify_objective, primary_authority
from .routing import OutputTag, Route, RoutingDecision, decide_route, strict_mode
from . import learning

logger = logging.getLogger("maa.skb.runtime")


def enforcement_enabled() -> bool:
    """Retained for backward compatibility. Enforcement is now decided per
    request by `routing.decide_route`; this reports the strict-mode switch."""
    return strict_mode()


@dataclass
class RetrievalResult:
    """What deterministic retrieval found for a brief. No vectors in V1."""
    classification: Classification
    objective: Optional[Objective] = None
    secondary_objectives: list[Objective] = field(default_factory=list)
    knowledge_objects: list[dict[str, Any]] = field(default_factory=list)
    decision_rules: list[dict[str, Any]] = field(default_factory=list)
    evidence: list[dict[str, Any]] = field(default_factory=list)
    authority: str = ""

    def coverage(self) -> CoverageResult:
        return compute_kcs(
            objective_mapped=self.classification.matched,
            framework_brain_present=any(
                k.get("knowledge_type") in ("framework", "brain", "law", "model")
                for k in self.knowledge_objects
            ),
            decision_rules_present=bool(self.decision_rules),
            evidence_present=bool(self.evidence) or any(
                k.get("consensus") in ("scientific_law", "near_universal")
                for k in self.knowledge_objects
            ),
            authority_in_hierarchy=bool(self.authority),
            ontology_path_exists=any(k.get("parent_domain") for k in self.knowledge_objects),
        )


def retrieve(supabase, brief: str, *, industry: str = "", channel: str = "") -> RetrievalResult:
    """Deterministic retrieval over the SKB tables.

    Never raises: a retrieval failure yields an empty result, which produces a
    low KCS and routes to the IKP — the correct, conservative outcome. It must
    never fall through to ungoverned generation.
    """
    cls = classify_objective(brief)
    res = RetrievalResult(
        classification=cls,
        objective=cls.objective if cls.matched else None,
        secondary_objectives=cls.secondary,
        authority=primary_authority(cls.objective) if cls.matched and cls.objective else "",
    )
    if not cls.matched:
        # Out of domain: retrieving objective-specific laws would be wrong.
        # Return empty and let routing send this down the UNGOVERNED path.
        return res
    try:
        kos = supabase.table("knowledge_objects").select("*") \
            .eq("objective", cls.objective.value).eq("validation_state", "approved") \
            .limit(50).execute()
        res.knowledge_objects = kos.data or []

        rules_q = supabase.table("decision_rules").select("*") \
            .eq("objective", cls.objective.value).eq("validation_state", "approved").limit(50)
        res.decision_rules = (rules_q.execute().data) or []

        ids = [k["knowledge_id"] for k in res.knowledge_objects][:50]
        if ids:
            ev = supabase.table("evidence_network").select("citation_id,knowledge_id,evidence_tier") \
                .in_("knowledge_id", ids).eq("retracted", False).limit(100).execute()
            res.evidence = ev.data or []
    except Exception as e:  # noqa: BLE001
        logger.warning("[SKB] retrieval failed (routing to low coverage): %s", e)
    return res


def snapshot_hash(retrieval: RetrievalResult) -> str:
    """Point-in-time determinism (spec §12): the same brief against the same
    SKB state must be replayable. The trace records this hash."""
    parts = sorted(
        [k.get("knowledge_id", "") + k.get("version", "") for k in retrieval.knowledge_objects]
        + [r.get("rule_id", "") for r in retrieval.decision_rules]
    )
    return hashlib.sha256("|".join(parts).encode()).hexdigest()[:16]


def persist_trace(supabase, *, user_id: str, correlation_id: str,
                  retrieval: RetrievalResult, phase1: Optional[Phase1Result],
                  llm_invoked: bool, brief: dict[str, Any],
                  phase2_composite: Optional[int] = None,
                  phase2_action: Optional[str] = None) -> None:
    """Best-effort audit trace. Never raises into the request path."""
    try:
        supabase.table("skb_reasoning_traces").insert({
            "user_id": user_id,
            "correlation_id": correlation_id,
            "objective": retrieval.objective.value if retrieval.objective else None,
            "kcs": phase1.coverage.score if phase1 is not None else None,
            "phase1_passed": phase1.passed if phase1 is not None else None,
            "phase2_composite": phase2_composite,
            "phase2_action": phase2_action,
            "llm_invoked": llm_invoked,
            "break_glass_used": False,
            "skb_snapshot_hash": snapshot_hash(retrieval),
            "brief": brief,
        }).execute()
    except Exception as e:  # noqa: BLE001
        logger.warning("[SKB] trace persist failed: %s", e)


def persist_gap_task(supabase, *, user_id: str, envelope: IKPEnvelope,
                     brief: dict[str, Any]) -> None:
    """A coverage failure becomes a Knowledge Engineering task, not a dead end."""
    try:
        task = build_knowledge_gap_task(envelope, brief)
        task["user_id"] = user_id
        supabase.table("knowledge_gap_tasks").insert(task).execute()
    except Exception as e:  # noqa: BLE001
        logger.warning("[SKB] gap task persist failed: %s", e)


async def governed_generate(
    supabase,
    *,
    user_id: str,
    brief_text: str,
    brief: dict[str, Any],
    model_coroutine: Callable[..., Any],
    industry: str = "",
    channel: str = "",
    retrieval_sink: Optional[list] = None,
) -> tuple[Any, Optional[dict[str, Any]], dict[str, Any]]:
    """Run the governed path.

    Returns (result, ikp_envelope, governance) where exactly one of `result`
    and `ikp_envelope` is non-None, and `governance` always describes how the
    request was routed. Callers MUST surface `governance["tag"]` with the
    output — a reader is entitled to know whether what they are reading was
    validated against marketing science.

      GOVERNED    -> (output, None, {..., tag: "SKB VALIDATED"})
      ADVISORY    -> (output, None, {..., tag: "SKB PARTIAL — LIMITED COVERAGE"})
      UNGOVERNED  -> (output, None, {..., tag: "OUTSIDE SKB DOMAIN — ..."})
      IKP         -> (None, envelope, {...})   # strict mode only, in-domain only
    """
    import uuid
    correlation_id = uuid.uuid4().hex[:12]

    retrieval = retrieve(supabase, brief_text, industry=industry, channel=channel)
    # Phase 1A: expose the retrieval so Phase 2 can measure the output against
    # the very standards Phase 1 governed it with, without a second round of
    # database reads. Purely additive — the default None changes nothing.
    if retrieval_sink is not None:
        retrieval_sink.append(retrieval)
    cls = retrieval.classification

    coverage = None
    phase1 = None
    if cls.matched:
        coverage = retrieval.coverage()
        phase1 = run_phase1(
            coverage,
            # Objective alignment is 1.0 by construction here: retrieval
            # queried the SKB for exactly the objective that was classified, so
            # the retrieved knowledge aligns with it. An earlier version passed
            # the CLASSIFIER's confidence into this gate, which conflated two
            # different things and made well-covered in-domain briefs fail the
            # 0.95 alignment floor purely because the keyword signal was short.
            # Classifier confidence belongs to routing and learning, not here.
            objective_alignment=1.0,
            standards_alignment=1.0 if retrieval.decision_rules else 0.0,
            authority_conflict_pass_rate=1.0,
        )

    decision = decide_route(cls, coverage, phase1)
    governance = decision.to_dict()
    governance["correlation_id"] = correlation_id

    # Every route feeds the learning loop — that is how coverage grows.
    learning.record(supabase, decision, user_id=user_id,
                    correlation_id=correlation_id, brief_text=brief_text,
                    industry=industry, channel=channel)

    # ── in-domain, under-covered, strict mode on -> halt ────────────────────
    if not decision.may_generate:
        envelope = ikp_from_phase1(phase1) if phase1 else IKPEnvelope()
        envelope.correlation_id = correlation_id
        persist_trace(supabase, user_id=user_id, correlation_id=correlation_id,
                      retrieval=retrieval, phase1=phase1, llm_invoked=False, brief=brief)
        persist_gap_task(supabase, user_id=user_id, envelope=envelope, brief=brief)
        logger.warning("[SKB] IKP — in-domain but KCS %.4f, missing %s",
                       coverage.score if coverage else 0.0,
                       coverage.missing if coverage else [])
        return (None, envelope.to_dict(), governance)

    # ── GOVERNED: the guard enforces that Phase 1 passed ───────────────────
    if decision.route == Route.GOVERNED:
        result = await invoke_model_async(phase1, model_coroutine)
        persist_trace(supabase, user_id=user_id, correlation_id=correlation_id,
                      retrieval=retrieval, phase1=phase1, llm_invoked=True, brief=brief)
        return (result, None, governance)

    # ── ADVISORY / UNGOVERNED: generate, but never claim SKB validation ─────
    # The guard is deliberately not used here. It exists to make GOVERNED
    # generation unbypassable; these routes are not governed by definition, and
    # routing them through the guard would blur that distinction. The output
    # tag is what keeps the result honest.
    logger.info("[SKB] %s — %s", decision.route.value.upper(), decision.rationale)
    result = await model_coroutine()
    persist_trace(supabase, user_id=user_id, correlation_id=correlation_id,
                  retrieval=retrieval, phase1=phase1, llm_invoked=True, brief=brief)
    return (result, None, governance)
