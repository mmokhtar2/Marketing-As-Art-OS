"""Pure text validators. Each returns a list of offending evidence strings;
an empty list means the check passes."""
from __future__ import annotations
import json
import re

FORBIDDEN_TERMS = ["Agent Core", "Arabic AI marketing", "MAA OS", "AI marketing OS", "blue ocean",
                   "known at generation time", "LOCAL DEMO", "BANDED IN BROWSER", "+ inferred", "- inferred"]
GULF_TERMS = ["MENA", "Gulf", "GCC", "Dubai", "Riyadh", "Saudi", "Abu Dhabi", "Doha", "Kuwait"]
GULF_MARKETS = {"uae", "united arab emirates", "saudi arabia", "ksa", "gcc", "mena", "qatar", "kuwait",
                "bahrain", "oman"}
INTERNAL_TOKENS = [r"\+ inferred", r"- inferred", r"known at generation time", r"LOCAL DEMO",
                   r"BANDED IN BROWSER", r"\(Flagged as", r"NOT COMPUTED[^\n]{0,12}\d",
                   r"\d[^\n]{0,12}NOT COMPUTED", r"6 Months: 6m", r"POST\s*·\s*POST", r"NOT CONNECTED",
                   r"Engine: not reported"]
UNSOURCED_STATS = [r"\b\d{1,3}(?:,\d{3})+\+", r"\b\d+(?:\.\d+)?[KkMm]\+", r"\b\d+(?:\.\d+)?% of\b"]
PLACEHOLDER_HASHTAGS = [r"#MyBrand\w*", r"#YourBrand\w*", r"#BrandName\w*", r"#Brand\b"]
UNAPPROVED_CLAIMS = ["sweat-proof", "sweatproof", "no chafing", "chafe-free", "premium fabrics"]
EMOJI = re.compile("[\U0001F300-\U0001FAFF☀-➿]")


def strings(obj, path="$"):
    """Yield (json_path, text) for every string in a JSON-like object."""
    if isinstance(obj, str):
        yield path, obj
    elif isinstance(obj, dict):
        for k, v in obj.items():
            yield from strings(v, f"{path}.{k}")
    elif isinstance(obj, (list, tuple)):
        for i, v in enumerate(obj):
            yield from strings(v, f"{path}[{i}]")


def _scan(obj, patterns, flags=re.I):
    hits = []
    for p, s in strings(obj):
        for pat in patterns:
            m = re.search(pat, s, flags)
            if m:
                hits.append(f"{p}: ...{s[max(0, m.start() - 40):m.end() + 40]}...")
    return hits


def forbidden_terms(obj, markets=()):
    hits = _scan(obj, [re.escape(t) for t in FORBIDDEN_TERMS])
    if not ({m.lower() for m in markets} & GULF_MARKETS):
        hits += _scan(obj, [rf"\b{re.escape(t)}\b" for t in GULF_TERMS])
    return hits


def gulf_share(obj):
    """Share of text blocks that carry Gulf/MENA framing (proportion rule, G2)."""
    blocks = [s for _, s in strings(obj) if len(s) > 40]
    if not blocks:
        return 0.0
    return sum(any(re.search(rf"\b{t}\b", s, re.I) for t in GULF_TERMS) for s in blocks) / len(blocks)


def internal_tokens(obj):
    hits = _scan(obj, INTERNAL_TOKENS)
    hits += [f"{p}: truncated ...{s[-50:]}" for p, s in strings(obj)
             if re.search(r"verdict|summary", p, re.I) and s.rstrip().endswith(("...", "…"))]
    return hits


def unsourced_numbers(obj, sourced_values=()):
    ok = {str(v) for v in sourced_values}
    return [h for h in _scan(obj, UNSOURCED_STATS) if not any(v in h for v in ok)]


def placeholder_hashtags(obj):
    return _scan(obj, PLACEHOLDER_HASHTAGS)


def unapproved_claims(obj, approved=()):
    allowed = {a.lower() for a in approved}
    return _scan(obj, [re.escape(c) for c in UNAPPROVED_CLAIMS if c not in allowed])


def missing_brand(blocks, name, slogan=None, hashtags=()):
    """Blocks that carry neither the brand name, the slogan nor an approved hashtag."""
    keys = [k.lower() for k in [name, slogan, *hashtags] if k]
    return [b[:120] for b in blocks if not any(k in b.lower() for k in keys)]


def outside_markets(found, canonical, suggested=()):
    allowed = {m.lower() for m in canonical} | {m.lower() for m in suggested}
    return [m for m in found if m.lower() not in allowed]


def emoji_count(s):
    return len(EMOJI.findall(s))


def cross_brand_terms(obj, other_terms):
    return _scan(obj, [rf"\b{re.escape(t)}\b" for t in other_terms])


def has_inputs_used(obj):
    return "inputs_used" in (obj if isinstance(obj, str) else json.dumps(obj))
