"""
MAA-SKB V1 — core object schema.

The SKB (not the LLM) is the source of marketing intelligence; the LLM is a
constrained communicator only. Everything in this module is deterministic:
no model call happens anywhere in this package except behind `guard.py`.

Field names follow the Universal Knowledge Object Schema in the architecture
spec (§3.2 of the Brain framework docs) so a Knowledge Object round-trips
between Postgres, the reasoning layer and the audit log without translation.
"""
from __future__ import annotations

from dataclasses import dataclass, field, asdict
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Optional


# ── enumerations ────────────────────────────────────────────────────────────

class KnowledgeMaturity(str, Enum):
    EXPERIMENTAL = "experimental"
    EMERGING = "emerging"
    ESTABLISHED = "established"
    FOUNDATIONAL = "foundational"


class EvidenceStrength(str, Enum):
    WEAK = "weak"
    MODERATE = "moderate"
    STRONG = "strong"
    EXCELLENT = "excellent"


class ScientificConsensus(str, Enum):
    """Rated independently of confidence. Recommendations built on EMERGING or
    MIXED consensus must say so plainly in the output (Brain docs, MA:992)."""
    EMERGING = "emerging"
    MIXED = "mixed"
    STRONG = "strong"
    NEAR_UNIVERSAL = "near_universal"
    SCIENTIFIC_LAW = "scientific_law"


class ValidationState(str, Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    DEPRECATED = "deprecated"


class GovernanceTier(str, Enum):
    """Tiered governance (spec §17). Tier 1 auto-promotes; Tier 2 quarantines
    for strategist triage; Tier 3 requires human sign-off."""
    TIER_1_AUTO = "tier_1_auto"
    TIER_2_QUARANTINE = "tier_2_quarantine"
    TIER_3_HUMAN_REVIEW = "tier_3_human_review"


# ── evidence ────────────────────────────────────────────────────────────────

# Evidence hierarchy. The Brain docs contain two overlapping tables (a 13-tier
# list at DM:779 and a 16-tier list at DM:4195). Per the gate-builder note in
# the extraction, ONE canonical mapping must be chosen — this is it, built from
# the 13-tier table because it is the one the validation matrix references.
# A lower tier may never override a higher tier unless newer empirical evidence
# clearly disproves the earlier finding (DM:815).
EVIDENCE_TIERS: dict[int, str] = {
    1:  "Meta-analyses & systematic reviews",
    2:  "Peer-reviewed empirical research",
    3:  "Marketing Science Institute",
    4:  "Wharton / Harvard",
    5:  "Ehrenberg-Bass Institute",
    6:  "Top academic journals",
    7:  "Academic textbooks",
    8:  "University frameworks",
    9:  "Consulting methodologies",
    10: "Agency methodologies",
    11: "Industry reports",
    12: "Expert opinion",
    13: "Anecdotal evidence",
}

# Sources that may never underpin a strategic recommendation (DM:4481-4494).
# They may be cited as commentary or example only.
PROHIBITED_SOURCE_TYPES: frozenset[str] = frozenset({
    "anonymous", "unsourced_statistic", "ai_generated_reference",
    "fabricated_citation", "marketing_blog", "social_media_post",
    "promotional_content", "predatory_journal", "retracted_paper",
    "scientific_misconduct",
})

# Maximum preferred publication age in days, by field (DM:824-830).
# "timeless unless superseded" fields are absent — they never expire.
FRESHNESS_LIMITS_DAYS: dict[str, int] = {
    "ai": 3 * 365,
    "digital_marketing": 5 * 365,
    "marketing_analytics": 5 * 365,
    "attribution": 5 * 365,
    "marketing_mix_modeling": 7 * 365,
    "category_entry_point_modeling": 7 * 365,
    "distribution_mix_modeling": 7 * 365,
    "pricing": 10 * 365,
    "branding": 15 * 365,
    # consumer_psychology / behavioral_economics: timeless unless superseded
}

# Runtime data freshness (architecture-facts §6 Phase 3).
RUNTIME_FRESHNESS_DAYS: dict[str, int] = {
    "intelligence": 90,
    "market": 180,
    "pricing": 365,
}


@dataclass
class Citation:
    """Mandatory citation fields (DM:4307-4327). No incomplete citations are
    accepted; a missing DOI must be documented with a justification."""
    citation_id: str
    authors: list[str]
    year: int
    title: str
    institution: str = ""
    journal: str = ""
    publisher: str = ""
    doi: str = ""
    doi_absent_justification: str = ""
    url: str = ""
    publication_type: str = ""
    evidence_tier: int = 13
    research_method: str = ""
    sample_size: Optional[int] = None
    country: str = ""
    key_findings: str = ""
    limitations: str = ""
    source_type: str = ""

    def is_complete(self) -> tuple[bool, list[str]]:
        """A citation missing any mandatory field must be rejected, not
        silently downgraded."""
        missing: list[str] = []
        if not self.authors:
            missing.append("authors")
        for f in ("citation_id", "title", "year", "publication_type", "research_method"):
            if not getattr(self, f):
                missing.append(f)
        if not self.doi and not self.doi_absent_justification:
            missing.append("doi (or doi_absent_justification)")
        if self.evidence_tier not in EVIDENCE_TIERS:
            missing.append("evidence_tier (must be 1-13)")
        return (not missing, missing)

    def is_prohibited(self) -> bool:
        return self.source_type in PROHIBITED_SOURCE_TYPES


# ── knowledge object ────────────────────────────────────────────────────────

@dataclass
class KnowledgeObject:
    """Universal Knowledge Object. Knowledge is never represented as isolated
    text (DM:1093) — every object must be machine-callable with declared
    inputs and outputs."""
    knowledge_id: str
    knowledge_type: str                    # law | framework | brain | rule | assertion
    canonical_name: str
    parent_domain: str
    objective: str                         # which objective brain owns it
    scientific_definition: str
    business_definition: str = ""
    child_concepts: list[str] = field(default_factory=list)
    primary_authority: str = ""
    secondary_authority: str = ""
    primary_researchers: list[str] = field(default_factory=list)
    maturity: KnowledgeMaturity = KnowledgeMaturity.EXPERIMENTAL
    evidence_strength: EvidenceStrength = EvidenceStrength.WEAK
    consensus: ScientificConsensus = ScientificConsensus.EMERGING
    confidence_score: int = 0              # 0-100
    citations: list[Citation] = field(default_factory=list)
    industries: list[str] = field(default_factory=list)
    channels: list[str] = field(default_factory=list)
    version: str = "1.0.0"
    validation_state: ValidationState = ValidationState.PENDING
    governance_tier: GovernanceTier = GovernanceTier.TIER_1_AUTO
    last_updated: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

    def to_dict(self) -> dict[str, Any]:
        d = asdict(self)
        for k, v in d.items():
            if isinstance(v, Enum):
                d[k] = v.value
        return d

    @property
    def is_usable(self) -> bool:
        """Only approved objects may inform a recommendation. Deprecated
        objects are retained for traceability (deletion is prohibited,
        DM:3444) but must never be retrieved into a live decision."""
        return self.validation_state == ValidationState.APPROVED
