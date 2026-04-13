from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel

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

class IntelligenceRequest(BaseModel):
    competitor_url: str

def verify_access(key: str):
    if key != MAA_INTERNAL_KEY:
        raise HTTPException(status_code=403, detail="UNAUTHORIZED_NEURAL_ACCESS")

# --- GATEWAY ENDPOINTS ---
@router.post("/strategy")
async def generate_strategy(request: StrategyRequest, x_maa_access_key: str = Header(None)):
    verify_access(x_maa_access_key)
    result = strategy_engine.generate_roadmap(request.brand_goals)
    return {"status": "SUCCESS", "data": result}

@router.post("/predict")
async def run_prediction(request: PredictionRequest, x_maa_access_key: str = Header(None)):
    verify_access(x_maa_access_key)
    result = prediction_engine.calculate_simulation(request.budget)
    return {"status": "SUCCESS", "data": result}

@router.post("/content")
async def generate_content(request: ContentRequest, x_maa_access_key: str = Header(None)):
    verify_access(x_maa_access_key)
    result = content_engine.generate_copy(request.platform, request.prompt)
    return {"status": "SUCCESS", "data": result}

@router.post("/intelligence/swot")
async def run_swot(request: IntelligenceRequest, x_maa_access_key: str = Header(None)):
    verify_access(x_maa_access_key)
    result = intelligence_engine.run_swot(request.competitor_url)
    return {"status": "SUCCESS", "data": result}

@router.get("/persona/{brand_id}")
async def get_persona(brand_id: str, x_maa_access_key: str = Header(None)):
    verify_access(x_maa_access_key)
    result = persona_engine.get_brand_dna(brand_id)
    return {"status": "SUCCESS", "data": result}