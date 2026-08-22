import logging
import os
from typing import Optional
from urllib.parse import urlparse

import jwt
from fastapi import APIRouter, Depends, Header, HTTPException
from apify_client import ApifyClient
from pydantic import BaseModel, field_validator

logger = logging.getLogger("maa.intelligence")

router = APIRouter()

# UPDATED: Using Apify Token from API Codes.docx
APIFY_TOKEN = os.getenv("APIFY_API_TOKEN", "")  # Day 3.4 fix: was a hardcoded leaked token
client = ApifyClient(APIFY_TOKEN)

# Auth configuration (mirrors the same pattern used in payments.py / vision.py /
# strategy.py; if this codebase already has a shared
# `get_authenticated_user_id` dependency, import that instead of
# duplicating it here — see the standing recommendation to consolidate
# these into one shared module, e.g. app/core/auth.py).
SUPABASE_JWT_SECRET = os.environ.get("SUPABASE_JWT_SECRET")
SUPABASE_JWT_AUDIENCE = os.environ.get("SUPABASE_JWT_AUDIENCE", "authenticated")
SUPABASE_JWT_ALGORITHMS = ["HS256"]


# ── Authentication dependency ──────────────────────────────────────────────
async def get_authenticated_user_id(
    authorization: Optional[str] = Header(None, alias="authorization"),
) -> str:
    """
    Verifies a Supabase-issued access token and returns the caller's user id
    (the JWT `sub` claim). This is the only accepted source of caller
    identity — there is no fallback to an unauthenticated path, and a
    missing/misconfigured secret fails closed rather than allowing access.
    """
    if not SUPABASE_JWT_SECRET:
        logger.error("[intelligence] SUPABASE_JWT_SECRET is not configured")
        raise HTTPException(500, detail={"error": "auth_not_configured"})

    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, detail={"error": "unauthenticated",
                                         "reason": "missing_bearer_token"})

    token = authorization.split(" ", 1)[1].strip()
    try:
        claims = jwt.decode(
            token,
            SUPABASE_JWT_SECRET,
            algorithms=SUPABASE_JWT_ALGORITHMS,
            audience=SUPABASE_JWT_AUDIENCE,
        )
    except jwt.ExpiredSignatureError:
        raise HTTPException(401, detail={"error": "unauthenticated",
                                         "reason": "token_expired"})
    except jwt.InvalidTokenError:
        raise HTTPException(401, detail={"error": "unauthenticated",
                                         "reason": "invalid_token"})

    uid = claims.get("sub")
    if not uid:
        raise HTTPException(401, detail={"error": "unauthenticated",
                                         "reason": "token_missing_subject"})
    return uid


class ScrapeCompetitorRequest(BaseModel):
    url: str

    @field_validator("url")
    @classmethod
    def _validate_target_url(cls, v: str) -> str:
        v = (v or "").strip()
        if not v:
            raise ValueError("url must not be empty")
        parsed = urlparse(v)
        if parsed.scheme not in ("http", "https"):
            raise ValueError("url must use http or https")
        if not parsed.netloc:
            raise ValueError("url must include a host")
        return v


@router.post("/scrape-competitor")
async def scrape_competitor(
    payload: ScrapeCompetitorRequest,
    uid: str = Depends(get_authenticated_user_id),
):
    url = payload.url
    try:
        logger.info(f"[intelligence] scrape_competitor user={uid} url={url}")

        # Check if target is LinkedIn to apply specialized scraping bypass
        is_linkedin = "linkedin.com" in url.lower()

        run_input = {
            "startUrls": [{"url": url}],
            "maxPagesPerCrawl": 5,
            "crawlerType": "playwright:firefox",
            # Optimization for LinkedIn content evaluation
            "useSitemaps": False if is_linkedin else True,
            "proxyConfiguration": {"useApifyProxy": True}
        }

        run = client.actor("apify/website-content-crawler").call(run_input=run_input)

        results = []
        for item in client.dataset(run["defaultDatasetId"]).iterate_items():
            # Filter to ensure we capture meaningful text for LinkedIn posts/ads
            text_content = item.get("text", "")
            if len(text_content) > 20:
                results.append({"text": text_content, "url": item.get("url", "")})

        return {"status": "success", "data": results}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Scraper Offline: {str(e)}")


# NOTE — beyond the scope of the reported issue but worth flagging:
# 1. Authentication stops anonymous callers, but any authenticated user can
#    still trigger unlimited paid Apify runs — there's no per-user rate
#    limit or entitlement/quota check here, same gap noted in vision.py and
#    strategy.py.
# 2. `url` is now validated to be http(s) with a host, which rejects
#    obviously malformed input (file://, javascript:, empty netloc, etc.)
#    before it reaches Apify. It does NOT restrict which hosts can be
#    crawled — if "competitor" targets are meant to come from a controlled
#    list rather than arbitrary attacker-supplied URLs, consider validating
#    `url`'s host against brand-owned competitor records instead of
#    accepting any URL from any authenticated caller.