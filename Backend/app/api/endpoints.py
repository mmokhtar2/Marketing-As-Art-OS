from fastapi import APIRouter
from app.engines.strategy import run_maa_strategy
from app.engines.intelligence import update_the_ladder
from app.engines.persona_engine import generate_personas
from app.engines.prediction import calculate_forecast
from app.engines.content import generate_maa_content
from app.core.config import settings

router = APIRouter()

# --- PHASE 1.0: INGESTION (SHOPPING AS ART ONBOARDING) ---

@router.post("/generate-personas")
async def trigger_persona_gen():
    # Automatically uses your verified Brand ID from .env
    return await generate_personas(settings.MAA_BRAND_ID)

@router.post("/intelligence/sync")
async def sync_competitor_data():
    # Syncs 'The Ladder' rankings for your Dubai Government/RTA context
    return await update_the_ladder(settings.MAA_BRAND_ID)

# --- PHASE 2.0: MANAGEMENT (THE CORE HUB) ---

@router.post("/strategy")
async def trigger_strategy():
    # Generates the $1.2M Seed Round roadmap
    return await run_maa_strategy(settings.MAA_BRAND_ID)

@router.get("/simulator/predict")
async def get_prediction(budget: float = 1000.0, conversion: float = 2.5):
    # What-If Simulator logic for the 30% fashion return crisis
    return await calculate_forecast(budget, conversion)

# --- PHASE 3.0: EXECUTION (CONTENT AUTOMATION) ---

@router.post("/content/generate")
async def trigger_content_gen(platform: str = "Instagram"):
    # Generates assets for 'Shopping As Art'
    return await generate_maa_content(settings.MAA_BRAND_ID, platform)

@router.get("/status")
async def get_system_status():
    return {
        "status": "Online", 
        "platform": "Shopping As Art",
        "founder": "Founder/CEO",
        "engines": ["Strategy", "Intelligence", "Persona", "Prediction", "Content"]
    }