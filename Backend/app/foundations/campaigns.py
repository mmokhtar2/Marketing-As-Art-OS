"""Campaigns / Content Generator rules (PLAN.md W4, checks CA1-CA8).

One generation per platform. The model writes copy; everything a rule can
decide is decided here in code: platform-native CTA rules, character limits,
brand presence, placeholder hashtags, approved product claims, gender
framing, structured links to a content pillar and a persona, posting windows
per market timezone, and the priority label.
"""
from __future__ import annotations

import os
import re
from typing import Any, Optional

from .brand import BrandProfile

PLATFORMS = ("Instagram", "Facebook", "LinkedIn", "X", "TikTok", "YouTube")
X_LIMIT = 280
LINK_IN_BIO_PLATFORMS = {"Instagram", "TikTok"}
PRIORITIES = ("high", "medium", "low")
EMOJI = re.compile("[\U0001F300-\U0001FAFF☀-➿]")
ARABIC = re.compile(r"[؀-ۿ]{3,}")
PLACEHOLDER_HASHTAGS = [r"#MyBrand\w*", r"#YourBrand\w*", r"#BrandName\w*", r"#Brand\b"]
# Measured/absolute product claims a brand owner must approve before they are used (PLAN.md 9.4).
RESTRICTED_CLAIMS = ["sweat-proof", "sweatproof", "no chafing", "chafe-free", "premium fabrics", "squat-proof",
                     "guaranteed", "clinically proven", "#1", "number one", "best in the world"]
ARABIC_MARKETS = {"UAE", "Saudi Arabia", "GCC", "MENA"}
# One dialect policy per market (configurable: ARABIC_DIALECT_<MARKET>, e.g. ARABIC_DIALECT_UAE).
DEFAULT_DIALECTS = {"UAE": "Gulf Arabic (Khaleeji)", "Saudi Arabia": "Gulf Arabic (Khaleeji)",
                    "GCC": "Gulf Arabic (Khaleeji)", "MENA": "Modern Standard Arabic"}
MARKET_TZ = {"UK": "Europe/London", "US": "America/New_York", "UAE": "Asia/Dubai", "Canada": "America/Toronto",
             "Saudi Arabia": "Asia/Riyadh", "Australia": "Australia/Sydney", "Germany": "Europe/Berlin",
             "France": "Europe/Paris", "India": "Asia/Kolkata", "Europe": "Europe/Brussels", "Global": "UTC"}
# Default local posting windows per platform. Scheduling defaults, not measured results.
PLATFORM_WINDOW = {"Instagram": "18:00-21:00", "TikTok": "19:00-22:00", "Facebook": "12:00-14:00",
                   "LinkedIn": "08:00-10:00", "X": "12:00-13:00", "YouTube": "17:00-20:00"}
FORMATS = {"Instagram": ("feed post", "carousel", "reel", "story"), "TikTok": ("video",), "Facebook": ("image post",),
           "LinkedIn": ("text post", "image post"), "X": ("post",), "YouTube": ("video",)}
DEFAULT_PILLARS = [
    {"id": "P1", "name": "Product in use", "source": "default set (no Strategy plan saved yet)"},
    {"id": "P2", "name": "Community and customers", "source": "default set (no Strategy plan saved yet)"},
    {"id": "P3", "name": "Education and how-to", "source": "default set (no Strategy plan saved yet)"},
    {"id": "P4", "name": "Brand story", "source": "default set (no Strategy plan saved yet)"},
]


def dialect_for(market: str) -> Optional[str]:
    if market not in ARABIC_MARKETS:
        return None
    return os.getenv("ARABIC_DIALECT_" + re.sub(r"[^A-Z]", "_", market.upper())) or DEFAULT_DIALECTS.get(market)


def pillars(ai_context: Optional[dict]) -> list[dict]:
    saved = (ai_context or {}).get("content_pillars_index")
    return [p for p in saved if isinstance(p, dict) and p.get("id")] if isinstance(saved, list) and saved else list(DEFAULT_PILLARS)


def personas(ai_context: Optional[dict], profile: BrandProfile) -> list[dict]:
    saved = (ai_context or {}).get("personas_index")
    if isinstance(saved, list) and saved:
        return [p for p in saved if isinstance(p, dict) and p.get("id")]
    return [{"id": "A0", "name": "Target audience from the Brand Profile",
             "source": "default (no Audience personas saved yet)", "detail": profile.target_market}]


def approved_claims(profile: BrandProfile) -> list[str]:
    return list(dict.fromkeys([*profile.approved_claims, "seamless", "high-performance"]))


def build_prompt(profile: BrandProfile, platform: str, quantity: int, goal: str, voice: str, product: str,
                 pillar_list: list[dict], persona_list: list[dict], interview_block: str = "",
                 correction: str = "") -> str:
    markets = profile.markets or ["(not stated)"]
    arabic = [(m, dialect_for(m)) for m in profile.markets if dialect_for(m)]
    cta_rule = ('The CTA may say "link in bio".' if platform in LINK_IN_BIO_PLATFORMS else
                'Never write "link in bio". Use a link CTA ("Shop the range at the link") or a comment CTA.')
    extra = {
        "LinkedIn": "Professional tone. At most 2 emojis in the whole post. No engagement bait such as 'Drop a ...'.",
        "X": f"The post text must be at most {X_LIMIT - 40} characters.",
        "YouTube": 'Each item is a video: include "title", "hook", "script_outline" (3-6 beats), "length" '
                   '(e.g. "6-8 min") and "thumbnail_idea".',
    }.get(platform, "")
    arabic_rule = ("Do not write any Arabic." if not arabic else
                   "For posts whose market is " + " or ".join(f"{m} (use {d} only)" for m, d in arabic) +
                   ', add "text_ar": a natural Arabic version in that ONE dialect. Translate meaning, not words; '
                   "keep product-line names in English. Other markets get no Arabic. "
                   'The "text" field is ALWAYS English (it is the reference the Arabic is checked against): '
                   'never write Arabic in "text", the hashtags or the CTA.')
    gender = ("The range is for men AND women: never frame it as menswear only."
              if re.search(r"\bwomen\b", product + " " + profile.product, re.I) else "")
    yt_shape = (',"title":"video title","hook":"first 5 seconds","script_outline":["beat 1","beat 2","beat 3"],'
                '"length":"e.g. 6-8 min","thumbnail_idea":"one line"') if platform == "YouTube" else ""
    return f"""You write social posts for ONE brand. Return ONLY valid JSON.
BRAND: {profile.name} | SLOGAN: "{profile.slogan}" | VOICE: {voice or profile.tone}
PRODUCT: {product or profile.product}
GOAL: {goal} | PLATFORM: {platform} | MARKETS (rotate posts across these, name no other place): {", ".join(markets)}
APPROVED BRAND HASHTAGS: {", ".join(profile.approved_hashtags) or "(none)"}
CONTENT PILLARS (use the id): {"; ".join(f'{p["id"]} = {p["name"]}' for p in pillar_list)}
PERSONAS (use the id): {"; ".join(f'{p["id"]} = {p["name"]}' for p in persona_list)}
{f"USER-STATED PROFILE:{chr(10)}{interview_block}" if interview_block else ""}
RULES
- Every post must contain the brand name "{profile.name}", the slogan, or an approved brand hashtag.
- No statistics, counts or percentages of any kind (no "10,000+", no "12K", no "% of").
- Product claims: only {", ".join(approved_claims(profile))}. Nothing measured or absolute (no "sweat-proof", "no chafing", "premium fabrics").
- No placeholder hashtags. {cta_rule} {extra} {gender}
- {arabic_rule}
{correction}
Write {quantity} DIFFERENT posts. Shape:
{{"posts":[{{"text":"the post copy","hashtags":["#..."],"cta":"...","format":"one of: {", ".join(FORMATS[platform])}",
"objective":"awareness|engagement|conversion","kpi":"one measurable KPI name, no number","pillar_id":"P..","persona_id":"A..",
"market":"one of the markets above","priority":"high|medium|low"{yt_shape}}}]}}"""


def _text_of(post: dict) -> str:
    parts = []

    def walk(v: Any) -> None:
        if isinstance(v, str):
            parts.append(v)
        elif isinstance(v, dict):
            for x in v.values():
                walk(x)
        elif isinstance(v, list):
            for x in v:
                walk(x)

    walk(post)
    return " ".join(parts)


def normalise(raw: Any, profile: BrandProfile, platform: str, pillar_list: list[dict],
              persona_list: list[dict], request_id: str) -> list[dict]:
    """Model output -> structured posts. Fields a rule can decide are set here."""
    if isinstance(raw, dict):
        items = raw.get("posts") or raw.get("content_pieces") or raw.get("items") or []
    else:
        items = raw if isinstance(raw, list) else []
    pillar_ids = [p["id"] for p in pillar_list]
    persona_ids = [p["id"] for p in persona_list]
    markets = profile.markets or []
    posts = []
    for i, it in enumerate(x for x in items if isinstance(x, dict)):
        text = str(it.get("text") or it.get("caption") or it.get("content") or "").strip()
        market = it.get("market") if it.get("market") in markets else (markets[i % len(markets)] if markets else None)
        fmt = str(it.get("format") or "").lower()
        fmt = fmt if fmt in FORMATS[platform] else FORMATS[platform][0]
        priority = str(it.get("priority") or "").lower()
        post = {
            "id": f"{request_id}-{i + 1}", "platform": platform, "text": text,
            "hashtags": [h if str(h).startswith("#") else f"#{h}" for h in (it.get("hashtags") or []) if str(h).strip()][:8],
            "cta": str(it.get("cta") or "").strip(),
            "format": fmt,
            "objective": str(it.get("objective") or "awareness").lower(),
            "kpi": re.sub(r"\d[\d.,%+KkMm]*", "", str(it.get("kpi") or "engagement rate")).strip() or "engagement rate",
            "pillar_id": it.get("pillar_id") if it.get("pillar_id") in pillar_ids else pillar_ids[i % len(pillar_ids)],
            "persona_id": it.get("persona_id") if it.get("persona_id") in persona_ids else persona_ids[i % len(persona_ids)],
            "language": "en", "market": market,
            "posting_window": {"local_time": PLATFORM_WINDOW[platform], "timezone": MARKET_TZ.get(market or "", "UTC"),
                               "basis": "default window for the platform; adjust from your own analytics"},
            "priority": priority if priority in PRIORITIES else PRIORITIES[min(i, 2)],
        }
        if platform == "YouTube":
            outline = it.get("script_outline")
            post.update(title=str(it.get("title") or "").strip(), hook=str(it.get("hook") or "").strip(),
                        script_outline=[str(b) for b in outline] if isinstance(outline, list) else outline,
                        length=str(it.get("length") or "").strip(),
                        thumbnail_idea=str(it.get("thumbnail_idea") or "").strip())
        text_ar = str(it.get("text_ar") or it.get("caption_ar") or "").strip()
        if text_ar and dialect_for(market or ""):
            post["text_ar"] = text_ar
            post["dialect"] = dialect_for(market or "")
            post["arabic_status"] = "pending back-translation"
        # fields the existing UI reads
        post["caption"], post["best_posting_time"] = text, f'{PLATFORM_WINDOW[platform]} {post["posting_window"]["timezone"]}'
        post["type"] = fmt
        posts.append(post)
    return posts


def validate(posts: list[dict], profile: BrandProfile, platform: str, quantity: int) -> list[dict]:
    """Pass/fail checks for one platform's posts (each is a Quality Gate check)."""
    def check(cid: str, name: str, evidence: list) -> dict:
        return {"id": cid, "name": name, "status": "fail" if evidence else "pass", "critical": True,
                "evidence": [str(e)[:200] for e in evidence[:5]]}

    out = [check("CA1", f"{platform} posts were generated", [] if posts else ["no posts in the model output"])]
    keys = [k.lower() for k in [profile.name, profile.slogan, *profile.approved_hashtags] if k]
    texts = [_text_of(p) for p in posts]
    out.append(check("CA2", "every post carries the brand name, slogan or an approved hashtag; no placeholder hashtags",
                     [t[:120] for t in texts if keys and not any(k in t.lower() for k in keys)]
                     + [m.group(0) for t in texts for pat in PLACEHOLDER_HASHTAGS for m in re.finditer(pat, t, re.I)]))
    ca3 = []
    for p, t in zip(posts, texts):
        if platform not in LINK_IN_BIO_PLATFORMS and "link in bio" in t.lower():
            ca3.append(f"'link in bio' on {platform}: {t[:80]}")
        if platform == "LinkedIn" and (len(EMOJI.findall(p["text"])) > 2 or re.search(r"drop a\s*\W", t, re.I)):
            ca3.append(f"LinkedIn emoji bait: {t[:80]}")
        if platform == "X" and len(p["text"]) > X_LIMIT:
            ca3.append(f"X post is {len(p['text'])} characters")
        if not p["text"]:
            ca3.append("empty post text")
    out.append(check("CA3", "platform-native rules", ca3))
    allowed = {c.lower() for c in approved_claims(profile)}
    out.append(check("CA4", "only approved product claims",
                     [f"'{c}' in: {t[:80]}" for t in texts for c in RESTRICTED_CLAIMS
                      if c not in allowed and c in t.lower()]))
    if platform == "YouTube":
        out.append(check("CA5", "YouTube items have title, hook, script outline, length and thumbnail idea",
                         [f"item {p['id']} missing {[k for k in ('title', 'hook', 'script_outline', 'length', 'thumbnail_idea') if not p.get(k)]}"
                          for p in posts if any(not p.get(k) for k in ("title", "hook", "script_outline", "length", "thumbnail_idea"))]))
    if re.search(r"\bwomen\b", profile.product, re.I) and re.search(r"\bmen\b", profile.product, re.I):
        blob = " ".join(texts).lower()
        mens = re.findall(r"#menswear|mens gym wear|men's gym wear|for the guys|gents only", blob)
        womens = re.findall(r"women|\bher\b|#womens", blob)
        out.append(check("CA7", "gender framing matches the range (men and women)",
                         [f"menswear-only framing: {mens[:3]}"] if mens and not womens else []))
    return out


def trim_hashtags_for_x(posts: list[dict]) -> None:
    for p in posts:
        while p["hashtags"] and len(p["text"]) + 1 + len(" ".join(p["hashtags"])) > X_LIMIT:
            p["hashtags"].pop()
