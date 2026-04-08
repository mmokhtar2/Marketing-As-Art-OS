import json
from openai import OpenAI
from app.core.config import settings
from app.services.supabase_client import db

client = OpenAI(base_url="https://integrate.api.nvidia.com/v1", api_key=settings.NVIDIA_API_KEY)

async def run_maa_strategy(brand_id: str):
    res = db.table("brand_dna").select("*").eq("id", brand_id).single().execute()
    dna = res.data

    prompt = f"""
    System: Marketing As Art Strategy Engine
    Goal: Achieve {settings.SEED_TARGET} Seed Round.
    Brand: {dna['brand_name']}
    Mission: {dna['mission_statement']}
    
    Task: Generate a 6-month growth roadmap focusing on:
    1. Positioning & Differentiation.
    2. Channel Strategy (SEO/Social/Ads).
    3. Estimated Budget Allocation.
    
    Return ONLY JSON with keys: "roadmap", "positioning", "budget_split".
    """

    response = client.chat.completions.create(
        model="meta/llama-3.3-70b-instruct",
        messages=[{"role": "user", "content": prompt}],
        response_format={ "type": "json_object" }
    )
    
    return json.loads(response.choices[0].message.content)