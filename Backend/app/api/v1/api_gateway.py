import os
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import Optional, List

from app.core.auth import get_current_user

# IMPORTING THE 5 CORE ENGINES
from app.engines.content import content_engine
from app.engines.intelligence import intelligence_engine
from app.engines.persona_engine import persona_engine
from app.engines.prediction import prediction_engine
from app.engines.strategy import strategy_engine

router = APIRouter()

# Security audit fix (2026-08-22): this file previously "authenticated"
# every endpoint by comparing an `X-MAA-Access-Key` header against a
# hardcoded constant (MAA_INTERNAL_KEY) checked into source. That is not
# an authentication or authorization mechanism at all:
#   - it's a single shared secret, so it identifies no individual caller
#     and cannot be bound to a tenant/brand -- every request looked
#     identical to every other request that knew the string;
#   - it was a *Supabase anonymous/publishable JWT*, not a private secret
#     -- publishable/anon keys are designed to be exposed client-side, so
#     this "internal handshake" was effectively public;
#   - being a literal in the source file, it's visible to anyone with
#     repo access and rotates only by a code deploy.
# Every endpoint now requires a real authenticated session via
# `Depends(get_current_user)` (the same dependency used throughout
# main.py and zone10_11.py), and `/persona/{brand_id}` -- the one
# endpoint here that operates on a specific tenant's data -- additionally
# verifies the caller owns that brand before returning anything, using
# the same businesses.user_id ownership check used elsewhere in this
# codebase. `verify_access()` / `MAA_INTERNAL_KEY` / the
# `x_maa_access_key` header are removed outright rather than kept as a
# fallback, since a hardcoded shared secret left in place as an
# alternate path is itself the vulnerability.


# Brand ownership table. `businesses` is legacy and never written; the live
# join table carrying (id, user_id) is `brands`. Kept in sync with
# main.py BRAND_TABLE via the same env var so there is one switch.
BRAND_TABLE = os.getenv("BRAND_OWNERSHIP_TABLE", "brands")

async def _verify_brand_ownership(brand_id: str, current_user: dict) -> None:
    """Raise 404 if brand_id doesn't exist, 403 if current_user doesn't own it."""
    # Same defect as zone10_11._verify_brand_ownership had: `.single()` RAISES
    # on zero rows rather than returning empty, so the 404 below was
    # unreachable and an unknown brand produced a bare HTTP 500. `.limit(1)`
    # returns an empty list, so the intended 404/403 branches actually run.
    from app.services.supabase_client import db
    try:
        res = db.table(BRAND_TABLE).select("user_id").eq("id", brand_id).limit(1).execute()
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Datastore unavailable") from exc
    row = (res.data or [None])[0]
    if not row:
        raise HTTPException(status_code=404, detail="Brand not found")
    if row.get("user_id") != current_user["id"]:
        raise HTTPException(status_code=403, detail="You do not have access to this brand")


# --- DATA MODELS ---
class StrategyRequest(BaseModel):
    brand_goals: str

class PredictionRequest(BaseModel):
    budget: float

class ContentRequest(BaseModel):
    platform: str
    prompt: str
    # v2 optional fields
    brand_name: Optional[str] = "MAA OS"
    campaign_context: Optional[str] = None

class CampaignRequest(BaseModel):
    brand_name: str
    campaign_brief: str
    platforms: Optional[List[str]] = None          # default: all 4
    posts_per_platform: Optional[int] = 5

class LetterheadRequest(BaseModel):
    brand_name: str
    document_title: str
    sections: List[dict]                            # [{"heading": str, "body": str}]

# FIX: CompetitorEntry matches what the SWOT frontend sends
class CompetitorEntry(BaseModel):
    name: str
    url: Optional[str] = None
    screenshot_b64: Optional[str] = None

# FIX: IntelligenceRequest now accepts full competitor objects
#      (old single competitor_url kept as optional for legacy callers)
class IntelligenceRequest(BaseModel):
    competitors: Optional[List[CompetitorEntry]] = None
    competitor_url: Optional[str] = None   # legacy — kept for backwards compat
    brand_name: Optional[str] = "My Brand"
    industry: Optional[str] = "General"
    include_visual_analysis: Optional[bool] = False
    models: Optional[dict] = None

    class Config:
        extra = "ignore"   # ignore any unknown fields from frontend


# --- GATEWAY ENDPOINTS ---
@router.post("/strategy")
async def generate_strategy(
    request: StrategyRequest,
    current_user: dict = Depends(get_current_user),
):
    result = strategy_engine.generate_roadmap(request.brand_goals)
    return {"status": "SUCCESS", "data": result}

@router.post("/predict")
async def run_prediction(
    request: PredictionRequest,
    current_user: dict = Depends(get_current_user),
):
    result = prediction_engine.calculate_simulation(request.budget)
    return {"status": "SUCCESS", "data": result}

@router.post("/content")
async def generate_content(
    request: ContentRequest,
    current_user: dict = Depends(get_current_user),
):
    result = content_engine.generate_copy(request.platform, request.prompt)
    return {"status": "SUCCESS", "data": result}

@router.post("/content/campaign")
async def generate_campaign(
    request: CampaignRequest,
    current_user: dict = Depends(get_current_user),
):
    """Generate a full multi-platform content campaign."""
    result = content_engine.generate_campaign(
        brand_name=request.brand_name,
        campaign_brief=request.campaign_brief,
        platforms=request.platforms,
        posts_per_platform=request.posts_per_platform or 5,
    )
    return {"status": "SUCCESS", "data": result}

@router.post("/content/letterhead")
async def generate_letterhead(
    request: LetterheadRequest,
    current_user: dict = Depends(get_current_user),
):
    """Generate a branded MAA OS letterhead PDF/HTML document."""
    result = content_engine.generate_letterhead_pdf(
        brand_name=request.brand_name,
        document_title=request.document_title,
        content_sections=request.sections,
    )
    return {"status": "SUCCESS", "data": result}

@router.post("/intelligence/swot")
async def run_swot(
    request: IntelligenceRequest,
    current_user: dict = Depends(get_current_user),
):
    # Build a unified competitor list regardless of which format was sent
    if request.competitors:
        # New format: list of CompetitorEntry objects from SWOT frontend
        competitors = [c.dict() for c in request.competitors]
    elif request.competitor_url:
        # Legacy format: single URL string — wrap it into the new shape
        competitors = [{"name": request.competitor_url, "url": request.competitor_url}]
    else:
        raise HTTPException(status_code=400, detail="Provide competitors or competitor_url")

    result = intelligence_engine.run_swot(
        competitors=competitors,
        brand_name=request.brand_name,
        industry=request.industry,
        include_visual_analysis=request.include_visual_analysis,
    )
    return {"status": "SUCCESS", "data": result}

@router.get("/persona/{brand_id}")
async def get_persona(
    brand_id: str,
    current_user: dict = Depends(get_current_user),
):
    """
    Audit fix: previously gated only by the shared hardcoded key, with the
    path parameter flowing straight into a query that returned the first
    `brands` row matching `.eq("id", brand_id)` -- any caller who knew (or
    guessed/enumerated) a brand_id could read another tenant's brand DNA.
    Now requires an authenticated session and verifies current_user owns
    brand_id before calling into persona_engine.
    """
    await _verify_brand_ownership(brand_id, current_user)
    result = persona_engine.get_brand_dna(brand_id)
    return {"status": "SUCCESS", "data": result}