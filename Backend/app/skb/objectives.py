"""
Objective classification and the per-objective authority hierarchy.

These rankings are objective-specific — one objective's ranking is NEVER
reused for another (architecture spec §19). The weight formula is fixed by
the spec: weight = 1 - (rank - 1) / N.
"""
from __future__ import annotations

from dataclasses import dataclass
from enum import Enum
from typing import Optional


class Objective(str, Enum):
    """The six Objective Intelligence Engines plus the two cross-cutting
    objectives the Brain docs define."""
    DIGITAL_MARKETING = "digital_marketing"
    MENTAL_AVAILABILITY = "mental_availability"
    PHYSICAL_AVAILABILITY = "physical_availability"
    BRAND_PENETRATION = "brand_penetration"
    COMPETITIVE_DIFFERENTIATION = "competitive_differentiation"
    PRODUCT_INNOVATION = "product_innovation"
    ROI = "roi"


# Rank 1 = highest authority for that objective (spec §19 appendix).
AUTHORITY_HIERARCHY: dict[Objective, list[str]] = {
    Objective.DIGITAL_MARKETING: [
        "Ehrenberg-Bass", "Kellogg", "MSI", "WPP", "Wharton",
        "BCG", "McKinsey", "Bain", "Harvard",
    ],
    Objective.MENTAL_AVAILABILITY: [
        "MSI", "Ehrenberg-Bass", "Kellogg", "Wharton", "BCG",
        "McKinsey", "Bain", "WPP",
    ],
    Objective.PHYSICAL_AVAILABILITY: [
        "Ehrenberg-Bass", "McKinsey", "BCG", "Bain", "Wharton",
        "MSI", "WPP", "Kellogg",
    ],
    Objective.BRAND_PENETRATION: [
        "Ehrenberg-Bass", "MSI", "Kellogg", "Wharton", "BCG",
        "McKinsey", "WPP", "Bain",
    ],
    Objective.COMPETITIVE_DIFFERENTIATION: [
        "Ehrenberg-Bass", "Harvard", "MSI", "Kellogg", "BCG",
        "McKinsey", "Bain", "Wharton",
    ],
    Objective.PRODUCT_INNOVATION: [
        "MSI", "Harvard", "Kellogg", "Wharton", "Ehrenberg-Bass",
        "BCG", "McKinsey", "Bain",
    ],
    Objective.ROI: [
        "MSI", "Ehrenberg-Bass", "Wharton", "McKinsey", "BCG",
        "Bain", "Kellogg", "WPP",
    ],
}


def authority_weight(objective: Objective, institution: str) -> float:
    """weight = 1 - (rank - 1) / N. Returns 0.0 for an institution outside the
    hierarchy — an unranked source can never carry authority weight."""
    ranking = AUTHORITY_HIERARCHY.get(objective, [])
    if not ranking:
        return 0.0
    try:
        rank = ranking.index(institution) + 1
    except ValueError:
        return 0.0
    return 1.0 - (rank - 1) / len(ranking)


def primary_authority(objective: Objective) -> str:
    ranking = AUTHORITY_HIERARCHY.get(objective, [])
    return ranking[0] if ranking else ""


# Deterministic keyword routing. This is intentionally NOT a model call:
# objective classification is Deterministic Intelligence (spec §11.1).
#
# Terms are WEIGHTED by specificity, because an unweighted count let generic
# words outvote diagnostic ones: "improve mental availability and CEP coverage"
# tied mental_availability against physical_availability, because the bare
# words "availability" and "coverage" matched PA as strongly as the phrases
# "cep" and "distinctive asset" matched MA. A multi-word phrase names the
# objective; a single generic word merely brushes past it.
#
# Weight = number of words in the term. So "mental availability" (2) outweighs
# "coverage" (1), and the objective's own name is the strongest signal there is.
_KEYWORDS: dict[Objective, tuple[str, ...]] = {
    Objective.MENTAL_AVAILABILITY: (
        "mental availability", "category entry point", "distinctive brand asset",
        "distinctive asset", "share of search", "brand salience", "memory structure",
        "salience", "recall", "cep", "dba", "fame", "awareness",
    ),
    Objective.PHYSICAL_AVAILABILITY: (
        "physical availability", "distribution coverage", "channel presence",
        "shelf presence", "range availability", "point of sale",
        "distribution", "shelf", "stock", "retail", "in-store",
    ),
    Objective.BRAND_PENETRATION: (
        "brand penetration", "light buyer", "non-buyer", "new buyers",
        "category buyers", "market penetration", "buyer base",
        "penetration", "reach", "acquisition", "market share",
    ),
    Objective.COMPETITIVE_DIFFERENTIATION: (
        "competitive differentiation", "counter-strategy", "competitive position",
        "share of voice", "competitor", "differentiation", "positioning", "swot", "rival",
    ),
    Objective.PRODUCT_INNOVATION: (
        "product innovation", "new product", "jobs to be done",
        "product launch", "innovation", "concept test", "npd",
    ),
    Objective.ROI: (
        "return on investment", "excess share of voice", "budget allocation",
        "marketing efficiency", "media mix", "roi", "roas", "esov",
        "cpa", "cac", "payback", "margin",
    ),
    Objective.DIGITAL_MARKETING: (
        "digital marketing", "paid social", "content calendar", "creative asset",
        "ad creative", "campaign", "creative", "social", "content",
        "instagram", "tiktok", "linkedin", "youtube",
    ),
}


def _term_weight(term: str) -> int:
    """A multi-word phrase is more diagnostic than a single generic word."""
    return len(term.split())


OBJECTIVE_MATCH_MIN_HITS: int = 2
# A match is only decisive if it clearly beats the runner-up. A near-tie means
# the brief is ambiguous, which the spec routes to escalation rather than a guess.
OBJECTIVE_MATCH_MIN_MARGIN: int = 1


@dataclass
class Classification:
    """Result of deterministic objective classification.

    `matched` is the switch that decides whether the SKB governs this request
    at all. When False the caller must NOT apply objective-specific marketing
    laws — the brief sits outside the governed domain and generation proceeds
    ungoverned but tagged and logged for learning.
    """
    matched: bool
    objective: Optional[Objective]
    secondary: list[Objective]
    confidence: float          # 0..1, derived from signal strength and margin
    hits: int
    margin: int
    reason: str = ""


def classify_objective(brief: str) -> Classification:
    """Deterministic keyword routing — Deterministic Intelligence (spec §11.1).

    Returns a Classification rather than always naming an objective. An earlier
    version defaulted to DIGITAL_MARKETING whenever nothing matched, which
    silently pulled every out-of-domain brief into a governed path and made
    "objectives match" untestable. Now a non-match is an explicit, first-class
    outcome.
    """
    text = (brief or "").lower()
    scored: list[tuple[int, Objective]] = []
    for obj, words in _KEYWORDS.items():
        # Weighted by specificity; a phrase already counted is not double-counted
        # through its own substrings (longest terms are scored first).
        matched_terms: list[str] = []
        for w in sorted(words, key=_term_weight, reverse=True):
            if w in text and not any(w in m for m in matched_terms):
                matched_terms.append(w)
        weight = sum(_term_weight(w) for w in matched_terms)
        if weight:
            scored.append((weight, obj))

    if not scored:
        return Classification(False, None, [], 0.0, 0, 0,
                              "no objective keyword signal in the brief")

    scored.sort(key=lambda t: (-t[0], t[1].value))
    top_hits, top_obj = scored[0]
    runner_up = scored[1][0] if len(scored) > 1 else 0
    margin = top_hits - runner_up
    secondary = [o for _, o in scored[1:]]

    if top_hits < OBJECTIVE_MATCH_MIN_HITS:
        return Classification(False, top_obj, secondary, 0.0, top_hits, margin,
                              f"weak signal ({top_hits} hit(s), minimum "
                              f"{OBJECTIVE_MATCH_MIN_HITS}) — outside governed domain")

    if margin < OBJECTIVE_MATCH_MIN_MARGIN:
        return Classification(False, top_obj, secondary, 0.0, top_hits, margin,
                              "ambiguous — two objectives tie; escalate rather than guess")

    # Confidence rises with signal strength and separation, capped at 1.0.
    confidence = min(1.0, round(0.5 + 0.1 * top_hits + 0.1 * margin, 3))
    return Classification(True, top_obj, secondary, confidence, top_hits, margin,
                          f"matched on {top_hits} signal(s), margin {margin}")
