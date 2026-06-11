from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel
from typing import Optional, List

# IMPORTING THE 5 CORE ENGINES
from app.engines.content import content_engine
from app.engines.intelligence import intelligence_engine
from app.engines.persona_engine import persona_engine
from app.engines.prediction import prediction_engine
from app.engines.strategy import strategy_engine

router = APIRouter()

# HARDCODED SECURITY HANDSHAKE
MAA_INTERNAL_KEY = "sb_publishable_eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ0cWJzdnp3Y3dudm9ueW9iZ21uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNTY1MjUsImV4cCI6MjA4ODgzMjUyNX0.GAP2SOnyOA1zSjhWKEi-N7OqVRkJDobj7HSO3fKvzuE"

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

def verify_access(key: str):
    if key != MAA_INTERNAL_KEY:
        raise HTTPException(status_code=403, detail="UNAUTHORIZED_NEURAL_ACCESS")

# --- GATEWAY ENDPOINTS ---
@router.post("/strategy")
async def generate_strategy(
    request: StrategyRequest,
    x_maa_access_key: str = Header(None)
):
    verify_access(x_maa_access_key)
    result = strategy_engine.generate_roadmap(request.brand_goals)
    return {"status": "SUCCESS", "data": result}

@router.post("/predict")
async def run_prediction(
    request: PredictionRequest,
    x_maa_access_key: str = Header(None)
):
    verify_access(x_maa_access_key)
    result = prediction_engine.calculate_simulation(request.budget)
    return {"status": "SUCCESS", "data": result}

@router.post("/content")
async def generate_content(
    request: ContentRequest,
    x_maa_access_key: str = Header(None)
):
    verify_access(x_maa_access_key)
    result = content_engine.generate_copy(request.platform, request.prompt)
    return {"status": "SUCCESS", "data": result}

@router.post("/content/campaign")
async def generate_campaign(
    request: CampaignRequest,
    x_maa_access_key: str = Header(None)
):
    """Generate a full multi-platform content campaign."""
    verify_access(x_maa_access_key)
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
    x_maa_access_key: str = Header(None)
):
    """Generate a branded MAA OS letterhead PDF/HTML document."""
    verify_access(x_maa_access_key)
    result = content_engine.generate_letterhead_pdf(
        brand_name=request.brand_name,
        document_title=request.document_title,
        content_sections=request.sections,
    )
    return {"status": "SUCCESS", "data": result}

@router.post("/intelligence/swot")
async def run_swot(
    request: IntelligenceRequest,
    x_maa_access_key: str = Header(None)
):
    verify_access(x_maa_access_key)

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
    x_maa_access_key: str = Header(None)
):
    verify_access(x_maa_access_key)
    result = persona_engine.get_brand_dna(brand_id)
    return {"status": "SUCCESS", "data": result}