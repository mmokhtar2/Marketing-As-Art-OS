"""One sentiment method for every engine (PLAN.md W1.4, check G8).

A sentiment value exists only when it was computed from sources that were
actually read. It then carries the source list, the sample size and a
timestamp. In every other case the stored state is "not computed" and NO
number is shown anywhere: a model's own guess at a sentiment score is
removed from the output, never displayed.
"""
from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any, Optional

METHOD = "lexicon polarity over the text of sources actually read: (positive - negative) / (positive + negative)"
_POS = set("love loved great excellent amazing good best perfect comfortable quality recommend recommended "
           "happy fast reliable favourite favorite impressed worth durable flattering".split())
_NEG = set("hate hated bad poor terrible awful worst slow broken refund disappointed disappointing overpriced "
           "cheap uncomfortable faulty late scam complaint returned ripped".split())
SENTIMENT_KEYS = ("sentiment", "sentiment_score")
_NUMERIC_CHILDREN = ("overall_score", "score", "value", "breakdown", "label")


def not_computed(reason: str = "No customer sources were read for this brand, so sentiment was not computed.") -> dict:
    return {"status": "not computed", "reason": reason}


def compute(mentions: Optional[list]) -> dict:
    """`mentions`: [{"source_url"|"source": str, "text": str}, ...] that were
    really fetched/read. Returns the shared sentiment object."""
    read = [m for m in (mentions or []) if isinstance(m, dict) and str(m.get("text") or "").strip()
            and (m.get("source_url") or m.get("source"))]
    if not read:
        return not_computed()
    pos = neg = 0
    for m in read:
        words = re.findall(r"[a-z']+", str(m["text"]).lower())
        pos += sum(w in _POS for w in words)
        neg += sum(w in _NEG for w in words)
    if pos + neg == 0:
        return not_computed("Sources were read but contained no opinion-bearing terms, so sentiment was not computed.")
    return {
        "status": "computed",
        "value": round((pos - neg) / (pos + neg), 2),
        "scale": "-1 (negative) to +1 (positive)",
        "method": METHOD,
        "sources": [str(m.get("source_url") or m.get("source")) for m in read],
        "sample_size": len(read),
        "timestamp": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }


def is_valid(s: Any) -> bool:
    if not isinstance(s, dict):
        return False
    if s.get("status") == "not computed":
        return not any(isinstance(s.get(k), (int, float)) for k in _NUMERIC_CHILDREN)
    return bool(s.get("sources") and s.get("sample_size") and s.get("timestamp"))


def enforce(obj: Any, shared: Optional[dict] = None) -> int:
    """Replace every sentiment field in `obj` (in place) with the one shared
    sentiment object (default: not computed). Returns how many were replaced.
    Qualitative themes a model wrote are kept as `themes_unverified`."""
    shared = shared if is_valid(shared) else not_computed()
    replaced = 0

    def walk(node: Any) -> None:
        nonlocal replaced
        if isinstance(node, dict):
            for k in list(node.keys()):
                if k in SENTIMENT_KEYS:
                    old = node[k]
                    new = dict(shared)
                    if isinstance(old, dict) and isinstance(old.get("key_themes"), list) and old["key_themes"]:
                        new["themes_unverified"] = [str(t) for t in old["key_themes"]]
                    if old != new:
                        replaced += 1
                    node[k] = new
                else:
                    walk(node[k])
        elif isinstance(node, list):
            for v in node:
                walk(v)

    walk(obj)
    return replaced
