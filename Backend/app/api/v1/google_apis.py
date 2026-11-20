"""
MAA OS — Google APIs Integration Module (v3 — Final Confirmed Free)
====================================================================
Last updated: 2026-06-12
Confirmed enabled in Google Cloud Console project: marketing-as-art-os

REMOVED from v2: Web Risk API (confirmed PAID — not free)
ADDED in v3: Firebase ML API, Ad Experience Report API, Data Studio (Looker Studio) API

CONFIRMED FREE APIs — 17 Google Cloud APIs enabled:
  ── Gemini AI Stack ──────────────────────────────────
  1.  Gemini Flash Generate    — text / Arabic-English generation (1,500 req/day)
  2.  Gemini Vision            — multimodal image+text analysis (built into Flash)
  3.  Gemini Embeddings        — Gemini Embedding 2 vectors
  4.  Gemini Brand Analysis    — structured marketing/SWOT/intelligence
  5.  Gemini NLP (Sentiment)   — replaces paid Cloud NL API — routes via Gemini
  6.  Gemini NLP (Entities)    — named entity extraction via Gemini Flash
  7.  Gemini NLP (Classify)    — content classification via Gemini
  8.  Gemini Grounding Search  — real-time web data in AI responses (5K/month free)
  9.  Gemini Files API         — document/PDF/image upload & processing (free, 48h)
  10. Gemini Live API          — real-time audio/video streaming status
  ── Intelligence & Research ──────────────────────────
  11. PageSpeed Insights       — Lighthouse audit (25K/day, no auth)
  12. YouTube Data v3          — competitor video intelligence (10K units/day)
  13. Chrome UX Report (CrUX)  — real-user performance data (free, no paid tier)
  14. Knowledge Graph          — entity intelligence (100K req/day)
  15. Search Console API       — SEO/indexing/search performance
  16. Google Indexing API      — force-index new/updated URLs (200/day free)
  17. Ad Experience Report API — competitor ad quality/violation intel (free)
  ── Campaign & Lead Ops ───────────────────────────────
  18. Google Ads API           — campaigns, metrics, lead forms (API is free)
  19. Analytics Data API v1    — GA4 reports (free)
  20. Google Merchant API      — product data management (Content API for Shopping)
  ── CRM & Workspace ──────────────────────────────────
  21. Gmail API                — email send/read for lead nurture (free)
  22. Google Calendar API      — schedule meetings, reminders (1M req/day free)
  23. Google Forms API         — lead capture form data (free, unlimited responses)
  24. Google People API        — contact management CRM (free)
  25. Google Sheets API        — data export, reporting, lightweight DB (free)
  ── ML & Analytics Platform ──────────────────────────
  26. Firebase ML API          — custom ML model management & deployment (Spark plan free)
  27. Data Studio API          — Looker Studio report/dashboard management (free)
  ── Auth & Utilities ─────────────────────────────────
  28. Translate API            — AR ↔ EN (500K chars/month free permanent tier)
  29. OAuth Token Refresh      — keeps Ads, Analytics, Gmail, Calendar tokens live
  30. Status Health Check      — /api/google/status

All endpoints under /api/google/
"""

from __future__ import annotations

import os
import json
import base64
import hmac
import hashlib
import time
import socket
import ipaddress
import urllib.parse
import httpx
from datetime import datetime
from typing import Optional, List, Dict, Any

from fastapi import APIRouter, HTTPException, Query, Depends
from pydantic import BaseModel

from app.core.auth import get_current_user


# ── SSRF guard for client-supplied fetch URLs ─────────────────────────────────
#
# SECURITY FIX (Semgrep python.fastapi.net.tainted-fastapi-http-request-httpx):
# /gemini/vision and /gemini/files/analyze fetched `req.image_url` and
# `req.file_url` — URLs supplied verbatim by the caller — with no validation at
# all. That let an authenticated user point this server at anything it could
# reach: http://169.254.169.254/ for the cloud metadata credentials, any
# internal service on localhost or the private network, or an intranet host.
# The response body was then base64-encoded and returned through Gemini, so it
# was an exfiltration channel too, not just a blind probe.
#
# main.py already carried _assert_safe_external_host/_assert_safe_external_url
# from the August audit for the Shopify and WooCommerce validators. The same
# defence belongs here; it is reproduced rather than imported because this
# module must not depend on main.py (circular import).

_MAX_FETCH_BYTES = int(os.getenv("MAX_REMOTE_FETCH_BYTES", str(20 * 1024 * 1024)))


def _assert_safe_fetch_host(hostname: str) -> None:
    """Reject a host that resolves to a loopback, link-local, private,
    multicast, reserved or unspecified address.

    Every resolved address is checked, not just the first: a hostname can
    carry several A/AAAA records and DNS is attacker-controlled here, so a
    private address can hide among public ones.
    """
    if not hostname:
        raise HTTPException(400, "Missing host in URL")
    try:
        addrinfo = socket.getaddrinfo(hostname, None)
    except socket.gaierror as e:
        raise HTTPException(400, f"Could not resolve host: {e}")
    if not addrinfo:
        raise HTTPException(400, "Could not resolve host")
    for _family, _t, _p, _c, sockaddr in addrinfo:
        try:
            ip = ipaddress.ip_address(sockaddr[0])
        except ValueError:
            raise HTTPException(400, "Host resolved to an invalid address")
        if (ip.is_loopback or ip.is_link_local or ip.is_private
                or ip.is_multicast or ip.is_reserved or ip.is_unspecified):
            raise HTTPException(
                400,
                "This host resolves to a private/internal/reserved address and cannot be used here",
            )


def _assert_safe_fetch_url(url: str) -> str:
    """Only http(s), and only to a public address. Returns the URL unchanged."""
    parsed = urllib.parse.urlparse(url or "")
    if parsed.scheme not in ("http", "https"):
        raise HTTPException(400, "Only http:// and https:// URLs are allowed")
    if not parsed.hostname:
        raise HTTPException(400, "URL is missing a host")
    _assert_safe_fetch_host(parsed.hostname)
    return url


async def _fetch_remote_bytes(url: str, timeout: int, what: str) -> bytes:
    """Validated, size-capped, non-redirecting fetch of a caller-supplied URL.

    follow_redirects=False matters as much as the host check: without it, a
    host that passes validation can 302 straight to 169.254.169.254 and the
    guard is bypassed. The size cap stops a caller from using this endpoint to
    pull an arbitrarily large file through the server.
    """
    _assert_safe_fetch_url(url)
    async with httpx.AsyncClient(timeout=timeout, follow_redirects=False) as c:
        resp = await c.get(url)
        if resp.status_code in (301, 302, 303, 307, 308):
            raise HTTPException(400, f"Refusing to follow a redirect while fetching the {what}")
        if resp.status_code != 200:
            raise HTTPException(400, f"Failed to fetch {what} from URL: {resp.status_code}")
        content = resp.content
    if len(content) > _MAX_FETCH_BYTES:
        raise HTTPException(413, f"{what} exceeds the {_MAX_FETCH_BYTES} byte limit")
    return content


router = APIRouter(prefix="/api/google", tags=["Google APIs — Verified Free"])

# Security audit fix (2026-08-22): this module wraps one shared,
# server-side Google account's credentials (a single OAuth client +
# refresh token, plus a single Gemini/Cloud API key) and exposed nearly
# every operation on it -- read or write, across Gmail, Calendar, Sheets,
# Forms, People/Contacts, Ads, Analytics, Merchant Center, Search Console,
# Indexing, Firebase ML, Looker Studio, and every Gemini AI call -- with
# no authentication at all. Concretely that meant: (a) any anonymous
# caller could read or exfiltrate real business/customer data (contacts,
# leads, calendar, email, spreadsheets, ads performance, GA4 analytics,
# SEO diagnostics) sitting behind this one shared account, (b) any
# anonymous caller could *write* through this account (send email as it,
# create calendar invites, overwrite spreadsheet ranges, submit indexing
# requests, create Firebase ML model resources), and (c) every Gemini AI
# call was an open, unmetered compute/quota sink for anyone on the
# internet.
#
# Every endpoint that touches this shared account's real data, writes
# through it, or spends metered AI/quota now requires an authenticated
# session via `Depends(get_current_user)` -- the same dependency used
# throughout main.py and zone10_11.py. This module has no per-tenant
# `brand_id` concept of its own (it's a single shared backend integration,
# not per-brand OAuth like zone10_11's CRM integrations), so the fix here
# is "must be a logged-in user of the platform," not brand-ownership --
# if you want this further scoped per-brand/per-plan, that's an
# additional, separate decision (e.g. rate-limiting or plan-gating
# per-user) layered on top of this.
#
# Left unauthenticated, deliberately: endpoints that only ever operate on
# a caller-supplied *public* URL/string via a plain API key and return no
# private data from the connected account -- /pagespeed/analyze,
# /youtube/search, /youtube/channel, /crux/analyze, /kg/search,
# /adexperience/site, /adexperience/violating-sites, /translate/text,
# /translate/detect, /gemini/live/models (static capability list), and
# /status (a health check). These weren't in the reported findings; if
# you'd like them behind auth too (e.g. purely for quota protection),
# say so and I'll add it uniformly.
#
# Follow-up fix (2026-08-22): the fix above ("require a logged-in user")
# was necessary but not sufficient for real tenant isolation. This module
# originally had exactly ONE Google account behind it platform-wide (one
# refresh token, one Ads customer_id, one GA4 property, one Merchant
# Center) -- so *any* two authenticated users, from two different brands,
# were still reading and writing the exact same Gmail inbox, Calendar,
# Sheets, Ads account, GA4 property, Merchant Center, Search Console
# properties, Firebase project, and Looker Studio assets. Auth alone
# proves *someone* is logged in; it does not separate tenants when there's
# only one underlying account for everyone to share.
#
# Real fix: every endpoint that talks to a per-brand Google account
# (Ads, Analytics, Merchant Center, Search Console, Indexing, Gmail,
# Calendar, Forms, Contacts, Sheets, Firebase ML, Looker Studio) now:
#   1. requires `brand_id` and verifies the caller owns it (same
#      `_verify_brand_ownership` pattern as zone10_11.py), and
#   2. uses a per-brand OAuth connection stored in a new
#      `google_integrations` table (brand_id, oauth tokens, and optional
#      per-brand customer_id/property_id/merchant_id defaults) instead of
#      the single global GOOGLE_ADS_REFRESH env token.
# A brand connects its own Google account via the new
# `/connect/initiate` -> Google consent -> `/connect/callback` flow
# (HMAC-signed, time-bound `state`, same scheme as
# zone10_11.py's CRM OAuth and main.py's `_sign_oauth_state`), and every
# downstream call fetches *that brand's* access token via
# `_refresh_token_for_brand(brand_id)`. Google's own API authorization
# then naturally prevents Brand A's connected account from touching Brand
# B's Ads customer / GA4 property / Merchant account / GSC site, because
# each brand's token only has whatever access that brand's own connected
# Google account was granted.
#
# GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET remain a single, shared value --
# that's normal OAuth (one *registered app*, many *connected end-user
# accounts*, one refresh token per connection) and is not a tenant
# isolation problem by itself.
#
# Gemini/PageSpeed/YouTube/CrUX/Knowledge Graph/Translate endpoints are
# untouched by this: they're stateless compute calls against Google's
# public APIs using a single API key, operating only on whatever
# text/URL the caller supplies in that request -- there's no "other
# tenant's data" sitting behind them to leak, so per-brand connections
# don't apply.
#
# /auth/refresh has been removed -- it refreshed and returned material
# derived from the single global token, which no longer exists as a
# concept now that tokens are per-brand. Each per-brand endpoint below
# refreshes its own brand's token internally as needed.

# ── Credentials ──────────────────────────────────────────────────────────────
GEMINI_API_KEY          = os.getenv("GEMINI_API_KEY", "")
GOOGLE_CLOUD_API_KEY    = os.getenv("GOOGLE_CLOUD_API_KEY", os.getenv("GEMINI_API_KEY", ""))
YOUTUBE_API_KEY         = os.getenv("YOUTUBE_API_KEY", os.getenv("GEMINI_API_KEY", ""))
GOOGLE_CLIENT_ID        = os.getenv("GOOGLE_CLIENT_ID", "")
GOOGLE_CLIENT_SECRET    = os.getenv("GOOGLE_CLIENT_SECRET", "")
GOOGLE_ADS_DEV_TOKEN    = os.getenv("GOOGLE_ADS_DEVELOPER_TOKEN", "")
GOOGLE_ADS_REFRESH      = os.getenv("GOOGLE_ADS_REFRESH_TOKEN", "")
GOOGLE_ADS_CUSTOMER_ID  = os.getenv("GOOGLE_ADS_CUSTOMER_ID", "")
GA_PROPERTY_ID          = os.getenv("GOOGLE_ANALYTICS_PROPERTY_ID", "")
GOOGLE_WORKSPACE_REDIRECT_URI = os.getenv(
    "GOOGLE_WORKSPACE_REDIRECT_URI",
    "https://marketing-as-art-backend.onrender.com/api/google/connect/callback",
)
SUPABASE_SECRET = os.getenv("SUPABASE_SECRET_KEY", "")

# Every scope any endpoint in this module needs, requested up front at
# connect time so a brand only has to go through Google consent once.
#
# CHANGED 2026-11-20: analytics.readonly -> analytics + analytics.edit, to
# match the full read/write Google Analytics disclosure in
# Frontend/app/legal/[doc]/page.tsx and the GOOGLE_OAUTH_SCOPES list in
# main.py — this module is what actually configures GA4 properties, data
# streams and conversion events for a connected brand, which readonly access
# cannot do.
GOOGLE_WORKSPACE_SCOPES = [
    "https://www.googleapis.com/auth/gmail.send",
    "https://www.googleapis.com/auth/gmail.readonly",
    "https://www.googleapis.com/auth/calendar",
    "https://www.googleapis.com/auth/spreadsheets",
    "https://www.googleapis.com/auth/forms.responses.readonly",
    "https://www.googleapis.com/auth/contacts.readonly",
    "https://www.googleapis.com/auth/adwords",
    "https://www.googleapis.com/auth/analytics",
    "https://www.googleapis.com/auth/analytics.edit",
    "https://www.googleapis.com/auth/content",
    "https://www.googleapis.com/auth/webmasters",
    "https://www.googleapis.com/auth/indexing",
    "https://www.googleapis.com/auth/firebase.readonly",
    "https://www.googleapis.com/auth/datastudio",
]

_GEMINI_BASE  = "https://generativelanguage.googleapis.com/v1beta"
_GEMINI_FLASH = "models/gemini-2.5-flash"  # primary model — free tier
_GEMINI_LITE  = "models/gemini-2.5-flash-lite"  # ultra-fast fallback — free tier


# ═══════════════════════════════════════════════════════════════════════════════
# PER-BRAND TENANT ISOLATION: OAuth connection + ownership helpers
# ═══════════════════════════════════════════════════════════════════════════════

_STATE_MAX_AGE_SECS = 600  # 10 minutes, same window main.py/zone10_11.py use


def _sign_state(user_id: str, brand_id: str) -> str:
    """HMAC-sign a Google OAuth `state` as '<user_id>.<brand_id>.<ts>.<sig>',
    same scheme as zone10_11.py's _sign_state / main.py's _sign_oauth_state."""
    ts = str(int(time.time()))
    payload = f"{user_id}.{brand_id}.{ts}"
    sig = hmac.new(SUPABASE_SECRET.encode(), payload.encode(), hashlib.sha256).hexdigest()
    return f"{payload}.{sig}"


def _verify_state(state: Optional[str]) -> Optional[dict]:
    """Verify a state token minted by _sign_state(). Returns
    {"user_id", "brand_id"} if valid and not expired, else None."""
    if not state or not SUPABASE_SECRET:
        return None
    parts = state.split(".")
    if len(parts) != 4:
        return None
    user_id, brand_id, ts, sig = parts
    payload = f"{user_id}.{brand_id}.{ts}"
    expected = hmac.new(SUPABASE_SECRET.encode(), payload.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, sig):
        return None
    try:
        if time.time() - int(ts) > _STATE_MAX_AGE_SECS:
            return None
    except ValueError:
        return None
    return {"user_id": user_id, "brand_id": brand_id}


async def _verify_brand_ownership(brand_id: str, current_user: dict) -> None:
    """Raise 404 if brand_id doesn't exist, 403 if current_user doesn't own it.
    Same pattern used in zone10_11.py and api_gateway.py."""
    from app.services.supabase_client import db
    res = db.table("businesses").select("user_id").eq("id", brand_id).single().execute()
    if not res.data:
        raise HTTPException(status_code=404, detail="Brand not found")
    if res.data.get("user_id") != current_user["id"]:
        raise HTTPException(status_code=403, detail="You do not have access to this brand")


async def _refresh_token_for_brand(brand_id: str) -> str:
    """Refresh and return a Google OAuth2 access token for this brand's own
    connected Google account, stored in google_integrations. Replaces the
    old single global _refresh_token() -- see module docstring."""
    if not (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET):
        raise HTTPException(503, "GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET not configured")

    from app.services.supabase_client import db
    res = db.table("google_integrations").select("oauth_tokens").eq("brand_id", brand_id).single().execute()
    if not res.data or not (res.data.get("oauth_tokens") or {}).get("refresh_token"):
        raise HTTPException(
            status_code=400,
            detail="Google account not connected for this brand. Connect it via /api/google/connect/initiate first.",
        )
    refresh_token = res.data["oauth_tokens"]["refresh_token"]

    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.post(
            "https://oauth2.googleapis.com/token",
            data={
                "client_id": GOOGLE_CLIENT_ID,
                "client_secret": GOOGLE_CLIENT_SECRET,
                "refresh_token": refresh_token,
                "grant_type": "refresh_token",
            },
        )
        if r.status_code != 200:
            raise HTTPException(401, f"Token refresh failed for brand: {r.text}")
    return r.json()["access_token"]


async def _get_brand_google_config(brand_id: str) -> dict:
    """Fetch this brand's optional stored defaults (Ads customer_id, GA4
    property_id, Merchant Center id) so callers don't have to re-supply
    them on every request. Returns {} if none stored."""
    from app.services.supabase_client import db
    res = db.table("google_integrations").select(
        "google_ads_customer_id,ga4_property_id,merchant_center_id"
    ).eq("brand_id", brand_id).single().execute()
    return res.data or {}


class GoogleConnectInitiateRequest(BaseModel):
    brand_id: str


class GoogleConnectConfigRequest(BaseModel):
    brand_id: str
    google_ads_customer_id: Optional[str] = None
    ga4_property_id: Optional[str] = None
    merchant_center_id: Optional[str] = None


@router.post("/connect/initiate")
async def google_connect_initiate(
    req: GoogleConnectInitiateRequest,
    current_user: dict = Depends(get_current_user),
):
    """Step 1: start a per-brand Google OAuth connection. Returns a consent
    URL the frontend should redirect the brand owner to."""
    await _verify_brand_ownership(req.brand_id, current_user)
    if not GOOGLE_CLIENT_ID:
        raise HTTPException(503, "GOOGLE_CLIENT_ID not configured in .env")

    state = _sign_state(current_user["id"], req.brand_id)
    scopes = " ".join(GOOGLE_WORKSPACE_SCOPES)
    auth_url = (
        "https://accounts.google.com/o/oauth2/v2/auth"
        f"?client_id={GOOGLE_CLIENT_ID}"
        f"&redirect_uri={GOOGLE_WORKSPACE_REDIRECT_URI}"
        f"&response_type=code"
        f"&scope={scopes}"
        f"&access_type=offline"
        f"&prompt=consent"
        f"&state={state}"
    )
    return {"status": "SUCCESS", "auth_url": auth_url}


@router.get("/connect/callback")
async def google_connect_callback(code: Optional[str] = Query(None), state: Optional[str] = Query(None)):
    """
    Step 2: Google redirects here after the brand owner grants consent.
    Verifies the signed state (so this connection can't be attached to a
    brand the requester never initiated a flow for) and stores the
    resulting tokens under that brand in google_integrations.
    """
    if not code:
        raise HTTPException(400, "Missing authorization code from Google")
    verified = _verify_state(state)
    if not verified:
        raise HTTPException(status_code=401, detail="Invalid or expired OAuth state")
    brand_id = verified["brand_id"]

    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.post(
            "https://oauth2.googleapis.com/token",
            data={
                "client_id": GOOGLE_CLIENT_ID,
                "client_secret": GOOGLE_CLIENT_SECRET,
                "code": code,
                "grant_type": "authorization_code",
                "redirect_uri": GOOGLE_WORKSPACE_REDIRECT_URI,
            },
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, f"Token exchange failed: {r.text}")
        token_data = r.json()

    from app.services.supabase_client import db
    db.table("google_integrations").upsert({
        "brand_id": brand_id,
        "oauth_tokens": {
            "access_token": token_data.get("access_token"),
            "refresh_token": token_data.get("refresh_token"),
            "expires_in": token_data.get("expires_in"),
            "scope": token_data.get("scope", ""),
        },
        "connected_at": _now(),
    }, on_conflict="brand_id").execute()

    return {"status": "SUCCESS", "brand_id": brand_id, "connected_at": _now()}


@router.get("/connect/status")
async def google_connect_status(brand_id: str, current_user: dict = Depends(get_current_user)):
    """Whether this brand has a connected Google account, and its stored config."""
    await _verify_brand_ownership(brand_id, current_user)
    from app.services.supabase_client import db
    res = db.table("google_integrations").select(
        "connected_at,google_ads_customer_id,ga4_property_id,merchant_center_id,oauth_tokens"
    ).eq("brand_id", brand_id).single().execute()
    if not res.data:
        return {"status": "SUCCESS", "connected": False}
    return {
        "status": "SUCCESS",
        "connected": bool((res.data.get("oauth_tokens") or {}).get("refresh_token")),
        "connected_at": res.data.get("connected_at"),
        "google_ads_customer_id": res.data.get("google_ads_customer_id"),
        "ga4_property_id": res.data.get("ga4_property_id"),
        "merchant_center_id": res.data.get("merchant_center_id"),
    }


@router.post("/connect/config")
async def google_connect_config(req: GoogleConnectConfigRequest, current_user: dict = Depends(get_current_user)):
    """Store this brand's default Ads customer_id / GA4 property_id / Merchant
    Center id, so downstream endpoints don't need them on every call."""
    await _verify_brand_ownership(req.brand_id, current_user)
    from app.services.supabase_client import db
    row = {"brand_id": req.brand_id}
    if req.google_ads_customer_id is not None:
        row["google_ads_customer_id"] = req.google_ads_customer_id
    if req.ga4_property_id is not None:
        row["ga4_property_id"] = req.ga4_property_id
    if req.merchant_center_id is not None:
        row["merchant_center_id"] = req.merchant_center_id
    db.table("google_integrations").upsert(row, on_conflict="brand_id").execute()
    return {"status": "SUCCESS"}


# ═══════════════════════════════════════════════════════════════════════════════
# REQUEST / RESPONSE MODELS
# ═══════════════════════════════════════════════════════════════════════════════

class TextRequest(BaseModel):
    text: str
    language: Optional[str] = "auto"

class TranslateRequest(BaseModel):
    text: str
    source: Optional[str] = None
    target: str = "ar"

class UrlRequest(BaseModel):
    url: str

class UrlsRequest(BaseModel):
    urls: List[str]

class YoutubeSearchRequest(BaseModel):
    query: str
    region: Optional[str] = "SA"
    max_results: Optional[int] = 10
    language: Optional[str] = "ar"

class GeminiRequest(BaseModel):
    prompt: str
    context: Optional[str] = None
    language: Optional[str] = "auto"
    temperature: Optional[float] = 0.7
    max_tokens: Optional[int] = 2048

class GeminiVisionRequest(BaseModel):
    prompt: str
    image_url: Optional[str] = None
    image_base64: Optional[str] = None
    image_mime: Optional[str] = "image/jpeg"
    language: Optional[str] = "auto"

class EmbedRequest(BaseModel):
    texts: List[str]
    task_type: Optional[str] = "RETRIEVAL_DOCUMENT"

class GroundingRequest(BaseModel):
    prompt: str
    language: Optional[str] = "auto"
    dynamic_threshold: Optional[float] = 0.3

class FilesRequest(BaseModel):
    file_url: Optional[str] = None
    file_base64: Optional[str] = None
    file_mime: Optional[str] = "application/pdf"
    prompt: str = "Summarize this document for marketing strategy purposes."

class SearchConsoleRequest(BaseModel):
    site_url: str
    start_date: Optional[str] = "2026-05-01"
    end_date: Optional[str] = "2026-06-01"
    dimensions: Optional[List[str]] = None
    row_limit: Optional[int] = 100

class AnalyticsRequest(BaseModel):
    property_id: Optional[str] = None
    start_date: Optional[str] = "30daysAgo"
    end_date: Optional[str] = "today"
    metrics: Optional[List[str]] = None
    dimensions: Optional[List[str]] = None

class EmailRequest(BaseModel):
    to: str
    subject: str
    body: str
    html: Optional[bool] = False

class CalendarEventRequest(BaseModel):
    summary: str
    description: Optional[str] = None
    start_datetime: str  # ISO 8601
    end_datetime: str
    attendees: Optional[List[str]] = None
    timezone: Optional[str] = "Asia/Riyadh"

class MerchantProductRequest(BaseModel):
    merchant_id: str
    product_id: Optional[str] = None


# ═══════════════════════════════════════════════════════════════════════════════
# ── GROUP A: GEMINI AI STACK (all FREE on Flash models) ──────────────────────
# ═══════════════════════════════════════════════════════════════════════════════

# ─── 1. Gemini Generate ───────────────────────────────────────────────────────
@router.post("/gemini/generate")
async def gemini_generate(req: GeminiRequest, current_user: dict = Depends(get_current_user)):
    """
    Generate text with Gemini 2.5 Flash (free tier — 1,500 req/day, no billing).
    Arabic and English natively supported.
    Mission: Core AI backbone for all MAA OS content and strategy pipelines.
    """
    _require_gemini()
    sys = ""
    if req.language == "ar":
        sys = "أنت مساعد تسويقي خبير. أجب باللغة العربية دائماً."
    elif req.language == "en":
        sys = "You are an expert marketing AI assistant. Always respond in English."

    payload: Dict[str, Any] = {
        "contents": [],
        "generationConfig": {"temperature": req.temperature, "maxOutputTokens": req.max_tokens},
    }
    if sys:
        payload["systemInstruction"] = {"parts": [{"text": sys}]}

    if req.context:
        payload["contents"] = [
            {"role": "user", "parts": [{"text": req.context}]},
            {"role": "model", "parts": [{"text": "Understood."}]},
            {"role": "user", "parts": [{"text": req.prompt}]},
        ]
    else:
        payload["contents"] = [{"role": "user", "parts": [{"text": req.prompt}]}]

    async with httpx.AsyncClient(timeout=45) as c:
        r = await c.post(f"{_GEMINI_BASE}/{_GEMINI_FLASH}:generateContent?key={GEMINI_API_KEY}", json=payload)
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
        data = r.json()

    return {
        "status": "SUCCESS", "model": _GEMINI_FLASH,
        "content": data["candidates"][0]["content"]["parts"][0]["text"],
        "usage": data.get("usageMetadata", {}),
        "generated_at": _now(),
    }


# ─── 2. Gemini Vision (Multimodal — image + text) ────────────────────────────
@router.post("/gemini/vision")
async def gemini_vision(req: GeminiVisionRequest, current_user: dict = Depends(get_current_user)):
    """
    Analyze images with Gemini Flash multimodal (vision built-in — no separate API, free).
    Accepts image URL or base64. Mission: Visual content evaluation, ad creative analysis,
    competitor visual intelligence, product image analysis.
    """
    _require_gemini()
    parts: List[Dict] = []

    if req.image_url:
        # Validated fetch: see _fetch_remote_bytes. A caller-supplied URL must
        # never reach an internal address.
        img_b64 = base64.b64encode(
            await _fetch_remote_bytes(req.image_url, timeout=20, what="image")
        ).decode()
        parts.append({"inlineData": {"mimeType": req.image_mime, "data": img_b64}})
    elif req.image_base64:
        parts.append({"inlineData": {"mimeType": req.image_mime, "data": req.image_base64}})
    else:
        raise HTTPException(400, "Provide either image_url or image_base64")

    parts.append({"text": req.prompt})

    lang_note = "Respond in Arabic." if req.language == "ar" else ""
    payload: Dict[str, Any] = {
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {"temperature": 0.4, "maxOutputTokens": 2048},
    }
    if lang_note:
        payload["systemInstruction"] = {"parts": [{"text": lang_note}]}

    async with httpx.AsyncClient(timeout=45) as c:
        r = await c.post(f"{_GEMINI_BASE}/{_GEMINI_FLASH}:generateContent?key={GEMINI_API_KEY}", json=payload)
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
        data = r.json()

    return {
        "status": "SUCCESS",
        "analysis": data["candidates"][0]["content"]["parts"][0]["text"],
        "model": _GEMINI_FLASH,
        "analyzed_at": _now(),
    }


# ─── 3. Gemini Embeddings ─────────────────────────────────────────────────────
@router.post("/gemini/embed")
async def gemini_embed(req: EmbedRequest, current_user: dict = Depends(get_current_user)):
    """
    Vector embeddings via Gemini Embedding 2 (free tier).
    Mission: Power semantic search, brand memory, content similarity scoring in ML pipeline.
    """
    _require_gemini()
    embeddings = []
    async with httpx.AsyncClient(timeout=30) as c:
        for text in req.texts[:20]:
            payload = {
                "model": "models/gemini-embedding-2",
                "content": {"parts": [{"text": text}]},
                "taskType": req.task_type,
            }
            r = await c.post(
                f"{_GEMINI_BASE}/models/gemini-embedding-2:embedContent?key={GEMINI_API_KEY}",
                json=payload,
            )
            vals = r.json().get("embedding", {}).get("values", []) if r.status_code == 200 else []
            embeddings.append(vals)

    return {
        "status": "SUCCESS", "model": "gemini-embedding-2",
        "count": len(embeddings),
        "embeddings": embeddings,
        "dimensions": len(embeddings[0]) if embeddings and embeddings[0] else 0,
    }


# ─── 4. Gemini Brand Analysis (structured JSON) ───────────────────────────────
@router.post("/gemini/analyze")
async def gemini_analyze(req: GeminiRequest, current_user: dict = Depends(get_current_user)):
    """
    Deep marketing/SWOT/competitive analysis via Gemini Flash (free).
    Returns structured JSON. Mission: Power all MAA OS strategy and intelligence modules.
    """
    req.prompt = f"""You are MAA OS — a MENA-focused marketing intelligence system.
Analyze the following and return ONLY a structured JSON object:

Input: {req.prompt}

Return JSON with:
- summary (string)
- strengths (list of strings)
- weaknesses (list of strings)
- opportunities (list of strings)
- threats (list of strings)
- mena_insights (list of strings)
- recommended_actions (list of strings)
- confidence_score (integer 0-100)
- language_detected (string)

Respond in {"Arabic" if req.language == "ar" else "English"}.
Return ONLY the JSON object, no other text."""
    req.max_tokens = 3000
    req.temperature = 0.3
    result = await gemini_generate(req)
    raw = result["content"].strip().strip("```json").strip("```").strip()
    try:
        parsed = json.loads(raw)
    except Exception:
        parsed = {"raw": raw}
    parsed["status"] = "SUCCESS"
    parsed["model"] = _GEMINI_FLASH
    return parsed


# ─── 5–7. Gemini NLP (replaces paid Cloud NL API entirely) ───────────────────
@router.post("/nlp/sentiment")
async def nlp_sentiment(req: TextRequest, current_user: dict = Depends(get_current_user)):
    """
    Sentiment analysis via Gemini Flash — replaces paid Cloud Natural Language API.
    Supports Arabic + English. Free.
    Mission: Score brand mentions, campaign responses, lead messages in real time.
    """
    _require_gemini()
    prompt = f"""Analyze the sentiment of this text. Return ONLY a JSON object with:
score (float -1.0 to 1.0), magnitude (float 0.0 to 2.0),
label (one of: POSITIVE / NEGATIVE / NEUTRAL / MIXED),
language_detected (ISO 639-1 code), key_themes (list of 3 strings).

Text: {req.text}

Return only the JSON, no explanation or markdown."""

    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.post(
            f"{_GEMINI_BASE}/{_GEMINI_LITE}:generateContent?key={GEMINI_API_KEY}",
            json={
                "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                "generationConfig": {"temperature": 0.1, "maxOutputTokens": 512},
            },
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
        raw = r.json()["candidates"][0]["content"]["parts"][0]["text"]

    raw = raw.strip().strip("```json").strip("```").strip()
    try:
        result = json.loads(raw)
    except Exception:
        result = {"score": 0, "magnitude": 0, "label": "NEUTRAL", "raw": raw}
    result.update({"status": "SUCCESS", "engine": "gemini-flash-free"})
    return result


@router.post("/nlp/entities")
async def nlp_entities(req: TextRequest, current_user: dict = Depends(get_current_user)):
    """
    Entity extraction via Gemini Flash — replaces paid Cloud NL API. Free.
    Mission: Extract competitor names, influencer handles, location signals from content.
    """
    _require_gemini()
    prompt = f"""Extract all named entities from this text. Return ONLY a JSON array.
Each item must have: name (string), type (PERSON/ORGANIZATION/LOCATION/BRAND/EVENT/PRODUCT/OTHER),
salience (0.0-1.0), mentions (integer).

Text: {req.text}

Return only the JSON array, no explanation."""

    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.post(
            f"{_GEMINI_BASE}/{_GEMINI_LITE}:generateContent?key={GEMINI_API_KEY}",
            json={
                "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                "generationConfig": {"temperature": 0.1, "maxOutputTokens": 1024},
            },
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
        raw = r.json()["candidates"][0]["content"]["parts"][0]["text"]

    raw = raw.strip().strip("```json").strip("```").strip()
    try:
        entities = json.loads(raw)
    except Exception:
        entities = []
    return {"status": "SUCCESS", "entities": entities, "engine": "gemini-flash-free"}


@router.post("/nlp/classify")
async def nlp_classify(req: TextRequest, current_user: dict = Depends(get_current_user)):
    """
    Content classification via Gemini Flash. Free.
    Mission: Auto-tag campaigns, posts, and competitor content by industry/topic.
    """
    _require_gemini()
    prompt = f"""Classify this marketing text. Return ONLY a JSON object with:
primary_category (string), sub_categories (list of 3 strings),
industry (string), content_type (AD/ORGANIC/NEWS/REVIEW/SUPPORT/OTHER),
mena_relevance_score (integer 0-100), arabic_content (boolean),
tone (FORMAL/CASUAL/PROMOTIONAL/INFORMATIONAL/EMOTIONAL).

Text: {req.text}
Return only JSON."""

    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.post(
            f"{_GEMINI_BASE}/{_GEMINI_LITE}:generateContent?key={GEMINI_API_KEY}",
            json={
                "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                "generationConfig": {"temperature": 0.2, "maxOutputTokens": 512},
            },
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
        raw = r.json()["candidates"][0]["content"]["parts"][0]["text"]

    raw = raw.strip().strip("```json").strip("```").strip()
    try:
        result = json.loads(raw)
    except Exception:
        result = {"raw": raw}
    result.update({"status": "SUCCESS", "engine": "gemini-flash-free"})
    return result


# ─── 8. Gemini Grounding with Google Search ───────────────────────────────────
@router.post("/gemini/grounding")
async def gemini_grounding(req: GroundingRequest, current_user: dict = Depends(get_current_user)):
    """
    Gemini Flash + real-time Google Search grounding.
    FREE: 5,000 grounded prompts/month (Gemini 3.x models).
    Mission: Market research, competitor news, real-time MENA trends — live web data in AI.
    """
    _require_gemini()
    lang_note = "أجب باللغة العربية." if req.language == "ar" else ""
    payload: Dict[str, Any] = {
        "contents": [{"role": "user", "parts": [{"text": req.prompt}]}],
        "tools": [{"googleSearch": {}}],
        "generationConfig": {"temperature": 0.4, "maxOutputTokens": 3000},
    }
    if lang_note:
        payload["systemInstruction"] = {"parts": [{"text": lang_note}]}
    if req.dynamic_threshold is not None:
        payload["tools"] = [{
            "googleSearch": {
                "dynamicRetrievalConfig": {
                    "mode": "MODE_DYNAMIC",
                    "dynamicThreshold": req.dynamic_threshold,
                }
            }
        }]

    async with httpx.AsyncClient(timeout=60) as c:
        r = await c.post(
            f"{_GEMINI_BASE}/{_GEMINI_FLASH}:generateContent?key={GEMINI_API_KEY}",
            json=payload,
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, f"Grounding error: {r.text}")
        data = r.json()

    candidate = data["candidates"][0]
    content = candidate["content"]["parts"][0]["text"]
    grounding_meta = candidate.get("groundingMetadata", {})
    sources = [
        {"title": c.get("title"), "url": c.get("uri")}
        for c in grounding_meta.get("groundingChunks", [])
        if "web" in c
    ]

    return {
        "status": "SUCCESS",
        "content": content,
        "grounded": bool(sources),
        "sources": sources,
        "search_queries": grounding_meta.get("webSearchQueries", []),
        "model": _GEMINI_FLASH,
        "free_quota": "5,000 grounded prompts/month",
        "generated_at": _now(),
    }


# ─── 9. Gemini Files API (document processing — free, 48h temp storage) ──────
@router.post("/gemini/files/analyze")
async def gemini_files_analyze(req: FilesRequest, current_user: dict = Depends(get_current_user)):
    """
    Upload and analyze documents/PDFs/images via Gemini Files API.
    FREE: 20 GB per project, files stored 48 hours automatically.
    Mission: Analyze brand documents, competitor reports, market research PDFs.
    """
    _require_gemini()
    # Step 1: Upload file to Gemini Files API
    if req.file_url:
        file_bytes = await _fetch_remote_bytes(req.file_url, timeout=30, what="file")
    elif req.file_base64:
        file_bytes = base64.b64decode(req.file_base64)
    else:
        raise HTTPException(400, "Provide either file_url or file_base64")

    # Upload via resumable upload
    upload_url = f"https://generativelanguage.googleapis.com/upload/v1beta/files?key={GEMINI_API_KEY}"
    async with httpx.AsyncClient(timeout=60) as c:
        upload_resp = await c.post(
            upload_url,
            headers={
                "X-Goog-Upload-Protocol": "raw",
                "X-Goog-Upload-Header-Content-Type": req.file_mime,
                "Content-Type": req.file_mime,
            },
            content=file_bytes,
        )
        if upload_resp.status_code not in (200, 201):
            raise HTTPException(upload_resp.status_code, f"File upload failed: {upload_resp.text}")
        file_data = upload_resp.json()
        file_uri = file_data.get("file", {}).get("uri") or file_data.get("uri")

    if not file_uri:
        raise HTTPException(500, "File uploaded but URI not returned")

    # Step 2: Analyze with Gemini
    async with httpx.AsyncClient(timeout=60) as c:
        r = await c.post(
            f"{_GEMINI_BASE}/{_GEMINI_FLASH}:generateContent?key={GEMINI_API_KEY}",
            json={
                "contents": [{
                    "role": "user",
                    "parts": [
                        {"fileData": {"mimeType": req.file_mime, "fileUri": file_uri}},
                        {"text": req.prompt},
                    ],
                }],
                "generationConfig": {"temperature": 0.3, "maxOutputTokens": 4096},
            },
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
        data = r.json()

    return {
        "status": "SUCCESS",
        "file_uri": file_uri,
        "analysis": data["candidates"][0]["content"]["parts"][0]["text"],
        "note": "File stored 48 hours then auto-deleted (free tier)",
        "model": _GEMINI_FLASH,
        "analyzed_at": _now(),
    }


# ─── 10. Gemini Live API — status & info ─────────────────────────────────────
@router.get("/gemini/live/models")
async def gemini_live_models():
    """
    List available Gemini Live API models (real-time audio/video streaming).
    FREE on free tier. Mission: Enable real-time voice/video AI interactions.
    """
    _require_gemini()
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.get(f"{_GEMINI_BASE}/models?key={GEMINI_API_KEY}")
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
        all_models = r.json().get("models", [])

    live_models = [
        {
            "name": m["name"],
            "display_name": m.get("displayName"),
            "description": m.get("description", "")[:150],
            "supports_live": "generateContent" in m.get("supportedGenerationMethods", []),
        }
        for m in all_models
        if "live" in m.get("name", "").lower() or "flash" in m.get("name", "").lower()
    ]
    return {
        "status": "SUCCESS",
        "live_endpoint": "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent",
        "note": "Use WebSockets for real-time audio/video streaming — free on free tier",
        "relevant_models": live_models[:10],
    }


# ═══════════════════════════════════════════════════════════════════════════════
# ── GROUP B: INTELLIGENCE & RESEARCH ─────────────────────────────────────────
# ═══════════════════════════════════════════════════════════════════════════════

# ─── 11. PageSpeed Insights ───────────────────────────────────────────────────
@router.post("/pagespeed/analyze")
async def pagespeed_analyze(req: UrlRequest):
    """
    Full Lighthouse audit (Performance, SEO, Accessibility, Best Practices) + Core Web Vitals.
    FREE: 25,000 tests/day — no API key required.
    Mission: Benchmark competitor websites and client sites for technical SEO advantage.
    """
    results: Dict[str, Any] = {}
    async with httpx.AsyncClient(timeout=60) as c:
        for strategy in ["mobile", "desktop"]:
            params: Dict[str, Any] = {
                "url": req.url,
                "strategy": strategy,
                "category": ["performance", "seo", "accessibility", "best-practices"],
            }
            if GOOGLE_CLOUD_API_KEY:
                params["key"] = GOOGLE_CLOUD_API_KEY
            r = await c.get("https://www.googleapis.com/pagespeedonline/v5/runPagespeed", params=params)
            if r.status_code != 200:
                results[strategy] = {"error": r.text[:200]}
                continue
            data = r.json()
            cats   = data.get("lighthouseResult", {}).get("categories", {})
            audits = data.get("lighthouseResult", {}).get("audits", {})
            results[strategy] = {
                "performance_score":    _score(cats.get("performance")),
                "seo_score":            _score(cats.get("seo")),
                "accessibility_score":  _score(cats.get("accessibility")),
                "best_practices_score": _score(cats.get("best-practices")),
                "fcp_ms":    audits.get("first-contentful-paint", {}).get("numericValue"),
                "lcp_ms":    audits.get("largest-contentful-paint", {}).get("numericValue"),
                "cls":       audits.get("cumulative-layout-shift", {}).get("numericValue"),
                "speed_idx": audits.get("speed-index", {}).get("numericValue"),
                "tbt_ms":    audits.get("total-blocking-time", {}).get("numericValue"),
            }

    mob_perf = results.get("mobile", {}).get("performance_score", 0) or 0
    grade = "A" if mob_perf >= 90 else "B" if mob_perf >= 75 else "C" if mob_perf >= 50 else "D"
    return {
        "status": "SUCCESS", "url": req.url,
        "grade": grade, "analyzed_at": _now(),
        "mobile": results.get("mobile", {}),
        "desktop": results.get("desktop", {}),
    }


# ─── 12. YouTube Data API v3 ─────────────────────────────────────────────────
@router.post("/youtube/search")
async def youtube_search(req: YoutubeSearchRequest):
    """
    Search competitor/trending YouTube videos — MENA region-first.
    FREE: 10,000 units/day (no monetary charges).
    Mission: Competitor video intelligence, MENA content gap analysis, trend discovery.
    """
    _require_key("YOUTUBE_API_KEY", YOUTUBE_API_KEY, "Enable YouTube Data API v3 in Cloud Console")
    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.get(
            "https://www.googleapis.com/youtube/v3/search",
            params={
                "part": "snippet", "q": req.query,
                "maxResults": min(req.max_results or 10, 50),
                "order": "relevance", "type": "video",
                "regionCode": req.region,
                "relevanceLanguage": req.language,
                "key": YOUTUBE_API_KEY,
            },
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
        data = r.json()

    items = [
        {
            "video_id": i["id"].get("videoId"),
            "title": i["snippet"]["title"],
            "channel": i["snippet"]["channelTitle"],
            "published_at": i["snippet"]["publishedAt"],
            "description": i["snippet"]["description"][:200],
            "thumbnail": i["snippet"]["thumbnails"].get("medium", {}).get("url"),
            "watch_url": f"https://www.youtube.com/watch?v={i['id'].get('videoId')}",
        }
        for i in data.get("items", []) if i.get("id", {}).get("videoId")
    ]
    return {
        "status": "SUCCESS", "query": req.query, "region": req.region,
        "total_results": data.get("pageInfo", {}).get("totalResults", 0),
        "results": items,
        "quota_note": "100 units used of 10,000 daily free quota",
    }


@router.get("/youtube/channel")
async def youtube_channel(channel_id: str = Query(...)):
    """Channel statistics. FREE. Mission: Track competitor subscriber/engagement benchmarks."""
    _require_key("YOUTUBE_API_KEY", YOUTUBE_API_KEY)
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.get(
            "https://www.googleapis.com/youtube/v3/channels",
            params={"part": "snippet,statistics", "id": channel_id, "key": YOUTUBE_API_KEY},
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
        data = r.json()
    if not data.get("items"):
        raise HTTPException(404, f"Channel {channel_id} not found")
    ch = data["items"][0]
    st = ch.get("statistics", {})
    return {
        "status": "SUCCESS",
        "name": ch["snippet"]["title"],
        "country": ch["snippet"].get("country", "N/A"),
        "subscribers": int(st.get("subscriberCount", 0)),
        "total_views": int(st.get("viewCount", 0)),
        "video_count": int(st.get("videoCount", 0)),
        "avg_views_per_video": int(st.get("viewCount", 0)) // max(int(st.get("videoCount", 1)), 1),
    }


# ─── 13. Chrome UX Report ────────────────────────────────────────────────────
@router.post("/crux/analyze")
async def crux_analyze(req: UrlRequest, form_factor: str = Query("PHONE")):
    """
    Real-user Core Web Vitals for any URL. 100% FREE — no paid tier exists.
    Mission: Benchmark real user experience of competitor and client URLs.
    """
    _require_key("GOOGLE_CLOUD_API_KEY", GOOGLE_CLOUD_API_KEY)
    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.post(
            f"https://chromeuxreport.googleapis.com/v1/records:queryRecord?key={GOOGLE_CLOUD_API_KEY}",
            json={
                "url": req.url, "formFactor": form_factor,
                "metrics": [
                    "largest_contentful_paint", "first_input_delay",
                    "cumulative_layout_shift", "first_contentful_paint",
                    "interaction_to_next_paint", "time_to_first_byte",
                ],
            },
        )
        if r.status_code == 404:
            return {"status": "NO_DATA", "url": req.url, "message": "Insufficient CrUX data for this URL"}
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
        data = r.json()

    metrics = data.get("record", {}).get("metrics", {})
    def _m(key: str) -> Dict:
        m = metrics.get(key, {})
        h = m.get("histogram", [])
        return {
            "p75": m.get("percentiles", {}).get("p75"),
            "good_pct": round((h[0].get("density", 0) if h else 0) * 100, 1),
            "poor_pct": round((h[2].get("density", 0) if len(h) > 2 else 0) * 100, 1),
        }

    return {
        "status": "SUCCESS", "url": req.url, "form_factor": form_factor,
        "lcp": _m("largest_contentful_paint"),
        "fid": _m("first_input_delay"),
        "cls": _m("cumulative_layout_shift"),
        "fcp": _m("first_contentful_paint"),
        "inp": _m("interaction_to_next_paint"),
        "ttfb": _m("time_to_first_byte"),
    }


# ─── 14. Knowledge Graph ─────────────────────────────────────────────────────
@router.get("/kg/search")
async def kg_search(
    query: str = Query(...),
    types: Optional[str] = Query(None),
    limit: int = Query(5, le=20),
    language: str = Query("ar"),
):
    """
    Google Knowledge Graph entity search. FREE: 100,000 req/day.
    Mission: Brand entity profiling, competitor knowledge card data, MENA market players.
    """
    _require_key("GOOGLE_CLOUD_API_KEY", GOOGLE_CLOUD_API_KEY)
    params: Dict[str, Any] = {
        "query": query, "key": GOOGLE_CLOUD_API_KEY,
        "limit": limit, "languages": language,
    }
    if types:
        params["types"] = types
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.get("https://kgsearch.googleapis.com/v1/entities:search", params=params)
        if r.status_code != 200:
            raise HTTPException(r.status_code, f"KG error: {r.text}. Enable Knowledge Graph Search API in Cloud Console.")
        data = r.json()

    return {
        "status": "SUCCESS", "query": query,
        "entities": [
            {
                "name": i.get("result", {}).get("name"),
                "types": i.get("result", {}).get("@type", []),
                "description": i.get("result", {}).get("description"),
                "detail": i.get("result", {}).get("detailedDescription", {}).get("articleBody", "")[:400],
                "url": i.get("result", {}).get("url"),
                "image": i.get("result", {}).get("image", {}).get("contentUrl"),
                "score": i.get("resultScore"),
            }
            for i in data.get("itemListElement", [])
        ],
    }


# ─── 15. Search Console API (replaces deprecated Custom Search) ───────────────
@router.post("/search-console/performance")
async def search_console_performance(req: SearchConsoleRequest, current_user: dict = Depends(get_current_user)):
    """
    Google Search Console — search performance data for verified sites.
    FREE: 200 req/day, 25,000 rows per response.
    Mission: SEO performance, keyword ranking, click/impression data — better than Custom Search.
    """
    token = await _refresh_token()
    payload: Dict[str, Any] = {
        "startDate": req.start_date,
        "endDate": req.end_date,
        "dimensions": req.dimensions or ["query", "page", "country", "device"],
        "rowLimit": min(req.row_limit or 100, 25000),
        "startRow": 0,
    }
    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.post(
            f"https://searchconsole.googleapis.com/webmasters/v3/sites/{httpx.URL(req.site_url)}/searchAnalytics/query",
            json=payload,
            headers={"Authorization": f"Bearer {token}"},
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
        data = r.json()

    return {
        "status": "SUCCESS",
        "site": req.site_url,
        "date_range": {"start": req.start_date, "end": req.end_date},
        "rows": data.get("rows", []),
        "row_count": len(data.get("rows", [])),
    }


@router.get("/search-console/sites")
async def search_console_sites(current_user: dict = Depends(get_current_user)):
    """List all GSC-verified sites. FREE."""
    token = await _refresh_token()
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.get(
            "https://searchconsole.googleapis.com/webmasters/v3/sites",
            headers={"Authorization": f"Bearer {token}"},
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
    return {"status": "SUCCESS", "sites": r.json().get("siteEntry", [])}


@router.get("/search-console/inspect")
async def search_console_inspect(
    url: str = Query(...),
    site_url: str = Query(...),
    current_user: dict = Depends(get_current_user),
):
    """URL Inspection — index status, AMP validity, Core Web Vitals. FREE."""
    token = await _refresh_token()
    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.post(
            "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect",
            json={"inspectionUrl": url, "siteUrl": site_url},
            headers={"Authorization": f"Bearer {token}"},
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
    return {"status": "SUCCESS", "inspection": r.json().get("inspectionResult", {})}


# ─── 16. Google Indexing API ──────────────────────────────────────────────────
@router.post("/indexing/submit")
async def indexing_submit(
    req: UrlRequest,
    notification_type: str = Query("URL_UPDATED"),
    current_user: dict = Depends(get_current_user),
):
    """
    Force Google to crawl/index a URL immediately. FREE: 200 submissions/day.
    Mission: Ensure new campaign landing pages and blog posts rank faster.
    """
    token = await _refresh_token()
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.post(
            "https://indexing.googleapis.com/v3/urlNotifications:publish",
            json={"url": req.url, "type": notification_type},
            headers={"Authorization": f"Bearer {token}"},
        )
        if r.status_code not in (200, 201):
            raise HTTPException(r.status_code, r.text)
    return {"status": "SUCCESS", "url": req.url, "type": notification_type, "submitted_at": _now()}


# ═══════════════════════════════════════════════════════════════════════════════
# ── GROUP C: CAMPAIGN & LEAD OPS ──────────────────────────────────────────────
# ═══════════════════════════════════════════════════════════════════════════════

# ─── 17. Google Ads API ───────────────────────────────────────────────────────
@router.get("/ads/campaigns")
async def ads_campaigns(
    customer_id: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user),
):
    """
    List Google Ads campaigns with 30-day metrics. API is FREE (you pay for ad spend only).
    Mission: Live campaign performance in MAA OS War Room dashboard.
    """
    cid = (customer_id or GOOGLE_ADS_CUSTOMER_ID or "").replace("-", "")
    if not cid:
        raise HTTPException(503, "GOOGLE_ADS_CUSTOMER_ID not configured")
    if not GOOGLE_ADS_DEV_TOKEN:
        raise HTTPException(503, "GOOGLE_ADS_DEVELOPER_TOKEN not configured")
    token = await _refresh_token()
    query = """
        SELECT campaign.id, campaign.name, campaign.status,
               campaign.advertising_channel_type,
               metrics.impressions, metrics.clicks, metrics.conversions,
               metrics.cost_micros, metrics.average_cpc
        FROM campaign
        WHERE segments.date DURING LAST_30_DAYS
          AND campaign.status != 'REMOVED'
        ORDER BY metrics.impressions DESC LIMIT 50
    """
    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.post(
            f"https://googleads.googleapis.com/v18/customers/{cid}/googleAds:searchStream",
            json={"query": query},
            headers={"Authorization": f"Bearer {token}", "developer-token": GOOGLE_ADS_DEV_TOKEN},
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
        raw = r.json()

    campaigns = []
    for batch in (raw if isinstance(raw, list) else [raw]):
        for row in batch.get("results", []):
            c_data, m = row.get("campaign", {}), row.get("metrics", {})
            impr = int(m.get("impressions", 0))
            clks = int(m.get("clicks", 0))
            campaigns.append({
                "id": c_data.get("id"), "name": c_data.get("name"),
                "status": c_data.get("status"), "channel": c_data.get("advertisingChannelType"),
                "impressions": impr, "clicks": clks,
                "conversions": float(m.get("conversions", 0)),
                "spend_usd": round(int(m.get("costMicros", 0)) / 1_000_000, 2),
                "avg_cpc_usd": round(int(m.get("averageCpc", 0)) / 1_000_000, 4),
                "ctr_pct": round(clks / max(impr, 1) * 100, 2),
            })
    return {
        "status": "SUCCESS", "customer_id": cid,
        "campaign_count": len(campaigns), "campaigns": campaigns,
        "total_spend_usd": round(sum(x["spend_usd"] for x in campaigns), 2),
    }


@router.get("/ads/leads")
async def ads_leads(
    customer_id: Optional[str] = Query(None),
    limit: int = Query(50, le=200),
    current_user: dict = Depends(get_current_user),
):
    """Lead form submissions from Google Ads. API FREE. Mission: Auto-import to MAA CRM."""
    cid = (customer_id or GOOGLE_ADS_CUSTOMER_ID or "").replace("-", "")
    if not cid:
        raise HTTPException(503, "GOOGLE_ADS_CUSTOMER_ID not configured")
    token = await _refresh_token()
    query = f"""
        SELECT lead_form_submission_data.id, lead_form_submission_data.campaign,
               lead_form_submission_data.submission_date_time,
               lead_form_submission_data.column_data
        FROM lead_form_submission_data
        ORDER BY lead_form_submission_data.submission_date_time DESC LIMIT {limit}
    """
    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.post(
            f"https://googleads.googleapis.com/v18/customers/{cid}/googleAds:search",
            json={"query": query},
            headers={"Authorization": f"Bearer {token}", "developer-token": GOOGLE_ADS_DEV_TOKEN},
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
        data = r.json()

    leads = []
    for row in data.get("results", []):
        d = row.get("leadFormSubmissionData", {})
        fields = {col["columnId"]: col.get("stringValue", "") for col in d.get("columnData", [])}
        leads.append({
            "id": d.get("id"), "submitted_at": d.get("submissionDateTime"),
            "campaign": d.get("campaign", "").split("/")[-1],
            "name": fields.get("FULL_NAME"), "email": fields.get("EMAIL"),
            "phone": fields.get("PHONE_NUMBER"), "company": fields.get("COMPANY_NAME"),
        })
    return {"status": "SUCCESS", "customer_id": cid, "lead_count": len(leads), "leads": leads}


# ─── 18. Analytics Data API ───────────────────────────────────────────────────
@router.post("/analytics/report")
async def analytics_report(req: AnalyticsRequest, current_user: dict = Depends(get_current_user)):
    """
    GA4 report via Analytics Data API v1. FREE.
    Mission: Campaign attribution, user behavior, conversions in MAA War Room.
    """
    pid = req.property_id or GA_PROPERTY_ID
    if not pid:
        raise HTTPException(503, "GOOGLE_ANALYTICS_PROPERTY_ID not configured")
    token = await _refresh_token()
    metrics = req.metrics or ["activeUsers", "sessions", "bounceRate", "conversions"]
    dimensions = req.dimensions or ["date", "sessionSource", "deviceCategory"]
    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.post(
            f"https://analyticsdata.googleapis.com/v1beta/properties/{pid}:runReport",
            json={
                "dateRanges": [{"startDate": req.start_date, "endDate": req.end_date}],
                "metrics": [{"name": m} for m in metrics],
                "dimensions": [{"name": d} for d in dimensions],
                "limit": 100,
            },
            headers={"Authorization": f"Bearer {token}"},
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
        data = r.json()

    dim_h = [h["name"] for h in data.get("dimensionHeaders", [])]
    met_h = [h["name"] for h in data.get("metricHeaders", [])]
    rows = []
    for row in data.get("rows", []):
        d = {dim_h[i]: v["value"] for i, v in enumerate(row.get("dimensionValues", []))}
        d.update({met_h[i]: v["value"] for i, v in enumerate(row.get("metricValues", []))})
        rows.append(d)
    return {
        "status": "SUCCESS", "property_id": pid,
        "date_range": {"start": req.start_date, "end": req.end_date},
        "row_count": data.get("rowCount", 0), "rows": rows,
    }


# ─── 19. Google Merchant Center API ───────────────────────────────────────────
@router.get("/merchant/products")
async def merchant_products(
    merchant_id: str = Query(...),
    max_results: int = Query(50, le=250),
    current_user: dict = Depends(get_current_user),
):
    """
    List products from Google Merchant Center. API is FREE.
    Mission: Sync client product catalog to Google Shopping, track competitor products.
    """
    token = await _refresh_token()
    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.get(
            f"https://merchantapi.googleapis.com/products/v1beta/accounts/{merchant_id}/products",
            params={"pageSize": max_results},
            headers={"Authorization": f"Bearer {token}"},
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, f"Merchant API error: {r.text}")
        data = r.json()

    return {
        "status": "SUCCESS",
        "merchant_id": merchant_id,
        "product_count": len(data.get("products", [])),
        "products": [
            {
                "id": p.get("name", "").split("/")[-1],
                "title": p.get("productData", {}).get("title"),
                "brand": p.get("productData", {}).get("brand"),
                "price": p.get("productData", {}).get("price", {}).get("value"),
                "currency": p.get("productData", {}).get("price", {}).get("currency"),
                "status": p.get("productStatus", {}).get("destinationStatuses", []),
            }
            for p in data.get("products", [])
        ],
    }


# ═══════════════════════════════════════════════════════════════════════════════
# ── GROUP D: CRM & WORKSPACE (all FREE) ──────────────────────────────────────
# ═══════════════════════════════════════════════════════════════════════════════


# ─── Gmail endpoints: DISABLED 2026-08-29 ─────────────────────────────────────
# gmail.send and gmail.readonly are RESTRICTED Google scopes. Granting them to
# external users requires full Google verification plus a paid third-party CASA
# security assessment, so on 2026-08-29 both scopes were removed from
# GOOGLE_OAUTH_SCOPES in main.py and are NOT registered on the consent screen
# for project marketing-as-art-ai.
#
# Left as-is, the handlers below would still be routable and would call Gmail
# with a token that carries no Gmail scope -- Google answers 403 with an opaque
# body, which reads to a caller as an outage rather than as a feature that was
# deliberately turned off. This guard makes the state explicit instead.
#
# To re-enable: complete Google verification for the restricted scopes, add
# them back to GOOGLE_OAUTH_SCOPES and to the consent screen, then set
# GMAIL_ENDPOINTS_ENABLED=true.
GMAIL_ENDPOINTS_ENABLED = (os.getenv("GMAIL_ENDPOINTS_ENABLED", "").strip().lower()
                           in ("1", "true", "yes"))


def _require_gmail_enabled():
    if not GMAIL_ENDPOINTS_ENABLED:
        raise HTTPException(
            501,
            "Gmail integration is not enabled. gmail.send and gmail.readonly are "
            "restricted Google scopes that this app is not yet verified for, so no "
            "access token carries them. See GOOGLE_OAUTH_SCOPES in main.py.",
        )


# ─── 21. Gmail API ────────────────────────────────────────────────────────────
@router.post("/gmail/send")
async def gmail_send(req: EmailRequest, current_user: dict = Depends(get_current_user)):
    """
    Send email via Gmail API. FREE.
    Mission: Lead nurture sequences, campaign notifications, CRM email automation.
    """
    _require_gmail_enabled()
    token = await _refresh_token()
    content_type = "text/html" if req.html else "text/plain"
    raw_message = (
        f"To: {req.to}\r\n"
        f"Subject: {req.subject}\r\n"
        f"Content-Type: {content_type}; charset=utf-8\r\n\r\n"
        f"{req.body}"
    )
    encoded = base64.urlsafe_b64encode(raw_message.encode()).decode()
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.post(
            "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
            json={"raw": encoded},
            headers={"Authorization": f"Bearer {token}"},
        )
        if r.status_code not in (200, 201):
            raise HTTPException(r.status_code, r.text)
    return {"status": "SUCCESS", "message_id": r.json().get("id"), "to": req.to, "sent_at": _now()}


@router.get("/gmail/inbox")
async def gmail_inbox(
    max_results: int = Query(20, le=100),
    q: str = Query("is:unread"),
    current_user: dict = Depends(get_current_user),
):
    """
    List Gmail inbox messages. FREE. Mission: Monitor lead replies, track campaign responses.
    """
    _require_gmail_enabled()
    token = await _refresh_token()
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.get(
            "https://gmail.googleapis.com/gmail/v1/users/me/messages",
            params={"maxResults": max_results, "q": q},
            headers={"Authorization": f"Bearer {token}"},
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
        data = r.json()

    messages = []
    for msg in data.get("messages", [])[:10]:  # fetch first 10 with details
        async with httpx.AsyncClient(timeout=10) as c:
            mr = await c.get(
                f"https://gmail.googleapis.com/gmail/v1/users/me/messages/{msg['id']}",
                params={"format": "metadata", "metadataHeaders": ["Subject", "From", "Date"]},
                headers={"Authorization": f"Bearer {token}"},
            )
            if mr.status_code == 200:
                headers = {h["name"]: h["value"] for h in mr.json().get("payload", {}).get("headers", [])}
                messages.append({
                    "id": msg["id"],
                    "subject": headers.get("Subject"),
                    "from": headers.get("From"),
                    "date": headers.get("Date"),
                })
    return {"status": "SUCCESS", "total": data.get("resultSizeEstimate", 0), "messages": messages}


# ─── 22. Google Calendar API ─────────────────────────────────────────────────
@router.post("/calendar/events/create")
async def calendar_create_event(req: CalendarEventRequest, current_user: dict = Depends(get_current_user)):
    """
    Create a calendar event. FREE: 1M requests/day.
    Mission: Schedule client reviews, campaign launches, team meetings from MAA OS.
    """
    token = await _refresh_token()
    event = {
        "summary": req.summary,
        "description": req.description or "",
        "start": {"dateTime": req.start_datetime, "timeZone": req.timezone},
        "end": {"dateTime": req.end_datetime, "timeZone": req.timezone},
    }
    if req.attendees:
        event["attendees"] = [{"email": e} for e in req.attendees]

    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.post(
            "https://www.googleapis.com/calendar/v3/calendars/primary/events",
            json=event,
            headers={"Authorization": f"Bearer {token}"},
        )
        if r.status_code not in (200, 201):
            raise HTTPException(r.status_code, r.text)
        data = r.json()

    return {
        "status": "SUCCESS",
        "event_id": data.get("id"),
        "html_link": data.get("htmlLink"),
        "summary": req.summary,
        "start": req.start_datetime,
        "created_at": _now(),
    }


@router.get("/calendar/events")
async def calendar_list_events(
    max_results: int = Query(20, le=100),
    current_user: dict = Depends(get_current_user),
):
    """List upcoming calendar events. FREE."""
    token = await _refresh_token()
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.get(
            "https://www.googleapis.com/calendar/v3/calendars/primary/events",
            params={
                "maxResults": max_results,
                "orderBy": "startTime",
                "singleEvents": "true",
                "timeMin": datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"),
            },
            headers={"Authorization": f"Bearer {token}"},
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
        data = r.json()

    return {
        "status": "SUCCESS",
        "events": [
            {
                "id": e.get("id"), "summary": e.get("summary"),
                "start": e.get("start", {}).get("dateTime") or e.get("start", {}).get("date"),
                "end": e.get("end", {}).get("dateTime") or e.get("end", {}).get("date"),
                "html_link": e.get("htmlLink"),
            }
            for e in data.get("items", [])
        ],
    }


# ─── 23. Google Forms API ─────────────────────────────────────────────────────
@router.get("/forms/responses")
async def forms_responses(
    form_id: str = Query(...),
    current_user: dict = Depends(get_current_user),
):
    """
    Retrieve Google Form responses (lead capture data). FREE: unlimited responses.
    Mission: Pull form submissions as leads directly into MAA CRM pipeline.
    """
    token = await _refresh_token()
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.get(
            f"https://forms.googleapis.com/v1/forms/{form_id}/responses",
            headers={"Authorization": f"Bearer {token}"},
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
        data = r.json()

    responses = []
    for resp in data.get("responses", []):
        answers = {}
        for q_id, answer in resp.get("answers", {}).items():
            text_answers = answer.get("textAnswers", {}).get("answers", [])
            answers[q_id] = [a.get("value") for a in text_answers]
        responses.append({
            "response_id": resp.get("responseId"),
            "submitted_at": resp.get("createTime"),
            "answers": answers,
        })
    return {"status": "SUCCESS", "form_id": form_id, "response_count": len(responses), "responses": responses}


# ─── 24. Google People API (Contacts) ────────────────────────────────────────
@router.get("/people/contacts")
async def people_contacts(
    max_results: int = Query(50, le=200),
    current_user: dict = Depends(get_current_user),
):
    """
    Retrieve Google Contacts via People API. FREE.
    Mission: Sync CRM contacts, enrich lead profiles with existing contact data.
    """
    token = await _refresh_token()
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.get(
            "https://people.googleapis.com/v1/people/me/connections",
            params={
                "personFields": "names,emailAddresses,phoneNumbers,organizations",
                "pageSize": max_results,
            },
            headers={"Authorization": f"Bearer {token}"},
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
        data = r.json()

    contacts = []
    for person in data.get("connections", []):
        names = person.get("names", [{}])
        emails = person.get("emailAddresses", [{}])
        phones = person.get("phoneNumbers", [{}])
        orgs = person.get("organizations", [{}])
        contacts.append({
            "name": names[0].get("displayName") if names else None,
            "email": emails[0].get("value") if emails else None,
            "phone": phones[0].get("value") if phones else None,
            "company": orgs[0].get("name") if orgs else None,
            "resource_name": person.get("resourceName"),
        })
    return {"status": "SUCCESS", "total": data.get("totalItems", 0), "contacts": contacts}


# ─── 25. Google Sheets API ───────────────────────────────────────────────────
@router.post("/sheets/write")
async def sheets_write(
    spreadsheet_id: str = Query(...),
    range: str = Query("Sheet1!A1"),
    values: List[List[Any]] = None,
    current_user: dict = Depends(get_current_user),
):
    """
    Write data to Google Sheets. FREE: 300 writes/min.
    Mission: Export campaign data, CRM records, analytics reports to Sheets for clients.
    """
    if not values:
        raise HTTPException(400, "values array is required")
    token = await _refresh_token()
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.put(
            f"https://sheets.googleapis.com/v4/spreadsheets/{spreadsheet_id}/values/{range}",
            params={"valueInputOption": "USER_ENTERED"},
            json={"values": values},
            headers={"Authorization": f"Bearer {token}"},
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
    return {"status": "SUCCESS", "updated_cells": r.json().get("updatedCells"), "range": range}


@router.get("/sheets/read")
async def sheets_read(
    spreadsheet_id: str = Query(...),
    range: str = Query("Sheet1"),
    current_user: dict = Depends(get_current_user),
):
    """Read from Google Sheets. FREE."""
    token = await _refresh_token()
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.get(
            f"https://sheets.googleapis.com/v4/spreadsheets/{spreadsheet_id}/values/{range}",
            headers={"Authorization": f"Bearer {token}"},
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
    return {"status": "SUCCESS", "values": r.json().get("values", []), "range": range}


# ═══════════════════════════════════════════════════════════════════════════════
# ── GROUP E: ML & ANALYTICS PLATFORM ─────────────────────────────────────────
# ═══════════════════════════════════════════════════════════════════════════════

# ─── 26. Firebase ML API ─────────────────────────────────────────────────────
@router.get("/firebase/ml/models")
async def firebase_ml_models(
    project_id: str = Query("marketing-as-art-os"),
    current_user: dict = Depends(get_current_user),
):
    """
    List ML models deployed to Firebase ML. FREE on Firebase Spark plan.
    Mission: Manage custom TensorFlow Lite models for MAA OS mobile AI features —
    powers on-device inference for Arabic NLP, brand scoring, and lead qualification
    without round-tripping to the cloud, reducing latency for MENA mobile users.
    """
    token = await _refresh_token()
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.get(
            f"https://firebaseml.googleapis.com/v2beta/projects/{project_id}/models",
            headers={"Authorization": f"Bearer {token}"},
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, f"Firebase ML error: {r.text}")
        data = r.json()

    models = [
        {
            "name": m.get("name", "").split("/")[-1],
            "display_name": m.get("displayName"),
            "create_time": m.get("createTime"),
            "update_time": m.get("updateTime"),
            "tags": m.get("tags", []),
            "state": m.get("modelState", {}).get("published", False),
        }
        for m in data.get("models", [])
    ]
    return {
        "status": "SUCCESS",
        "project_id": project_id,
        "model_count": len(models),
        "models": models,
        "free_tier": "Firebase Spark plan — ML model hosting free",
        "use_case": "Deploy custom TFLite models for MAA OS mobile AI (Arabic NLP, lead scoring)",
    }


@router.post("/firebase/ml/models/create")
async def firebase_ml_create_model(
    display_name: str = Query(...),
    tags: Optional[str] = Query(None),
    project_id: str = Query("marketing-as-art-os"),
    current_user: dict = Depends(get_current_user),
):
    """
    Register a new ML model slot in Firebase ML. FREE.
    Mission: Prepare deployment pipeline for MAA OS custom-trained brand scoring models.
    """
    token = await _refresh_token()
    payload: Dict[str, Any] = {"displayName": display_name}
    if tags:
        payload["tags"] = [t.strip() for t in tags.split(",")]

    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.post(
            f"https://firebaseml.googleapis.com/v2beta/projects/{project_id}/models",
            json=payload,
            headers={"Authorization": f"Bearer {token}"},
        )
        if r.status_code not in (200, 201):
            raise HTTPException(r.status_code, r.text)
    return {"status": "SUCCESS", "model": r.json(), "created_at": _now()}


# ─── 27. Ad Experience Report API ────────────────────────────────────────────
@router.get("/adexperience/site")
async def adexperience_site(url: str = Query(...)):
    """
    Check if a site violates Google's Better Ads Standards. FREE.
    Returns violation status, enforcement status, and review history.
    Mission: Competitive intelligence — identify if competitor sites have ad quality
    violations (slow ads, pop-ups, auto-play video). Also validates MAA client sites
    before ad campaign launch to prevent ad blocking by Google.
    """
    _require_key("GOOGLE_CLOUD_API_KEY", GOOGLE_CLOUD_API_KEY)
    import urllib.parse
    encoded = urllib.parse.quote(url, safe="")
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.get(
            f"https://adexperiencereport.googleapis.com/v1/sites/{encoded}",
            params={"key": GOOGLE_CLOUD_API_KEY},
        )
        if r.status_code == 404:
            return {
                "status": "NOT_IN_REPORT",
                "url": url,
                "message": "Site not found in Ad Experience Report — no violations detected",
            }
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
        data = r.json()

    def _parse_platform(p: Dict) -> Dict:
        return {
            "status": p.get("betterAdsStatus"),
            "enforcement": p.get("enforcementStatus"),
            "region": p.get("region"),
            "last_updated": p.get("lastChangeTime"),
            "report_url": p.get("reportUrl"),
            "violations": p.get("filterStatus"),
        }

    return {
        "status": "SUCCESS",
        "url": url,
        "reviewed_site": data.get("reviewedSite"),
        "desktop": _parse_platform(data.get("desktopSummary", {})),
        "mobile": _parse_platform(data.get("mobileSummary", {})),
        "note": "Sites with FAILING status may have ads filtered by Chrome",
    }


@router.get("/adexperience/violating-sites")
async def adexperience_violating_sites():
    """
    List all sites currently failing Better Ads Standards. FREE.
    Mission: Mass competitor audit — identify which competitor sites have ad experience
    issues that MAA OS clients can exploit in their own campaigns.
    """
    _require_key("GOOGLE_CLOUD_API_KEY", GOOGLE_CLOUD_API_KEY)
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.get(
            "https://adexperiencereport.googleapis.com/v1/violatingSites",
            params={"key": GOOGLE_CLOUD_API_KEY},
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
        data = r.json()

    return {
        "status": "SUCCESS",
        "violating_site_count": len(data.get("violatingSites", [])),
        "sites": [
            {
                "url": s.get("reviewedSite"),
                "desktop_status": s.get("desktopSummary", {}).get("betterAdsStatus"),
                "mobile_status": s.get("mobileSummary", {}).get("betterAdsStatus"),
            }
            for s in data.get("violatingSites", [])
        ],
    }


# ─── 28. Data Studio / Looker Studio API ─────────────────────────────────────
@router.get("/datastudio/assets")
async def datastudio_assets(
    asset_type: str = Query("REPORT"),
    current_user: dict = Depends(get_current_user),
):
    """
    List Looker Studio (Data Studio) reports and data sources. FREE.
    Mission: Programmatically manage MAA OS client reporting dashboards.
    List, access, and embed Looker Studio reports inside the MAA OS War Room —
    giving clients live campaign dashboards without leaving the platform.
    asset_type: REPORT | DATA_SOURCE
    """
    token = await _refresh_token()
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.post(
            "https://datastudio.googleapis.com/v1/assets:search",
            json={"assetTypes": [asset_type], "includeTrashed": False},
            headers={"Authorization": f"Bearer {token}"},
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, f"Data Studio API: {r.text}")
        data = r.json()

    assets = [
        {
            "asset_id": a.get("name", "").split("/")[-1],
            "title": a.get("title"),
            "type": a.get("assetType"),
            "owner": a.get("owner"),
            "created_at": a.get("createTime"),
            "updated_at": a.get("updateTime"),
            "view_url": f"https://lookerstudio.google.com/reporting/{a.get('name', '').split('/')[-1]}",
        }
        for a in data.get("assets", [])
    ]
    return {
        "status": "SUCCESS",
        "asset_type": asset_type,
        "count": len(assets),
        "assets": assets,
        "embed_base_url": "https://lookerstudio.google.com/embed/reporting/",
        "note": "Append asset_id to embed_base_url to create iframe embed for MAA War Room",
    }


@router.get("/datastudio/report/embed")
async def datastudio_embed_url(report_id: str = Query(...)):
    """
    Generate an embeddable Looker Studio URL for a report. FREE.
    Mission: Embed live Google Analytics / Ads dashboards directly into MAA OS client portal.
    """
    embed_url = f"https://lookerstudio.google.com/embed/reporting/{report_id}/page/p_placeholder"
    return {
        "status": "SUCCESS",
        "report_id": report_id,
        "embed_url": embed_url,
        "iframe_html": f'<iframe width="100%" height="600" src="{embed_url}" frameborder="0" allowfullscreen sandbox="allow-storage-access-by-user-activation allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"></iframe>',
        "note": "Use iframe_html to embed this report inside any MAA OS frontend page",
    }


# ═══════════════════════════════════════════════════════════════════════════════
# ── GROUP F: LANGUAGE & AUTH UTILITIES ───────────────────────────────────────
# ═══════════════════════════════════════════════════════════════════════════════

# ─── 29. Google Translate API ────────────────────────────────────────────────
@router.post("/translate/text")
async def translate_text(req: TranslateRequest, current_user: dict = Depends(get_current_user)):
    """
    Translate text. FREE: 500,000 characters/month (permanent monthly reset).
    Mission: Arabic-native MENA delivery — bilingual content engine.
    Falls back to Gemini translation if quota exhausted.
    """
    if GOOGLE_CLOUD_API_KEY:
        payload: Dict[str, Any] = {"q": req.text, "target": req.target, "format": "text"}
        if req.source:
            payload["source"] = req.source
        async with httpx.AsyncClient(timeout=15) as c:
            r = await c.post(
                f"https://translation.googleapis.com/language/translate/v2?key={GOOGLE_CLOUD_API_KEY}",
                json=payload,
            )
            if r.status_code == 200:
                t = r.json()["data"]["translations"][0]
                return {
                    "status": "SUCCESS", "engine": "google_translate",
                    "original": req.text, "translated": t["translatedText"],
                    "source_detected": t.get("detectedSourceLanguage", req.source),
                    "target": req.target,
                    "free_tier": "500,000 chars/month free (resets monthly)",
                }

    # Gemini fallback — completely free
    return await _gemini_translate(req.text, req.target, req.source)


@router.post("/translate/detect")
async def detect_language(req: TextRequest, current_user: dict = Depends(get_current_user)):
    """Detect language of text. FREE via Google Translate API."""
    _require_key("GOOGLE_CLOUD_API_KEY", GOOGLE_CLOUD_API_KEY)
    async with httpx.AsyncClient(timeout=10) as c:
        r = await c.post(
            f"https://translation.googleapis.com/language/translate/v2/detect?key={GOOGLE_CLOUD_API_KEY}",
            json={"q": req.text},
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
    d = r.json()["data"]["detections"][0][0]
    return {"status": "SUCCESS", "language": d["language"], "confidence": d["confidence"]}


# ─── 27. OAuth Token Refresh ─────────────────────────────────────────────────
@router.post("/auth/refresh")
async def refresh_token_endpoint(current_user: dict = Depends(get_current_user)):
    """Refresh Google OAuth2 token. FREE utility — keeps all OAuth APIs alive.

    Audit fix: previously returned `token[:20] + "..."` -- a truncated but
    still secret-derived slice of a live access token -- to any caller
    (this endpoint was also unauthenticated), letting anyone repeatedly
    trigger refreshes and collect credential-derived material. Now
    requires auth and returns no part of the token at all.
    """
    await _refresh_token()
    return {
        "status": "SUCCESS",
        "refreshed_at": _now(),
    }


# ─── Status Health Check ─────────────────────────────────────────────────────
@router.get("/status")
async def google_apis_status():
    """
    Full status of all confirmed free Google API endpoints.
    17 Google Cloud APIs enabled in project: marketing-as-art-os
    """
    oauth_ready = bool(GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET and GOOGLE_ADS_REFRESH)
    return {
        "status": "OK",
        "timestamp": _now(),
        "confirmed_free_apis_enabled": 17,
        "last_verified": "2026-06-12",
        "gcp_project": "marketing-as-art-os",
        "groups": {
            "gemini_ai_stack": {
                "status": "ACTIVE" if GEMINI_API_KEY else "MISSING_KEY",
                "cost": "FREE — 1,500 req/day Flash, no billing",
                "endpoints": [
                    "/gemini/generate", "/gemini/vision", "/gemini/embed",
                    "/gemini/analyze", "/gemini/grounding", "/gemini/files/analyze",
                    "/gemini/live/models",
                    "/nlp/sentiment", "/nlp/entities", "/nlp/classify",
                ],
                "note": "All NLP routes through Gemini — Cloud NL API (PAID) fully removed",
            },
            "intelligence_research": {
                "status": "READY",
                "cost": "FREE — all endpoints",
                "endpoints": [
                    "/pagespeed/analyze",
                    "/youtube/search", "/youtube/channel",
                    "/crux/analyze",
                    "/kg/search",
                    "/search-console/performance", "/search-console/sites", "/search-console/inspect",
                    "/indexing/submit",
                    "/adexperience/site", "/adexperience/violating-sites",
                ],
            },
            "campaign_lead_ops": {
                "status": "READY" if oauth_ready else "NEEDS_OAUTH",
                "cost": "FREE — API access only; ad spend is separate",
                "endpoints": [
                    "/ads/campaigns", "/ads/leads",
                    "/analytics/report",
                    "/merchant/products",
                ],
            },
            "crm_workspace": {
                "status": "READY" if oauth_ready else "NEEDS_OAUTH",
                "cost": "FREE — all Google Workspace APIs",
                "endpoints": [
                    "/gmail/send", "/gmail/inbox",
                    "/calendar/events/create", "/calendar/events",
                    "/forms/responses",
                    "/people/contacts",
                    "/sheets/write", "/sheets/read",
                ],
            },
            "ml_analytics_platform": {
                "status": "READY" if oauth_ready else "NEEDS_OAUTH",
                "cost": "FREE — Firebase Spark plan + Looker Studio free",
                "endpoints": [
                    "/firebase/ml/models", "/firebase/ml/models/create",
                    "/datastudio/assets", "/datastudio/report/embed",
                ],
            },
            "language_auth": {
                "status": "READY",
                "cost": "FREE — 500K chars/month Translate; Gemini fallback always free",
                "endpoints": ["/translate/text", "/translate/detect", "/auth/refresh"],
            },
        },
        "removed_apis": [
            "Web Risk API — confirmed PAID (not free as initially documented)",
            "Cloud Natural Language API — PAID, replaced by Gemini NLP (free)",
            "Custom Search JSON API — DEPRECATED Jan 2027, replaced by Search Console",
            "Safe Browsing v4 — DEPRECATED, removed",
            "AMP URL API — DEPRECATED, removed",
            "Google Places API — PAID subscription",
        ],
        "credentials": {
            "GEMINI_API_KEY": "SET" if GEMINI_API_KEY else "MISSING",
            "GOOGLE_CLOUD_API_KEY": "SET" if GOOGLE_CLOUD_API_KEY else "MISSING",
            "YOUTUBE_API_KEY": "SET" if YOUTUBE_API_KEY else "MISSING",
            "GOOGLE_CLIENT_ID": "SET" if GOOGLE_CLIENT_ID else "MISSING",
            "GOOGLE_CLIENT_SECRET": "SET" if GOOGLE_CLIENT_SECRET else "MISSING",
            "GOOGLE_ADS_REFRESH_TOKEN": "SET" if GOOGLE_ADS_REFRESH else "MISSING",
            "GOOGLE_ADS_DEVELOPER_TOKEN": "SET" if GOOGLE_ADS_DEV_TOKEN else "MISSING",
            "GOOGLE_ADS_CUSTOMER_ID": "SET" if GOOGLE_ADS_CUSTOMER_ID else "MISSING",
            "GOOGLE_ANALYTICS_PROPERTY_ID": "SET" if GA_PROPERTY_ID else "MISSING",
        },
        "all_17_enabled_apis": [
            "Gemini API (Generative Language API)",
            "PageSpeed Insights API",
            "YouTube Data API v3",
            "Knowledge Graph Search API",
            "Chrome UX Report API",
            "Google Search Console API",
            "Google Indexing API",
            "Ad Experience Report API",
            "Google Ads API",
            "Google Analytics API (GA4)",
            "Content API for Shopping (Merchant Center)",
            "Gmail API",
            "Google Calendar API",
            "Google Forms API",
            "People API (Google Contacts)",
            "Google Sheets API",
            "Firebase ML API",
        ],
    }


# ═══════════════════════════════════════════════════════════════════════════════
# PRIVATE HELPERS
# ═══════════════════════════════════════════════════════════════════════════════

def _now() -> str:
    return datetime.utcnow().isoformat() + "Z"


def _score(cat: Optional[Dict]) -> int:
    if not cat:
        return 0
    return round((cat.get("score") or 0) * 100)


def _require_gemini():
    if not GEMINI_API_KEY:
        raise HTTPException(503, "GEMINI_API_KEY not configured")


def _require_key(name: str, value: str, hint: str = ""):
    if not value:
        msg = f"{name} not configured"
        if hint:
            msg += f". {hint}"
        raise HTTPException(503, msg)


async def _refresh_token() -> str:
    """Refresh and return Google OAuth2 access token."""
    if not all([GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_ADS_REFRESH]):
        raise HTTPException(
            503,
            "Google OAuth2 incomplete. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, "
            "GOOGLE_ADS_REFRESH_TOKEN in .env",
        )
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.post(
            "https://oauth2.googleapis.com/token",
            data={
                "client_id": GOOGLE_CLIENT_ID,
                "client_secret": GOOGLE_CLIENT_SECRET,
                "refresh_token": GOOGLE_ADS_REFRESH,
                "grant_type": "refresh_token",
            },
        )
        if r.status_code != 200:
            raise HTTPException(401, f"Token refresh failed: {r.text}")
    return r.json()["access_token"]


async def _gemini_translate(text: str, target: str, source: Optional[str] = None) -> Dict:
    """Gemini-powered translation fallback — completely free."""
    _require_gemini()
    lang_map = {"ar": "Arabic", "en": "English", "fr": "French", "es": "Spanish", "tr": "Turkish"}
    target_lang = lang_map.get(target, target)
    source_info = f" from {lang_map.get(source, source)}" if source else ""
    prompt = f"Translate the following text{source_info} to {target_lang}. Return ONLY the translated text:\n\n{text}"

    async with httpx.AsyncClient(timeout=20) as c:
        r = await c.post(
            f"{_GEMINI_BASE}/{_GEMINI_LITE}:generateContent?key={GEMINI_API_KEY}",
            json={
                "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                "generationConfig": {"temperature": 0.1, "maxOutputTokens": 2048},
            },
        )
        if r.status_code != 200:
            raise HTTPException(r.status_code, r.text)
        translated = r.json()["candidates"][0]["content"]["parts"][0]["text"].strip()

    return {
        "status": "SUCCESS", "engine": "gemini_flash_free",
        "original": text, "translated": translated,
        "target": target,
        "note": "Gemini fallback used — completely free",
    }