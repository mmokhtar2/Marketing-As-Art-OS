from fastapi import APIRouter, HTTPException
from openai import OpenAI
from app.core.config import settings

router = APIRouter()

# Setup NVIDIA Client using the Pinned Key
ai_client = OpenAI(
    base_url=settings.NVIDIA_URL,
    api_key=settings.NVIDIA_API_KEY
)

@router.post("/")
async def get_dashboard_strategy(payload: dict):
    return {
        "status": "DNA Mapped. Zero Variance.",
        "brand_id": payload.get("brand_id", "MAA-ALPHA"),
        "velocity": "Blitzscale Active"
    }

@router.post("/execute")
async def execute_strategy():
    try:
        completion = ai_client.chat.completions.create(
            model="meta/llama-3.3-70b-instruct",
            messages=[{"role": "user", "content": "Generate a 30-day blitzscaling roadmap to 25k users using Production by Math protocol."}],
            temperature=0.2,
            max_tokens=1024
        )
        return {"roadmap": completion.choices[0].message.content}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))