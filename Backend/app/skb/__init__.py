"""
MAA-SKB V1 — the Scientific Knowledge Base validation layer.

The SKB, not the LLM, is the source of marketing intelligence. The LLM only
renders an already-validated decision object into prose. Nothing in this
package calls a model except through `guard.invoke_model`, which refuses
unless Phase 1 passed.

Public API:
    classify_objective, Objective, authority_weight, primary_authority
    compute_kcs, CoverageResult, KCS_THRESHOLD
    run_phase1, run_phase2, evaluate_drift, check_freshness
    invoke_model, invoke_model_async, UngovernedGenerationError, COUNTERS
    IKPEnvelope, ikp_from_phase1, build_knowledge_gap_task
"""
from .schema import (  # noqa: F401
    KnowledgeObject, Citation, KnowledgeMaturity, EvidenceStrength,
    ScientificConsensus, ValidationState, GovernanceTier,
    EVIDENCE_TIERS, PROHIBITED_SOURCE_TYPES,
    FRESHNESS_LIMITS_DAYS, RUNTIME_FRESHNESS_DAYS,
)
from .objectives import (  # noqa: F401
    Objective, Classification, AUTHORITY_HIERARCHY, authority_weight,
    primary_authority, classify_objective,
    OBJECTIVE_MATCH_MIN_HITS, OBJECTIVE_MATCH_MIN_MARGIN,
)
from .kcs import (  # noqa: F401
    compute_kcs, CoverageResult, KCS_THRESHOLD, KCS_IDEAL, KCS_WEIGHTS,
)
from .gates import (  # noqa: F401
    run_phase1, run_phase2, Phase1Result, Phase2Result, GateResult,
    evaluate_drift, check_freshness, check_performance_deviation,
    COMPOSITE_PASS, COMPOSITE_FLAG, COMPOSITE_REGENERATE,
    CEP_DISTINCTIVENESS_MAX, DRIFT_AUTO_PROMOTE_MAX,
    MAX_REGENERATION_ATTEMPTS,
)
from .guard import (  # noqa: F401
    invoke_model, invoke_model_async, UngovernedGenerationError,
    COUNTERS, ikp_from_phase1,
)
from .ikp import (  # noqa: F401
    IKPEnvelope, IKPReason, build_knowledge_gap_task,
)
from .routing import (  # noqa: F401
    Route, OutputTag, RoutingDecision, decide_route, strict_mode,
)
from . import learning  # noqa: F401
from .runtime import (  # noqa: F401
    governed_generate, retrieve, RetrievalResult, snapshot_hash,
    enforcement_enabled, persist_trace, persist_gap_task,
)

__all__ = [n for n in dir() if not n.startswith("_")]
