import os
import base64
import json
import httpx
from datetime import datetime
from typing import Optional, List

from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from dotenv import load_dotenv
from openai import OpenAI
from supabase import create_client, Client

load_dotenv()

# ─────────────────────────────────────────────
# CONFIG
# ─────────────────────────────────────────────
NVIDIA_API_KEY  = os.getenv("NVIDIA_API_KEY")
SUPABASE_URL    = os.getenv("NEXT_PUBLIC_SUPABASE_URL")
SUPABASE_ANON   = os.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY")
SUPABASE_SECRET = os.getenv("SUPABASE_SECRET_KEY")
BRAND_ID        = os.getenv("BRAND_ID", "6872580a-993d-4c3d-986c-2f95c10214a1")

# ─────────────────────────────────────────────
# CLIENTS
# ─────────────────────────────────────────────
try:
    nvidia_client = OpenAI(
        base_url="https://integrate.api.nvidia.com/v1",
        api_key=NVIDIA_API_KEY
    )
    db_key = SUPABASE_SECRET or SUPABASE_ANON
    supabase: Client = create_client(SUPABASE_URL, db_key)
    print("✅ NVIDIA + Supabase clients initialized")
except Exception as e:
    print(f"❌ Client init error: {e}")

# ─────────────────────────────────────────────
# APP
# ─────────────────────────────────────────────
app = FastAPI(title="MAA Neural OS", version="7.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "https://marketing-as-art-os.vercel.app",
        "https://*.vercel.app",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─────────────────────────────────────────────
# REQUEST MODELS
# ─────────────────────────────────────────────
class BrandDNARequest(BaseModel):
    brand_name: str
    industry: str
    tone: str
    colors: Optional[str] = ""
    product_service: str
    target_market: str
    user_id: Optional[str] = None

class AudienceRequest(BaseModel):
    industry: str
    product_service: str
    target_description: str
    user_id: Optional[str] = None

class StrategyRequest(BaseModel):
    brand_name: str
    industry: str
    budget: str
    goals: str
    channels: Optional[str] = "Instagram, TikTok, LinkedIn"
    timeframe: Optional[str] = "90 days"
    user_id: Optional[str] = None

class ContentRequest(BaseModel):
    platform: str
    brand_voice: str
    product_service: str
    campaign_goal: str
    quantity: Optional[int] = 3
    user_id: Optional[str] = None

class CompetitorRequest(BaseModel):
    competitors: List[str]
    brand_name: str
    industry: str
    user_id: Optional[str] = None

class SentimentRequest(BaseModel):
    brand_name: str
    industry: str
    recent_mentions: Optional[str] = ""
    user_id: Optional[str] = None

class ForecastRequest(BaseModel):
    budget: str
    channels: str
    posting_frequency: str
    audience_size: str
    current_revenue: Optional[str] = "0"
    user_id: Optional[str] = None

class VisionRequest(BaseModel):
    image_base64: str
    context: Optional[str] = "marketing creative"
    user_id: Optional[str] = None

class ChatRequest(BaseModel):
    message: str
    brand_context: Optional[str] = ""
    history: Optional[List[dict]] = []
    user_id: Optional[str] = None

class AutomationRequest(BaseModel):
    campaign_name: str
    goals: str
    budget: str
    platforms: str
    start_date: Optional[str] = ""
    user_id: Optional[str] = None

class EvolutionRequest(BaseModel):
    strategy_a: str
    strategy_b: str
    user_id: Optional[str] = None

# NEW REQUEST MODELS
class DeepResearchRequest(BaseModel):
    query: str
    brand_name: Optional[str] = ""
    industry: Optional[str] = ""
    depth: Optional[str] = "deep"  # shallow or deep
    user_id: Optional[str] = None

class ContentModerationRequest(BaseModel):
    content: str
    platform: Optional[str] = "general"
    user_id: Optional[str] = None

class ImageGenerationRequest(BaseModel):
    prompt: str
    brand_name: Optional[str] = ""
    style: Optional[str] = "professional marketing ad"
    width: Optional[int] = 1024
    height: Optional[int] = 1024
    user_id: Optional[str] = None

class QuickTaskRequest(BaseModel):
    task: str
    context: Optional[str] = ""
    user_id: Optional[str] = None

class TTSRequest(BaseModel):
    text: str
    language: Optional[str] = "en"
    user_id: Optional[str] = None

# Legacy
class MissionRequest(BaseModel):
    name: str
    platform: str
    objective: str
    model_choice: str = "meta/llama-3.3-70b-instruct"

class ChatCompletionRequest(BaseModel):
    model: str
    messages: list
    temperature: Optional[float] = 0.7

# ─────────────────────────────────────────────
# HELPERS
# ─────────────────────────────────────────────
def log_event(event_type: str, content: str, status: str, user_id: str = None):
    try:
        supabase.table("logs").insert({
            "event_type": event_type,
            "content": content[:500],
            "status": status,
            "brand_id": BRAND_ID,
            "user_id": user_id,
            "timestamp": datetime.now().isoformat()
        }).execute()
    except Exception as e:
        print(f"Log skip: {e}")

def call_nvidia(model: str, messages: list, temperature: float = 0.3,
                max_tokens: int = 1024, stream: bool = False, extra_body: dict = None):
    kwargs = dict(model=model, messages=messages, temperature=temperature,
                  max_tokens=max_tokens, stream=stream)
    if extra_body:
        kwargs["extra_body"] = extra_body
    return nvidia_client.chat.completions.create(**kwargs)

def parse_json_response(text: str) -> dict:
    try:
        clean = text.strip()
        if "```json" in clean:
            clean = clean.split("```json")[1].split("```")[0]
        elif "```" in clean:
            clean = clean.split("```")[1].split("```")[0]
        return json.loads(clean.strip())
    except Exception:
        return {"raw_response": text}

# ─────────────────────────────────────────────
# HEALTH
# ─────────────────────────────────────────────
@app.api_route("/", methods=["GET", "HEAD"])
async def root():
    return {"status": "Online", "engine": "MAA Neural OS", "version": "7.0.0"}

@app.get("/health")
async def health():
    return {
        "status": "ok",
        "service": "MAA Backend",
        "nvidia_ready": bool(NVIDIA_API_KEY),
        "supabase_ready": bool(SUPABASE_URL),
        "models": {
            "strategy": "openai/gpt-oss-120b",
            "content": "z-ai/glm4.7",
            "competitor": "deepseek-ai/deepseek-v3.2",
            "research": "nvidia/nemotron-3-super-120b-a12b",
            "vision": "meta/llama-3.2-90b-vision-instruct",
            "image_gen": "black-forest-labs/flux.1-kontext-dev",
            "safety": "nvidia/llama-3.1-nemotron-safety-guard-8b-v3",
        },
        "timestamp": datetime.now().isoformat()
    }

# ─────────────────────────────────────────────
# 1. BRAND DNA → llama-3.3-70b-instruct
# ─────────────────────────────────────────────
@app.post("/api/brand/analyze")
async def analyze_brand(req: BrandDNARequest):
    prompt = f"""
You are a world-class brand strategist. Analyze this brand and return ONLY valid JSON.

Brand Name: {req.brand_name}
Industry: {req.industry}
Tone & Voice: {req.tone}
Brand Colors: {req.colors}
Product/Service: {req.product_service}
Target Market: {req.target_market}

Return this exact JSON structure:
{{
  "positioning_statement": "...",
  "brand_voice": "...",
  "tagline": "...",
  "key_differentiators": ["...", "...", "..."],
  "brand_archetype": "...",
  "tone_descriptors": ["...", "...", "..."],
  "target_persona_summary": "...",
  "competitive_advantage": "..."
}}
"""
    try:
        result = call_nvidia(
            model="meta/llama-3.3-70b-instruct",
            messages=[
                {"role": "system", "content": "You are a brand strategy expert. Always return valid JSON only."},
                {"role": "user", "content": prompt}
            ],
            temperature=0.3, max_tokens=1024
        )
        content = result.choices[0].message.content
        parsed = parse_json_response(content)
        try:
            supabase.table("businesses").upsert({
                "user_id": req.user_id, "brand_name": req.brand_name,
                "industry": req.industry, "brand_voice": req.tone,
                "target_market": req.target_market, "brand_dna": parsed,
                "updated_at": datetime.now().isoformat()
            }).execute()
        except Exception as db_e:
            print(f"DB save skip: {db_e}")
        log_event("brand_dna", f"Brand analyzed: {req.brand_name}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "brand_dna": parsed}
    except Exception as e:
        log_event("brand_dna", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))


# ─────────────────────────────────────────────
# 2. AUDIENCE PERSONAS → llama-3.3-70b-instruct
# ─────────────────────────────────────────────
@app.post("/api/audience/personas")
async def build_personas(req: AudienceRequest):
    prompt = f"""
Build 3 detailed marketing personas for this business. Return ONLY valid JSON.

Industry: {req.industry}
Product/Service: {req.product_service}
Target Description: {req.target_description}

Return this exact JSON structure:
{{
  "personas": [
    {{
      "name": "...", "age_range": "...", "occupation": "...", "income_level": "...",
      "pain_points": ["...", "..."], "goals": ["...", "..."],
      "preferred_platforms": ["...", "..."], "buying_behavior": "...",
      "content_preferences": "..."
    }}
  ]
}}
"""
    try:
        result = call_nvidia(
            model="meta/llama-3.3-70b-instruct",
            messages=[
                {"role": "system", "content": "You are an expert audience analyst. Return valid JSON only."},
                {"role": "user", "content": prompt}
            ],
            temperature=0.4, max_tokens=2048
        )
        parsed = parse_json_response(result.choices[0].message.content)
        log_event("audience", "Personas generated", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "personas": parsed}
    except Exception as e:
        log_event("audience", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))


# ─────────────────────────────────────────────
# 3. STRATEGY ENGINE → gpt-oss-120b
# ─────────────────────────────────────────────
@app.post("/api/strategy/generate")
async def generate_strategy(req: StrategyRequest):
    prompt = f"""
You are a Chief Marketing Strategist. Generate a complete marketing strategy. Return ONLY valid JSON.

Brand: {req.brand_name}
Industry: {req.industry}
Budget: {req.budget}
Goals: {req.goals}
Channels: {req.channels}
Timeframe: {req.timeframe}

Return this exact JSON structure:
{{
  "strategy_title": "...", "executive_summary": "...",
  "target_audience_profile": "...", "unique_value_proposition": "...",
  "channels": [
    {{"channel": "...", "budget_percent": 0, "weekly_posts": 0,
      "primary_goal": "...", "content_types": ["..."], "tactics": ["...", "..."]}}
  ],
  "content_mix": {{"educational": 0, "promotional": 0, "engagement": 0, "brand_story": 0}},
  "monthly_roadmap": [
    {{"month": 1, "focus": "...", "key_actions": ["...", "..."],
      "kpi_target": "...", "budget_split": "..."}}
  ],
  "budget_allocation": {{"paid_ads": "...", "content_creation": "...", "tools": "...", "influencer": "..."}},
  "kpi_targets": {{"reach": "...", "engagement_rate": "...", "conversions": "...",
                   "revenue_target": "...", "monthly_reach": "...", "leads_per_month": "...", "follower_growth": "..."}},
  "quick_wins": ["...", "..."],
  "risk_mitigation": ["...", "..."]
}}
"""
    try:
        result = call_nvidia(
            model="openai/gpt-oss-120b",
            messages=[
                {"role": "system", "content": "You are an expert CMO. Return valid JSON strategies only."},
                {"role": "user", "content": prompt}
            ],
            temperature=0.4, max_tokens=4096
        )
        parsed = parse_json_response(result.choices[0].message.content)
        try:
            supabase.table("strategies").insert({
                "user_id": req.user_id, "brand_name": req.brand_name,
                "strategy_data": parsed, "created_at": datetime.now().isoformat()
            }).execute()
        except Exception as db_e:
            print(f"DB save skip: {db_e}")
        log_event("strategy", f"Strategy generated for {req.brand_name}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "strategy": parsed}
    except Exception as e:
        log_event("strategy", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))


# ─────────────────────────────────────────────
# 4. CONTENT GENERATION → z-ai/glm4.7
# ─────────────────────────────────────────────
@app.post("/api/content/generate")
async def generate_content(req: ContentRequest):
    prompt = f"""
Generate {req.quantity} high-performing {req.platform} content pieces. Return ONLY valid JSON.

Brand Voice: {req.brand_voice}
Product/Service: {req.product_service}
Campaign Goal: {req.campaign_goal}
Platform: {req.platform}

Return this exact JSON structure:
{{
  "content_pieces": [
    {{
      "type": "post/ad/story", "caption": "...", "hashtags": ["...", "..."],
      "cta": "...", "best_posting_time": "...", "engagement_prediction": "high/medium/low"
    }}
  ]
}}
"""
    try:
        result = call_nvidia(
            model="z-ai/glm4.7",
            messages=[
                {"role": "system", "content": "You are an expert social media content creator. Return valid JSON only."},
                {"role": "user", "content": prompt}
            ],
            temperature=0.8, max_tokens=2048,
            extra_body={"chat_template_kwargs": {"enable_thinking": True, "clear_thinking": False}}
        )
        parsed = parse_json_response(result.choices[0].message.content)
        log_event("content", f"Content generated for {req.platform}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "content": parsed}
    except Exception as e:
        log_event("content", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))


# ─────────────────────────────────────────────
# 5. COMPETITOR ANALYSIS → deepseek-v3.2
# ─────────────────────────────────────────────
@app.post("/api/competitor/analyze")
async def analyze_competitors(req: CompetitorRequest):
    competitors_list = ", ".join(req.competitors[:2])  # max 2 for speed
    prompt = f"""
Analyze these competitors for {req.brand_name} in the {req.industry} industry.
Competitors: {competitors_list}
Return ONLY valid JSON.

Return this exact JSON structure:
{{
  "competitive_landscape": "...",
  "competitors": [
    {{"name": "...", "strengths": ["...", "..."], "weaknesses": ["...", "..."],
      "threat_level": "Critical/High/Medium/Low", "market_position": "...", "key_differentiator": "..."}}
  ],
  "opportunities": ["...", "..."], "threats": ["...", "..."],
  "recommended_positioning": "...", "counter_strategy": "..."
}}
"""
    try:
        result = call_nvidia(
            model="deepseek-ai/deepseek-v3.2",
            messages=[
                {"role": "system", "content": "You are a competitive intelligence analyst. Return valid JSON only."},
                {"role": "user", "content": prompt}
            ],
            temperature=0.3, max_tokens=3000,
            extra_body={"chat_template_kwargs": {"thinking": True}}
        )
        parsed = parse_json_response(result.choices[0].message.content)
        try:
            supabase.table("competitor_data").insert({
                "user_id": req.user_id, "brand_name": req.brand_name,
                "analysis": parsed, "created_at": datetime.now().isoformat()
            }).execute()
        except Exception as db_e:
            print(f"DB save skip: {db_e}")
        log_event("competitor", f"Competitors analyzed: {competitors_list}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "analysis": parsed}
    except Exception as e:
        log_event("competitor", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))


# ─────────────────────────────────────────────
# 6. SENTIMENT → llama-3.3-70b-instruct
# ─────────────────────────────────────────────
@app.post("/api/sentiment/score")
async def score_sentiment(req: SentimentRequest):
    prompt = f"""
Analyze brand sentiment for {req.brand_name} in the {req.industry} industry.
Recent mentions/context: {req.recent_mentions or 'No specific mentions — analyze general brand positioning.'}
Return ONLY valid JSON.

Return this exact JSON structure:
{{
  "sentiment_score": 0, "sentiment_label": "Positive/Neutral/Negative",
  "community_resonance": "...", "trust_index": "...",
  "emotional_drivers": ["...", "..."], "risk_signals": ["...", "..."],
  "opportunities": ["...", "..."], "recommended_actions": ["...", "..."]
}}
"""
    try:
        result = call_nvidia(
            model="meta/llama-3.3-70b-instruct",
            messages=[
                {"role": "system", "content": "You are a brand sentiment analyst. Return valid JSON only."},
                {"role": "user", "content": prompt}
            ],
            temperature=0.3, max_tokens=1024
        )
        parsed = parse_json_response(result.choices[0].message.content)
        log_event("sentiment", f"Sentiment scored: {req.brand_name}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "sentiment": parsed}
    except Exception as e:
        log_event("sentiment", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))


# ─────────────────────────────────────────────
# 7. FORECAST → gpt-oss-120b
# ─────────────────────────────────────────────
@app.post("/api/forecast/predict")
async def predict_forecast(req: ForecastRequest):
    prompt = f"""
Generate a 12-month marketing performance forecast. Return ONLY valid JSON.

Monthly Budget: {req.budget}
Channels: {req.channels}
Posting Frequency: {req.posting_frequency}
Current Audience Size: {req.audience_size}
Current Monthly Revenue: {req.current_revenue}

Return this exact JSON structure:
{{
  "monthly_projections": [
    {{"month": 1, "reach": 0, "engagement": 0, "conversions": 0, "revenue": 0, "growth_rate": "..."}}
  ],
  "12_month_summary": {{"total_reach": 0, "avg_engagement_rate": "...", "projected_revenue": 0, "roi_estimate": "..."}},
  "key_growth_drivers": ["...", "..."], "risk_factors": ["...", "..."], "confidence_score": "..."
}}
"""
    try:
        result = call_nvidia(
            model="openai/gpt-oss-120b",
            messages=[
                {"role": "system", "content": "You are a marketing forecasting expert. Return valid JSON only."},
                {"role": "user", "content": prompt}
            ],
            temperature=0.2, max_tokens=4096
        )
        parsed = parse_json_response(result.choices[0].message.content)
        try:
            supabase.table("predictions").insert({
                "user_id": req.user_id, "forecast_data": parsed,
                "created_at": datetime.now().isoformat()
            }).execute()
        except Exception as db_e:
            print(f"DB save skip: {db_e}")
        log_event("forecast", "Forecast generated", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "forecast": parsed}
    except Exception as e:
        log_event("forecast", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))


# ─────────────────────────────────────────────
# 8. VISION LAB → llama-3.2-90b-vision-instruct
# ─────────────────────────────────────────────
@app.post("/api/vision/analyze")
async def analyze_vision(req: VisionRequest):
    try:
        result = call_nvidia(
            model="meta/llama-3.2-90b-vision-instruct",
            messages=[{
                "role": "user",
                "content": [
                    {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{req.image_base64}"}},
                    {"type": "text", "text": f"""Analyze this marketing creative for: {req.context}
Return ONLY valid JSON:
{{
  "design_quality_score": 0, "engagement_prediction": "High/Medium/Low",
  "brand_alignment": "...", "visual_hierarchy": "...", "color_effectiveness": "...",
  "text_readability": "...", "cta_effectiveness": "...",
  "improvements": ["...", "...", "..."],
  "platform_suitability": {{"instagram": true, "tiktok": true, "linkedin": true, "facebook": true}},
  "overall_verdict": "..."
}}"""}
                ]
            }],
            temperature=0.3, max_tokens=1024
        )
        parsed = parse_json_response(result.choices[0].message.content)
        log_event("vision", "Image analyzed", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "analysis": parsed}
    except Exception as e:
        log_event("vision", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))


# ─────────────────────────────────────────────
# 9. AUTOMATION → llama-3.1-70b-instruct
# ─────────────────────────────────────────────
@app.post("/api/automation/create-sequence")
async def create_automation(req: AutomationRequest):
    prompt = f"""
Create a detailed marketing automation sequence. Return ONLY valid JSON.

Campaign: {req.campaign_name}
Goals: {req.goals}
Budget: {req.budget}
Platforms: {req.platforms}
Start Date: {req.start_date}

Return this exact JSON structure:
{{
  "sequence_name": "...", "total_duration": "...",
  "steps": [
    {{"step": 1, "day": 1, "action": "...", "platform": "...", "content_type": "...",
      "budget_allocation": "...", "trigger": "...", "success_metric": "..."}}
  ],
  "optimization_rules": ["...", "..."], "escalation_triggers": ["...", "..."]
}}
"""
    try:
        result = call_nvidia(
            model="meta/llama-3.1-70b-instruct",
            messages=[
                {"role": "system", "content": "You are a marketing automation expert. Return valid JSON only."},
                {"role": "user", "content": prompt}
            ],
            temperature=0.3, max_tokens=2048
        )
        parsed = parse_json_response(result.choices[0].message.content)
        log_event("automation", f"Sequence created: {req.campaign_name}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "sequence": parsed}
    except Exception as e:
        log_event("automation", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))


# ─────────────────────────────────────────────
# 10. AI CHAT → llama-3.3-70b-instruct (streaming)
# ─────────────────────────────────────────────
@app.post("/api/chat/message")
async def chat_message(req: ChatRequest):
    system_prompt = f"""You are the Marketing As Art AI Assistant — an expert marketing strategist embedded in the MAA OS platform.
You have deep knowledge of digital marketing, brand strategy, campaign optimization, and growth hacking.
Brand Context: {req.brand_context or 'No brand context provided yet.'}
Be concise, strategic, and actionable. Use data-driven insights when possible."""

    messages = [{"role": "system", "content": system_prompt}]
    if req.history:
        messages.extend(req.history[-10:])
    messages.append({"role": "user", "content": req.message})

    async def stream_response():
        try:
            completion = nvidia_client.chat.completions.create(
                model="meta/llama-3.3-70b-instruct",
                messages=messages, temperature=0.5, max_tokens=1024, stream=True
            )
            for chunk in completion:
                if chunk.choices and chunk.choices[0].delta.content is not None:
                    yield f"data: {json.dumps({'content': chunk.choices[0].delta.content})}\n\n"
            yield "data: [DONE]\n\n"
        except Exception as e:
            yield f"data: {json.dumps({'error': str(e)})}\n\n"

    log_event("chat", req.message[:100], "SUCCESS", req.user_id)
    return StreamingResponse(stream_response(), media_type="text/event-stream")


# ─────────────────────────────────────────────
# 11. EVOLUTION SCORING → nemotron-70b-reward
# ─────────────────────────────────────────────
@app.post("/api/optimize/score")
async def score_strategies(req: EvolutionRequest):
    try:
        result = call_nvidia(
            model="nvidia/llama-3.1-nemotron-70b-reward",
            messages=[
                {"role": "user", "content": req.strategy_a},
                {"role": "assistant", "content": req.strategy_b}
            ],
            temperature=0.1, max_tokens=512
        )
        score = result.choices[0].message.content
        log_event("evolution", "Strategy scored", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "reward_score": score}
    except Exception as e:
        log_event("evolution", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))


# ─────────────────────────────────────────────
# 12. LOGS
# ─────────────────────────────────────────────
@app.get("/api/logs")
async def get_logs(limit: int = 50, user_id: Optional[str] = None):
    try:
        query = supabase.table("logs").select("*").order("timestamp", desc=True).limit(limit)
        if user_id:
            query = query.eq("user_id", user_id)
        result = query.execute()
        return {"status": "SUCCESS", "logs": result.data}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ─────────────────────────────────────────────
# 13. MISSION LOGS
# ─────────────────────────────────────────────
@app.get("/api/mission-logs")
async def get_mission_logs(limit: int = 100, user_id: Optional[str] = None):
    try:
        query = supabase.table("logs").select("*")\
            .in_("event_type", ["strategy", "content", "brand_dna", "competitor",
                                "sentiment", "forecast", "automation", "vision", "chat"])\
            .order("timestamp", desc=True).limit(limit)
        if user_id:
            query = query.eq("user_id", user_id)
        result = query.execute()
        return {"status": "SUCCESS", "logs": result.data}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ═══════════════════════════════════════════════
# NEW ENDPOINTS — ADDED FROM NEW MODEL STACK
# ═══════════════════════════════════════════════

# ─────────────────────────────────────────────
# 14. DEEP RESEARCH → nemotron-3-super-120b-a12b
#     Powers: /intelligence (deep research mode), /swot (deep analysis)
#     Best for: Citation-backed competitor research, market intelligence reports
# ─────────────────────────────────────────────
@app.post("/api/research/deep")
async def deep_research(req: DeepResearchRequest):
    system = """You are an elite AI research agent with access to deep reasoning capabilities.
Perform comprehensive research and analysis. Provide citations and evidence-based conclusions.
Return detailed, actionable intelligence reports."""

    prompt = f"""
Perform {req.depth} research on the following query for {req.brand_name} in {req.industry}:

RESEARCH QUERY: {req.query}

Provide:
1. Executive summary (3-5 key findings)
2. Detailed analysis with supporting evidence
3. Market implications
4. Specific recommendations
5. Risk factors to watch

Be specific, data-driven, and actionable. Format as structured text with clear sections.
"""
    try:
        result = call_nvidia(
            model="nvidia/nemotron-3-super-120b-a12b",
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": prompt}
            ],
            temperature=0.3, max_tokens=4096
        )
        research_output = result.choices[0].message.content
        log_event("research", f"Deep research: {req.query[:100]}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "research": research_output, "model": "nemotron-3-super-120b-a12b"}
    except Exception as e:
        log_event("research", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))


# ─────────────────────────────────────────────
# 15. CONTENT MODERATION → llama-3.1-nemotron-safety-guard-8b-v3
#     Powers: /campaigns, /automation, /vision-lab (safety check before publish)
#     Best for: Blocking harmful/inappropriate content before it goes live
# ─────────────────────────────────────────────
@app.post("/api/safety/check")
async def check_content_safety(req: ContentModerationRequest):
    try:
        result = call_nvidia(
            model="nvidia/llama-3.1-nemotron-safety-guard-8b-v3",
            messages=[
                {"role": "system", "content": "You are a content safety classifier. Analyze content for harmful, inappropriate, or policy-violating material. Return a JSON safety assessment."},
                {"role": "user", "content": f"""Check this {req.platform} marketing content for safety:

CONTENT: {req.content}

Return ONLY valid JSON:
{{
  "is_safe": true/false,
  "safety_score": 0-100,
  "violations": [],
  "categories_flagged": [],
  "recommendation": "approve/review/reject",
  "reason": "..."
}}"""}
            ],
            temperature=0.1, max_tokens=512
        )
        parsed = parse_json_response(result.choices[0].message.content)
        log_event("safety", f"Content moderated for {req.platform}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "safety": parsed}
    except Exception as e:
        log_event("safety", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))


# ─────────────────────────────────────────────
# 16. IMAGE GENERATION → black-forest-labs/flux.1-kontext-dev
#     Powers: /vision-lab (Generate Creative tab)
#     Best for: Ad creative generation from product photos + text prompts
# ─────────────────────────────────────────────
@app.post("/api/image/generate")
async def generate_image(req: ImageGenerationRequest):
    try:
        full_prompt = f"{req.style} for {req.brand_name}: {req.prompt}"

        response = await httpx.AsyncClient(timeout=60.0).post(
            "https://integrate.api.nvidia.com/v1/images/generations",
            headers={
                "Authorization": f"Bearer {NVIDIA_API_KEY}",
                "Content-Type": "application/json"
            },
            json={
                "model": "black-forest-labs/flux.1-kontext-dev",
                "prompt": full_prompt,
                "n": 1,
                "size": f"{req.width}x{req.height}",
                "response_format": "b64_json"
            }
        )

        if response.status_code != 200:
            raise HTTPException(status_code=response.status_code, detail=response.text)

        data = response.json()
        image_b64 = data["data"][0]["b64_json"]
        log_event("image_gen", f"Image generated: {req.prompt[:100]}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "image_base64": image_b64, "prompt": full_prompt}
    except Exception as e:
        log_event("image_gen", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))


# ─────────────────────────────────────────────
# 17. QUICK TASKS → meta/llama3-8b-instruct
#     Powers: Fast micro-features across all pages
#     Best for: Tag generation, quick suggestions, tooltip content, short summaries
# ─────────────────────────────────────────────
@app.post("/api/quick/task")
async def quick_task(req: QuickTaskRequest):
    try:
        result = call_nvidia(
            model="meta/llama3-8b-instruct",
            messages=[
                {"role": "system", "content": "You are a fast, concise marketing AI assistant. Give brief, actionable responses."},
                {"role": "user", "content": f"{req.task}\nContext: {req.context}"}
            ],
            temperature=0.5, max_tokens=512
        )
        output = result.choices[0].message.content
        log_event("quick_task", req.task[:100], "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "result": output}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ─────────────────────────────────────────────
# 18. REASONING AGENT → nemotron-3-nano-30b-a3b
#     Powers: Complex multi-step reasoning, tool calling, instruction chains
#     Best for: Budget optimization logic, A/B test decisions, campaign rule engines
# ─────────────────────────────────────────────
@app.post("/api/agent/reason")
async def agent_reason(req: QuickTaskRequest):
    try:
        result = call_nvidia(
            model="nvidia/nemotron-3-nano-30b-a3b",
            messages=[
                {"role": "system", "content": "You are an advanced marketing AI agent. Use step-by-step reasoning to solve complex marketing problems. Think through each step carefully before answering."},
                {"role": "user", "content": f"{req.task}\nContext: {req.context}"}
            ],
            temperature=0.3, max_tokens=2048
        )
        output = result.choices[0].message.content
        log_event("agent_reason", req.task[:100], "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "reasoning": output}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ─────────────────────────────────────────────
# 19. VOICE INPUT (ASR) → nvidia/parakeet-1.1b-rnnt-multilingual-asr
#     Powers: /chat voice input button
#     Best for: Speech-to-text in English + Arabic for MENA users
# ─────────────────────────────────────────────
@app.post("/api/voice/transcribe")
async def transcribe_voice(file: UploadFile = File(...), language: str = "en"):
    try:
        audio_bytes = await file.read()
        audio_b64 = base64.b64encode(audio_bytes).decode("utf-8")

        response = await httpx.AsyncClient(timeout=30.0).post(
            "https://integrate.api.nvidia.com/v1/audio/transcriptions",
            headers={"Authorization": f"Bearer {NVIDIA_API_KEY}"},
            json={
                "model": "nvidia/parakeet-1.1b-rnnt-multilingual-asr",
                "audio": audio_b64,
                "language": language
            }
        )

        if response.status_code != 200:
            raise HTTPException(status_code=response.status_code, detail=response.text)

        data = response.json()
        transcript = data.get("text", "")
        log_event("voice_asr", f"Transcribed {len(audio_bytes)} bytes", "SUCCESS")
        return {"status": "SUCCESS", "transcript": transcript, "language": language}
    except Exception as e:
        log_event("voice_asr", str(e), "FAILED")
        raise HTTPException(status_code=500, detail=str(e))


# ─────────────────────────────────────────────
# 20. VOICE OUTPUT (TTS) → nvidia/magpie-tts-multilingual
#     Powers: /chat AI response read aloud
#     Best for: Text-to-speech in English + Arabic
# ─────────────────────────────────────────────
@app.post("/api/voice/speak")
async def text_to_speech(req: TTSRequest):
    try:
        response = await httpx.AsyncClient(timeout=30.0).post(
            "https://integrate.api.nvidia.com/v1/audio/speech",
            headers={
                "Authorization": f"Bearer {NVIDIA_API_KEY}",
                "Content-Type": "application/json"
            },
            json={
                "model": "nvidia/magpie-tts-multilingual",
                "input": req.text,
                "voice": "arabic_female" if req.language == "ar" else "english_female",
                "response_format": "mp3"
            }
        )

        if response.status_code != 200:
            raise HTTPException(status_code=response.status_code, detail=response.text)

        audio_b64 = base64.b64encode(response.content).decode("utf-8")
        log_event("voice_tts", f"TTS generated: {req.text[:50]}", "SUCCESS")
        return {"status": "SUCCESS", "audio_base64": audio_b64, "format": "mp3"}
    except Exception as e:
        log_event("voice_tts", str(e), "FAILED")
        raise HTTPException(status_code=500, detail=str(e))


# ─────────────────────────────────────────────
# LEGACY ENDPOINTS
# ─────────────────────────────────────────────
@app.post("/api/v1/neural/generate")
async def generate_legacy(req: MissionRequest):
    try:
        result = call_nvidia(
            model=req.model_choice,
            messages=[
                {"role": "system", "content": "You are the Marketing As Art Neural Engine. Strategic, data-driven, and concise."},
                {"role": "user", "content": req.objective}
            ],
            temperature=0.2, max_tokens=1024
        )
        return {"status": "SUCCESS", "content": result.choices[0].message.content}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/v1/chat/completions")
async def chat_completions_legacy(req: ChatCompletionRequest):
    try:
        result = call_nvidia(model=req.model, messages=req.messages, temperature=req.temperature)
        return result.dict()
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ─────────────────────────────────────────────
# RUN
# ─────────────────────────────────────────────
if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run(app, host="0.0.0.0", port=port)
