"""
Apify Signals — Day 3.4 (Sprint 3.4)
Real, working replacement for social_scraper.py's SocialScraper.get_trending_topics(),
which was a stub that never called Apify and returned hardcoded fake data
(confirmed dead code: not imported anywhere in main.py, and APIFY_API_TOKEN
was declared but completely unused).

Two entry points:
  - fetch_market_signals()   Google Search Scraper results for /intelligence
  - fetch_app_store_reviews() App Store RSS reviews for /market-opportunity
    (no Apify needed — Apple's customer-reviews RSS feed is free/public;
    requires a real numeric App Store id, which MAA doesn't have yet since
    it isn't published there — this function is real and functional, it
    just has nothing to return until an app_id is configured)
  - fetch_google_reviews()   Apify Google Maps reviews scraper, for
    market-opportunity's "Google reviews" connector
"""

from __future__ import annotations

import logging
from typing import Dict, List, Optional

import httpx

logger = logging.getLogger(__name__)

APIFY_BASE = "https://api.apify.com/v2"
# Public, commonly-available Apify Store actors (usage-metered on the caller's
# Apify account — not free compute, but no extra licensing needed beyond the
# token already provisioned in APIFY_API_TOKEN).
ACTOR_GOOGLE_SEARCH = "apify~google-search-scraper"
ACTOR_GOOGLE_MAPS_REVIEWS = "compass~google-maps-reviews-scraper"


async def _run_actor_sync(actor: str, run_input: dict, apify_token: str, timeout: float = 60.0) -> List[dict]:
    """Runs an Apify actor synchronously (run-sync-get-dataset-items) and
    returns the resulting dataset items. Returns [] on any failure —
    callers should treat Apify as a best-effort signal source, never a
    hard dependency."""
    if not apify_token:
        return []
    url = f"{APIFY_BASE}/acts/{actor}/run-sync-get-dataset-items"
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.post(url, params={"token": apify_token}, json=run_input)
            if resp.status_code not in (200, 201):
                logger.warning(f"[apify] {actor} failed: {resp.status_code} {resp.text[:200]}")
                return []
            return resp.json() if isinstance(resp.json(), list) else []
    except Exception as e:
        logger.warning(f"[apify] {actor} error: {e}")
        return []


async def fetch_market_signals(query: str, apify_token: str, max_results: int = 8) -> List[Dict]:
    """
    Day 3.4: 'Apify signals into /intelligence'. Runs a Google Search Scraper
    actor for `query` and returns [{title, url, snippet}] — the same shape
    fetch_competitor_intel() in main.py already produces from SERPAPI, so
    callers can merge both sources.
    """
    items = await _run_actor_sync(
        ACTOR_GOOGLE_SEARCH,
        {"queries": query, "maxPagesPerQuery": 1, "resultsPerPage": max_results, "countryCode": "ae"},
        apify_token,
    )
    signals = []
    for item in items[:1]:  # one query -> one result item with organicResults[]
        for r in item.get("organicResults", [])[:max_results]:
            if r.get("title") and r.get("description"):
                signals.append({"title": r["title"], "url": r.get("url", ""), "snippet": r["description"]})
    return signals


async def fetch_google_reviews(place_query: str, apify_token: str, max_reviews: int = 15) -> List[Dict]:
    """
    Day 3.4: market-opportunity 'Google reviews' connector via Apify's
    Google Maps reviews scraper. `place_query` is a business name/location
    search string (e.g. "Marketing As Art, Dubai").
    """
    items = await _run_actor_sync(
        ACTOR_GOOGLE_MAPS_REVIEWS,
        {"searchStringsArray": [place_query], "maxReviews": max_reviews, "language": "en"},
        apify_token,
    )
    reviews = []
    for item in items[:max_reviews]:
        text = item.get("text") or item.get("reviewText")
        if text:
            reviews.append({
                "text": text,
                "rating": item.get("stars") or item.get("rating"),
                "author": item.get("name") or item.get("reviewerName", ""),
                "published_at": item.get("publishedAtDate", ""),
            })
    return reviews


async def fetch_app_store_reviews(app_id: str, country: str = "ae", max_reviews: int = 20) -> List[Dict]:
    """
    Day 3.4: market-opportunity 'App Store RSS' connector. Apple's customer
    reviews RSS feed is free and needs no API key — just a numeric App Store
    id. Returns [] gracefully if app_id is empty (MAA isn't published on the
    App Store yet, so this has nothing to fetch until that changes, but the
    connector itself is real and will work the moment an id is configured).
    """
    if not app_id:
        return []
    url = f"https://itunes.apple.com/{country}/rss/customerreviews/id={app_id}/sortby=mostrecent/json"
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(url)
            if resp.status_code != 200:
                return []
            entries = resp.json().get("feed", {}).get("entry", [])
            reviews = []
            for e in entries[:max_reviews]:
                title = e.get("title", {}).get("label", "")
                content = e.get("content", {}).get("label", "")
                rating = e.get("im:rating", {}).get("label", "")
                if content:
                    reviews.append({"title": title, "text": content, "rating": rating})
            return reviews
    except Exception as e:
        logger.warning(f"[app_store_rss] error: {e}")
        return []
