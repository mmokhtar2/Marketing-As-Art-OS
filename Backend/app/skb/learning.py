"""
The SKB learning loop — how the knowledge base grows toward a strict brain.

Today the SKB is a FIRST REFERENCE: authoritative where an objective matches
and coverage exists, advisory where it matches but coverage is thin, silent
where the brief is out of domain. The path from there to a strict brain is not
a rewrite — it is coverage. This module captures the signals that close the
gap, so each version is governed over more of real traffic than the last.

Three learning signals, in descending value:

  1. IN-DOMAIN COVERAGE GAPS (priority: high)
     The objective matched, so the SKB should have governed this — and could
     not. Every one of these names a specific missing node. This is the
     shortest path to raising governed coverage and is what a knowledge
     engineer should work from first.

  2. DOMAIN EXPANSION CANDIDATES (priority: medium)
     No objective matched. Clusters of these reveal either a new objective the
     product genuinely serves, or vocabulary the classifier does not yet know.
     The distinction matters: the second is a cheap classifier fix, the first
     is a real knowledge-engineering programme.

  3. CLASSIFIER TRAINING PAIRS (priority: low, high volume)
     Every classification with its outcome. The V1 classifier is deterministic
     keyword matching, chosen so behaviour is explainable and reproducible.
     These pairs are the training set that lets a learned classifier replace it
     later WITHOUT giving up determinism at inference: a model can propose the
     mapping offline, and the mapping ships as reviewed, versioned rules.

DESIGN CONSTRAINT — no runtime model calls live here. Learning is offline
(spec: "runtime remains deterministic; embeddings confined to offline SKE").
This module only records; it never lets a learned signal change a live
decision without a human-reviewed knowledge update.
"""
from __future__ import annotations

import logging
import re
from collections import Counter
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Optional

from .objectives import Classification, Objective
from .routing import Route, RoutingDecision

logger = logging.getLogger("maa.skb.learning")

# Words that carry no routing signal — excluded from term mining so the
# candidate lists surface real domain vocabulary, not filler.
_STOPWORDS = frozenset("""
a an the and or but if then than that this these those of for to in on at by with
from as is are was were be been being do does did will would shall should can could
may might must i we you they it he she our your their my me us them what which who
whom how why when where please need want make give show tell help about into over
under more most less least very just also too so such own same other another each
""".split())


@dataclass
class LearningSignal:
    """One observation written to the learning corpus."""
    signal_type: str                 # coverage_gap | domain_candidate | classification_pair
    priority: str                    # high | medium | low
    correlation_id: str
    objective: Optional[str]
    objective_matched: bool
    objective_confidence: float
    kcs: Optional[float]
    route: str
    missing_nodes: list[str] = field(default_factory=list)
    brief_terms: list[str] = field(default_factory=list)
    industry: str = ""
    channel: str = ""
    created_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

    def to_row(self, user_id: str) -> dict[str, Any]:
        return {
            "user_id": user_id,
            "signal_type": self.signal_type,
            "priority": self.priority,
            "correlation_id": self.correlation_id,
            "objective": self.objective,
            "objective_matched": self.objective_matched,
            "objective_confidence": self.objective_confidence,
            "kcs": self.kcs,
            "route": self.route,
            "missing_nodes": self.missing_nodes,
            "brief_terms": self.brief_terms,
            "industry": self.industry,
            "channel": self.channel,
            "created_at": self.created_at,
        }


def extract_terms(brief: str, limit: int = 25) -> list[str]:
    """Mine candidate vocabulary from a brief.

    Deliberately simple and deterministic: lowercase word tokens, stopwords
    removed, deduplicated, order preserved. No embeddings at runtime.
    """
    tokens = re.findall(r"[a-z][a-z\-]{2,}", (brief or "").lower())
    seen: set[str] = set()
    out: list[str] = []
    for t in tokens:
        if t in _STOPWORDS or t in seen:
            continue
        seen.add(t)
        out.append(t)
        if len(out) >= limit:
            break
    return out


def build_signal(
    decision: RoutingDecision,
    *,
    correlation_id: str,
    brief_text: str,
    industry: str = "",
    channel: str = "",
) -> LearningSignal:
    """Turn a routing decision into the right learning signal."""
    terms = extract_terms(brief_text)
    cls: Classification = decision.classification
    common = dict(
        correlation_id=correlation_id,
        objective=decision.objective.value if decision.objective else None,
        objective_matched=cls.matched,
        objective_confidence=cls.confidence,
        kcs=decision.coverage.score if decision.coverage else None,
        route=decision.route.value,
        brief_terms=terms,
        industry=industry,
        channel=channel,
    )

    if decision.route in (Route.ADVISORY, Route.IKP):
        return LearningSignal(
            signal_type="coverage_gap",
            priority="high",
            missing_nodes=list(decision.coverage.missing) if decision.coverage else [],
            **common,
        )
    if decision.route == Route.UNGOVERNED:
        return LearningSignal(signal_type="domain_candidate", priority="medium", **common)
    return LearningSignal(signal_type="classification_pair", priority="low", **common)


def record(supabase, decision: RoutingDecision, *, user_id: str,
           correlation_id: str, brief_text: str,
           industry: str = "", channel: str = "") -> None:
    """Best-effort write. Learning must never break a user request — a failure
    here costs a training row, not a response."""
    try:
        signal = build_signal(decision, correlation_id=correlation_id,
                              brief_text=brief_text, industry=industry, channel=channel)
        supabase.table("skb_learning_corpus").insert(signal.to_row(user_id)).execute()
    except Exception as e:  # noqa: BLE001
        logger.warning("[SKB] learning signal not recorded: %s", e)


# ── offline analysis (run by a knowledge engineer, not in the request path) ──

def prioritise_coverage_gaps(rows: list[dict[str, Any]], top_n: int = 20) -> list[dict[str, Any]]:
    """Rank what to seed next.

    Ranking is by frequency, because the gap that blocks the most real requests
    is worth the most governed coverage per hour of knowledge engineering.
    """
    gaps = [r for r in rows if r.get("signal_type") == "coverage_gap"]
    by_key: Counter = Counter()
    for r in gaps:
        obj = r.get("objective") or "unknown"
        for node in (r.get("missing_nodes") or ["<unspecified>"]):
            by_key[(obj, node)] += 1
    return [
        {"objective": obj, "missing_node": node, "blocked_requests": n,
         "recommendation": f"Seed {node.replace('_', ' ')} for objective '{obj}'"}
        for (obj, node), n in by_key.most_common(top_n)
    ]


def propose_domain_expansion(rows: list[dict[str, Any]], min_support: int = 5,
                             top_n: int = 20) -> list[dict[str, Any]]:
    """Surface vocabulary that repeatedly failed to match any objective.

    Each candidate is a PROPOSAL for human review, never an automatic change.
    Two outcomes are possible and the reviewer decides which: the term belongs
    to an existing objective (a classifier keyword fix), or it signals an
    objective the SKB does not yet model (a knowledge-engineering programme).
    """
    terms: Counter = Counter()
    for r in rows:
        if r.get("signal_type") != "domain_candidate":
            continue
        for t in (r.get("brief_terms") or []):
            terms[t] += 1
    return [
        {"term": t, "unmatched_occurrences": n,
         "action_required": "human review: existing-objective keyword, or new objective?"}
        for t, n in terms.most_common(top_n) if n >= min_support
    ]


def governance_coverage_report(rows: list[dict[str, Any]]) -> dict[str, Any]:
    """What share of real traffic the SKB actually governs.

    This is the metric that decides when SKB_STRICT can be turned on. Flipping
    strict mode while `advisory_pct` is high would convert working generations
    into refusals — the number, not an opinion, should drive that call.
    """
    total = len(rows) or 1
    counts = Counter(r.get("route") for r in rows)
    governed = counts.get(Route.GOVERNED.value, 0)
    advisory = counts.get(Route.ADVISORY.value, 0)
    ungoverned = counts.get(Route.UNGOVERNED.value, 0)
    ikp = counts.get(Route.IKP.value, 0)
    in_domain = governed + advisory + ikp
    return {
        "total_requests": len(rows),
        "governed": governed,
        "advisory": advisory,
        "ungoverned": ungoverned,
        "ikp": ikp,
        "governed_pct": round(100 * governed / total, 1),
        "advisory_pct": round(100 * advisory / total, 1),
        "ungoverned_pct": round(100 * ungoverned / total, 1),
        "in_domain_governed_pct": round(100 * governed / in_domain, 1) if in_domain else None,
        "strict_mode_ready": advisory == 0 and ikp == 0 and in_domain > 0,
        "note": (
            "strict_mode_ready is True only when no in-domain request is falling "
            "back to advisory. Turning SKB_STRICT on before then converts working "
            "generations into refusals."
        ),
    }
