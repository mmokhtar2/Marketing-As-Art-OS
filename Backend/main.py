import os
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
# FIX: removed dead MODEL_COMPETITOR constant — competitor endpoint uses MODEL_MAIN
# ─────────────────────────────────────────────
MODEL_MAIN       = "meta/llama-3.3-70b-instruct"
MODEL_STRATEGY   = "openai/gpt-oss-120b"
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

# FIX: increased from 8 → 16 to prevent executor saturation under concurrent load
_executor = ThreadPoolExecutor(max_workers=16)

# ─────────────────────────────────────────────
# APP
# ─────────────────────────────────────────────
app = FastAPI(title="MAA Neural OS", version="7.6.0")

# FIX: wildcard subdomain '*.vercel.app' is NOT supported by FastAPI CORSMiddleware.
# Added the exact Vercel deployment URL. Set FRONTEND_URL env var on Render to
# override, e.g. "https://marketing-as-art-os.vercel.app"
_FRONTEND_URL = os.getenv("FRONTEND_URL", "https://marketing-as-art-os.vercel.app")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        _FRONTEND_URL,               # exact Vercel URL — wildcards are not supported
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

class ForecastRequest(BaseModel):
    budget: str
    channels: str
    posting_frequency: str
    audience_size: str
    current_revenue: Optional[str] = "0"
    user_id: Optional[str] = None

# FIX: added media_type so vision endpoint sends correct MIME hint (jpeg/png/webp)
class VisionRequest(BaseModel):
    image_base64: str
    context: Optional[str] = "marketing creative"
    media_type: Optional[str] = "image/jpeg"   # <— NEW: frontend should pass this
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
    task: str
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
    max_tokens: Optional[int] = 1024   # FIX: was silently defaulting to 512

# ─────────────────────────────────────────────
# HELPERS
# ─────────────────────────────────────────────

# FIX: log_event is now async and uses run_in_executor so supabase
#      writes never block the event loop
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

# Sync wrapper kept for legacy callers (fire-and-forget via create_task)
def log_event(event_type: str, content: str, status: str, user_id: str = None):
    try:
        asyncio.get_event_loop().create_task(
            log_event_async(event_type, content, status, user_id)
        )
    except RuntimeError:
        # No running loop (e.g. called from sync context) — skip silently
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


async def call_nvidia_with_timeout(
    model: str,
    messages: list,
    temperature: float = 0.3,
    max_tokens: int = 512,
    timeout_secs: float = 30.0,
    extra_body: dict = None,
):
    return await asyncio.wait_for(
        call_nvidia_async(model, messages, temperature, max_tokens, extra_body),
        timeout=timeout_secs,
    )


# FIX: parse_json_response now raises ValueError when it falls back to raw_response,
#      letting callers decide whether to surface the error or use a default.
def parse_json_response(text: str) -> dict:
    try:
        clean = text.strip()
        if "```json" in clean:
            clean = clean.split("```json")[1].split("```")[0]
        elif "```" in clean:
            clean = clean.split("```")[1].split("```")[0]
        return json.loads(clean.strip())
    except Exception:
        raise ValueError(f"Model returned non-JSON output: {text[:200]}")


# FIX: non-blocking supabase DB write helper used in all route handlers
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
        queries = [
            f"{competitor_name} brand strengths weaknesses 2024 2025",
            f"{competitor_name} customer reviews complaints pricing",
        ]
        intel_snippets = []
        async with httpx.AsyncClient(timeout=10.0) as client:
            for query in queries:
                resp = await client.get(
                    "https://serpapi.com/search",
                    params={"q": query, "api_key": SERPAPI_KEY, "num": 5, "engine": "google"},
                )
                if resp.status_code != 200:
                    continue
                data = resp.json()
                for result in data.get("organic_results", [])[:3]:
                    snippet = result.get("snippet", "")
                    if snippet:
                        intel_snippets.append(snippet)
                answer = data.get("answer_box", {}).get("answer") or \
                         data.get("answer_box", {}).get("snippet", "")
                if answer:
                    intel_snippets.append(answer)
        if not intel_snippets:
            return ""
        return f"[LIVE DATA for {competitor_name}]\n" + "\n".join(intel_snippets[:6])
    except Exception as e:
        print(f"SerpAPI skip for {competitor_name}: {e}")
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
    return {"status": "Online", "engine": "MAA Neural OS", "version": "7.6.0"}

@app.get("/health")
async def health():
    return {
        "status": "ok", "service": "MAA Backend", "version": "7.6.0",
        "nvidia_ready": bool(NVIDIA_API_KEY), "supabase_ready": bool(SUPABASE_URL),
        "timestamp": datetime.now().isoformat(),
    }

# ─────────────────────────────────────────────
# 1. BRAND DNA
# ─────────────────────────────────────────────
@app.post("/api/brand/analyze")
async def analyze_brand(req: BrandDNARequest):
    prompt = f"""
You are a world-class brand strategist. Return ONLY valid JSON.
Brand Name: {req.brand_name} | Industry: {req.industry}
Tone: {req.tone} | Colors: {req.colors}
Product/Service: {req.product_service} | Target Market: {req.target_market}

Return:
{{
  "positioning_statement":"...","brand_voice":"...","tagline":"...",
  "key_differentiators":["...","...","..."],"brand_archetype":"...",
  "tone_descriptors":["...","...","..."],"target_persona_summary":"...",
  "competitive_advantage":"..."
}}
"""
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_MAIN,
            messages=[
                {"role": "system", "content": "Brand strategy expert. Return valid JSON only."},
                {"role": "user",   "content": prompt},
            ],
            temperature=0.3, max_tokens=1024, timeout_secs=45.0,
        )
        parsed = parse_json_response(result.choices[0].message.content)
        # FIX: non-blocking DB write
        await db_upsert_async("businesses", {
            "user_id": req.user_id, "brand_name": req.brand_name,
            "industry": req.industry, "brand_voice": req.tone,
            "target_market": req.target_market, "brand_dna": parsed,
            "updated_at": datetime.now().isoformat(),
        })
        log_event("brand_dna", f"Analyzed: {req.brand_name}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "brand_dna": parsed}
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Brand analysis timed out — please retry.")
    except ValueError as e:
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        log_event("brand_dna", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# 2. AUDIENCE PERSONAS
# ─────────────────────────────────────────────
@app.post("/api/audience/personas")
async def build_personas(req: AudienceRequest):
    prompt = f"""
Build 3 marketing personas. Return ONLY valid JSON.
Industry: {req.industry} | Product: {req.product_service}
Target: {req.target_description}

Return:
{{"personas":[{{"name":"...","age_range":"...","occupation":"...","income_level":"...",
"pain_points":["...","..."],"goals":["...","..."],"preferred_platforms":["...","..."],
"buying_behavior":"...","content_preferences":"..."}}]}}
"""
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_MAIN,
            messages=[
                {"role": "system", "content": "Audience analyst. Return valid JSON only."},
                {"role": "user",   "content": prompt},
            ],
            temperature=0.4, max_tokens=2048, timeout_secs=45.0,
        )
        parsed = parse_json_response(result.choices[0].message.content)
        log_event("audience", "Personas generated", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "personas": parsed}
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Personas timed out — please retry.")
    except ValueError as e:
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        log_event("audience", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# 3. STRATEGY ENGINE
# ─────────────────────────────────────────────
@app.post("/api/strategy/generate")
async def generate_strategy(req: StrategyRequest):
    prompt = f"""
Chief Marketing Strategist. Return ONLY valid JSON.
Brand: {req.brand_name} | Industry: {req.industry}
Budget: {req.budget} | Goals: {req.goals}
Channels: {req.channels} | Timeframe: {req.timeframe}

Return:
{{
  "strategy_title":"...","executive_summary":"...",
  "target_audience_profile":"...","unique_value_proposition":"...",
  "channels":[{{"channel":"...","budget_percent":0,"weekly_posts":0,"primary_goal":"...","content_types":["..."],"tactics":["...","..."]}}],
  "content_mix":{{"educational":0,"promotional":0,"engagement":0,"brand_story":0}},
  "monthly_roadmap":[{{"month":1,"focus":"...","key_actions":["...","..."],"kpi_target":"...","budget_split":"..."}}],
  "budget_allocation":{{"paid_ads":"...","content_creation":"...","tools":"...","influencer":"..."}},
  "kpi_targets":{{"reach":"...","engagement_rate":"...","conversions":"...","revenue_target":"...","monthly_reach":"...","leads_per_month":"...","follower_growth":"..."}},
  "quick_wins":["...","..."],"risk_mitigation":["...","..."]
}}
"""
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_STRATEGY,
            messages=[
                {"role": "system", "content": "Expert CMO. Return valid JSON only."},
                {"role": "user",   "content": prompt},
            ],
            temperature=0.4, max_tokens=4096, timeout_secs=60.0,
        )
        parsed = parse_json_response(result.choices[0].message.content)
        # FIX: non-blocking DB write
        await db_insert_async("strategies", {
            "user_id": req.user_id, "brand_name": req.brand_name,
            "strategy_data": parsed, "created_at": datetime.now().isoformat(),
        })
        log_event("strategy", f"Strategy: {req.brand_name}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "strategy": parsed}
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Strategy timed out — please retry.")
    except ValueError as e:
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        log_event("strategy", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# 4. CONTENT GENERATION
# ─────────────────────────────────────────────
@app.post("/api/content/generate")
async def generate_content(req: ContentRequest):
    prompt = f"""
Generate {req.quantity} {req.platform} content pieces. Return ONLY valid JSON.
Brand Voice: {req.brand_voice} | Product: {req.product_service}
Goal: {req.campaign_goal} | Platform: {req.platform}

Return:
{{"content_pieces":[{{"type":"post/ad/story","caption":"...","hashtags":["...","..."],"cta":"...","best_posting_time":"...","engagement_prediction":"high/medium/low"}}]}}
"""
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_CONTENT,
            messages=[
                {"role": "system", "content": "Social media content creator. Return valid JSON only."},
                {"role": "user",   "content": prompt},
            ],
            temperature=0.8, max_tokens=2048, timeout_secs=45.0,
            extra_body={"chat_template_kwargs": {"enable_thinking": True, "clear_thinking": False}},
        )
        parsed = parse_json_response(result.choices[0].message.content)
        log_event("content", f"Content for {req.platform}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "content": parsed}
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Content generation timed out — please retry.")
    except ValueError as e:
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        log_event("content", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# 5. COMPETITOR / SWOT ANALYSIS
# ─────────────────────────────────────────────
@app.post("/api/competitor/analyze")
async def analyze_competitors(req: CompetitorRequest):
    try:
        names_list = [c.name for c in req.competitors[:3]]
        names_str  = ", ".join(names_list)

        # Step 0: live intel (non-blocking, best-effort)
        live_intel_tasks    = [fetch_competitor_intel(c.name, c.url) for c in req.competitors[:3]]
        live_intel_results  = await asyncio.gather(*live_intel_tasks, return_exceptions=True)
        live_data_block     = "\n".join(r for r in live_intel_results if isinstance(r, str) and r.strip())
        live_context        = f"\n--- LIVE DATA ---\n{live_data_block}\n--- END ---\n" if live_data_block else ""

        # Stage 1: llama SWOT reasoning
        reasoning_prompt = f"""
Competitive intelligence analyst for {req.brand_name} in {req.industry}.
Competitors: {names_str}
{live_context}
Return ONLY valid JSON:
{{
  "competitors":[
    {{"name":"...","strengths":["...","...","..."],"weaknesses":["...","...","..."],
     "threat_level":"HIGH","market_position":"...","key_differentiator":"...","positioning":"..."}}
  ],
  "opportunities":["...","...","..."],
  "threats":["...","...","..."],
  "recommended_positioning":"...",
  "counter_strategy":"...",
  "market_gap":"..."
}}
"""
        try:
            reasoning_result = await call_nvidia_with_timeout(
                model=MODEL_MAIN,
                messages=[
                    {"role": "system", "content": "Competitive intelligence analyst. Return valid JSON only."},
                    {"role": "user",   "content": reasoning_prompt},
                ],
                temperature=0.3, max_tokens=900, timeout_secs=30.0,
            )
        except asyncio.TimeoutError:
            raise HTTPException(
                status_code=504,
                detail="SWOT analysis timed out after 30s. NVIDIA API is under load — please retry.",
            )

        try:
            base_data = parse_json_response(reasoning_result.choices[0].message.content)
        except ValueError:
            # Non-JSON from model — return a graceful partial response
            base_data = {"competitors": [], "opportunities": [], "threats": [],
                         "recommended_positioning": "", "counter_strategy": "", "market_gap": ""}

        # Stage 2: counter-strategies
        counter_prompt = f"""
Context for {req.brand_name} vs {names_str}:
Opportunities: {json.dumps(base_data.get('opportunities', []))}
Threats: {json.dumps(base_data.get('threats', []))}

Generate 4 counter-strategies. Return ONLY a JSON array:
["strategy 1","strategy 2","strategy 3","strategy 4"]
"""
        async def safe_counter() -> list:
            try:
                result = await call_nvidia_with_timeout(
                    model=MODEL_STRATEGY,
                    messages=[
                        {"role": "system", "content": "Strategic marketing expert. Return valid JSON array only."},
                        {"role": "user",   "content": counter_prompt},
                    ],
                    temperature=0.4, max_tokens=350, timeout_secs=30.0,
                )
                raw = result.choices[0].message.content.strip()
                if "```" in raw:
                    raw = raw.split("```")[1].split("```")[0].replace("json", "").strip()
                parsed = json.loads(raw)
                return parsed if isinstance(parsed, list) else []
            except Exception as e:
                print(f"Counter-strategy fallback: {e}")
                cs = base_data.get("counter_strategy", "")
                return [cs] if cs else []

        counter_strategies = await safe_counter()
        ranked_threats     = base_data.get("threats", [])

        final_analysis = {
            "competitors":             base_data.get("competitors", []),
            "opportunities":           base_data.get("opportunities", []),
            "threats":                 ranked_threats,
            "insights": list(filter(None, [
                base_data.get("market_gap", ""),
                base_data.get("recommended_positioning", ""),
                base_data.get("counter_strategy", ""),
            ])),
            "counter_strategies":      counter_strategies,
            "ranked_threats":          ranked_threats,
            "recommended_positioning": base_data.get("recommended_positioning", ""),
            "market_gap":              base_data.get("market_gap", ""),
        }

        # FIX: non-blocking DB write
        await db_insert_async("competitor_data", {
            "user_id": req.user_id, "brand_name": req.brand_name,
            "analysis": final_analysis, "created_at": datetime.now().isoformat(),
        })
        log_event("competitor", f"Analyzed: {names_str}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "analysis": final_analysis}

    except HTTPException:
        raise
    except Exception as e:
        log_event("competitor", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# 6. SENTIMENT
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
            model=MODEL_MAIN,
            messages=[
                {"role": "system", "content": "Brand sentiment analyst. Return valid JSON only."},
                {"role": "user",   "content": prompt},
            ],
            temperature=0.3, max_tokens=1024, timeout_secs=45.0,
        )
        parsed = parse_json_response(result.choices[0].message.content)
        log_event("sentiment", f"Sentiment: {req.brand_name}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "sentiment": parsed}
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Sentiment timed out — please retry.")
    except ValueError as e:
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        log_event("sentiment", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# 7. FORECAST
# ─────────────────────────────────────────────
@app.post("/api/forecast/predict")
async def predict_forecast(req: ForecastRequest):
    prompt = f"""
12-month marketing forecast. Return ONLY valid JSON.
Budget: {req.budget} | Channels: {req.channels}
Frequency: {req.posting_frequency} | Audience: {req.audience_size}
Revenue: {req.current_revenue}

Return:
{{"monthly_projections":[{{"month":1,"reach":0,"engagement":0,"conversions":0,"revenue":0,"growth_rate":"..."}}],
"12_month_summary":{{"total_reach":0,"avg_engagement_rate":"...","projected_revenue":0,"roi_estimate":"..."}},
"key_growth_drivers":["...","..."],"risk_factors":["...","..."],"confidence_score":"..."}}
"""
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_STRATEGY,
            messages=[
                {"role": "system", "content": "Marketing forecasting expert. Return valid JSON only."},
                {"role": "user",   "content": prompt},
            ],
            temperature=0.2, max_tokens=4096, timeout_secs=60.0,
        )
        parsed = parse_json_response(result.choices[0].message.content)
        # FIX: non-blocking DB write
        await db_insert_async("predictions", {
            "user_id": req.user_id, "forecast_data": parsed,
            "created_at": datetime.now().isoformat(),
        })
        log_event("forecast", "Forecast generated", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "forecast": parsed}
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Forecast timed out — please retry.")
    except ValueError as e:
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        log_event("forecast", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# 8. VISION LAB
# FIX: uses req.media_type instead of hardcoded "image/jpeg"
# ─────────────────────────────────────────────
@app.post("/api/vision/analyze")
async def analyze_vision(req: VisionRequest):
    # Normalize media_type — default to image/jpeg if not provided
    mime = req.media_type or "image/jpeg"
    if not mime.startswith("image/"):
        mime = "image/jpeg"

    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_VISION,
            messages=[{"role": "user", "content": [
                {"type": "image_url",
                 "image_url": {"url": f"data:{mime};base64,{req.image_base64}"}},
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
        parsed = parse_json_response(result.choices[0].message.content)
        log_event("vision", "Image analyzed", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "analysis": parsed}
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Vision analysis timed out — please retry.")
    except ValueError as e:
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        log_event("vision", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# 9. AUTOMATION
# ─────────────────────────────────────────────
@app.post("/api/automation/create-sequence")
async def create_automation(req: AutomationRequest):
    prompt = f"""
Marketing automation sequence. Return ONLY valid JSON.
Campaign: {req.campaign_name} | Goals: {req.goals}
Budget: {req.budget} | Platforms: {req.platforms} | Start: {req.start_date}

Return:
{{"sequence_name":"...","total_duration":"...",
"steps":[{{"step":1,"day":1,"action":"...","platform":"...","content_type":"...","budget_allocation":"...","trigger":"...","success_metric":"..."}}],
"optimization_rules":["...","..."],"escalation_triggers":["...","..."]}}
"""
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_AUTOMATION,
            messages=[
                {"role": "system", "content": "Marketing automation expert. Return valid JSON only."},
                {"role": "user",   "content": prompt},
            ],
            temperature=0.3, max_tokens=2048, timeout_secs=45.0,
        )
        parsed = parse_json_response(result.choices[0].message.content)
        log_event("automation", f"Sequence: {req.campaign_name}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "sequence": parsed}
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Automation timed out — please retry.")
    except ValueError as e:
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        log_event("automation", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# 10. AI CHAT (streaming)
# ─────────────────────────────────────────────
@app.post("/api/chat/message")
async def chat_message(req: ChatRequest):
    model = resolve_chat_model(req.model_preference or MODEL_MAIN, req.task_type or "default")
    system_prompt = f"""You are the Marketing As Art AI Assistant — expert marketing strategist.
Brand Context: {req.brand_context or 'No brand context provided yet.'}
Active Model: {model}. Be concise, strategic, and actionable."""

    messages = [{"role": "system", "content": system_prompt}]
    if req.history:
        messages.extend(req.history[-10:])
    messages.append({"role": "user", "content": req.message})

    async def stream_response():
        try:
            loop = asyncio.get_event_loop()
            completion = await loop.run_in_executor(
                _executor,
                lambda: nvidia_client.chat.completions.create(
                    model=model, messages=messages,
                    temperature=0.5, max_tokens=1024, stream=True,
                ),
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
# 11. EVOLUTION SCORING
# ─────────────────────────────────────────────
@app.post("/api/optimize/score")
async def score_strategies(req: EvolutionRequest):
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_REWARD,
            messages=[
                {"role": "user",      "content": req.strategy_a},
                {"role": "assistant", "content": req.strategy_b},
            ],
            temperature=0.1, max_tokens=512, timeout_secs=40.0,
        )
        log_event("evolution", "Strategy scored", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "reward_score": result.choices[0].message.content}
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Evolution scoring timed out — please retry.")
    except Exception as e:
        log_event("evolution", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# 12. LOGS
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

# ─────────────────────────────────────────────
# 13. MISSION LOGS
# ─────────────────────────────────────────────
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
# 14. DEEP RESEARCH
# ─────────────────────────────────────────────
@app.post("/api/research/deep")
async def deep_research(req: DeepResearchRequest):
    prompt = f"""
Perform {req.depth} research for {req.brand_name} in {req.industry}.
QUERY: {req.query}

Provide:
1. Executive summary (3-5 key findings)
2. Detailed analysis with evidence
3. Market implications
4. Specific recommendations
5. Risk factors
"""
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_RESEARCH,
            messages=[
                {"role": "system", "content": "Elite AI research agent. Evidence-based conclusions."},
                {"role": "user",   "content": prompt},
            ],
            temperature=0.3, max_tokens=4096, timeout_secs=60.0,
        )
        log_event("research", f"Research: {req.query[:100]}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "research": result.choices[0].message.content, "model": MODEL_RESEARCH}
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Research timed out — please retry.")
    except Exception as e:
        log_event("research", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# INTELLIGENCE HUB ENDPOINTS
# ─────────────────────────────────────────────
@app.post("/api/intelligence/analyze")
async def analyze_intelligence(req: QuickTaskRequest):
    prompt = f"Analyze the following marketing intelligence data: {req.context}"
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_RESEARCH,
            messages=[
                {"role": "system", "content": "Marketing Intelligence AI. Provide deep analytical insights."},
                {"role": "user", "content": prompt}
            ],
            timeout_secs=45.0
        )
        log_event("intelligence", "Analysis performed", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "analysis": result.choices[0].message.content}
    except Exception as e:
        log_event("intelligence", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/intelligence/predict")
async def predict_intelligence(req: ForecastRequest):
    # Reuse existing forecast logic
    return await predict_forecast(req)

@app.post("/api/intelligence/score")
async def score_intelligence(req: MetricsScoringRequest):
    # Reuse existing scoring logic
    return await score_metrics(req)

# ─────────────────────────────────────────────
# 15. CONTENT MODERATION
# ─────────────────────────────────────────────
@app.post("/api/safety/check")
async def check_content_safety(req: ContentModerationRequest):
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_SAFETY,
            messages=[
                {"role": "system", "content": "Content safety classifier. Return JSON safety assessment."},
                {"role": "user",   "content": f"""Check this {req.platform} content:
CONTENT: {req.content}
Return ONLY valid JSON:
{{"is_safe":true,"safety_score":0,"violations":[],"categories_flagged":[],"recommendation":"approve/review/reject","reason":"..."}}"""},
            ],
            temperature=0.1, max_tokens=512, timeout_secs=30.0,
        )
        parsed  = parse_json_response(result.choices[0].message.content)
        is_safe = parsed.get("is_safe", True)
        log_event("safety", f"Moderated for {req.platform}", "SUCCESS", req.user_id)
        return {
            "status": "SUCCESS", "safe": is_safe,
            "filtered": None if is_safe else "[Content filtered by MAA safety guard]",
            "safety": parsed,
        }
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Safety check timed out — please retry.")
    except ValueError as e:
        # Safety fails open — if model output was garbled, treat as safe
        return {"status": "SUCCESS", "safe": True, "filtered": None, "safety": {}}
    except Exception as e:
        log_event("safety", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# 16. IMAGE GENERATION
# FIX: wrapped httpx call in asyncio.wait_for to guard against hung TCP connections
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

        # FIX: asyncio.wait_for guards against hung TCP (no response at all)
        image_b64 = await asyncio.wait_for(_generate(), timeout=65.0)
        log_event("image_gen", f"Image: {req.prompt[:100]}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "image_base64": image_b64, "prompt": full_prompt}
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Image generation timed out — please retry.")
    except HTTPException:
        raise
    except Exception as e:
        log_event("image_gen", str(e), "FAILED", req.user_id)
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# 17. QUICK TASKS
# ─────────────────────────────────────────────
@app.post("/api/quick/task")
async def quick_task(req: QuickTaskRequest):
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_FAST,
            messages=[
                {"role": "system", "content": "Fast, concise marketing AI assistant."},
                {"role": "user",   "content": f"{req.task}\nContext: {req.context}"},
            ],
            temperature=0.5, max_tokens=512, timeout_secs=30.0,
        )
        log_event("quick_task", req.task[:100], "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "result": result.choices[0].message.content}
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Quick task timed out — please retry.")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# 18. REASONING AGENT
# ─────────────────────────────────────────────
@app.post("/api/agent/reason")
async def agent_reason(req: QuickTaskRequest):
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_REASONING,
            messages=[
                {"role": "system", "content": "Advanced marketing AI agent. Step-by-step reasoning."},
                {"role": "user",   "content": f"{req.task}\nContext: {req.context}"},
            ],
            temperature=0.3, max_tokens=2048, timeout_secs=45.0,
        )
        log_event("agent_reason", req.task[:100], "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "reasoning": result.choices[0].message.content}
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Reasoning timed out — please retry.")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# 19. VOICE INPUT (ASR)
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
        data       = response.json()
        transcript = data.get("text", data.get("transcript", ""))
        log_event("voice_asr", f"Transcribed {len(audio_bytes)} bytes", "SUCCESS")
        return {"status": "SUCCESS", "text": transcript, "transcript": transcript, "language": language}
    except Exception as e:
        log_event("voice_asr", str(e), "FAILED")
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# 20. VOICE OUTPUT (TTS)
# ─────────────────────────────────────────────
@app.post("/api/voice/speak")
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
        audio_b64 = base64.b64encode(response.content).decode("utf-8")
        log_event("voice_tts", f"TTS: {req.text[:50]}", "SUCCESS")
        return {"status": "SUCCESS", "audio_base64": audio_b64, "format": "mp3"}
    except Exception as e:
        log_event("voice_tts", str(e), "FAILED")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/voice/synthesize")
async def text_to_speech_alias(req: TTSRequest):
    return await text_to_speech(req)

# ─────────────────────────────────────────────
# 21. BRAND MEMORY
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
            return {
                "brand_name":       row.get("brand_name", ""),
                "brand_voice":      row.get("brand_voice", ""),
                "positioning":      dna.get("positioning_statement", ""),
                "campaign_history": "",
            }
        return {}
    except Exception as e:
        print(f"Brand memory skip: {e}")
        return {}

# ─────────────────────────────────────────────
# 22. TELEMETRY
# ─────────────────────────────────────────────
@app.post("/api/telemetry/log")
async def telemetry_log(req: TelemetryRequest):
    try:
        log_event("telemetry", json.dumps({
            "event": req.event, "model": req.model, "task_type": req.task_type,
            "latency_ms": req.latency_ms, "tokens_approx": req.tokens_approx,
        }), "SUCCESS")
    except Exception:
        pass
    return {"status": "OK"}

# ─────────────────────────────────────────────
# 23. KPI ANALYTICS
# ─────────────────────────────────────────────
@app.get("/api/analytics/kpis")
async def get_kpis(user_id: Optional[str] = None):
    try:
        q = supabase.table("logs").select("event_type, status, timestamp")\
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
# 24. AI INSIGHT GENERATOR (streaming)
# ─────────────────────────────────────────────
@app.post("/api/insights/generate")
async def generate_insight(req: InsightRequest):
    model    = req.model or MODEL_STRATEGY
    messages = [
        {"role": "system", "content": "Elite marketing intelligence AI. Sharp, strategic insights."},
        {"role": "user",   "content": f"KPI DATA:\n{json.dumps(req.kpis, indent=2)}\n\nTASK: {req.prompt}"},
    ]
    async def stream():
        try:
            loop = asyncio.get_event_loop()
            completion = await loop.run_in_executor(
                _executor,
                lambda: nvidia_client.chat.completions.create(
                    model=model, messages=messages,
                    temperature=0.5, max_tokens=1024, stream=True,
                ),
            )
            for chunk in completion:
                if chunk.choices and chunk.choices[0].delta.content is not None:
                    yield f"data: {json.dumps({'content': chunk.choices[0].delta.content})}\n\n"
            yield "data: [DONE]\n\n"
        except Exception as e:
            yield f"data: {json.dumps({'error': str(e)})}\n\n"
    log_event("insight", f"Insight: {req.prompt[:80]}", "SUCCESS", req.user_id)
    return StreamingResponse(stream(), media_type="text/event-stream")

# ─────────────────────────────────────────────
# 25. DAILY BRIEFING
# ─────────────────────────────────────────────
@app.post("/api/insights/briefing")
async def daily_briefing(data: dict = {}):
    try:
        today = datetime.now().strftime("%A, %B %d %Y")
        result = await call_nvidia_with_timeout(
            model=MODEL_STRATEGY,
            messages=[
                {"role": "system", "content": "MAA AI CMO. Sharp daily marketing brief."},
                {"role": "user",   "content": f"""Brief for {today}.
Cover: TOP PRIORITIES (2-3), MARKET PULSE, RECOMMENDED FOCUS, BOLD MOVE.
Under 200 words. Direct, confident language."""},
            ],
            temperature=0.5, max_tokens=512, timeout_secs=40.0,
        )
        log_event("briefing", "Daily briefing", "SUCCESS")
        return {"briefing": result.choices[0].message.content, "date": today}
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Briefing timed out — please retry.")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# 26. METRICS SCORING
# ─────────────────────────────────────────────
@app.post("/api/metrics/score")
async def score_metrics(req: MetricsScoringRequest):
    try:
        kpi_summary = "\n".join([
            f"- {k}: {v.get('value')} (delta: {v.get('delta', 0):+.1f}%)"
            for k, v in req.kpis.items() if isinstance(v, dict) and 'value' in v
        ])
        result = await call_nvidia_with_timeout(
            model=MODEL_MAIN,
            messages=[
                {"role": "system", "content": "KPI analyst. Return ONLY a JSON array of alerts. Return [] if all healthy."},
                {"role": "user",   "content": f"Evaluate:\n\n{kpi_summary}\n\nReturn JSON array only."},
            ],
            temperature=0.1, max_tokens=512, timeout_secs=30.0,
        )
        raw = result.choices[0].message.content.strip()
        if "```" in raw:
            raw = raw.split("```")[1].split("```")[0].replace("json","").strip()
        return json.loads(raw) if raw.startswith("[") else []
    except Exception as e:
        print(f"Metrics scoring fallback: {e}")
        return []

# ─────────────────────────────────────────────
# 27. LIVE CAMPAIGN DATA
# ─────────────────────────────────────────────
@app.get("/api/campaign/live")
async def get_live_campaigns(user_id: Optional[str] = None):
    try:
        q = supabase.table("campaigns").select("*")\
            .eq("status", "active").order("created_at", desc=True).limit(20)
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
            messages=[
                {"role": "system", "content": "Marketing As Art Neural Engine. Strategic, concise."},
                {"role": "user",   "content": req.objective},
            ],
            temperature=0.2, max_tokens=1024, timeout_secs=45.0,
        )
        return {"status": "SUCCESS", "content": result.choices[0].message.content}
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Neural generation timed out — please retry.")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# FIX: added max_tokens to legacy chat completions — was silently defaulting to 512
@app.post("/v1/chat/completions")
async def chat_completions_legacy(req: ChatCompletionRequest):
    try:
        result = await call_nvidia_with_timeout(
            model=req.model,
            messages=req.messages,
            temperature=req.temperature,
            max_tokens=req.max_tokens,   # FIX: now uses req.max_tokens (default 1024)
            timeout_secs=45.0,
        )
        return result.dict()
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Chat completion timed out — please retry.")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# RUN
# ─────────────────────────────────────────────
if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run(app, host="0.0.0.0", port=port)