import os
import uuid
import base64
import json
import asyncio
import httpx
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from typing import Optional, List

from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from dotenv import load_dotenv
from openai import OpenAI
from supabase import create_client, Client

# ── Engine imports (the files you already fixed) ──────────────────────────────
from app.engines.strategy import strategy_engine
from app.engines.intelligence import intelligence_engine

load_dotenv()

# ─────────────────────────────────────────────
# CONFIG
# ─────────────────────────────────────────────
NVIDIA_API_KEY         = os.getenv("NVIDIA_API_KEY")
SUPABASE_URL           = os.getenv("NEXT_PUBLIC_SUPABASE_URL")
SUPABASE_ANON          = os.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY")
SUPABASE_SECRET        = os.getenv("SUPABASE_SECRET_KEY")
BRAND_ID               = os.getenv("BRAND_ID", "6872580a-993d-4c3d-986c-2f95c10214a1")
APIFY_API_TOKEN        = os.getenv("APIFY_API_TOKEN")
SERPAPI_KEY            = os.getenv("SERPAPI_KEY")
RESEND_API_KEY         = os.getenv("RESEND_API_KEY")
FACEBOOK_ACCESS_TOKEN  = os.getenv("FACEBOOK_ACCESS_TOKEN")
LINKEDIN_TOKEN         = os.getenv("LINKEDIN_TOKEN")
LINKEDIN_CLIENT_ID     = os.getenv("LINKEDIN_CLIENT_ID")
LINKEDIN_CLIENT_SECRET = os.getenv("LINKEDIN_CLIENT_SECRET")
META_CONFIG_ID         = os.getenv("META_CONFIG_ID")
DATAFORSEO_LOGIN       = os.getenv("DATAFORSEO_LOGIN")
DATAFORSEO_PASSWORD    = os.getenv("DATAFORSEO_PASSWORD")
HUGGINGFACE_TOKEN      = os.getenv("HUGGINGFACE_TOKEN")
REDIS_URL              = os.getenv("REDIS_URL")

# ─────────────────────────────────────────────
# MODEL CONSTANTS
# ─────────────────────────────────────────────
MODEL_MAIN       = "meta/llama-3.3-70b-instruct"
MODEL_STRATEGY   = "nvidia/llama-3.1-nemotron-70b-instruct"
MODEL_CONTENT    = "z-ai/glm4.7"
MODEL_RESEARCH   = "nvidia/nemotron-3-super-120b-a12b"
MODEL_VISION     = "meta/llama-3.2-90b-vision-instruct"
MODEL_IMAGE_GEN  = "black-forest-labs/flux.1-kontext-dev"
MODEL_SAFETY     = "nvidia/llama-3.1-nemotron-safety-guard-8b-v3"
MODEL_FAST       = "meta/llama3-8b-instruct"
MODEL_AUTOMATION = "meta/llama-3.1-70b-instruct"
MODEL_REWARD     = "nvidia/llama-3.1-nemotron-70b-reward"
MODEL_REASONING  = "nvidia/nemotron-3-nano-30b-a3b"
MODEL_ASR        = "nvidia/parakeet-1.1b-rnnt-multilingual-asr"
MODEL_TTS        = "nvidia/magpie-tts-multilingual"

# ─────────────────────────────────────────────
# CLIENTS
# ─────────────────────────────────────────────
try:
    nvidia_client = OpenAI(
        base_url="https://integrate.api.nvidia.com/v1",
        api_key=NVIDIA_API_KEY,
    )
    db_key = SUPABASE_SECRET or SUPABASE_ANON
    supabase: Client = create_client(SUPABASE_URL, db_key)
    print("✅ NVIDIA + Supabase clients initialized")
except Exception as e:
    print(f"❌ Client init error: {e}")

_executor = ThreadPoolExecutor(max_workers=16)

# ─────────────────────────────────────────────
# APP + CORS
# ─────────────────────────────────────────────
app = FastAPI(title="MAA Neural OS", version="8.0.0")

_FRONTEND_URL = os.getenv("FRONTEND_URL", "https://marketing-as-art-os.vercel.app")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        _FRONTEND_URL,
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

# ── UPDATED: includes all fields the frontend sends ──
class StrategyRequest(BaseModel):
    brand_name: str
    industry: str
    budget: str
    goals: str
    channels: Optional[str] = "Instagram, TikTok, LinkedIn"
    timeframe: Optional[str] = "90 days"
    target_market: Optional[str] = ""
    current_challenges: Optional[str] = ""
    intelligence_context: Optional[str] = "No prior intelligence found."
    persona_context: Optional[str] = "General target market."
    user_id: Optional[str] = None

class StrategyScoreRequest(BaseModel):
    brand_name: str
    strategy: dict
    model: Optional[str] = "nvidia/nemotron-3-super-120b-a12b"
    user_id: Optional[str] = None

# ── Intelligence Hub requests ──
class IntelligenceLatestRequest(BaseModel):
    brand_name: str
    user_id: Optional[str] = None

class IntelligenceAnalyzeRequest(BaseModel):
    brand_name: Optional[str] = ""
    industry: Optional[str] = ""
    market_segment: Optional[str] = ""
    competitor_urls: Optional[List[str]] = []
    keywords: Optional[List[str]] = []
    # competitor counter-strategy mode (called by strategy engine)
    strategy_context: Optional[List[str]] = []
    analysis_type: Optional[str] = "general"
    model: Optional[str] = MODEL_MAIN
    # legacy fields
    context: Optional[str] = ""
    task: Optional[str] = ""
    user_id: Optional[str] = None

class IntelligencePredictRequest(BaseModel):
    brand_name: Optional[str] = ""
    industry: Optional[str] = ""
    market_segment: Optional[str] = ""
    keywords: Optional[str] = ""
    analysis_context: Optional[dict] = {}
    model: Optional[str] = MODEL_STRATEGY
    # ForecastRequest legacy fields
    budget: Optional[str] = ""
    channels: Optional[str] = ""
    posting_frequency: Optional[str] = ""
    audience_size: Optional[str] = ""
    current_revenue: Optional[str] = "0"
    user_id: Optional[str] = None

class IntelligenceScoreRequest(BaseModel):
    brand_name: Optional[str] = ""
    analysis: Optional[dict] = {}
    prediction: Optional[dict] = {}
    model: Optional[str] = MODEL_RESEARCH
    # MetricsScoringRequest legacy field
    kpis: Optional[dict] = {}
    user_id: Optional[str] = None

class IntelligenceSaveRequest(BaseModel):
    brand_name: str
    industry: Optional[str] = ""
    market_segment: Optional[str] = ""
    analysis: Optional[dict] = {}
    prediction: Optional[dict] = None
    scoring: Optional[dict] = None
    destination: Optional[str] = "strategy-engine"
    user_id: Optional[str] = None

# ── Campaign requests ──
class CampaignCreateRequest(BaseModel):
    title: str
    platform: str
    goal: str
    audience: Optional[str] = ""
    budget: Optional[float] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    content_pieces: Optional[list] = []
    brand_name: Optional[str] = ""
    industry: Optional[str] = ""
    channels: Optional[str] = ""
    timeframe: Optional[str] = ""
    strategy: Optional[dict] = None
    strategy_score: Optional[dict] = None
    source: Optional[str] = "manual"
    user_id: Optional[str] = None

class CampaignUpdateRequest(BaseModel):
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    status: Optional[str] = None
    title: Optional[str] = None
    budget: Optional[float] = None
    user_id: Optional[str] = None

# ── Existing requests (unchanged) ──
class ContentRequest(BaseModel):
    platform: str
    brand_voice: str
    product_service: str
    campaign_goal: str
    quantity: Optional[int] = 3
    user_id: Optional[str] = None

class CompetitorEntry(BaseModel):
    name: str
    url: Optional[str] = None
    screenshot_b64: Optional[str] = None

class CompetitorRequest(BaseModel):
    competitors: List[CompetitorEntry]
    brand_name: str
    industry: str
    models: Optional[dict] = None
    include_visual_analysis: Optional[bool] = False
    user_id: Optional[str] = None
    class Config:
        extra = "ignore"

class SentimentRequest(BaseModel):
    brand_name: str
    industry: str
    recent_mentions: Optional[str] = ""
    user_id: Optional[str] = None

class VisionRequest(BaseModel):
    image_base64: str
    context: Optional[str] = "marketing creative"
    media_type: Optional[str] = "image/jpeg"
    user_id: Optional[str] = None

class ChatRequest(BaseModel):
    message: str
    brand_context: Optional[str] = ""
    history: Optional[List[dict]] = []
    model_preference: Optional[str] = MODEL_MAIN
    task_type: Optional[str] = "default"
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

class DeepResearchRequest(BaseModel):
    query: str
    brand_name: Optional[str] = ""
    industry: Optional[str] = ""
    depth: Optional[str] = "deep"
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
    task: Optional[str] = ""
    context: Optional[str] = ""
    user_id: Optional[str] = None

class TTSRequest(BaseModel):
    text: str
    language: Optional[str] = "en"
    user_id: Optional[str] = None

class InsightRequest(BaseModel):
    kpis: Optional[dict] = {}
    prompt: str
    model: Optional[str] = MODEL_STRATEGY
    user_id: Optional[str] = None

class TelemetryRequest(BaseModel):
    event: Optional[str] = ""
    model: Optional[str] = ""
    task_type: Optional[str] = ""
    latency_ms: Optional[int] = 0
    tokens_approx: Optional[int] = 0
    ts: Optional[int] = 0

class MetricsScoringRequest(BaseModel):
    kpis: dict
    user_id: Optional[str] = None

class MissionRequest(BaseModel):
    name: str
    platform: str
    objective: str
    model_choice: str = MODEL_MAIN

class ChatCompletionRequest(BaseModel):
    model: str
    messages: list
    temperature: Optional[float] = 0.7
    max_tokens: Optional[int] = 1024

# ─────────────────────────────────────────────
# HELPERS
# ─────────────────────────────────────────────

async def log_event_async(event_type: str, content: str, status: str, user_id: str = None):
    loop = asyncio.get_event_loop()
    def _write():
        try:
            supabase.table("logs").insert({
                "event_type": event_type,
                "content":    content[:500],
                "status":     status,
                "brand_id":   BRAND_ID,
                "user_id":    user_id,
                "timestamp":  datetime.now().isoformat(),
            }).execute()
        except Exception as e:
            print(f"Log skip: {e}")
    await loop.run_in_executor(_executor, _write)

def log_event(event_type: str, content: str, status: str, user_id: str = None):
    try:
        asyncio.get_event_loop().create_task(
            log_event_async(event_type, content, status, user_id)
        )
    except RuntimeError:
        pass

def call_nvidia(model: str, messages: list, temperature: float = 0.3,
                max_tokens: int = 1024, stream: bool = False, extra_body: dict = None):
    kwargs = dict(model=model, messages=messages, temperature=temperature,
                  max_tokens=max_tokens, stream=stream)
    if extra_body:
        kwargs["extra_body"] = extra_body
    return nvidia_client.chat.completions.create(**kwargs)

async def call_nvidia_async(model: str, messages: list, temperature: float = 0.3,
                             max_tokens: int = 1024, extra_body: dict = None):
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(
        _executor,
        lambda: call_nvidia(model, messages, temperature, max_tokens, False, extra_body),
    )

async def call_nvidia_with_timeout(model, messages, temperature=0.3,
                                    max_tokens=512, timeout_secs=30.0, extra_body=None):
    return await asyncio.wait_for(
        call_nvidia_async(model, messages, temperature, max_tokens, extra_body),
        timeout=timeout_secs,
    )

def parse_json_response(text: str) -> dict:
    try:
        clean = text.strip()
        if "```json" in clean:
            clean = clean.split("```json")[1].split("```")[0]
        elif "```" in clean:
            clean = clean.split("```")[1].split("```")[0]
        return json.loads(clean.strip())
    except Exception:
        raise ValueError(f"Model returned non-JSON: {text[:200]}")

async def db_insert_async(table: str, data: dict):
    loop = asyncio.get_event_loop()
    def _write():
        try:
            supabase.table(table).insert(data).execute()
        except Exception as e:
            print(f"DB insert skip ({table}): {e}")
    await loop.run_in_executor(_executor, _write)

async def db_upsert_async(table: str, data: dict):
    loop = asyncio.get_event_loop()
    def _write():
        try:
            supabase.table(table).upsert(data).execute()
        except Exception as e:
            print(f"DB upsert skip ({table}): {e}")
    await loop.run_in_executor(_executor, _write)

async def fetch_competitor_intel(competitor_name: str, competitor_url: str = None) -> str:
    if not SERPAPI_KEY:
        return ""
    try:
        intel_snippets = []
        async with httpx.AsyncClient(timeout=10.0) as client:
            for query in [f"{competitor_name} brand strengths weaknesses 2025",
                          f"{competitor_name} customer reviews pricing"]:
                resp = await client.get("https://serpapi.com/search",
                    params={"q": query, "api_key": SERPAPI_KEY, "num": 5, "engine": "google"})
                if resp.status_code != 200:
                    continue
                data = resp.json()
                for r in data.get("organic_results", [])[:3]:
                    if r.get("snippet"):
                        intel_snippets.append(r["snippet"])
        return (f"[LIVE DATA for {competitor_name}]\n" + "\n".join(intel_snippets[:6])
                if intel_snippets else "")
    except Exception as e:
        print(f"SerpAPI skip: {e}")
        return ""

def resolve_chat_model(model_preference: str, task_type: str) -> str:
    VALID = {MODEL_MAIN, MODEL_STRATEGY, MODEL_CONTENT, MODEL_FAST,
             MODEL_AUTOMATION, MODEL_RESEARCH}
    if model_preference and model_preference in VALID:
        return model_preference
    return {"strategy": MODEL_STRATEGY, "content": MODEL_CONTENT,
            "fast": MODEL_FAST}.get(task_type, MODEL_MAIN)

# ─────────────────────────────────────────────
# HEALTH
# ─────────────────────────────────────────────

@app.api_route("/", methods=["GET", "HEAD"])
async def root():
    return {"status": "Online", "engine": "MAA Neural OS", "version": "8.0.0"}

@app.get("/health")
async def health():
    return {
        "status": "ok", "service": "MAA Backend", "version": "8.0.0",
        "nvidia_ready": bool(NVIDIA_API_KEY), "supabase_ready": bool(SUPABASE_URL),
        "timestamp": datetime.now().isoformat(),
    }

# ─────────────────────────────────────────────
# BRAND DNA
# ─────────────────────────────────────────────

@app.post("/api/brand/analyze")
async def analyze_brand(req: BrandDNARequest):
    prompt = f"""
Brand strategist. Return ONLY valid JSON.
Brand: {req.brand_name} | Industry: {req.industry} | Tone: {req.tone}
Colors: {req.colors} | Product: {req.product_service} | Market: {req.target_market}

Return:
{{"positioning_statement":"...","brand_voice":"...","tagline":"...",
"key_differentiators":["...","...","..."],"brand_archetype":"...",
"tone_descriptors":["...","...","..."],"target_persona_summary":"...",
"competitive_advantage":"..."}}
"""
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_MAIN,
            messages=[{"role": "system", "content": "Brand strategist. Return valid JSON only."},
                      {"role": "user", "content": prompt}],
            temperature=0.3, max_tokens=1024, timeout_secs=45.0,
        )
        parsed = parse_json_response(result.choices[0].message.content)
        await db_upsert_async("businesses", {
            "user_id": req.user_id, "brand_name": req.brand_name,
            "industry": req.industry, "brand_voice": req.tone,
            "target_market": req.target_market, "brand_dna": parsed,
            "updated_at": datetime.now().isoformat(),
        })
        log_event("brand_dna", f"Analyzed: {req.brand_name}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "brand_dna": parsed}
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Brand analysis timed out.")
    except ValueError as e:
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# AUDIENCE PERSONAS
# ─────────────────────────────────────────────

@app.post("/api/audience/personas")
async def build_personas(req: AudienceRequest):
    prompt = f"""
Build 3 marketing personas. Return ONLY valid JSON.
Industry: {req.industry} | Product: {req.product_service} | Target: {req.target_description}
Return:
{{"personas":[{{"name":"...","age_range":"...","occupation":"...","income_level":"...",
"pain_points":["...","..."],"goals":["...","..."],"preferred_platforms":["...","..."],
"buying_behavior":"...","content_preferences":"..."}}]}}
"""
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_MAIN,
            messages=[{"role": "system", "content": "Audience analyst. Return valid JSON only."},
                      {"role": "user", "content": prompt}],
            temperature=0.4, max_tokens=2048, timeout_secs=45.0,
        )
        parsed = parse_json_response(result.choices[0].message.content)
        log_event("audience", "Personas generated", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "personas": parsed}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# STRATEGY ENGINE
# ─────────────────────────────────────────────

@app.post("/api/strategy/generate")
async def generate_strategy(req: StrategyRequest):
    """
    Calls strategy_engine.generate_strategy() which handles the full
    enriched prompt with intelligence_context + persona_context.
    """
    try:
        loop = asyncio.get_event_loop()
        parsed = await loop.run_in_executor(
            _executor,
            lambda: strategy_engine.generate_strategy(req.dict()),
        )
        if "error" in parsed:
            raise HTTPException(status_code=502, detail=parsed["error"])

        await db_insert_async("strategies", {
            "user_id": req.user_id, "brand_name": req.brand_name,
            "strategy_data": parsed, "created_at": datetime.now().isoformat(),
        })
        log_event("strategy", f"Strategy: {req.brand_name}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "strategy": parsed}
    except HTTPException:
        raise
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Strategy generation timed out.")
    except Exception as e:
        log_event("strategy", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/strategy/score")
async def score_strategy(req: StrategyScoreRequest):
    """
    Nemotron evaluation layer — called automatically after generation
    and manually via the 'Score Strategy' button.
    Returns StrategyScore shape: {overall_score, grade, confidence, dimensions[], recommendations[]}
    """
    try:
        loop = asyncio.get_event_loop()
        scored = await loop.run_in_executor(
            _executor,
            lambda: strategy_engine.score_strategy(req.strategy),
        )
        log_event("strategy_score", f"Scored: {req.brand_name}", "SUCCESS", req.user_id)
        return scored
    except Exception as e:
        log_event("strategy_score", str(e), "FAILED", req.user_id)
        # Return neutral default so the UI never hard-crashes
        return {
            "overall_score": 7.0, "grade": "B", "confidence": 50,
            "dimensions": [
                {"label": "Strategic Clarity", "score": 7.0},
                {"label": "Budget Efficiency", "score": 7.0},
                {"label": "Channel Fit",       "score": 7.0},
                {"label": "Actionability",     "score": 7.0},
                {"label": "Risk Management",   "score": 7.0},
            ],
            "recommendations": ["Scoring unavailable — retry or check API key."],
        }

# ─────────────────────────────────────────────
# CONTENT GENERATION
# ─────────────────────────────────────────────

@app.post("/api/content/generate")
async def generate_content(req: ContentRequest):
    prompt = f"""
Generate {req.quantity} {req.platform} content pieces. Return ONLY valid JSON.
Brand Voice: {req.brand_voice} | Product: {req.product_service}
Goal: {req.campaign_goal} | Platform: {req.platform}

Return:
{{"content_pieces":[{{"type":"post/ad/story","caption":"...","hashtags":["...","..."],
"cta":"...","best_posting_time":"...","engagement_prediction":"high/medium/low"}}]}}
"""
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_CONTENT,
            messages=[{"role": "system", "content": "Social media content creator. Return valid JSON only."},
                      {"role": "user", "content": prompt}],
            temperature=0.8, max_tokens=2048, timeout_secs=45.0,
            extra_body={"chat_template_kwargs": {"enable_thinking": True, "clear_thinking": False}},
        )
        parsed = parse_json_response(result.choices[0].message.content)
        log_event("content", f"Content for {req.platform}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "content": parsed}
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Content generation timed out.")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# INTELLIGENCE HUB
# ─────────────────────────────────────────────

@app.post("/api/intelligence/latest")
async def get_intelligence_latest(req: IntelligenceLatestRequest):
    """
    Used by strategy engine on load to silently pre-enrich the form.
    Checks Supabase first; generates + persists if not found.
    """
    try:
        loop = asyncio.get_event_loop()
        data = await loop.run_in_executor(
            _executor,
            lambda: intelligence_engine.get_latest_intelligence(req.brand_name, req.user_id),
        )
        return {"status": "SUCCESS", **data}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/intelligence/analyze")
async def analyze_intelligence(req: IntelligenceAnalyzeRequest):
    """
    TWO MODES:
    A) analysis_type="competitor_counter_strategy" (called by Strategy Engine)
       → returns {competitor_insights: [{gap, tactic, priority}]}
    B) standard hub analysis (called by Intelligence Hub page)
       → returns {trends, sentiment, insights, competitor_gaps, market_opportunities}
    """

    # ── MODE A: competitor counter-strategy ──────────────────────────────────
    if req.analysis_type == "competitor_counter_strategy":
        try:
            loop = asyncio.get_event_loop()
            insights = await loop.run_in_executor(
                _executor,
                lambda: intelligence_engine.analyze_competitors(
                    req.brand_name,
                    req.strategy_context or [],
                    req.industry,
                ),
            )
            log_event("intelligence_analyze", f"Competitor: {req.brand_name}", "SUCCESS", req.user_id)
            return {"status": "SUCCESS", "competitor_insights": insights}
        except Exception as e:
            raise HTTPException(status_code=500, detail=str(e))

    # ── MODE B: full market intelligence (Intelligence Hub page) ─────────────
    competitors_str = ", ".join(req.competitor_urls or []) or "Not specified"
    keywords_str    = ", ".join(req.keywords or []) or "Not specified"

    prompt = f"""
You are a market intelligence analyst using DeepSeek reasoning.
Brand: {req.brand_name} | Industry: {req.industry} | Segment: {req.market_segment}
Competitors: {competitors_str} | Keywords: {keywords_str}

Return ONLY valid JSON matching this exact structure:
{{
  "trends": [
    {{
      "name": "trend name",
      "score": 78,
      "direction": "up",
      "description": "1-2 sentence explanation",
      "category": "Technology"
    }}
  ],
  "sentiment": {{
    "overall_score": 0.4,
    "label": "Positive",
    "breakdown": {{
      "brand_mentions": 0.5,
      "product_sentiment": 0.4,
      "market_confidence": 0.3
    }},
    "key_themes": ["theme 1", "theme 2", "theme 3"]
  }},
  "insights": ["Specific insight 1", "Specific insight 2", "Specific insight 3"],
  "competitor_gaps": ["Gap 1 competitors are missing", "Gap 2"],
  "market_opportunities": ["Opportunity 1", "Opportunity 2", "Opportunity 3"]
}}

Provide 4-6 trends, 3-4 insights, 3-4 competitor gaps, 3-4 opportunities.
direction must be: "up", "down", or "stable". score must be 0-100.
overall_score must be -1 to +1. label must be Positive, Neutral, or Negative.
"""
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_RESEARCH,
            messages=[
                {"role": "system", "content": "Market intelligence analyst. Return valid JSON only."},
                {"role": "user",   "content": prompt},
            ],
            temperature=0.4, max_tokens=2048, timeout_secs=60.0,
        )
        parsed = parse_json_response(result.choices[0].message.content)

        # Persist to intelligence table for strategy engine to fetch later
        await db_insert_async("intelligence", {
            "brand_name":     req.brand_name,
            "summary":        "; ".join(parsed.get("insights", [])[:2]),
            "personas":       parsed.get("sentiment", {}).get("label", ""),
            "market_segment": req.market_segment,
            "keywords":       keywords_str,
            "trend_signals":  [t.get("name") for t in parsed.get("trends", [])[:3]],
            "raw_data":       parsed,
            "user_id":        req.user_id,
            "created_at":     datetime.now().isoformat(),
        })

        log_event("intelligence_analyze", f"Analyzed: {req.brand_name}", "SUCCESS", req.user_id)
        return parsed   # return the AnalysisResult directly (no wrapper)

    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Intelligence analysis timed out.")
    except ValueError as e:
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        log_event("intelligence_analyze", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/intelligence/predict")
async def predict_intelligence(req: IntelligencePredictRequest):
    """
    GPT-OSS growth prediction layer.
    Returns PredictionData: {timeframe, predictions[], opportunities[], threats[]}
    """
    context_summary = json.dumps({
        "insights":    req.analysis_context.get("insights", [])[:3],
        "trends":      [t.get("name") for t in req.analysis_context.get("trends", [])[:3]],
        "competitor_gaps": req.analysis_context.get("competitor_gaps", [])[:2],
    }) if req.analysis_context else "{}"

    prompt = f"""
You are a growth prediction specialist.
Brand: {req.brand_name} | Industry: {req.industry} | Segment: {req.market_segment}
Keywords: {req.keywords} | Analysis context: {context_summary}

Return ONLY valid JSON:
{{
  "timeframe": "6 months",
  "predictions": [
    {{
      "metric": "Monthly Reach",
      "current": "12,000",
      "predicted": "45,000",
      "confidence": 78,
      "reasoning": "Specific 1-sentence explanation"
    }},
    {{
      "metric": "Engagement Rate",
      "current": "2.1%",
      "predicted": "4.8%",
      "confidence": 72,
      "reasoning": "Specific reasoning"
    }},
    {{
      "metric": "Lead Generation",
      "current": "45/month",
      "predicted": "180/month",
      "confidence": 65,
      "reasoning": "Specific reasoning"
    }},
    {{
      "metric": "Revenue Impact",
      "current": "AED 50,000",
      "predicted": "AED 180,000",
      "confidence": 60,
      "reasoning": "Specific reasoning"
    }}
  ],
  "opportunities": ["Specific opportunity 1", "Opportunity 2", "Opportunity 3"],
  "threats": ["Specific threat 1", "Threat 2", "Threat 3"]
}}
"""
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_STRATEGY,
            messages=[
                {"role": "system", "content": "Growth prediction AI. Return valid JSON only."},
                {"role": "user",   "content": prompt},
            ],
            temperature=0.3, max_tokens=2048, timeout_secs=60.0,
        )
        parsed = parse_json_response(result.choices[0].message.content)
        log_event("intelligence_predict", f"Predicted: {req.brand_name}", "SUCCESS", req.user_id)
        return parsed   # return PredictionData directly

    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Prediction timed out.")
    except ValueError as e:
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/intelligence/score")
async def score_intelligence(req: IntelligenceScoreRequest):
    """
    Nemotron scoring layer for the Intelligence Hub.
    Returns ScoringData: {overall_score, grade, dimensions[], recommendations[], confidence}
    """
    analysis_summary = json.dumps({
        "insights":    req.analysis.get("insights", [])[:3],
        "trends":      len(req.analysis.get("trends", [])),
        "sentiment":   req.analysis.get("sentiment", {}).get("label", ""),
        "competitor_gaps": req.analysis.get("competitor_gaps", [])[:2],
    }) if req.analysis else "{}"

    prediction_summary = json.dumps({
        "predictions": len(req.prediction.get("predictions", [])),
        "opportunities": req.prediction.get("opportunities", [])[:2],
    }) if req.prediction else "{}"

    prompt = f"""
Score this market intelligence report across 5 dimensions (0–10 each).

ANALYSIS: {analysis_summary}
PREDICTION: {prediction_summary}
BRAND: {req.brand_name}

Return ONLY valid JSON:
{{
  "overall_score": 7.8,
  "grade": "B+",
  "confidence": 85,
  "dimensions": [
    {{"label": "Data Depth",         "score": 8.0}},
    {{"label": "Trend Accuracy",     "score": 7.5}},
    {{"label": "Prediction Quality", "score": 7.8}},
    {{"label": "Actionability",      "score": 8.2}},
    {{"label": "Competitive Intel",  "score": 7.6}}
  ],
  "recommendations": [
    "Specific improvement 1",
    "Specific improvement 2",
    "Specific improvement 3"
  ]
}}

Grade: 9-10=A+, 8-8.9=A, 7-7.9=B+, 6-6.9=B, 5-5.9=C, <5=D
"""
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_RESEARCH,
            messages=[
                {"role": "system", "content": "Intelligence quality evaluator. Return valid JSON only."},
                {"role": "user",   "content": prompt},
            ],
            temperature=0.2, max_tokens=1024, timeout_secs=40.0,
        )
        scored = parse_json_response(result.choices[0].message.content)

        # Normalise
        dims = scored.get("dimensions", [])
        if "overall_score" not in scored and dims:
            scored["overall_score"] = round(sum(d.get("score", 7) for d in dims) / len(dims), 1)
        s = scored.get("overall_score", 7.0)
        if "grade" not in scored:
            scored["grade"] = ("A+" if s >= 9 else "A" if s >= 8 else "B+" if s >= 7
                               else "B" if s >= 6 else "C" if s >= 5 else "D")
        scored.setdefault("confidence", 80)

        log_event("intelligence_score", f"Scored: {req.brand_name}", "SUCCESS", req.user_id)
        return scored

    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Intelligence scoring timed out.")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/intelligence/save")
async def save_intelligence(req: IntelligenceSaveRequest):
    """
    Persists intelligence to Supabase so /strategy-engine can fetch it via /intelligence/latest.
    Called by the Intelligence Hub 'Send to Strategy Engine' button.
    """
    try:
        insights = req.analysis.get("insights", []) if req.analysis else []
        summary  = "; ".join(insights[:2]) if insights else f"Intelligence for {req.brand_name}"

        await db_insert_async("intelligence", {
            "brand_name":     req.brand_name,
            "summary":        summary,
            "market_segment": req.market_segment,
            "industry":       req.industry,
            "analysis":       req.analysis,
            "prediction":     req.prediction,
            "scoring":        req.scoring,
            "destination":    req.destination,
            "user_id":        req.user_id,
            "created_at":     datetime.now().isoformat(),
        })
        log_event("intelligence_save", f"Saved: {req.brand_name} → {req.destination}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "message": f"Intelligence saved and ready for {req.destination}"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# CAMPAIGNS
# ─────────────────────────────────────────────

@app.post("/api/campaigns/create")
async def create_campaign(req: CampaignCreateRequest):
    campaign_id = str(uuid.uuid4())
    record = {
        "id":             campaign_id,
        "title":          req.title,
        "platform":       req.platform,
        "goal":           req.goal,
        "audience":       req.audience,
        "budget":         req.budget,
        "start_date":     req.start_date,
        "end_date":       req.end_date,
        "status":         "draft",
        "content_pieces": req.content_pieces,
        "brand_name":     req.brand_name,
        "industry":       req.industry,
        "channels":       req.channels,
        "strategy":       req.strategy,
        "strategy_score": req.strategy_score,
        "source":         req.source,
        "user_id":        req.user_id,
        "created_at":     datetime.now().isoformat(),
        "updated_at":     datetime.now().isoformat(),
    }
    try:
        await db_insert_async("campaigns", record)
        log_event("campaign_create", f"Created: {req.title}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "campaign_id": campaign_id, "campaign": record}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/campaigns")
async def list_campaigns(user_id: Optional[str] = None, limit: int = 100):
    try:
        q = (supabase.table("campaigns")
             .select("id,title,platform,goal,status,start_date,end_date,budget,score,rank,content_pieces,created_at")
             .order("created_at", desc=True).limit(limit))
        if user_id:
            q = q.eq("user_id", user_id)
        data = q.execute().data or []
        return {"status": "SUCCESS", "campaigns": data}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.patch("/api/campaigns/{campaign_id}")
async def update_campaign(campaign_id: str, req: CampaignUpdateRequest):
    update_data = {k: v for k, v in req.dict().items()
                   if v is not None and k != "user_id"}
    update_data["updated_at"] = datetime.now().isoformat()
    try:
        loop = asyncio.get_event_loop()
        await loop.run_in_executor(
            _executor,
            lambda: supabase.table("campaigns").update(update_data).eq("id", campaign_id).execute(),
        )
        return {"status": "SUCCESS", "campaign_id": campaign_id, "updated": update_data}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/campaigns/{campaign_id}/score")
async def get_campaign_score(campaign_id: str):
    try:
        result = supabase.table("campaigns").select("*").eq("id", campaign_id).limit(1).execute()
        if not result.data:
            raise HTTPException(status_code=404, detail="Campaign not found")
        campaign = result.data[0]

        # Return cached score if available
        if campaign.get("score") is not None:
            return {
                "campaign_id": campaign_id,
                "score":  campaign["score"],
                "grade":  campaign.get("rank", "B"),
                "dimensions": [], "recommendations": [],
            }

        # Generate on-demand
        content_preview = json.dumps((campaign.get("content_pieces") or [])[:2])
        prompt = f"""
Score this {campaign.get('platform')} campaign (goal: {campaign.get('goal')}) out of 100.
Content sample: {content_preview[:400]}
Return ONLY valid JSON:
{{
  "score": 76, "grade": "B+",
  "dimensions": [
    {{"label": "Content Quality",     "score": 78}},
    {{"label": "Platform Fit",        "score": 80}},
    {{"label": "Goal Alignment",      "score": 75}},
    {{"label": "Engagement Potential","score": 72}},
    {{"label": "CTA Strength",        "score": 74}}
  ],
  "recommendations": ["Recommendation 1", "Recommendation 2"]
}}
"""
        ai_result = await call_nvidia_with_timeout(
            model=MODEL_RESEARCH,
            messages=[{"role": "system", "content": "Campaign evaluator. JSON only."},
                      {"role": "user",   "content": prompt}],
            temperature=0.2, max_tokens=512, timeout_secs=30.0,
        )
        scored = parse_json_response(ai_result.choices[0].message.content)

        # Cache the score
        loop = asyncio.get_event_loop()
        await loop.run_in_executor(_executor,
            lambda: supabase.table("campaigns").update({
                "score": scored.get("score", 70),
                "rank":  scored.get("grade", "B"),
                "updated_at": datetime.now().isoformat(),
            }).eq("id", campaign_id).execute())

        return {"campaign_id": campaign_id, **scored}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/campaigns/{campaign_id}/launch")
async def launch_campaign(campaign_id: str):
    try:
        loop = asyncio.get_event_loop()
        await loop.run_in_executor(_executor,
            lambda: supabase.table("campaigns").update({
                "status": "active",
                "updated_at": datetime.now().isoformat(),
            }).eq("id", campaign_id).execute())
        log_event("campaign_launch", f"Launched: {campaign_id}", "SUCCESS")
        return {"status": "SUCCESS", "campaign_id": campaign_id, "new_status": "active"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/kpi-matrix")
async def get_kpi_matrix(user_id: Optional[str] = None):
    try:
        q = supabase.table("kpi_matrix").select("*").order("created_at", desc=True).limit(1)
        if user_id:
            q = q.eq("user_id", user_id)
        result = q.execute()
        if result.data:
            return result.data[0]
    except Exception:
        pass
    return {
        "reach_target": 50000, "engagement_rate_target": 3.5,
        "leads_target": 200, "cpl_target": 45, "roi_target": "250%",
    }

# ─────────────────────────────────────────────
# COMPETITOR / SWOT
# ─────────────────────────────────────────────

@app.post("/api/competitor/analyze")
async def analyze_competitors(req: CompetitorRequest):
    try:
        names_list = [c.name for c in req.competitors[:3]]
        names_str  = ", ".join(names_list)
        live_intel_tasks   = [fetch_competitor_intel(c.name, c.url) for c in req.competitors[:3]]
        live_intel_results = await asyncio.gather(*live_intel_tasks, return_exceptions=True)
        live_data_block    = "\n".join(r for r in live_intel_results if isinstance(r, str) and r.strip())
        live_context       = f"\n--- LIVE DATA ---\n{live_data_block}\n---\n" if live_data_block else ""

        reasoning_prompt = f"""
Competitive intelligence for {req.brand_name} in {req.industry}. Competitors: {names_str}
{live_context}
Return ONLY valid JSON:
{{"competitors":[{{"name":"...","strengths":["..."],"weaknesses":["..."],
"threat_level":"HIGH","market_position":"...","key_differentiator":"..."}}],
"opportunities":["...","..."],"threats":["...","..."],
"recommended_positioning":"...","counter_strategy":"...","market_gap":"..."}}
"""
        try:
            reasoning_result = await call_nvidia_with_timeout(
                model=MODEL_MAIN, messages=[
                    {"role": "system", "content": "Competitive analyst. Return valid JSON only."},
                    {"role": "user",   "content": reasoning_prompt},
                ], temperature=0.3, max_tokens=900, timeout_secs=30.0,
            )
        except asyncio.TimeoutError:
            raise HTTPException(status_code=504, detail="SWOT timed out — please retry.")

        try:
            base_data = parse_json_response(reasoning_result.choices[0].message.content)
        except ValueError:
            base_data = {"competitors": [], "opportunities": [], "threats": [],
                         "recommended_positioning": "", "counter_strategy": "", "market_gap": ""}

        final = {
            "competitors":             base_data.get("competitors", []),
            "opportunities":           base_data.get("opportunities", []),
            "threats":                 base_data.get("threats", []),
            "insights":                list(filter(None, [base_data.get("market_gap"),
                                                          base_data.get("recommended_positioning")])),
            "counter_strategies":      [base_data.get("counter_strategy", "")],
            "recommended_positioning": base_data.get("recommended_positioning", ""),
            "market_gap":              base_data.get("market_gap", ""),
        }
        await db_insert_async("competitor_data", {
            "user_id": req.user_id, "brand_name": req.brand_name,
            "analysis": final, "created_at": datetime.now().isoformat(),
        })
        log_event("competitor", f"Analyzed: {names_str}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "analysis": final}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# SENTIMENT
# ─────────────────────────────────────────────

@app.post("/api/sentiment/score")
async def score_sentiment(req: SentimentRequest):
    prompt = f"""
Analyze brand sentiment for {req.brand_name} in {req.industry}.
Mentions: {req.recent_mentions or 'No specific mentions.'}
Return ONLY valid JSON:
{{"sentiment_score":0,"sentiment_label":"Positive/Neutral/Negative","community_resonance":"...",
"trust_index":"...","emotional_drivers":["...","..."],"risk_signals":["...","..."],
"opportunities":["...","..."],"recommended_actions":["...","..."]}}
"""
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_MAIN, messages=[
                {"role": "system", "content": "Brand sentiment analyst. Return valid JSON only."},
                {"role": "user",   "content": prompt},
            ], temperature=0.3, max_tokens=1024, timeout_secs=45.0,
        )
        return {"status": "SUCCESS", "sentiment": parse_json_response(result.choices[0].message.content)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# FORECAST
# ─────────────────────────────────────────────

@app.post("/api/forecast/predict")
async def predict_forecast(req: IntelligencePredictRequest):
    # Reuses the same enriched prediction logic
    return await predict_intelligence(req)

# ─────────────────────────────────────────────
# VISION LAB
# ─────────────────────────────────────────────

@app.post("/api/vision/analyze")
async def analyze_vision(req: VisionRequest):
    mime = req.media_type or "image/jpeg"
    if not mime.startswith("image/"):
        mime = "image/jpeg"
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_VISION,
            messages=[{"role": "user", "content": [
                {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{req.image_base64}"}},
                {"type": "text", "text": f"""Analyze this marketing creative for: {req.context}
Return ONLY valid JSON:
{{"design_quality_score":0,"engagement_prediction":"High/Medium/Low","brand_alignment":"...",
"visual_hierarchy":"...","color_effectiveness":"...","text_readability":"...",
"cta_effectiveness":"...","improvements":["...","...","..."],
"platform_suitability":{{"instagram":true,"tiktok":true,"linkedin":true,"facebook":true}},
"overall_verdict":"..."}}"""},
            ]}],
            temperature=0.3, max_tokens=1024, timeout_secs=45.0,
        )
        return {"status": "SUCCESS", "analysis": parse_json_response(result.choices[0].message.content)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# AUTOMATION
# ─────────────────────────────────────────────

@app.post("/api/automation/create-sequence")
async def create_automation(req: AutomationRequest):
    prompt = f"""
Marketing automation sequence. Return ONLY valid JSON.
Campaign: {req.campaign_name} | Goals: {req.goals} | Budget: {req.budget}
Platforms: {req.platforms} | Start: {req.start_date}
Return:
{{"sequence_name":"...","total_duration":"...",
"steps":[{{"step":1,"day":1,"action":"...","platform":"...","content_type":"...",
"budget_allocation":"...","trigger":"...","success_metric":"..."}}],
"optimization_rules":["...","..."],"escalation_triggers":["...","..."]}}
"""
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_AUTOMATION,
            messages=[{"role": "system", "content": "Automation expert. Return valid JSON only."},
                      {"role": "user",   "content": prompt}],
            temperature=0.3, max_tokens=2048, timeout_secs=45.0,
        )
        return {"status": "SUCCESS", "sequence": parse_json_response(result.choices[0].message.content)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# AI CHAT (streaming)
# ─────────────────────────────────────────────

@app.post("/api/chat/message")
async def chat_message(req: ChatRequest):
    model = resolve_chat_model(req.model_preference or MODEL_MAIN, req.task_type or "default")
    messages = [{"role": "system", "content": f"MAA AI Assistant. Brand context: {req.brand_context}. Model: {model}."}]
    if req.history:
        messages.extend(req.history[-10:])
    messages.append({"role": "user", "content": req.message})

    async def stream_response():
        try:
            loop = asyncio.get_event_loop()
            completion = await loop.run_in_executor(_executor,
                lambda: nvidia_client.chat.completions.create(
                    model=model, messages=messages, temperature=0.5, max_tokens=1024, stream=True))
            for chunk in completion:
                if chunk.choices and chunk.choices[0].delta.content is not None:
                    yield f"data: {json.dumps({'content': chunk.choices[0].delta.content})}\n\n"
            yield "data: [DONE]\n\n"
        except Exception as e:
            yield f"data: {json.dumps({'error': str(e)})}\n\n"

    return StreamingResponse(stream_response(), media_type="text/event-stream")

# ─────────────────────────────────────────────
# EVOLUTION SCORING
# ─────────────────────────────────────────────

@app.post("/api/optimize/score")
async def score_strategies(req: EvolutionRequest):
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_REWARD,
            messages=[{"role": "user", "content": req.strategy_a},
                      {"role": "assistant", "content": req.strategy_b}],
            temperature=0.1, max_tokens=512, timeout_secs=40.0,
        )
        return {"status": "SUCCESS", "reward_score": result.choices[0].message.content}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# LOGS
# ─────────────────────────────────────────────

@app.get("/api/logs")
async def get_logs(limit: int = 50, user_id: Optional[str] = None):
    try:
        q = supabase.table("logs").select("*").order("timestamp", desc=True).limit(limit)
        if user_id:
            q = q.eq("user_id", user_id)
        return {"status": "SUCCESS", "logs": q.execute().data}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/mission-logs")
async def get_mission_logs(limit: int = 100, user_id: Optional[str] = None):
    try:
        q = supabase.table("logs").select("*")\
            .in_("event_type", ["strategy","content","brand_dna","competitor",
                                "sentiment","forecast","automation","vision","chat"])\
            .order("timestamp", desc=True).limit(limit)
        if user_id:
            q = q.eq("user_id", user_id)
        return {"status": "SUCCESS", "logs": q.execute().data}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# DEEP RESEARCH
# ─────────────────────────────────────────────

@app.post("/api/research/deep")
async def deep_research(req: DeepResearchRequest):
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_RESEARCH,
            messages=[{"role": "system", "content": "Elite research agent. Evidence-based."},
                      {"role": "user", "content": f"Research for {req.brand_name} in {req.industry}.\nQUERY: {req.query}"}],
            temperature=0.3, max_tokens=4096, timeout_secs=60.0,
        )
        return {"status": "SUCCESS", "research": result.choices[0].message.content, "model": MODEL_RESEARCH}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# CONTENT MODERATION
# ─────────────────────────────────────────────

@app.post("/api/safety/check")
async def check_content_safety(req: ContentModerationRequest):
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_SAFETY,
            messages=[{"role": "system", "content": "Content safety classifier. Return JSON."},
                      {"role": "user", "content": f"""Check this {req.platform} content:
{req.content}
Return ONLY: {{"is_safe":true,"safety_score":0,"violations":[],"recommendation":"approve/review/reject","reason":"..."}}"""}],
            temperature=0.1, max_tokens=512, timeout_secs=30.0,
        )
        try:
            parsed = parse_json_response(result.choices[0].message.content)
        except ValueError:
            parsed = {"is_safe": True}
        is_safe = parsed.get("is_safe", True)
        return {"status": "SUCCESS", "safe": is_safe,
                "filtered": None if is_safe else "[Content filtered]", "safety": parsed}
    except Exception as e:
        return {"status": "SUCCESS", "safe": True, "filtered": None, "safety": {}}

# ─────────────────────────────────────────────
# IMAGE GENERATION
# ─────────────────────────────────────────────

@app.post("/api/image/generate")
async def generate_image(req: ImageGenerationRequest):
    try:
        full_prompt = f"{req.style} for {req.brand_name}: {req.prompt}"
        async def _generate():
            async with httpx.AsyncClient(timeout=60.0) as client:
                response = await client.post(
                    "https://integrate.api.nvidia.com/v1/images/generations",
                    headers={"Authorization": f"Bearer {NVIDIA_API_KEY}", "Content-Type": "application/json"},
                    json={"model": MODEL_IMAGE_GEN, "prompt": full_prompt, "n": 1,
                          "size": f"{req.width}x{req.height}", "response_format": "b64_json"},
                )
            if response.status_code != 200:
                raise HTTPException(status_code=response.status_code, detail=response.text)
            return response.json()["data"][0]["b64_json"]
        image_b64 = await asyncio.wait_for(_generate(), timeout=65.0)
        return {"status": "SUCCESS", "image_base64": image_b64, "prompt": full_prompt}
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Image generation timed out.")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# QUICK TASKS + REASONING
# ─────────────────────────────────────────────

@app.post("/api/quick/task")
async def quick_task(req: QuickTaskRequest):
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_FAST,
            messages=[{"role": "system", "content": "Fast marketing AI."},
                      {"role": "user", "content": f"{req.task}\nContext: {req.context}"}],
            temperature=0.5, max_tokens=512, timeout_secs=30.0,
        )
        return {"status": "SUCCESS", "result": result.choices[0].message.content}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/agent/reason")
async def agent_reason(req: QuickTaskRequest):
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_REASONING,
            messages=[{"role": "system", "content": "Advanced marketing AI. Step-by-step reasoning."},
                      {"role": "user", "content": f"{req.task}\nContext: {req.context}"}],
            temperature=0.3, max_tokens=2048, timeout_secs=45.0,
        )
        return {"status": "SUCCESS", "reasoning": result.choices[0].message.content}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# VOICE
# ─────────────────────────────────────────────

@app.post("/api/voice/transcribe")
async def transcribe_voice(file: UploadFile = File(...), language: str = "en"):
    try:
        audio_bytes = await file.read()
        audio_b64   = base64.b64encode(audio_bytes).decode("utf-8")
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                "https://integrate.api.nvidia.com/v1/audio/transcriptions",
                headers={"Authorization": f"Bearer {NVIDIA_API_KEY}"},
                json={"model": MODEL_ASR, "audio": audio_b64, "language": language},
            )
        if response.status_code != 200:
            raise HTTPException(status_code=response.status_code, detail=response.text)
        data = response.json()
        transcript = data.get("text", data.get("transcript", ""))
        return {"status": "SUCCESS", "text": transcript, "transcript": transcript, "language": language}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/voice/speak")
@app.post("/api/voice/synthesize")
async def text_to_speech(req: TTSRequest):
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                "https://integrate.api.nvidia.com/v1/audio/speech",
                headers={"Authorization": f"Bearer {NVIDIA_API_KEY}", "Content-Type": "application/json"},
                json={"model": MODEL_TTS, "input": req.text,
                      "voice": "arabic_female" if req.language == "ar" else "english_female",
                      "response_format": "mp3"},
            )
        if response.status_code != 200:
            raise HTTPException(status_code=response.status_code, detail=response.text)
        return {"status": "SUCCESS", "audio_base64": base64.b64encode(response.content).decode("utf-8"), "format": "mp3"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# BRAND MEMORY
# ─────────────────────────────────────────────

@app.get("/api/brand/memory")
async def get_brand_memory(user_id: Optional[str] = None):
    try:
        q = supabase.table("businesses").select("*").order("updated_at", desc=True).limit(1)
        if user_id:
            q = q.eq("user_id", user_id)
        result = q.execute()
        if result.data:
            row = result.data[0]
            dna = row.get("brand_dna") or {}
            return {"brand_name": row.get("brand_name",""), "brand_voice": row.get("brand_voice",""),
                    "positioning": dna.get("positioning_statement",""), "campaign_history": ""}
        return {}
    except Exception:
        return {}

# ─────────────────────────────────────────────
# TELEMETRY
# ─────────────────────────────────────────────

@app.post("/api/telemetry/log")
async def telemetry_log(req: TelemetryRequest):
    try:
        log_event("telemetry", json.dumps({"event": req.event, "model": req.model,
            "task_type": req.task_type, "latency_ms": req.latency_ms}), "SUCCESS")
    except Exception:
        pass
    return {"status": "OK"}

# ─────────────────────────────────────────────
# KPI ANALYTICS
# ─────────────────────────────────────────────

@app.get("/api/analytics/kpis")
async def get_kpis(user_id: Optional[str] = None):
    try:
        q = supabase.table("logs").select("event_type,status,timestamp")\
            .order("timestamp", desc=True).limit(500)
        if user_id:
            q = q.eq("user_id", user_id)
        logs    = q.execute().data or []
        total   = max(len(logs), 1)
        success = sum(1 for l in logs if l.get("status") == "SUCCESS")
        health  = round((success / total) * 100, 1)
        return {
            "traffic":            {"value": total*12,           "delta": 8.2,  "trend": [300,320,340,360,380,400,total*12]},
            "engagement_rate":    {"value": round(health*.05,1),"delta": 1.2,  "trend": [2.8,3.0,3.2,3.5,3.4,3.6,round(health*.05,1)]},
            "conversions":        {"value": success,            "delta": 5.0,  "trend": [80,85,90,95,100,105,success]},
            "revenue":            {"value": success*290,        "delta": 9.5,  "trend": [20000,22000,24000,26000,28000,30000,success*290]},
            "campaign_health":    {"value": health,             "delta": -3.0, "trend": [80,78,77,76,75,74,health]},
            "brand_sentiment":    {"value": 68.0,               "delta": 2.1,  "trend": [62,63,65,66,67,67,68]},
            "market_opportunity": {"value": 82.0,               "delta": 5.0,  "trend": [70,72,75,77,79,81,82]},
            "cac":                {"value": 48.0,               "delta": -6.2, "trend": [58,56,54,52,51,50,48]},
            "last_updated": datetime.now().isoformat(),
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# INSIGHTS (streaming)
# ─────────────────────────────────────────────

@app.post("/api/insights/generate")
async def generate_insight(req: InsightRequest):
    model = req.model or MODEL_STRATEGY
    messages = [
        {"role": "system", "content": "Elite marketing intelligence AI."},
        {"role": "user",   "content": f"KPIs:\n{json.dumps(req.kpis, indent=2)}\n\nTASK: {req.prompt}"},
    ]
    async def stream():
        try:
            loop = asyncio.get_event_loop()
            completion = await loop.run_in_executor(_executor,
                lambda: nvidia_client.chat.completions.create(
                    model=model, messages=messages, temperature=0.5, max_tokens=1024, stream=True))
            for chunk in completion:
                if chunk.choices and chunk.choices[0].delta.content is not None:
                    yield f"data: {json.dumps({'content': chunk.choices[0].delta.content})}\n\n"
            yield "data: [DONE]\n\n"
        except Exception as e:
            yield f"data: {json.dumps({'error': str(e)})}\n\n"
    return StreamingResponse(stream(), media_type="text/event-stream")

@app.post("/api/insights/briefing")
async def daily_briefing():
    try:
        today = datetime.now().strftime("%A, %B %d %Y")
        result = await call_nvidia_with_timeout(
            model=MODEL_STRATEGY,
            messages=[{"role": "system", "content": "MAA AI CMO. Sharp daily brief."},
                      {"role": "user", "content": f"Brief for {today}. Cover: TOP PRIORITIES, MARKET PULSE, BOLD MOVE. Under 200 words."}],
            temperature=0.5, max_tokens=512, timeout_secs=40.0,
        )
        return {"briefing": result.choices[0].message.content, "date": today}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# METRICS SCORING
# ─────────────────────────────────────────────

@app.post("/api/metrics/score")
async def score_metrics(req: MetricsScoringRequest):
    try:
        kpi_summary = "\n".join([f"- {k}: {v.get('value')} (delta: {v.get('delta',0):+.1f}%)"
                                  for k, v in req.kpis.items() if isinstance(v, dict) and 'value' in v])
        result = await call_nvidia_with_timeout(
            model=MODEL_MAIN,
            messages=[{"role": "system", "content": "KPI analyst. Return JSON array of alerts only."},
                      {"role": "user",   "content": f"Evaluate:\n{kpi_summary}\nReturn JSON array only."}],
            temperature=0.1, max_tokens=512, timeout_secs=30.0,
        )
        raw = result.choices[0].message.content.strip()
        if "```" in raw:
            raw = raw.split("```")[1].split("```")[0].replace("json","").strip()
        return json.loads(raw) if raw.startswith("[") else []
    except Exception:
        return []

# ─────────────────────────────────────────────
# LIVE CAMPAIGN DATA
# ─────────────────────────────────────────────

@app.get("/api/campaign/live")
async def get_live_campaigns(user_id: Optional[str] = None):
    try:
        q = supabase.table("campaigns").select("*").eq("status","active")\
            .order("created_at", desc=True).limit(20)
        if user_id:
            q = q.eq("user_id", user_id)
        return q.execute().data or []
    except Exception:
        return []

# ─────────────────────────────────────────────
# LEGACY ENDPOINTS
# ─────────────────────────────────────────────

@app.post("/api/v1/neural/generate")
async def generate_legacy(req: MissionRequest):
    try:
        result = await call_nvidia_with_timeout(
            model=req.model_choice,
            messages=[{"role": "system", "content": "MAA Neural Engine."},
                      {"role": "user",   "content": req.objective}],
            temperature=0.2, max_tokens=1024, timeout_secs=45.0,
        )
        return {"status": "SUCCESS", "content": result.choices[0].message.content}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/v1/chat/completions")
async def chat_completions_legacy(req: ChatCompletionRequest):
    try:
        result = await call_nvidia_with_timeout(
            model=req.model, messages=req.messages,
            temperature=req.temperature, max_tokens=req.max_tokens, timeout_secs=45.0,
        )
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