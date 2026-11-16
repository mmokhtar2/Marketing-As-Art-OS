"""Brand fixtures (PLAN.md 9.1) and one cached generation per (brand, engine, run),
through the same endpoints the UI calls. Raw outputs are saved to the run folder."""
from __future__ import annotations
import json
import os
import re
import time

from .api import Blocked

_last_llm_call = [0.0]
_PROVIDER_OUTAGE = re.compile(r"no (AI )?provider returned a usable result", re.I)


def pace() -> None:
    """MAA_EVAL_PACE_SECS: at least this many seconds between two live generations. A run of 3 x 2 brands x 6
    platforms asks the text providers for dozens of generations in minutes and trips their per-minute rate limits
    (HTTP 429), which says nothing about the product; spacing the harness's own calls avoids that."""
    secs = float(os.environ.get("MAA_EVAL_PACE_SECS", "0") or 0)
    if secs > 0:
        wait = secs - (time.time() - _last_llm_call[0])
        if wait > 0:
            time.sleep(wait)
    _last_llm_call[0] = time.time()

GYMSHARK = {
    # PLAN.md 9.1: the ten audience signup inputs (field names of AudienceRequest)
    "audience_inputs": {
        "customer_type": ["early adopters", "performance-focused professionals",
                          "community-driven/influence seekers", "health and wellness motivated",
                          "experience-hungry"],
        "business_type": ["consumer goods/retail brand", "subscription-based service model"],
        "offer": ["sustainability-focused product", "customer experience enhancement service"],
        "geographic": ["UK", "US", "UAE", "global", "urban/metropolitan"],
        "customer_drivers": ["status and appearance", "superior quality and perfect fit",
                             "body positivity and confidence", "authenticity and transparency",
                             "busy lifestyle/hassle-free"],
        "pain_points": ["low trust due to privacy/security concerns"],
        "goals": ["increase conversion and revenue"],
        "channels": ["social media and visual platforms"],
        "buying_behavior": ["early adopters"],
        "technographics": ["mobile-first", "app-first"],
    },
    "name": "Gymshark", "slogan": "Be a visionary.", "industry": "E-Commerce & Retail",
    "tone": "Energetic & Youthful", "colours": ["#000000", "#FFFFFF", "#4A5568", "#E2E8F0"],
    "product": ("High-performance seamless workout apparel, activewear, gym clothes, athletic "
                "accessories for men and women"),
    "target": "18-34 worldwide", "age_range": (18, 34), "markets": ["UK", "US", "UAE", "Global"],
    "competitors": [{"name": "Lululemon", "url": "https://lululemon.com", "domain": "lululemon.com"},
                    {"name": "Alphalete Athletics", "url": "https://alphaleteathletics.com",
                     "domain": "alphaleteathletics.com"}],
    "terms": ["Gymshark", "Lululemon", "Alphalete", "seamless", "gym wear"],
}
SECOND = {
    "name": "Harbour & Finch Legal", "slogan": "Clarity in every clause.", "industry": "Legal Services",
    "tone": "Calm & Authoritative", "colours": ["#0B3D2E", "#F4F1EA", "#B08D57", "#1C1C1C"],
    "product": "Commercial contract review and employment law advice for small businesses",
    "target": "Business owners 35-60 in Canada", "age_range": (35, 60), "markets": ["Canada"],
    "competitors": [{"name": "Clio", "url": "https://clio.com", "domain": "clio.com"},
                    {"name": "LegalZoom", "url": "https://legalzoom.com", "domain": "legalzoom.com"}],
    "terms": ["Harbour & Finch", "LegalZoom", "Clio", "contract review", "employment law"],
}
BRANDS = {"gymshark": GYMSHARK, "second": SECOND}
PLATFORMS = ["Instagram", "Facebook", "LinkedIn", "X", "TikTok", "YouTube"]
_cache: dict = {}


def profile(client):
    return BRANDS[client.label]


def other(client):
    return BRANDS["second" if client.label == "gymshark" else "gymshark"]


def _payload(b, engine, client, extra):
    comp = [{"name": c["name"], "url": c["url"]} for c in b["competitors"]]
    base = {"brand_name": b["name"], "industry": b["industry"], "brand_id": client.brand_id}
    p = {
        "brand_dna": ("/api/brand/analyze", {**base, "tone": b["tone"], "colors": b["colours"],
                                             "product_service": b["product"], "target_market": b["target"],
                                             "slogan": b["slogan"], "known_competitors": comp}),
        "audience": ("/api/audience/personas", {"industry": b["industry"], "product_service": b["product"],
                                                "target_description": b["target"], "brand_id": client.brand_id,
                                                **b.get("audience_inputs", {})}),
        "swot": ("/api/swot/analyze", {**base, "competitors": comp}),
        "intelligence": ("/api/intelligence/analyze", {**base, "competitor_urls": [c["url"] for c in comp]}),
        "predict": ("/api/intelligence/predict", {**base, "budget": "50000", "channels": "Instagram, TikTok"}),
        "strategy": ("/api/strategy/generate", {**base, "budget": "50000 USD", "timeframe": "90 days",
                                                "goals": "Increase conversion and revenue",
                                                "target_market": ", ".join(b["markets"])}),
        "market_opportunity": ("/api/market-opportunity/analyze",
                               {**base, "target_market": ", ".join(b["markets"]),
                                "competitor_urls": [c["url"] for c in comp]}),
        "simulate": ("/api/market-opportunity/simulate", {"brand_id": client.brand_id,
                                                          "investment_aed": 50000, "timeframe_months": 12}),
        "content": ("/api/content/generate", {"brand_voice": b["tone"], "product_service": b["product"],
                                              "campaign_goal": "Increase conversion and revenue", "quantity": 3}),
        "competitor": ("/api/competitor/analyze", {**base, "competitors": comp}),
        "image": ("/api/image/generate", {"prompt": f"{b['product']}, no text, no logos",
                                          "brand_name": b["name"], "width": 1024, "height": 1024}),
    }[engine]
    return p[0], {**p[1], **extra}


def generate(client, engine, run_no=1, run_dir=None, **extra):
    """Return (status_code, json_or_text). Cached so every check of one run reads one generation."""
    key = (client.label, engine, run_no, json.dumps(extra, sort_keys=True))
    if key not in _cache:
        path, body = _payload(profile(client), engine, client, extra)
        pace()
        r = client.post(path, json=body)
        try:
            data = r.json()
        except ValueError:
            data = r.text
        if engine == "competitor" and r.status_code == 200 and isinstance(data, dict) and data.get("job_id"):
            data = poll_job(client, data["job_id"])
        _cache[key] = (r.status_code, data)
        if run_dir is not None:
            name = f"{client.label}-{engine}-{extra.get('platform', '')}-run{run_no}.json"
            (run_dir / name).write_text(json.dumps({"status": r.status_code, "body": data}, indent=1,
                                                   ensure_ascii=False), encoding="utf-8")
    return _cache[key]


def ok(client, engine, run_no=1, run_dir=None, **extra):
    """Generation that must have succeeded; otherwise the calling check fails with the evidence."""
    status, data = generate(client, engine, run_no, run_dir, **extra)
    if status == 502 and _PROVIDER_OUTAGE.search(json.dumps(data) if not isinstance(data, str) else data):
        # The product's own honest answer when every text provider failed (rate limits, quota, timeouts). The
        # generation this check needs did not happen, so it is a re-run, never a pass and never a product failure.
        raise Blocked(f"{engine}: no text provider returned a usable result (HTTP 502, NOT COMPUTED); re-run: "
                      f"{str(data)[:160]}")
    assert status == 200, f"{engine} returned HTTP {status}: {str(data)[:300]}"
    return data


def poll_job(client, job_id, timeout=240):
    end = time.time() + timeout
    while time.time() < end:
        r = client.get(f"/api/competitor/status/{job_id}")
        data = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
        if r.status_code != 200 or data.get("status") in ("completed", "complete", "done", "failed", "error"):
            return {"_status_code": r.status_code, **(data if isinstance(data, dict) else {"raw": data})}
        time.sleep(5)
    return {"status": "timeout", "job_id": job_id}


def find_all(obj, *keys):
    """Every value stored under any of `keys`, anywhere in a JSON-like object."""
    out = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k in keys:
                out.append(v)
            out += find_all(v, *keys)
    elif isinstance(obj, list):
        for v in obj:
            out += find_all(v, *keys)
    return out


def browser_page():
    """Playwright page for UI-level checks; BLOCKED (never passed) when unavailable."""
    try:
        from playwright.sync_api import sync_playwright
    except ImportError as e:
        raise Blocked("playwright not installed: pip install playwright && playwright install chromium") from e
    return sync_playwright()
