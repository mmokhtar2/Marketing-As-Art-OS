"""Brand Profile: the single typed, tenant-scoped source of truth (PLAN.md W1.1).

Built from `brands.ai_context` (already scoped by brand_id AND user_id by
main.py's `_load_brand_profile`). Every engine reads this object and stores
an `inputs_used` list on its output. User inputs (slogan, tone, colours,
competitors, interview answers) are read as-is and never overwritten here.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field, asdict
from typing import Any, Optional

from . import markets as _markets

AUDIENCE_FIELDS = ("audience_customer_type", "audience_business_type", "audience_offer",
                   "audience_geographic", "audience_drivers", "audience_pain_points", "audience_goals",
                   "audience_channels", "audience_buying_behavior", "audience_technographics")


def parse_age_range(text: Any) -> Optional[tuple[int, int]]:
    m = re.search(r"(\d{1,2})\s*(?:-|–|—|to)\s*(\d{1,2})", str(text or ""))
    if m:
        lo, hi = int(m.group(1)), int(m.group(2))
        if 10 <= lo < hi <= 100:
            return (lo, hi)
    return None


def _domain(url: str) -> str:
    d = re.sub(r"^https?://", "", str(url or "").strip().lower())
    return re.sub(r"^www\.", "", d).split("/")[0]


@dataclass
class BrandProfile:
    brand_id: Optional[str] = None
    name: str = ""
    slogan: str = ""
    industry: str = ""
    tone: str = ""
    business_type: str = ""
    primary_platform: str = ""
    product: str = ""
    target_market: str = ""
    age_range: Optional[tuple[int, int]] = None
    colours: list[str] = field(default_factory=list)
    logo_url: Optional[str] = None
    social_links: dict = field(default_factory=dict)
    audience_inputs: dict = field(default_factory=dict)
    interview: dict = field(default_factory=dict)
    markets: list[str] = field(default_factory=list)
    market_source: str = "none"
    competitors: list[dict] = field(default_factory=list)
    approved_claims: list[str] = field(default_factory=list)
    approved_hashtags: list[str] = field(default_factory=list)
    # field name -> "brand_profile" (saved) or "request" (this call only)
    sources: dict = field(default_factory=dict)

    def to_dict(self) -> dict:
        return asdict(self)

    @property
    def linked(self) -> bool:
        return bool(self.brand_id and self.name)

    def inputs_used(self, *extra: str) -> list[str]:
        """Names of the Brand Profile fields that actually carry a value,
        plus any call-specific inputs the engine passes in `extra`."""
        used = [f"{self.sources.get(k, 'brand_profile')}.{k}"
                for k in ("name", "slogan", "industry", "tone", "business_type", "primary_platform", "product",
                          "target_market", "colours", "logo_url", "social_links", "markets", "competitors")
                if getattr(self, k)]
        used += [f"audience.{k[len('audience_'):]}" for k, v in self.audience_inputs.items() if v]
        used += [f"interview.{k}" for k, v in self.interview.items() if v not in (None, "", [], {})]
        used += [e for e in extra if e]
        return list(dict.fromkeys(used))


def from_ai_context(ai_context: Optional[dict], brand_id: Optional[str] = None,
                    request: Optional[dict] = None) -> BrandProfile:
    """`request` only fills fields the saved profile does not have yet; it
    never replaces a saved user input."""
    ctx, req = dict(ai_context or {}), dict(request or {})

    origin: dict = {}

    def pick(*keys: str, name: str = "") -> Any:
        for k in keys:
            if ctx.get(k) not in (None, "", [], {}):
                origin[name or keys[0]] = "brand_profile"
                return ctx[k]
        for k in keys:
            if req.get(k) not in (None, "", [], {}):
                origin[name or keys[0]] = "request"
                return req[k]
        return ""

    colours = pick("colors", "colours", name="colours") or []
    if isinstance(colours, str):
        colours = [c.strip() for c in colours.split(",") if c.strip()]
    interview = {k: (v.get("value") if isinstance(v, dict) else v)
                 for k, v in (ctx.get("interview") or {}).items()}
    # Competitors the USER named: saved profile, then the interview answer,
    # then this request. Names/domains are canonicalised against the shared
    # Competitor Fact Sheet so every engine spells them the same way.
    sheet = ctx.get("competitor_fact_sheet") if isinstance(ctx.get("competitor_fact_sheet"), dict) else {}
    by_domain = {_domain(e.get("source_url") or e.get("domain") or ""): e for e in sheet.values()
                 if isinstance(e, dict) and (e.get("source_url") or e.get("domain"))}
    raw_comp = (pick("competitors", "known_competitors", name="competitors")
                or interview.get("competitors") or req.get("competitor_urls") or [])
    if isinstance(raw_comp, str):
        raw_comp = [x.strip() for x in re.split("[,;" + chr(10) + "]", raw_comp) if x.strip()]
    if raw_comp and "competitors" not in origin:
        origin["competitors"] = "interview" if interview.get("competitors") else "request"
    competitors = []
    for c in raw_comp:
        if isinstance(c, str):
            c = {"name": c} if "." not in c else {"url": c}
        if not (isinstance(c, dict) and (c.get("name") or c.get("url") or c.get("domain"))):
            continue
        dom = _domain(c.get("url") or c.get("domain") or "")
        known = by_domain.get(dom) if dom else None
        name = c.get("name") or (known or {}).get("name") or dom.split(".")[0]
        if not any(x["name"].lower() == str(name).lower() for x in competitors):
            competitors.append({"name": str(name), "domain": dom or _domain((known or {}).get("source_url") or ""),
                                "origin": "user-supplied"})
    target_market = str(pick("target_market", "target_description", name="target_market") or "")
    name = str(pick("brand_name", name="name") or "")
    hashtags = list(ctx.get("approved_hashtags") or [])
    if name and not hashtags:
        hashtags = ["#" + re.sub(r"[^A-Za-z0-9]", "", name.split()[0])]
    _mk_source = _markets.market_source(ctx, req.get("target_market") or req.get("target_description"))
    origin["markets"] = "request" if _mk_source == "request" else "brand_profile"
    return BrandProfile(
        brand_id=brand_id,
        sources=origin,
        name=name,
        slogan=str(pick("slogan", name="slogan") or ""),
        industry=str(pick("industry", name="industry") or ""),
        tone=str(pick("tone", "brand_voice", name="tone") or ""),
        business_type=str(pick("business_type", name="business_type") or ""),
        primary_platform=str(pick("primary_platform", name="primary_platform") or ""),
        product=str(pick("product_service", name="product") or ""),
        target_market=target_market,
        age_range=parse_age_range(target_market) or parse_age_range(ctx.get("audience_target_description")),
        colours=[str(c) for c in colours],
        logo_url=ctx.get("logo_url") or None,
        social_links=dict(pick("social_media_links", name="social_links") or {}),
        audience_inputs={k: ctx.get(k) for k in AUDIENCE_FIELDS if ctx.get(k)},
        interview=interview,
        markets=_markets.canonical_markets(ctx, req.get("target_market") or req.get("target_description")),
        market_source=_markets.market_source(ctx, req.get("target_market") or req.get("target_description")),
        competitors=competitors,
        approved_claims=list(ctx.get("approved_claims") or []),
        approved_hashtags=hashtags,
    )
