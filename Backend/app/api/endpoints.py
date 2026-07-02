from fastapi import APIRouter, HTTPException
import requests
from app.engines.strategy import run_maa_strategy
from app.engines.intelligence import update_the_ladder
from app.engines.persona_engine import generate_personas
from app.engines.prediction import calculate_forecast
from app.engines.content import generate_maa_content
from app.core.config import settings
from app.models.schema import VisionAnalysisRequest

router = APIRouter()

# NVIDIA Configuration from API Codes.docx [cite: 447, 480]
NVIDIA_API_KEY = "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"
INVOKE_URL = "https://integrate.api.nvidia.com/v1/chat/completions"

@router.post("/vision/analyze")
async def analyze_vision_creative(request: VisionAnalysisRequest):
    """
    Evaluates both images and video (Reels/TikToks) using Llama-3.2-90b-Vision.
    """
    # System prompt forces JSON output to prevent the "non-JSON" error seen in screenshots
    prompt = (
        f"Analyze this {request.media_type} for a marketing campaign. "
        "Return STRICT JSON with keys: design_quality_score (1-10), engagement_prediction, "
        "brand_alignment, visual_hierarchy, color_effectiveness, text_readability, "
        "cta_effectiveness, improvements (list), overall_verdict."
    )

    payload = {
        "model": "meta/llama-3.2-90b-vision-instruct",
        "messages": [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": prompt},
                    {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{request.image_base64}"}}
                ]
            }
        ],
        "max_tokens": 1024,
        "temperature": 0.2,
        "response_format": {"type": "json_object"}
    }

    headers = {
        "Authorization": f"Bearer {NVIDIA_API_KEY}",
        "Accept": "application/json"
    }

    try:
        response = requests.post(INVOKE_URL, headers=headers, json=payload)
        return response.json()
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# --- EXISTING ROUTES ---
@router.post("/generate-personas")
async def trigger_persona_gen():
    return await generate_personas(settings.MAA_BRAND_ID)

@router.post("/intelligence/sync")
async def sync_competitor_data():
    return await update_the_ladder(settings.MAA_BRAND_ID)

@router.post("/strategy")
async def trigger_strategy():
    return await run_maa_strategy(settings.MAA_BRAND_ID)

@router.get("/simulator/predict")
async def get_prediction(budget: float = 1000.0, conversion: float = 2.5):
    return await calculate_forecast(budget, conversion)

@router.post("/content/generate")
async def trigger_content_gen(platform: str = "Instagram"):
    return await generate_maa_content(settings.MAA_BRAND_ID, platform)

@router.get("/status")
async def get_system_status():
    return {
        "status": "Online", 
        "platform": "Shopping As Art",
        "founder": "Founder/CEO",
        "engines": ["Strategy", "Intelligence", "Persona", "Prediction", "Content"]
    }