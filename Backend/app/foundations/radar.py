"""Competitor Radar (PLAN.md W3, checks CR1-CR7).

Six fixed, labelled axes. One polygon per competitor plus the brand. Every
score carries a source URL (when the competitor's page was actually fetched)
or an explicit `inferred: true` with the reasoning. The competitor set is
the Competitor Fact Sheet: the user's competitors, plus any the system adds,
labelled "added by system" with a reason.
"""
from __future__ import annotations

import re
from typing import Any, Optional

SCALE = "1 (low) to 5 (high)"
AXES = [
    {"key": "price_tier", "label": "Price tier",
     "definition": "Where typical prices sit in the category (1 budget, 5 premium)."},
    {"key": "community_strength", "label": "Community strength",
     "definition": "Size and activity of the brand's own community (members, events, creators)."},
    {"key": "product_technology", "label": "Product technology",
     "definition": "Depth of proprietary materials, construction or product innovation."},
    {"key": "brand_awareness", "label": "Brand awareness",
     "definition": "How widely the brand is known in its target markets."},
    {"key": "digital_social_presence", "label": "Digital/social presence",
     "definition": "Reach and activity across the brand's digital and social channels."},
    {"key": "retail_footprint", "label": "Retail footprint",
     "definition": "Physical stores and wholesale distribution."},
]
AXIS_KEYS = [a["key"] for a in AXES]
FRIENDLY_LOAD_ERROR = "We couldn't load the competitor assessment. Try again."
FRIENDLY_JOB_GONE = "This analysis is no longer available (it expired or was never started). Please re-run it."


def prompt_shape() -> str:
    axes = ", ".join(f'"{k}": {{"value": 1-5, "reasoning": "one line"}}' for k in AXIS_KEYS)
    return ('{"brand": {"scores": {' + axes + '}}, "competitors": [{"name": "...", "scores": {' + axes + '}, '
            '"strengths": ["..."], "weaknesses": ["..."], "threat_level": "HIGH|MEDIUM|LOW", '
            '"positioning": "...", "added_reason": "only when you add a competitor the user did not name"}], '
            '"opportunities": ["..."], "threats": ["..."], "recommended_positioning": "...", '
            '"counter_strategy": "...", "market_gap": "..."}')


def _key(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", str(name or "").lower())


def _scores(raw: Any, source_url: Optional[str]) -> list[dict]:
    """Model ratings -> one sourced-or-inferred score per axis. A missing or
    out-of-range rating is reported as not computed, never guessed."""
    raw = raw if isinstance(raw, dict) else {}
    out = []
    for axis in AXES:
        item = raw.get(axis["key"])
        value = item.get("value") if isinstance(item, dict) else item
        reasoning = (item.get("reasoning") if isinstance(item, dict) else "") or ""
        try:
            value = float(value)
            value = value if 1 <= value <= 5 else None
        except (TypeError, ValueError):
            value = None
        score = {"axis": axis["key"], "label": axis["label"], "value": value, "scale": SCALE}
        if value is None:
            score.update(inferred=True, reasoning="Not computed: the analysis gave no usable rating for this axis.")
        elif source_url:
            score.update(source_url=source_url, inferred=False,
                         reasoning=reasoning or "Rated from the text of the competitor's own page.")
        else:
            score.update(inferred=True, reasoning=reasoning or
                         "Inferred from general knowledge of the brand; no page was fetched for this rating.")
        out.append(score)
    return out


def build(model_out: dict, brand_name: str, user_competitors: list[dict], fetched_urls: Optional[dict] = None) -> dict:
    """`user_competitors`: Brand Profile competitors ({name, domain, origin}).
    `fetched_urls`: {competitor key: url} for pages that were really fetched."""
    fetched_urls = fetched_urls or {}
    model_out = model_out if isinstance(model_out, dict) else {}
    by_key = {_key(c.get("name")): c for c in (model_out.get("competitors") or []) if isinstance(c, dict)}
    competitors = []
    for uc in user_competitors:
        k = _key(uc.get("name"))
        mc = by_key.pop(k, None) or next((v for kk, v in list(by_key.items()) if k and (k in kk or kk in k)), None)
        if mc is not None:
            by_key = {kk: v for kk, v in by_key.items() if v is not mc}
        mc = mc or {}
        competitors.append({
            "name": uc.get("name"), "domain": uc.get("domain") or None, "origin": "user-supplied",
            "strengths": mc.get("strengths") or [], "weaknesses": mc.get("weaknesses") or [],
            "threat_level": mc.get("threat_level"), "positioning": mc.get("positioning"),
            "scores": _scores(mc.get("scores"), fetched_urls.get(k)),
        })
    for k, mc in by_key.items():  # anything the model added on its own
        if not mc.get("name") or _key(mc.get("name")) == _key(brand_name):
            continue
        competitors.append({
            "name": mc.get("name"), "domain": None, "origin": "added by system",
            "reason": mc.get("added_reason") or f"{mc.get('name')} was not named by you; the analysis judged it a relevant competitor.",
            "strengths": mc.get("strengths") or [], "weaknesses": mc.get("weaknesses") or [],
            "threat_level": mc.get("threat_level"), "positioning": mc.get("positioning"),
            "scores": _scores(mc.get("scores"), None),
        })
    return {
        "radar": {"scale": SCALE, "axis_definitions": AXES,
                  "brand": {"name": brand_name, "scores": _scores((model_out.get("brand") or {}).get("scores"), None)}},
        "competitors": competitors,
    }
