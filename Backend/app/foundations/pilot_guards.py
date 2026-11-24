"""Copy guards shared by Brand DNA, Audience, SWOT, Insights and Competitor Map.

Born from the Sony pilot (consumer electronics). Everything here is
deterministic: the model supplies wording, code decides what may be shown.

  * strip_bullets / strip_bullets_deep: no leading "- ", "* ", "•" on any list item
  * competitor_item_problems: an opportunity naming a competitor must be about
    competing with it, never about using its IP, trademarks or products, and
    never anything unlawful or unethical
  * cross_brand_leaks: vocabulary from industries or brands that are not in this
    brand's own profile ("B2B SaaS" for a consumer-electronics brand)
  * label_sources: every item carries a source URL or an explicit Inferred label
    with a one-line reason
  * system_note_hits / scrub_system_notes: system wording never reaches user copy
  * overlap / differs_materially: the rerun must read differently from the first run
"""
from __future__ import annotations

import re
from typing import Any, Iterable, Optional

# ───────────────────────── bullets ─────────────────────────
_BULLET_RE = re.compile(r"^\s*(?:[-*•·▪◦‣–—]|\d+[.)])\s+")
_BULLET_ONLY_CHARS = "-*•·▪◦‣–— \t"


def strip_bullet(text: Any) -> Any:
    """Remove any run of leading bullet markers ('- ', '* ', '• ', '1. ')."""
    if not isinstance(text, str):
        return text
    out = text
    while True:
        new = _BULLET_RE.sub("", out, count=1)
        if new == out:
            break
        out = new
    return out.strip()


# Keys whose string values are free text shown to the user as list items or sentences.
_TEXT_KEYS = {"text", "reasoning", "insight", "claim", "statement", "title", "kpi", "owner_role", "timeframe",
              "recommended_positioning", "market_gap", "threat_rationale", "positioning"}


def strip_bullets_deep(obj: Any) -> Any:
    """Strip leading bullets from every string that sits in a list, and from
    the free-text fields of every dict. Mutates dicts and lists in place and
    returns the object (strings are returned new)."""
    if isinstance(obj, str):
        return strip_bullet(obj)
    if isinstance(obj, list):
        for i, v in enumerate(obj):
            obj[i] = strip_bullets_deep(v)
        return obj
    if isinstance(obj, dict):
        for k, v in list(obj.items()):
            if isinstance(v, str):
                obj[k] = strip_bullet(v) if k in _TEXT_KEYS else v
            else:
                obj[k] = strip_bullets_deep(v)
        return obj
    return obj


def leading_bullets(obj: Any, path: str = "$") -> list[str]:
    """Paths of every string item or text field that still starts with a bullet marker."""
    hits: list[str] = []
    if isinstance(obj, str):
        if _BULLET_RE.match(obj):
            hits.append(f"{path}: {obj[:40]}")
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            hits += leading_bullets(v, f"{path}[{i}]")
    elif isinstance(obj, dict):
        for k, v in obj.items():
            if isinstance(v, str):
                if k in _TEXT_KEYS and _BULLET_RE.match(v):
                    hits.append(f"{path}.{k}: {v[:40]}")
            else:
                hits += leading_bullets(v, f"{path}.{k}")
    return hits


# ───────────────────── competitor IP / ethics ─────────────────────
_COMPETE_CUE = re.compile(
    r"\b(compet\w*|outperform\w*|outsell\w*|out-?position\w*|differentiat\w*|win\w*|attract\w*|surpass\w*|outdo\w*|"
    r"gain\w*\s+share|take\w*\s+share|captur\w*\s+share|challeng\w*|counter\w*|against|versus|vs\.?|rival\w*|"
    r"displac\w*|beat\w*|switch\w*\s+from|convert\w*|attract\w*\s+\w+\s+from|close\w*\s+the\s+gap)\b", re.I)
_UNLAWFUL = re.compile(
    r"\b(infring\w*|counterfeit\w*|pirat\w*|knock-?offs?|clon(?:e|ing)\b|steal\w*|poach\w*|bootleg\w*|"
    r"trademark\s+squat\w*|passing\s+off|fake\s+reviews?|astroturf\w*|defam\w*|disparag\w*|"
    r"scrap\w*\s+(?:their|its)\s+(?:private|customer)|bypass\w*\s+(?:their|its)|violat\w*|evad\w*\s+(?:tax|regulat)|"
    r"mislead\w*\s+(?:customers|consumers)|copy\w*\s+(?:their|its)|copyright\w*\s+(?:their|its)|unauthori[sz]ed)\b", re.I)
_IP_WORDS = (r"(?:ip|intellectual\s+property|trademarks?|brands?\s+assets?|logos?|characters?|franchises?|"
             r"titles?|catalog(?:ue)?|games?|products?|patents?|designs?|licen[cs]es?|content|assets?)")
_IP_USE_VERBS = (r"(?:use|using|leverag\w*|build(?:ing)?\s+on|adopt\w*|licen[cs]\w*|borrow\w*|repurpos\w*|target\w*|"
                 r"exploit\w*|tap\w*\s+into|piggyback\w*|ride\w*|co-?opt\w*|adapt\w*|remix\w*|reuse\w*|port\w*|"
                 r"re-?brand\w*|resell\w*|bundle\w*|integrat\w*)")


def _name_pattern(names: Iterable[str]) -> Optional[re.Pattern]:
    ns = [re.escape(n.strip()) for n in names if n and n.strip()]
    return re.compile(r"\b(" + "|".join(ns) + r")\b", re.I) if ns else None


def competitor_item_problems(text: str, competitor_names: Iterable[str]) -> list[str]:
    """Reasons an OPPORTUNITY must not be shown. Empty list means acceptable."""
    problems: list[str] = []
    t = str(text or "")
    if _UNLAWFUL.search(t):
        problems.append("describes an unlawful or unethical action")
    pat = _name_pattern(competitor_names)
    if not pat:
        return problems
    m = pat.search(t)
    if not m:
        return problems
    name = re.escape(m.group(1))
    ip_near = re.search(rf"{_IP_USE_VERBS}\W+(?:\w+\W+){{0,4}}{name}(?:'s|’s)?\W+(?:\w+\W+){{0,2}}{_IP_WORDS}\b", t, re.I) \
        or re.search(rf"{name}(?:'s|’s)?\W+(?:\w+\W+){{0,2}}{_IP_WORDS}\b\W+(?:\w+\W+){{0,4}}{_IP_USE_VERBS}", t, re.I) \
        or re.search(rf"\b(?:target|targeting)\s+{name}(?:'s|’s)?\s+{_IP_WORDS}\b", t, re.I)
    if ip_near:
        problems.append(f"proposes using {m.group(1)}'s IP, trademarks or products")
    elif not _COMPETE_CUE.search(t):
        problems.append(f"names competitor {m.group(1)} without being about competing with it")
    return problems


# ───────────────────── cross-brand leakage ─────────────────────
# cluster -> (leak patterns, words in the brand's own inputs that make the cluster legitimate)
_CLUSTERS: dict[str, tuple[list[str], list[str]]] = {
    "b2b_saas": (
        [r"\bb2b\s+saas\b", r"\bsmb\s+saas\b", r"\bsaas\s+(?:pricing|platform|company|companies|startups?|vendors?|buyers?)\b",
         r"\bsmb\s+(?:pricing|segment|buyers)\b", r"\benterprise\s+software\b", r"\bsoftware[- ]as[- ]a[- ]service\b",
         r"\bmid[- ]market\s+saas\b", r"\bseat[- ]based\s+pricing\b", r"\barr\b", r"\bfreemium\s+(?:tier|conversion)\b",
         r"\bproduct[- ]led\s+growth\b"],
        ["saas", "b2b", "software", "platform", "app ", "enterprise", "subscription", "cloud", "tech startup"]),
    "apparel_fitness": (
        [r"\bperfect\s+fit\b", r"\bgym\s*wear\b", r"\bactive\s*wear\b", r"\bathleisure\b", r"\bsizing\b", r"\bbody\s+(?:types?|positivity)\b",
         r"\bgarments?\b", r"\bapparel\b", r"\bleggings?\b", r"\bworkout\s+clothes\b", r"\bdrop\s+fomo\b", r"\bweightlifting\b"],
        ["apparel", "clothing", "fashion", "wear", "garment", "fitness", "gym", "sportswear", "athletic", "streetwear",
         "shoe", "footwear", "lingerie", "textile"]),
    "food_beverage": (
        [r"\brestaurants?\b", r"\bmenu\s+items?\b", r"\bculinary\b", r"\brecipes?\b", r"\bdining\b", r"\bbeverages?\b"],
        ["food", "restaurant", "beverage", "drink", "cafe", "coffee", "culinary", "grocery", "snack"]),
    "real_estate": (
        [r"\breal\s+estate\b", r"\bproperty\s+listings?\b", r"\bmortgages?\b", r"\blandlords?\b", r"\btenants?\b"],
        ["real estate", "property", "realty", "housing", "mortgage", "rental"]),
    "healthcare": (
        [r"\bpatients?\b", r"\bclinical\s+trials?\b", r"\bhipaa\b", r"\bphysicians?\b"],
        ["health", "medical", "clinic", "pharma", "patient", "hospital", "care"]),
    "finance": (
        [r"\bfintech\b", r"\bwealth\s+management\b", r"\bloan\s+origination\b", r"\binterest\s+rates?\b"],
        ["finance", "fintech", "bank", "insurance", "invest", "loan", "payment"]),
    "legal_services": (
        [r"\blaw\s+firms?\b", r"\blegal\s+services\b", r"\bcontract\s+review\b"],
        ["legal", "law", "attorney", "counsel"]),
}
# Named brands / products that must never appear unless the brand's own inputs mention them.
_FOREIGN_NAMES = ["gymshark", "marketing as art", "maa os", "lululemon", "alphalete", "shopify", "hubspot", "salesforce"]
# Ordinary English words too: only a capitalised use counts as the brand (case-sensitive match).
_FOREIGN_CAPITALISED = ["Notion", "Slack", "Nike"]


def brand_vocabulary(*parts: Any) -> str:
    """One lower-cased blob of everything the brand itself said: name, industry,
    product, markets, tone, competitors, audience inputs. Used to decide which
    industry vocabulary is legitimate for THIS brand."""
    bits: list[str] = []

    def add(v: Any) -> None:
        if isinstance(v, str):
            bits.append(v)
        elif isinstance(v, dict):
            for k, x in v.items():
                if str(k).startswith("last_valid_"):
                    continue   # earlier outputs are not what the brand said about itself
                add(x)
        elif isinstance(v, (list, tuple, set)):
            for x in v:
                add(x)
    for p in parts:
        add(p)
    return " ".join(bits).lower()


def cross_brand_leaks(output: Any, vocabulary: str, skip_keys: Iterable[str] = ()) -> list[str]:
    """Evidence strings for every phrase in `output` that belongs to another
    industry or brand and is not supported by `vocabulary` (the brand's own
    inputs). A leak means: regenerate, never display."""
    from .quality_gate import strings
    vocab = vocabulary.lower()
    hits: list[str] = []
    for path, s in strings(output, skip=set(skip_keys)):
        low = s.lower()
        for cluster, (pats, allow) in _CLUSTERS.items():
            if any(a in vocab for a in allow):
                continue
            for p in pats:
                m = re.search(p, low)
                if m:
                    hits.append(f"{path}: '{m.group(0)}' ({cluster})")
                    break
        for n in _FOREIGN_NAMES:
            if n not in vocab and re.search(rf"\b{re.escape(n)}\b", low):
                hits.append(f"{path}: other brand '{n}'")
        for n in _FOREIGN_CAPITALISED:
            if n.lower() not in vocab and re.search(rf"\b{n}\b", s):
                hits.append(f"{path}: other brand '{n}'")
    return hits


def item_leaks(text: str, vocabulary: str) -> list[str]:
    return cross_brand_leaks({"t": text}, vocabulary)


# ───────────────────── source labels ─────────────────────
def label_source(item: Any, default_reason: str = "") -> Optional[dict]:
    """Every item shows a source URL, or 'Inferred' with a one-line reason.
    Returns a new dict (or None for an empty item)."""
    if isinstance(item, str):
        item = {"text": item}
    if not isinstance(item, dict) or not str(item.get("text") or "").strip():
        return None
    out = dict(item)
    out["text"] = strip_bullet(out["text"])
    src = str(out.get("source") or "").strip()
    url = str(out.get("source_url") or "").strip()
    m = re.search(r"https?://[^\s)\]]+", src) if not url else None
    if m:
        url = m.group(0).rstrip(".,;")
    if url:
        out["source_url"] = url
        out.pop("inferred", None)
        out["source_label"] = url
        return out
    reason = " ".join(str(out.get("reasoning") or "").split())
    if not reason:
        reason = default_reason or "Judged from the brand's own inputs; no outside source was read for this point."
    out["inferred"] = True
    out["source"] = "inferred"
    out["reasoning"] = reason.split("\n")[0][:240]
    out["source_label"] = f"Inferred: {out['reasoning']}"
    return out


def unlabelled(items: Iterable[Any]) -> list[str]:
    bad = []
    for i in items or []:
        if isinstance(i, dict) and not (i.get("source_url") or (i.get("inferred") and str(i.get("reasoning") or "").strip())):
            bad.append(str(i.get("text"))[:60])
    return bad


# ───────────────────── system notes ─────────────────────
_SYSTEM_NOTE = re.compile(
    r"(live\s+profile\s+was\s+(?:fetched|not\s+fetched)|profile\s+was\s+fetched|could\s+not\s+be\s+fetched|"
    r"known\s+at\s+generation\s+time|this\s+prompt|the\s+model\b|as\s+an\s+ai\b|validation\s+notes?|"
    r"still\s+failed\s+validation|failed\s+validation|after\s+regeneration|quality\s+gate|not\s+computed\s*[-:·]|"
    r"signal\s+count\s+not\s+computed|\(flagged\s+as|fact\s*sheet\s+entry\s+exists|correlation[_ ]id|"
    r"clamped\s+\d+\s*->|inferred\s+from\s+category\s+norms,\s+no\s+live\s+fetch|no\s+live\s+fetch)", re.I)


def system_note_hits(obj: Any, skip_keys: Iterable[str] = ()) -> list[str]:
    from .quality_gate import strings
    hits = []
    for path, s in strings(obj, skip=set(skip_keys)):
        m = _SYSTEM_NOTE.search(s)
        if m:
            hits.append(f"{path}: ...{s[max(0, m.start() - 30):m.end() + 30]}...")
    return hits


def scrub_system_notes(obj: Any, skip_keys: Iterable[str] = ()) -> int:
    """Blank any user-copy string that is a system note. Returns how many were removed."""
    removed = 0
    skip = set(skip_keys)

    def walk(node: Any) -> Any:
        nonlocal removed
        if isinstance(node, dict):
            for k in list(node.keys()):
                if k in skip:
                    continue
                v = node[k]
                if isinstance(v, str) and _SYSTEM_NOTE.search(v):
                    node[k] = ""
                    removed += 1
                else:
                    node[k] = walk(v)
            return node
        if isinstance(node, list):
            kept = []
            for v in node:
                if isinstance(v, str) and _SYSTEM_NOTE.search(v):
                    removed += 1
                    continue
                kept.append(walk(v))
            node[:] = kept
            return node
        return node

    walk(obj)
    return removed


# ───────────────────── rerun difference ─────────────────────
def _norm(t: Any) -> str:
    if isinstance(t, dict):
        t = t.get("text")
    return re.sub(r"\W+", " ", str(t or "").lower()).strip()


def _tokens(t: str) -> set:
    return {w for w in t.split() if len(w) > 3}


def _same(a: str, b: str) -> bool:
    if not a or not b:
        return False
    if a == b:
        return True
    ta, tb = _tokens(a), _tokens(b)
    if not ta or not tb:
        return False
    return len(ta & tb) / len(ta | tb) >= 0.6


def overlap(prev: dict, new: dict, quadrants: Iterable[str] = ("strengths", "weaknesses", "opportunities", "threats")) -> float:
    """Share (0..1) of the new run's items that restate an item from the previous run."""
    old = [_norm(i) for q in quadrants for i in (prev.get(q) or [])]
    cur = [_norm(i) for q in quadrants for i in (new.get(q) or [])]
    cur = [c for c in cur if c]
    if not cur:
        return 1.0
    return sum(1 for c in cur if any(_same(c, o) for o in old)) / len(cur)


def differs_materially(prev: dict, new: dict, max_overlap: float = 0.70) -> bool:
    return overlap(prev, new) < max_overlap


# ───────────────────── scrubbing leaks out of long copy ─────────────────────
_SENT = re.compile(r"(?<=[.!?])\s+")
_PROTECTED = {"competitor_facts", "inputs_used", "competitor_fact_sheet", "research_provenance", "provider_chain",
              "competitor_statements", "quality_gate"}


def drop_leaks(obj: Any, vocabulary: Optional[str], protected: Iterable[str] = ()) -> list[str]:
    """Remove, in place, every sentence or list item whose wording belongs to another industry or brand (see
    cross_brand_leaks). Returns internal flags for what was removed. Strings that end up empty become ''."""
    if vocabulary is None:
        return []
    skip = _PROTECTED | set(protected)
    flags: list[str] = []

    def leaks(t: str) -> bool:
        return bool(cross_brand_leaks({"t": t}, vocabulary))

    def walk(node: Any, key: str = "") -> Any:
        if isinstance(node, dict):
            for k in list(node.keys()):
                if k in skip:
                    continue
                node[k] = walk(node[k], k)
            return node
        if isinstance(node, list):
            out = []
            for v in node:
                if isinstance(v, str):
                    if leaks(v):
                        flags.append(f"dropped list item: {v[:60]}")
                        continue
                    out.append(v)
                elif isinstance(v, dict) and leaks(" ".join(str(x) for x in v.values() if isinstance(x, str))):
                    flags.append(f"dropped list entry: {str(v)[:60]}")
                else:
                    out.append(walk(v, key))
            node[:] = out
            return node
        if isinstance(node, str) and leaks(node):
            kept = [s for s in _SENT.split(node) if not leaks(s)]
            flags.append(f"dropped {len(_SENT.split(node)) - len(kept)} sentence(s) in {key or 'text'}")
            return " ".join(kept).strip()
        return node

    walk(obj)
    return flags
