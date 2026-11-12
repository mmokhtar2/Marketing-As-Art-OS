"""Canonical market list (PLAN.md W1.2).

RULE: the brand's own stated geography wins, in this order:
  1. the onboarding interview answer `target_markets`
  2. the signup audience field `audience_geographic`
  3. the Brand DNA `target_market` text
  4. the request body of the current call (only when nothing above exists)
Every engine reads the result of `canonical_markets()`; anything else a
generator mentions is either mapped onto one of these names or moved to
`suggested_expansion` and labelled as such. Nothing here defaults to a
region: a brand with no stated geography has an EMPTY list, never "MENA".
"""
from __future__ import annotations

import re
from typing import Any, Iterable, Optional

# canonical name -> lowercase aliases (whole-word matched)
ALIASES: dict[str, tuple[str, ...]] = {
    "UK": ("uk", "u.k.", "united kingdom", "great britain", "britain", "england", "scotland", "wales",
           "london", "manchester", "birmingham", "leeds", "glasgow", "edinburgh", "bristol", "liverpool"),
    "US": ("us", "u.s.", "usa", "u.s.a.", "united states", "united states of america", "america",
           "new york", "los angeles", "chicago", "austin", "miami", "san francisco", "seattle", "boston",
           "houston", "dallas", "atlanta", "denver"),
    "UAE": ("uae", "u.a.e.", "united arab emirates", "emirates", "dubai", "abu dhabi", "sharjah"),
    "Global": ("global", "worldwide", "international", "world"),
    "Canada": ("canada", "toronto", "vancouver", "montreal", "calgary", "ottawa"),
    "Saudi Arabia": ("saudi arabia", "ksa", "saudi"),
    "GCC": ("gcc", "gulf"),
    "MENA": ("mena", "middle east and north africa", "middle east"),
    "Europe": ("europe", "eu", "european union"),
    "Australia": ("australia",),
    "Germany": ("germany",),
    "France": ("france",),
    "India": ("india",),
}
# Words that describe a setting, not a market ("urban/metropolitan").
_DESCRIPTORS = re.compile(r"^(urban|metropolitan|metro|rural|suburban|city|cities|online|digital)$", re.I)


def _split(value: Any) -> list[str]:
    if not value:
        return []
    if isinstance(value, dict):
        value = value.get("value", "")
    if isinstance(value, (list, tuple, set)):
        out: list[str] = []
        for v in value:
            out += _split(v)
        return out
    return [p.strip() for p in re.split(r"[,;/|\n]|\band\b", str(value)) if p.strip()]


def canonical_name(text: str) -> Optional[str]:
    """Map one free-text market mention to its canonical name, else None."""
    t = re.sub(r"\s+", " ", str(text or "").strip().lower())
    if not t:
        return None
    for name, aliases in ALIASES.items():
        if t == name.lower() or t in aliases:
            return name
    for name, aliases in ALIASES.items():
        for a in (name.lower(), *aliases):
            if re.search(rf"(?<![a-z]){re.escape(a)}(?![a-z])", t):
                return name
    return None


def _normalise(items: Iterable[str]) -> list[str]:
    out: list[str] = []
    for raw in items:
        if _DESCRIPTORS.match(raw.strip()):
            continue
        name = canonical_name(raw) or raw.strip()
        # "18-34 worldwide" style fragments: keep only if a market was recognised
        if name == raw.strip() and (re.search(r"\d", raw) or len(raw.split()) > 4):
            continue
        if name and name not in out:
            out.append(name)
    return out


def canonical_markets(ai_context: Optional[dict], request_markets: Any = None) -> list[str]:
    ctx = ai_context or {}
    interview = (ctx.get("interview") or {}).get("target_markets")
    for source in (interview, ctx.get("audience_geographic"), ctx.get("target_market"), request_markets):
        found = _normalise(_split(source))
        if found:
            return found
    return []


def market_source(ai_context: Optional[dict], request_markets: Any = None) -> str:
    ctx = ai_context or {}
    for label, source in (("interview.target_markets", (ctx.get("interview") or {}).get("target_markets")),
                          ("signup.audience_geographic", ctx.get("audience_geographic")),
                          ("brand_dna.target_market", ctx.get("target_market")),
                          ("request", request_markets)):
        if _normalise(_split(source)):
            return label
    return "none"


def classify(mentions: Iterable[str], canonical: list[str]) -> tuple[list[str], list[str]]:
    """Split market mentions into (inside canonical list, suggested expansion)."""
    inside, suggested = [], []
    allowed = {m.lower() for m in canonical}
    for raw in mentions:
        name = canonical_name(raw) or str(raw).strip()
        if not name:
            continue
        (inside if name.lower() in allowed else suggested).append(name)
    return list(dict.fromkeys(inside)), list(dict.fromkeys(suggested))


MARKET_KEYS = ("markets", "market", "location", "locations", "region")


def enforce(obj: Any, canonical: list[str]) -> list[str]:
    """Rewrite every market-bearing field in `obj` (in place) so its value is
    a canonical market name. Mentions outside the list are removed from the
    field and returned, so the caller can publish them under
    `suggested_expansion` (labelled) instead of presenting them as the plan's
    markets. A free-text original is kept under `<key>_detail`."""
    suggested: list[str] = []
    if not canonical:
        return suggested

    def walk(node: Any) -> None:
        if isinstance(node, dict):
            for k in list(node.keys()):
                v = node[k]
                if k in MARKET_KEYS and isinstance(v, str):
                    inside, out = classify([v], canonical)
                    suggested.extend(out)
                    if inside:
                        if v.strip() != inside[0]:
                            node[f"{k}_detail"] = v
                        node[k] = inside[0]
                    else:
                        node[f"{k}_detail"] = v
                        node[k] = None
                elif k in MARKET_KEYS and isinstance(v, list) and all(isinstance(x, str) for x in v):
                    inside, out = classify(v, canonical)
                    suggested.extend(out)
                    node[k] = inside
                else:
                    walk(v)
        elif isinstance(node, list):
            for v in node:
                walk(v)

    walk(obj)
    return list(dict.fromkeys(suggested))
