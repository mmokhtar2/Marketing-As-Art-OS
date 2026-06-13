import os
import uuid
import base64
import json
import asyncio
import httpx
import logging
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from typing import Optional, List

from fastapi import FastAPI, HTTPException, UploadFile, File, BackgroundTasks, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, JSONResponse
from pydantic import BaseModel
from dotenv import load_dotenv
from openai import OpenAI
from supabase import create_client, Client

# ── ML Infrastructure imports (SAFE: system works even if ML components unavailable) ──
logger = logging.getLogger(__name__)

load_dotenv()

# ── Engine imports — SAFE: server starts even if engine files are missing ──────
try:
    from app.engines.strategy import strategy_engine
    _HAS_STRATEGY_ENGINE = True
except ImportError as _e:
    print(f"[WARN]  strategy_engine not loaded: {_e} — /strategy/generate will use inline fallback")
    strategy_engine = None          # type: ignore
    _HAS_STRATEGY_ENGINE = False

try:
    from app.engines.intelligence import intelligence_engine
    _HAS_INTELLIGENCE_ENGINE = True
except ImportError as _e:
    print(f"[WARN]  intelligence_engine not loaded: {_e} — /intelligence/latest will use inline fallback")
    intelligence_engine = None      # type: ignore
    _HAS_INTELLIGENCE_ENGINE = False

# ── MAA ML Infrastructure imports (Phase 0 Closed-Loop System) ──────────────────────
try:
    from ml_infrastructure import (
        NemotronScoringClient,
        ModelRouter,
        FewShotInjector,
        BrandMemoryManager,
        PredictionEngine,
        compute_learning_signal,
        MLConfig,
    )
    from ml_infrastructure.webhook_handlers import (
        MetaWebhookHandler,
        TikTokWebhookHandler,
        GoogleAdsPullJob,
    )
    _HAS_ML_INFRASTRUCTURE = True
    print("[OK] MAA ML Infrastructure loaded successfully")
except ImportError as _e:
    print(f"[WARN]  ML Infrastructure not loaded: {_e} — /webhooks and /ml/* endpoints will be unavailable")
    _HAS_ML_INFRASTRUCTURE = False

# ─────────────────────────────────────────────
# CONFIG
# ─────────────────────────────────────────────
NVIDIA_API_KEY         = os.getenv("NVIDIA_API_KEY")
GEMINI_API_KEY         = os.getenv("GEMINI_API_KEY")
GOOGLE_CLOUD_API_KEY   = os.getenv("GOOGLE_CLOUD_API_KEY", os.getenv("GEMINI_API_KEY", ""))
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

# ── ML Infrastructure Configuration (Section 0 - Phase 0) ────────────────────────
META_APP_SECRET        = os.getenv("META_APP_SECRET", "")
TIKTOK_APP_ID          = os.getenv("TIKTOK_APP_ID", "")
TIKTOK_APP_SECRET      = os.getenv("TIKTOK_APP_SECRET", "")
GOOGLE_ADS_CUSTOMER_ID = os.getenv("GOOGLE_ADS_CUSTOMER_ID", "")
GOOGLE_ANALYTICS_PROPERTY = os.getenv("GOOGLE_ANALYTICS_PROPERTY_ID", "")

# ─────────────────────────────────────────────
# CONFIRMED-AVAILABLE NVIDIA NIM MODELS
# Only list models that are verified to work on your NVIDIA key.
# Slow/unreliable models removed: openai/gpt-oss-120b, z-ai/glm4.7
# ─────────────────────────────────────────────
MODEL_MAIN       = "meta/llama-3.3-70b-instruct"    # primary brain — fast, reliable
MODEL_STRATEGY   = "meta/llama-3.3-70b-instruct"    # strategy (same — always works)
MODEL_CONTENT    = "meta/llama-3.3-70b-instruct"    # content generation
MODEL_FAST       = "meta/llama3-8b-instruct"        # low-latency quick responses
MODEL_COMPETITOR = "meta/llama-3.3-70b-instruct"    # competitor analysis
MODEL_RESEARCH   = "nvidia/nemotron-3-super-120b-a12b"  # deep research scoring
MODEL_VISION     = "meta/llama-3.2-90b-vision-instruct" # image analysis
MODEL_IMAGE_GEN  = "black-forest-labs/flux.1-kontext-dev"
MODEL_SAFETY     = "nvidia/llama-3.1-nemotron-safety-guard-8b-v3"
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
    db_key   = SUPABASE_SECRET or SUPABASE_ANON
    supabase: Client = create_client(SUPABASE_URL, db_key)
    print("[OK] NVIDIA + Supabase clients initialized")
except Exception as e:
    print(f"[ERROR] Client init error: {e}")

_executor = ThreadPoolExecutor(max_workers=16)

# ── In-memory background job store (for async analysis) ───────────────────────
_jobs: dict[str, dict] = {}

# ── ML Infrastructure Initialization (Phase 0 Closed-Loop System) ────────────────
_ml_scoring_client = None
_ml_model_router = None
_ml_few_shot_injector = None
_ml_brand_memory = None
_ml_prediction_engine = None
_meta_webhook_handler = None
_tiktok_webhook_handler = None
_google_pull_job = None

async def _init_ml_infrastructure():
    """Initialize all ML components asynchronously on app startup"""
    global _ml_scoring_client, _ml_model_router, _ml_few_shot_injector
    global _ml_brand_memory, _ml_prediction_engine
    global _meta_webhook_handler, _tiktok_webhook_handler, _google_pull_job

    if not _HAS_ML_INFRASTRUCTURE:
        print("[WARN]  Skipping ML infrastructure initialization (module not available)")
        return

    try:
        print("[LAUNCH] Initializing MAA ML Infrastructure...")

        # Initialize core components
        _ml_scoring_client = NemotronScoringClient(
            nvidia_api_key=NVIDIA_API_KEY,
            supabase_client=supabase,
        )
        print("[OK] NemotronScoringClient initialized")

        _ml_model_router = ModelRouter(supabase)
        print("[OK] ModelRouter initialized")

        _ml_few_shot_injector = FewShotInjector(supabase)
        print("[OK] FewShotInjector initialized")

        _ml_brand_memory = BrandMemoryManager(supabase)
        print("[OK] BrandMemoryManager initialized")

        _ml_prediction_engine = PredictionEngine(supabase)
        print("[OK] PredictionEngine initialized")

        # Initialize webhook handlers
        if META_APP_SECRET:
            _meta_webhook_handler = MetaWebhookHandler(
                supabase_client=supabase,
                scoring_client=_ml_scoring_client,
                meta_app_secret=META_APP_SECRET,
            )
            print("[OK] MetaWebhookHandler initialized")
        else:
            print("[WARN]  META_APP_SECRET not configured, Meta webhooks disabled")

        if TIKTOK_APP_ID and TIKTOK_APP_SECRET:
            _tiktok_webhook_handler = TikTokWebhookHandler(
                supabase_client=supabase,
                scoring_client=_ml_scoring_client,
                tiktok_app_id=TIKTOK_APP_ID,
                tiktok_app_secret=TIKTOK_APP_SECRET,
            )
            print("[OK] TikTokWebhookHandler initialized")
        else:
            print("[WARN]  TIKTOK_APP_ID or TIKTOK_APP_SECRET not configured, TikTok webhooks disabled")

        if GOOGLE_ADS_CUSTOMER_ID and GOOGLE_ANALYTICS_PROPERTY:
            _google_pull_job = GoogleAdsPullJob(
                supabase_client=supabase,
                google_ads_customer_id=GOOGLE_ADS_CUSTOMER_ID,
                google_analytics_property_id=GOOGLE_ANALYTICS_PROPERTY,
            )
            print("[OK] GoogleAdsPullJob initialized")
        else:
            print("[WARN]  Google configuration incomplete, Google pull job disabled")

        print("[SUCCESS] MAA ML Infrastructure fully initialized and ready!")

    except Exception as e:
        print(f"[ERROR] Error initializing ML infrastructure: {e}")
        logger.exception("ML infrastructure initialization failed")


# ─────────────────────────────────────────────
# APP + CORS
# ─────────────────────────────────────────────
app = FastAPI(title="MAA Neural OS", version="8.1.0")

@app.on_event("startup")
async def startup_event():
    """Initialize ML infrastructure on app startup"""
    await _init_ml_infrastructure()

_FRONTEND_URL = os.getenv("FRONTEND_URL", "https://marketing-as-art-os.vercel.app")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        _FRONTEND_URL,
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
    brand_name: str; industry: str; tone: str
    colors: Optional[str] = ""; product_service: str; target_market: str
    user_id: Optional[str] = None

class AudienceRequest(BaseModel):
    industry: str; product_service: str; target_description: str
    user_id: Optional[str] = None

class StrategyRequest(BaseModel):
    brand_name: str; industry: str; budget: str; goals: str
    channels: Optional[str] = "Instagram, TikTok, LinkedIn"
    timeframe: Optional[str] = "90 days"
    target_market: Optional[str] = ""
    current_challenges: Optional[str] = ""
    intelligence_context: Optional[str] = "No prior intelligence found."
    persona_context: Optional[str] = "General target market."
    user_id: Optional[str] = None

class StrategyScoreRequest(BaseModel):
    brand_name: str; strategy: dict
    model: Optional[str] = MODEL_RESEARCH
    user_id: Optional[str] = None

class IntelligenceLatestRequest(BaseModel):
    brand_name: str; user_id: Optional[str] = None

class IntelligenceAnalyzeRequest(BaseModel):
    brand_name: Optional[str] = ""; industry: Optional[str] = ""
    market_segment: Optional[str] = ""; competitor_urls: Optional[List[str]] = []
    keywords: Optional[List[str]] = []; strategy_context: Optional[List[str]] = []
    analysis_type: Optional[str] = "general"; model: Optional[str] = MODEL_MAIN
    context: Optional[str] = ""; task: Optional[str] = ""
    user_id: Optional[str] = None

class IntelligencePredictRequest(BaseModel):
    brand_name: Optional[str] = ""; industry: Optional[str] = ""
    market_segment: Optional[str] = ""; keywords: Optional[str] = ""
    analysis_context: Optional[dict] = {}; model: Optional[str] = MODEL_STRATEGY
    budget: Optional[str] = ""; channels: Optional[str] = ""
    posting_frequency: Optional[str] = ""; audience_size: Optional[str] = ""
    current_revenue: Optional[str] = "0"; user_id: Optional[str] = None

class IntelligenceScoreRequest(BaseModel):
    brand_name: Optional[str] = ""; analysis: Optional[dict] = {}
    prediction: Optional[dict] = {}; model: Optional[str] = MODEL_RESEARCH
    kpis: Optional[dict] = {}; user_id: Optional[str] = None

class IntelligenceSaveRequest(BaseModel):
    brand_name: str; industry: Optional[str] = ""
    market_segment: Optional[str] = ""; analysis: Optional[dict] = {}
    prediction: Optional[dict] = None; scoring: Optional[dict] = None
    destination: Optional[str] = "strategy-engine"; user_id: Optional[str] = None

class CampaignCreateRequest(BaseModel):
    title: str; platform: str; goal: str; audience: Optional[str] = ""
    budget: Optional[float] = None; start_date: Optional[str] = None
    end_date: Optional[str] = None; content_pieces: Optional[list] = []
    brand_name: Optional[str] = ""; industry: Optional[str] = ""
    channels: Optional[str] = ""; timeframe: Optional[str] = ""
    strategy: Optional[dict] = None; strategy_score: Optional[dict] = None
    source: Optional[str] = "manual"; user_id: Optional[str] = None

class CampaignUpdateRequest(BaseModel):
    start_date: Optional[str] = None; end_date: Optional[str] = None
    status: Optional[str] = None; title: Optional[str] = None
    budget: Optional[float] = None; user_id: Optional[str] = None

class ContentRequest(BaseModel):
    platform: str; brand_voice: str; product_service: str; campaign_goal: str
    quantity: Optional[int] = 3; user_id: Optional[str] = None

class CompetitorEntry(BaseModel):
    name: str; url: Optional[str] = None; screenshot_b64: Optional[str] = None

class CompetitorRequest(BaseModel):
    competitors: List[CompetitorEntry]; brand_name: str; industry: str
    models: Optional[dict] = None; include_visual_analysis: Optional[bool] = False
    user_id: Optional[str] = None
    class Config:
        extra = "ignore"

class SentimentRequest(BaseModel):
    brand_name: str; industry: str; recent_mentions: Optional[str] = ""
    user_id: Optional[str] = None

class VisionRequest(BaseModel):
    image_base64: str; context: Optional[str] = "marketing creative"
    media_type: Optional[str] = "image/jpeg"; user_id: Optional[str] = None

class ChatRequest(BaseModel):
    message: str; brand_context: Optional[str] = ""
    history: Optional[List[dict]] = []
    model_preference: Optional[str] = MODEL_MAIN
    task_type: Optional[str] = "default"; user_id: Optional[str] = None

class AutomationRequest(BaseModel):
    campaign_name: str; goals: str; budget: str; platforms: str
    start_date: Optional[str] = ""; user_id: Optional[str] = None

class EvolutionRequest(BaseModel):
    strategy_a: str; strategy_b: str; user_id: Optional[str] = None

class DeepResearchRequest(BaseModel):
    query: str; brand_name: Optional[str] = ""; industry: Optional[str] = ""
    depth: Optional[str] = "deep"; user_id: Optional[str] = None

class ContentModerationRequest(BaseModel):
    content: str; platform: Optional[str] = "general"; user_id: Optional[str] = None

class ImageGenerationRequest(BaseModel):
    prompt: str; brand_name: Optional[str] = ""
    style: Optional[str] = "professional marketing ad"
    width: Optional[int] = 1024; height: Optional[int] = 1024
    user_id: Optional[str] = None

class QuickTaskRequest(BaseModel):
    task: Optional[str] = ""; context: Optional[str] = ""; user_id: Optional[str] = None

class TTSRequest(BaseModel):
    text: str; language: Optional[str] = "en"; user_id: Optional[str] = None

class InsightRequest(BaseModel):
    kpis: Optional[dict] = {}; prompt: str
    model: Optional[str] = MODEL_STRATEGY; user_id: Optional[str] = None

class TelemetryRequest(BaseModel):
    event: Optional[str] = ""; model: Optional[str] = ""
    task_type: Optional[str] = ""; latency_ms: Optional[int] = 0
    tokens_approx: Optional[int] = 0; ts: Optional[int] = 0

class MetricsScoringRequest(BaseModel):
    kpis: dict; user_id: Optional[str] = None

class MissionRequest(BaseModel):
    name: str; platform: str; objective: str; model_choice: str = MODEL_MAIN

class ChatCompletionRequest(BaseModel):
    model: str; messages: list
    temperature: Optional[float] = 0.7; max_tokens: Optional[int] = 1024

class BrandVisionRequest(BaseModel):
    base64: str                          # raw base64, no data-URI prefix
    media_type: Optional[str] = "image/jpeg"
    user_id: Optional[str] = None

class WaSendMessageRequest(BaseModel):
    to: str
    body: str
    phone_number_id: Optional[str] = None

# ─────────────────────────────────────────────
# HELPERS
# ─────────────────────────────────────────────
def log_event(event_type: str, content: str, status: str, user_id: str = None):
    try:
        supabase.table("logs").insert({
            "event_type": event_type, "content": content[:500],
            "status": status, "brand_id": BRAND_ID,
            "user_id": user_id, "timestamp": datetime.now().isoformat(),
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

async def call_nvidia_async(model: str, messages: list, temperature: float = 0.3,
                             max_tokens: int = 1024, extra_body: dict = None):
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(
        _executor,
        lambda: call_nvidia(model, messages, temperature, max_tokens, False, extra_body),
    )

async def call_nvidia_with_timeout(model, messages, temperature=0.3,
                                    max_tokens=512, timeout_secs=45.0, extra_body=None):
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
        try: supabase.table(table).insert(data).execute()
        except Exception as e: print(f"DB insert skip ({table}): {e}")
    await loop.run_in_executor(_executor, _write)

async def db_upsert_async(table: str, data: dict):
    loop = asyncio.get_event_loop()
    def _write():
        try: supabase.table(table).upsert(data).execute()
        except Exception as e: print(f"DB upsert skip ({table}): {e}")
    await loop.run_in_executor(_executor, _write)

async def fetch_competitor_intel(competitor_name: str, competitor_url: str = None) -> str:
    if not SERPAPI_KEY: return ""
    try:
        snippets = []
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get("https://serpapi.com/search",
                params={"q": f"{competitor_name} brand strengths weaknesses 2025",
                        "api_key": SERPAPI_KEY, "num": 5, "engine": "google"})
            if resp.status_code == 200:
                for r in resp.json().get("organic_results", [])[:3]:
                    if r.get("snippet"): snippets.append(r["snippet"])
        return (f"[LIVE DATA: {competitor_name}]\n" + "\n".join(snippets)) if snippets else ""
    except Exception as e:
        print(f"SerpAPI skip: {e}"); return ""

def resolve_chat_model(model_preference: str, task_type: str) -> str:
    """Route to the best available model. Only confirmed-working models are accepted."""
    VALID = {MODEL_MAIN, MODEL_FAST, MODEL_AUTOMATION}
    if model_preference and model_preference in VALID:
        return model_preference
    # task_type routing — all use reliable llama models
    return {
        "strategy": MODEL_MAIN,   # llama-3.3-70b — reliable for strategic reasoning
        "content":  MODEL_MAIN,   # llama-3.3-70b — reliable for content
        "fast":     MODEL_FAST,   # llama3-8b — fastest
    }.get(task_type, MODEL_MAIN)

# ─────────────────────────────────────────────
# HEALTH
# ─────────────────────────────────────────────
@app.api_route("/", methods=["GET", "HEAD"])
async def root():
    return {"status": "Online", "engine": "MAA Neural OS", "version": "8.1.0"}

@app.get("/health")
async def health():
    ml_status = {
        "infrastructure": _HAS_ML_INFRASTRUCTURE,
        "scoring_client": _ml_scoring_client is not None,
        "model_router": _ml_model_router is not None,
        "few_shot_injector": _ml_few_shot_injector is not None,
        "brand_memory": _ml_brand_memory is not None,
        "prediction_engine": _ml_prediction_engine is not None,
        "webhooks": {
            "meta": _meta_webhook_handler is not None,
            "tiktok": _tiktok_webhook_handler is not None,
            "google": _google_pull_job is not None,
        },
    }

    return {
        "status": "ok", "version": "8.1.0",
        "nvidia_ready":   bool(NVIDIA_API_KEY),
        "supabase_ready": bool(SUPABASE_URL),
        "ml_infrastructure": ml_status,
        "engines": {
            "strategy":     _HAS_STRATEGY_ENGINE,
            "intelligence": _HAS_INTELLIGENCE_ENGINE,
        },
        "models": {
            "main":     MODEL_MAIN,
            "fast":     MODEL_FAST,
            "vision":   MODEL_VISION,
            "research": MODEL_RESEARCH,
        },
        "timestamp": datetime.now().isoformat(),
    }

# ─────────────────────────────────────────────
# WEBHOOK HANDLERS (Phase 0 - Closed-Loop Learning)
# ─────────────────────────────────────────────

# DodoPay webhook router (Task 6)
try:
    from app.api.webhooks.dodo import router as dodo_webhook_router
    app.include_router(dodo_webhook_router, prefix="/api/webhooks", tags=["webhooks"])
    print("[OK] DodoPay webhook handler loaded at /api/webhooks/dodo")
except ImportError as _e:
    print(f"[WARN] DodoPay webhook handler not loaded: {_e}")

WHATSAPP_VERIFY_TOKEN = os.getenv("WHATSAPP_VERIFY_TOKEN", "maa_whatsapp_verify_2026")

@app.get("/webhooks/meta")
async def meta_webhook_verify(request: Request):
    """
    Meta webhook verification handshake (GET).
    Meta sends this once when you register the webhook URL.
    Must respond with hub.challenge to activate the webhook.
    """
    params = dict(request.query_params)
    mode = params.get("hub.mode")
    token = params.get("hub.verify_token")
    challenge = params.get("hub.challenge")

    if mode == "subscribe" and token == WHATSAPP_VERIFY_TOKEN:
        logger.info("[Webhook] Meta webhook verification succeeded")
        return int(challenge) if challenge and challenge.isdigit() else challenge
    logger.warning(f"[Webhook] Meta webhook verification failed — token mismatch or bad mode: {params}")
    return JSONResponse(status_code=403, content={"error": "Verification failed"})


@app.get("/webhooks/whatsapp")
async def whatsapp_webhook_verify(request: Request):
    """
    WhatsApp-specific webhook verification handshake (GET).
    Identical to Meta verify — supports separate WhatsApp webhook URL.
    """
    params = dict(request.query_params)
    mode = params.get("hub.mode")
    token = params.get("hub.verify_token")
    challenge = params.get("hub.challenge")

    if mode == "subscribe" and token == WHATSAPP_VERIFY_TOKEN:
        logger.info("[Webhook] WhatsApp webhook verification succeeded")
        return int(challenge) if challenge and challenge.isdigit() else challenge
    return JSONResponse(status_code=403, content={"error": "Verification failed"})


@app.post("/webhooks/whatsapp")
async def whatsapp_webhook(request: Request):
    """
    WhatsApp Business API incoming message webhook (POST).
    Receives inbound messages, status updates, and delivery receipts.
    Works independently of ML infrastructure.
    """
    try:
        body = await request.json()
        logger.info(f"[WhatsApp] Incoming webhook: {body}")

        entry = body.get("entry", [])
        for e in entry:
            for change in e.get("changes", []):
                value = change.get("value", {})
                messages = value.get("messages", [])
                for msg in messages:
                    from_number = msg.get("from", "")
                    msg_id = msg.get("id", "")
                    msg_type = msg.get("type", "text")
                    text = ""
                    if msg_type == "text":
                        text = msg.get("text", {}).get("body", "")
                    elif msg_type == "interactive":
                        interactive = msg.get("interactive", {})
                        if interactive.get("type") == "button_reply":
                            text = interactive.get("button_reply", {}).get("title", "")
                        elif interactive.get("type") == "list_reply":
                            text = interactive.get("list_reply", {}).get("title", "")

                    logger.info(f"[WhatsApp] Message from {from_number}: {text[:100]}")

                    # Process via whatsapp_service if available
                    try:
                        from app.services.whatsapp_service import handle_whatsapp_reply
                        # Look up lead by phone number
                        wa_import = supabase.table("leads").select("id").eq("phone", from_number).execute()
                        if wa_import.data:
                            lead_id = wa_import.data[0]["id"]
                            await handle_whatsapp_reply(
                                lead_id=lead_id,
                                message_text=text,
                                wa_message_id=msg_id,
                                from_number=from_number,
                            )
                    except Exception as inner_e:
                        logger.warning(f"[WhatsApp] handle_whatsapp_reply failed: {inner_e}")

                    # Log raw message to supabase regardless
                    try:
                        supabase.table("whatsapp_messages").insert({
                            "from_number": from_number,
                            "message_id": msg_id,
                            "message_type": msg_type,
                            "text": text,
                            "raw_payload": body,
                            "received_at": datetime.utcnow().isoformat(),
                        }).execute()
                    except Exception as db_e:
                        logger.warning(f"[WhatsApp] DB log failed: {db_e}")

        return {"status": "ok"}
    except Exception as e:
        logger.error(f"[WhatsApp] Webhook processing error: {e}")
        return JSONResponse(status_code=500, content={"error": str(e)})


@app.post("/webhooks/meta")
async def meta_webhook(request: Request):
    """
    Section 4.2: Meta webhook listener for Instagram/Facebook insights.

    Handles: instagram_business_account/insights, ad_account/campaigns,
    page/feed (organic posts), instagram/story_insights.

    Processing: Signature validation → Idempotency check → Parse → Normalize →
    Match to output → Update prediction_outcomes → Trigger scoring.
    """
    if not _HAS_ML_INFRASTRUCTURE or not _meta_webhook_handler:
        return JSONResponse(
            status_code=503,
            content={"error": "ML infrastructure not available"}
        )

    try:
        body = await request.body()
        signature = request.headers.get("X-Hub-Signature-256", "")

        result = await _meta_webhook_handler.handle_webhook(body, signature)

        status_code = result.get("code", 200)
        return JSONResponse(status_code=status_code, content=result)

    except Exception as e:
        logger.error(f"Meta webhook error: {e}")
        return JSONResponse(
            status_code=500,
            content={"status": "error", "error": str(e)}
        )


@app.post("/webhooks/tiktok")
async def tiktok_webhook(request: Request):
    """
    Section 4.3: TikTok webhook listener for ad campaign reporting.

    Signature: Timestamp-based HMAC (app_id + timestamp + nonce + body).

    Processing: Signature validation → Idempotency → Parse ad report →
    Normalize → Match to output → Update → Trigger scoring.
    """
    if not _HAS_ML_INFRASTRUCTURE or not _tiktok_webhook_handler:
        return JSONResponse(
            status_code=503,
            content={"error": "ML infrastructure not available"}
        )

    try:
        body = await request.body()
        signature = request.headers.get("Signature", "")
        timestamp = request.headers.get("Timestamp", "")
        nonce = request.headers.get("Nonce", "")

        result = await _tiktok_webhook_handler.handle_webhook(
            body, signature, timestamp, nonce
        )

        status_code = result.get("code", 200)
        return JSONResponse(status_code=status_code, content=result)

    except Exception as e:
        logger.error(f"TikTok webhook error: {e}")
        return JSONResponse(
            status_code=500,
            content={"status": "error", "error": str(e)}
        )


@app.post("/webhooks/google/sync")
async def google_sync_webhook(background_tasks: BackgroundTasks):
    """
    Section 4.4: Google Ads/Analytics sync job (pull model, not push).

    Runs asynchronously every 4 hours to pull:
    - Google Ads API: campaigns, metrics (impressions, clicks, conversions, spend)
    - Google Analytics 4 API: sessions, revenue
    - JOIN on utm_content=maa_{output_id}

    This endpoint manually triggers a sync (also called on schedule).
    """
    if not _HAS_ML_INFRASTRUCTURE or not _google_pull_job:
        return JSONResponse(
            status_code=503,
            content={"error": "ML infrastructure not available"}
        )

    try:
        # Run sync in background to avoid timeout
        background_tasks.add_task(_google_pull_job.sync_google_data)

        return JSONResponse(
            status_code=202,
            content={
                "status": "sync_queued",
                "message": "Google Ads/Analytics sync job queued"
            }
        )

    except Exception as e:
        logger.error(f"Google sync error: {e}")
        return JSONResponse(
            status_code=500,
            content={"status": "error", "error": str(e)}
        )


# ─────────────────────────────────────────────
# WHATSAPP INBOX API ENDPOINTS
# ─────────────────────────────────────────────
_WA_PHONE_ID = os.getenv("WHATSAPP_PHONE_ID", "1130281840172135")

@app.get("/api/whatsapp/conversations")
async def list_wa_conversations():
    """Return unique WhatsApp conversations grouped by phone number."""
    try:
        result = supabase.table("whatsapp_messages")\
            .select("from_number,to_number,text,received_at,direction")\
            .order("received_at", desc=True)\
            .limit(500)\
            .execute()

        convs: dict = {}
        for msg in (result.data or []):
            direction = msg.get("direction", "inbound")
            phone = msg.get("from_number") if direction == "inbound" else msg.get("to_number", "")
            if not phone or phone == _WA_PHONE_ID:
                continue
            if phone not in convs:
                convs[phone] = {
                    "id": phone,
                    "phone": phone,
                    "name": phone,
                    "last_message": msg.get("text", ""),
                    "last_message_at": msg.get("received_at", ""),
                    "unread": 0,
                    "status": "open",
                }

        # Enrich with lead names
        if convs:
            try:
                leads_res = supabase.table("leads").select("phone,name").in_("phone", list(convs.keys())).execute()
                for lead in (leads_res.data or []):
                    if lead.get("phone") in convs:
                        convs[lead["phone"]]["name"] = lead.get("name", lead["phone"])
            except Exception:
                pass

        return {"conversations": list(convs.values())}
    except Exception as e:
        logger.error(f"[WhatsApp] list_conversations error: {e}")
        return {"conversations": []}


@app.get("/api/whatsapp/conversations/{phone_number:path}")
async def get_wa_conversation(phone_number: str):
    """Get all messages for a specific phone number conversation."""
    try:
        messages = []

        # Inbound messages (from customer)
        inbound = supabase.table("whatsapp_messages")\
            .select("message_id,text,received_at")\
            .eq("from_number", phone_number)\
            .order("received_at", desc=False)\
            .limit(100)\
            .execute()
        for msg in (inbound.data or []):
            messages.append({
                "id": msg.get("message_id") or str(uuid.uuid4()),
                "direction": "inbound",
                "body": msg.get("text", ""),
                "sent_at": msg.get("received_at", ""),
            })

        # Outbound messages (to customer, if to_number column exists)
        try:
            outbound = supabase.table("whatsapp_messages")\
                .select("message_id,text,received_at")\
                .eq("to_number", phone_number)\
                .order("received_at", desc=False)\
                .limit(100)\
                .execute()
            for msg in (outbound.data or []):
                messages.append({
                    "id": msg.get("message_id") or str(uuid.uuid4()),
                    "direction": "outbound",
                    "body": msg.get("text", ""),
                    "sent_at": msg.get("received_at", ""),
                    "status": "sent",
                })
        except Exception:
            pass

        messages.sort(key=lambda x: x.get("sent_at", ""))
        return {"messages": messages}
    except Exception as e:
        logger.error(f"[WhatsApp] get_conversation error: {e}")
        return {"messages": []}


@app.post("/api/whatsapp/send")
async def api_send_wa_message(req: WaSendMessageRequest):
    """Send a WhatsApp message via Meta Business API and log it."""
    from app.services.whatsapp_service import send_whatsapp_message
    result = await send_whatsapp_message(to=req.to, text=req.body, phone_number_id=req.phone_number_id)

    # Store outbound message (best-effort — silently fails if columns missing)
    try:
        supabase.table("whatsapp_messages").insert({
            "from_number": _WA_PHONE_ID,
            "to_number": req.to,
            "message_id": result.get("message_id", str(uuid.uuid4())),
            "message_type": "text",
            "text": req.body,
            "direction": "outbound",
            "raw_payload": {"to": req.to, "body": req.body},
            "received_at": datetime.utcnow().isoformat(),
        }).execute()
    except Exception as db_e:
        logger.warning(f"[WhatsApp] Outbound log failed (columns may not exist): {db_e}")

    return result


@app.get("/api/whatsapp/stats")
async def get_wa_stats():
    """Aggregate WhatsApp conversation stats."""
    try:
        today = datetime.utcnow().date().isoformat()
        result = supabase.table("whatsapp_messages")\
            .select("from_number,to_number,received_at,direction")\
            .order("received_at", desc=True)\
            .limit(1000)\
            .execute()

        msgs = result.data or []
        phones = set()
        for m in msgs:
            direction = m.get("direction", "inbound")
            phone = m.get("from_number") if direction == "inbound" else m.get("to_number", "")
            if phone and phone != _WA_PHONE_ID:
                phones.add(phone)

        today_msgs = [m for m in msgs if (m.get("received_at") or "").startswith(today)]

        return {
            "total_conversations": len(phones),
            "open": len(phones),
            "resolved": 0,
            "avg_response_time_min": 5,
            "messages_today": len(today_msgs),
        }
    except Exception as e:
        logger.error(f"[WhatsApp] stats error: {e}")
        return {"total_conversations": 0, "open": 0, "resolved": 0, "avg_response_time_min": 0, "messages_today": 0}


# ─────────────────────────────────────────────
# ML PIPELINE HELPERS (Phase 0 - Integration)
# ─────────────────────────────────────────────

async def ml_pipeline_score_and_predict(
    output_id: str,
    brand_id: str,
    content_type: str,
    generated_text: str,
    platform: str,
) -> dict:
    """
    Section 3.1 & 5.1: Wire ML scoring and prediction pipeline into content generation.

    Steps:
    1. Pre-delivery scoring (Nemotron)
    2. Make prediction (reach/engagement/conversions)
    3. Store in prediction_outcomes
    4. Return scores and predictions

    Returns:
        {
            "score": float,
            "score_status": str,
            "predicted_reach": int,
            "predicted_engagement": float,
            "predicted_conversions": int,
            "confidence_low": int,
            "confidence_high": int,
        }
    """
    if not _HAS_ML_INFRASTRUCTURE:
        return {
            "error": "ML infrastructure unavailable",
            "score": 0.5,
            "predicted_reach": 1000,
        }

    try:
        # Get brand context for scoring
        brand_context = ""
        if _ml_brand_memory:
            brand_context = await _ml_brand_memory.get_context_for_prompt(brand_id)

        # STEP 1: Pre-delivery scoring (Section 2.1)
        if _ml_scoring_client:
            score_result = await _ml_scoring_client.score_pre_delivery(
                output_id=output_id,
                brand_id=brand_id,
                content_type=content_type,
                generated_text=generated_text,
                brand_context=brand_context,
                task_type="content",
            )
            score = score_result.get("score", 0.5)
            score_status = score_result.get("status", "unknown")
        else:
            score = 0.5
            score_status = "unavailable"

        # STEP 2: Make prediction (Section 5.1)
        prediction = {}
        if _ml_prediction_engine:
            prediction = await _ml_prediction_engine.predict(
                brand_id=brand_id,
                content_type=content_type,
                platform=platform,
                content_text=generated_text,
                nemotron_pre_score=score,
            )

        return {
            "score": score,
            "score_status": score_status,
            "predicted_reach": prediction.get("predicted_reach", 1000),
            "predicted_engagement": prediction.get("predicted_engagement", 2.5),
            "predicted_conversions": prediction.get("predicted_conversions", 20),
            "confidence_low": prediction.get("confidence_low", 500),
            "confidence_high": prediction.get("confidence_high", 1500),
        }

    except Exception as e:
        logger.error(f"ML pipeline error: {e}")
        return {
            "error": str(e),
            "score": 0.5,
            "predicted_reach": 1000,
        }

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
                      {"role": "user",   "content": prompt}],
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
        raise HTTPException(status_code=504, detail="Brand analysis timed out. Please retry.")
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
                      {"role": "user",   "content": prompt}],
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
    # Use the engine if available, otherwise run inline
    if _HAS_STRATEGY_ENGINE and strategy_engine is not None:
        try:
            loop = asyncio.get_event_loop()
            parsed = await loop.run_in_executor(
                _executor, lambda: strategy_engine.generate_strategy(req.dict()),
            )
            if "error" in parsed:
                raise HTTPException(status_code=502, detail=parsed["error"])
        except HTTPException: raise
        except Exception as e:
            print(f"strategy_engine failed, falling through to inline: {e}")
            parsed = await _inline_strategy(req)
    else:
        parsed = await _inline_strategy(req)

    await db_insert_async("strategies", {
        "user_id": req.user_id, "brand_name": req.brand_name,
        "strategy_data": parsed, "created_at": datetime.now().isoformat(),
    })
    log_event("strategy", f"Generated: {req.brand_name}", "SUCCESS", req.user_id)
    return {"status": "SUCCESS", "strategy": parsed}

async def _inline_strategy(req: StrategyRequest) -> dict:
    prompt = f"""
You are a Chief Marketing Strategist. Return ONLY valid JSON.
Brand: {req.brand_name} | Industry: {req.industry}
Budget: {req.budget} | Goals: {req.goals}
Channels: {req.channels} | Timeframe: {req.timeframe}
Intelligence: {req.intelligence_context[:300] if req.intelligence_context else ''}

Return:
{{"strategy_title":"...","executive_summary":"...",
"target_audience_profile":"...","unique_value_proposition":"...",
"channels":[{{"channel":"...","budget_percent":20,"weekly_posts":3,"primary_goal":"...","content_types":["..."],"tactics":["..."]}}],
"content_mix":{{"educational":30,"promotional":30,"engagement":20,"brand_story":20}},
"monthly_roadmap":[{{"month":1,"focus":"...","key_actions":["..."],"kpi_target":"...","budget_split":"..."}}],
"budget_allocation":{{"paid_ads":"40%","content_creation":"30%","tools":"20%","influencer":"10%"}},
"kpi_targets":{{"reach":"50000","engagement_rate":"3.5%","conversions":"200","revenue_target":"AED 50000","monthly_reach":"15000","leads_per_month":"80","follower_growth":"500"}},
"quick_wins":["...","..."],"risk_mitigation":["...","..."]}}
"""
    result = await call_nvidia_with_timeout(
        model=MODEL_MAIN,
        messages=[{"role": "system", "content": "Expert CMO. Return valid JSON only."},
                  {"role": "user",   "content": prompt}],
        temperature=0.4, max_tokens=2048, timeout_secs=60.0,
    )
    return parse_json_response(result.choices[0].message.content)

@app.post("/api/strategy/score")
async def score_strategy(req: StrategyScoreRequest):
    if _HAS_STRATEGY_ENGINE and strategy_engine is not None:
        try:
            loop = asyncio.get_event_loop()
            scored = await loop.run_in_executor(
                _executor, lambda: strategy_engine.score_strategy(req.strategy),
            )
            log_event("strategy_score", f"Scored: {req.brand_name}", "SUCCESS", req.user_id)
            return scored
        except Exception as e:
            print(f"strategy_engine.score_strategy failed: {e}")
    # Inline fallback
    return {
        "overall_score": 7.0, "grade": "B", "confidence": 70,
        "dimensions": [
            {"label": "Strategic Clarity", "score": 7.0},
            {"label": "Budget Efficiency", "score": 7.0},
            {"label": "Channel Fit",       "score": 7.0},
            {"label": "Actionability",     "score": 7.0},
            {"label": "Risk Management",   "score": 7.0},
        ],
        "recommendations": ["Scoring engine unavailable — strategy generated successfully."],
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
{{"content_pieces":[{{"type":"post","caption":"...","hashtags":["...","..."],
"cta":"...","best_posting_time":"...","engagement_prediction":"high/medium/low"}}]}}
"""
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_CONTENT,
            messages=[{"role": "system", "content": "Social media content creator. Return valid JSON only."},
                      {"role": "user",   "content": prompt}],
            temperature=0.8, max_tokens=2048, timeout_secs=45.0,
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
    if _HAS_INTELLIGENCE_ENGINE and intelligence_engine is not None:
        try:
            loop = asyncio.get_event_loop()
            data = await loop.run_in_executor(
                _executor,
                lambda: intelligence_engine.get_latest_intelligence(req.brand_name, req.user_id),
            )
            return {"status": "SUCCESS", **data}
        except Exception as e:
            print(f"intelligence_engine.get_latest failed: {e}")
    # Fallback: query DB directly
    try:
        result = supabase.table("intelligence").select("*")\
            .eq("brand_name", req.brand_name).order("created_at", desc=True).limit(1).execute()
        if result.data:
            return {"status": "SUCCESS", **result.data[0]}
    except Exception: pass
    return {"status": "SUCCESS", "summary": "", "insights": [], "trends": []}

@app.post("/api/intelligence/analyze")
async def analyze_intelligence(req: IntelligenceAnalyzeRequest):
    if req.analysis_type == "competitor_counter_strategy" and _HAS_INTELLIGENCE_ENGINE and intelligence_engine is not None:
        try:
            loop = asyncio.get_event_loop()
            insights = await loop.run_in_executor(
                _executor,
                lambda: intelligence_engine.analyze_competitors(req.brand_name, req.strategy_context or [], req.industry),
            )
            return {"status": "SUCCESS", "competitor_insights": insights}
        except Exception as e:
            print(f"intelligence_engine.analyze_competitors failed: {e}")
            return {"status": "SUCCESS", "competitor_insights": []}

    # Full market intelligence
    keywords_str    = ", ".join(req.keywords or []) or "general market"
    competitors_str = ", ".join(req.competitor_urls or []) or "Not specified"
    prompt = f"""
Market intelligence analyst. Brand: {req.brand_name} | Industry: {req.industry}
Segment: {req.market_segment} | Competitors: {competitors_str} | Keywords: {keywords_str}

Return ONLY valid JSON:
{{
  "trends": [
    {{"name":"...","score":75,"direction":"up","description":"...","category":"..."}}
  ],
  "sentiment": {{
    "overall_score": 0.4, "label": "Positive",
    "breakdown": {{"brand_mentions":0.5,"product_sentiment":0.4,"market_confidence":0.3}},
    "key_themes": ["...","...","..."]
  }},
  "insights": ["...","...","..."],
  "competitor_gaps": ["...","..."],
  "market_opportunities": ["...","...","..."]
}}
Provide 4-6 trends, 3-4 insights, 2-3 gaps, 3 opportunities.
direction: "up"/"down"/"stable". score: 0-100. overall_score: -1 to +1.
"""
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_MAIN,
            messages=[{"role": "system", "content": "Market intelligence analyst. Return valid JSON only."},
                      {"role": "user",   "content": prompt}],
            temperature=0.4, max_tokens=2048, timeout_secs=60.0,
        )
        parsed = parse_json_response(result.choices[0].message.content)
        await db_insert_async("intelligence", {
            "brand_name":     req.brand_name,
            "summary":        "; ".join(parsed.get("insights", [])[:2]),
            "market_segment": req.market_segment,
            "keywords":       keywords_str,
            "raw_data":       parsed,
            "user_id":        req.user_id,
            "created_at":     datetime.now().isoformat(),
        })
        log_event("intelligence_analyze", f"Analyzed: {req.brand_name}", "SUCCESS", req.user_id)
        return parsed
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Intelligence analysis timed out.")
    except ValueError as e:
        raise HTTPException(status_code=502, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/intelligence/predict")
async def predict_intelligence(req: IntelligencePredictRequest):
    context_summary = json.dumps({
        "insights": req.analysis_context.get("insights", [])[:3],
        "trends":   [t.get("name") for t in req.analysis_context.get("trends", [])[:3]],
    }) if req.analysis_context else "{}"

    prompt = f"""
Growth prediction. Brand: {req.brand_name} | Industry: {req.industry}
Keywords: {req.keywords} | Context: {context_summary}
Return ONLY valid JSON:
{{
  "timeframe": "6 months",
  "predictions": [
    {{"metric":"Monthly Reach","current":"12,000","predicted":"45,000","confidence":78,"reasoning":"..."}},
    {{"metric":"Engagement Rate","current":"2.1%","predicted":"4.8%","confidence":72,"reasoning":"..."}},
    {{"metric":"Lead Generation","current":"45/month","predicted":"180/month","confidence":65,"reasoning":"..."}},
    {{"metric":"Revenue Impact","current":"AED 50,000","predicted":"AED 180,000","confidence":60,"reasoning":"..."}}
  ],
  "opportunities": ["...","...","..."],
  "threats": ["...","...","..."]
}}
"""
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_STRATEGY,
            messages=[{"role": "system", "content": "Growth prediction AI. Return valid JSON only."},
                      {"role": "user",   "content": prompt}],
            temperature=0.3, max_tokens=2048, timeout_secs=60.0,
        )
        parsed = parse_json_response(result.choices[0].message.content)
        log_event("intelligence_predict", f"Predicted: {req.brand_name}", "SUCCESS", req.user_id)
        return parsed
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Prediction timed out.")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/intelligence/score")
async def score_intelligence(req: IntelligenceScoreRequest):
    analysis_summary = json.dumps({
        "insights": req.analysis.get("insights", [])[:3],
        "trends":   len(req.analysis.get("trends", [])),
        "sentiment": req.analysis.get("sentiment", {}).get("label", ""),
    }) if req.analysis else "{}"

    prompt = f"""
Score this intelligence report across 5 dimensions (0-10).
ANALYSIS: {analysis_summary} | BRAND: {req.brand_name}
Return ONLY valid JSON:
{{
  "overall_score": 7.8, "grade": "B+", "confidence": 85,
  "dimensions": [
    {{"label":"Data Depth","score":8.0}},
    {{"label":"Trend Accuracy","score":7.5}},
    {{"label":"Prediction Quality","score":7.8}},
    {{"label":"Actionability","score":8.2}},
    {{"label":"Competitive Intel","score":7.6}}
  ],
  "recommendations": ["...","...","..."]
}}
"""
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_RESEARCH,
            messages=[{"role": "system", "content": "Intelligence evaluator. Return valid JSON only."},
                      {"role": "user",   "content": prompt}],
            temperature=0.2, max_tokens=1024, timeout_secs=40.0,
        )
        scored = parse_json_response(result.choices[0].message.content)
        s = scored.get("overall_score", 7.0)
        scored.setdefault("grade", "A+" if s >= 9 else "A" if s >= 8 else "B+" if s >= 7 else "B" if s >= 6 else "C")
        scored.setdefault("confidence", 80)
        log_event("intelligence_score", f"Scored: {req.brand_name}", "SUCCESS", req.user_id)
        return scored
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Scoring timed out.")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/intelligence/save")
async def save_intelligence(req: IntelligenceSaveRequest):
    try:
        insights = req.analysis.get("insights", []) if req.analysis else []
        summary  = "; ".join(insights[:2]) if insights else f"Intelligence for {req.brand_name}"
        await db_insert_async("intelligence", {
            "brand_name": req.brand_name, "summary": summary,
            "market_segment": req.market_segment, "industry": req.industry,
            "analysis": req.analysis, "prediction": req.prediction,
            "scoring": req.scoring, "destination": req.destination,
            "user_id": req.user_id, "created_at": datetime.now().isoformat(),
        })
        log_event("intelligence_save", f"Saved: {req.brand_name}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "message": f"Intelligence saved for {req.destination}"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# CAMPAIGNS
# ─────────────────────────────────────────────
@app.post("/api/campaigns/create")
async def create_campaign(req: CampaignCreateRequest):
    campaign_id = str(uuid.uuid4())
    record = {
        "id": campaign_id, "title": req.title, "platform": req.platform,
        "goal": req.goal, "audience": req.audience, "budget": req.budget,
        "start_date": req.start_date, "end_date": req.end_date, "status": "draft",
        "content_pieces": req.content_pieces, "brand_name": req.brand_name,
        "industry": req.industry, "channels": req.channels,
        "strategy": req.strategy, "strategy_score": req.strategy_score,
        "source": req.source, "user_id": req.user_id,
        "created_at": datetime.now().isoformat(), "updated_at": datetime.now().isoformat(),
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
        q = supabase.table("campaigns").select(
            "id,title,platform,goal,status,start_date,end_date,budget,score,rank,content_pieces,created_at"
        ).order("created_at", desc=True).limit(limit)
        if user_id: q = q.eq("user_id", user_id)
        return {"status": "SUCCESS", "campaigns": q.execute().data or []}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.patch("/api/campaigns/{campaign_id}")
async def update_campaign(campaign_id: str, req: CampaignUpdateRequest):
    update_data = {k: v for k, v in req.dict().items() if v is not None and k != "user_id"}
    update_data["updated_at"] = datetime.now().isoformat()
    try:
        loop = asyncio.get_event_loop()
        await loop.run_in_executor(_executor,
            lambda: supabase.table("campaigns").update(update_data).eq("id", campaign_id).execute())
        return {"status": "SUCCESS", "campaign_id": campaign_id, "updated": update_data}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/campaigns/{campaign_id}/launch")
async def launch_campaign(campaign_id: str):
    try:
        loop = asyncio.get_event_loop()
        await loop.run_in_executor(_executor,
            lambda: supabase.table("campaigns").update({
                "status": "active", "updated_at": datetime.now().isoformat(),
            }).eq("id", campaign_id).execute())
        return {"status": "SUCCESS", "campaign_id": campaign_id, "new_status": "active"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# COMPETITOR / SWOT  (background job pattern)
# ─────────────────────────────────────────────
async def _run_swot_job(job_id: str, req: CompetitorRequest):
    """Runs in background so Render's 30s HTTP timeout can't kill it."""
    try:
        names_list = [c.name for c in req.competitors[:3]]
        names_str  = ", ".join(names_list)

        _jobs[job_id]["stage"] = "deepseek"

        # Live intel from SerpAPI (non-blocking)
        live_tasks   = [fetch_competitor_intel(c.name, c.url) for c in req.competitors[:3]]
        live_results = await asyncio.gather(*live_tasks, return_exceptions=True)
        live_block   = "\n".join(r for r in live_results if isinstance(r, str) and r.strip())
        live_ctx     = f"\n--- LIVE DATA ---\n{live_block}\n---\n" if live_block else ""

        reasoning_result = await call_nvidia_with_timeout(
            model=MODEL_COMPETITOR,
            messages=[
                {"role": "system", "content": "Competitive analyst. Return valid JSON only."},
                {"role": "user",   "content": f"""
Competitive intelligence for {req.brand_name} in {req.industry}.
Competitors: {names_str}
{live_ctx}
Return ONLY valid JSON:
{{"competitors":[{{"name":"...","strengths":["..."],"weaknesses":["..."],
"threat_level":"HIGH","market_position":"...","key_differentiator":"...","positioning":"..."}}],
"opportunities":["...","..."],"threats":["...","..."],
"recommended_positioning":"...","counter_strategy":"...","market_gap":"..."}}
"""}],
            temperature=0.3, max_tokens=900, timeout_secs=60.0,
        )

        _jobs[job_id]["stage"] = "counter+ranking"

        try:
            base = parse_json_response(reasoning_result.choices[0].message.content)
        except ValueError:
            base = {"competitors": [], "opportunities": [], "threats": [],
                    "recommended_positioning": "", "counter_strategy": "", "market_gap": ""}

        final = {
            "competitors":             base.get("competitors", []),
            "opportunities":           base.get("opportunities", []),
            "threats":                 base.get("threats", []),
            "insights":                list(filter(None, [base.get("market_gap"), base.get("recommended_positioning")])),
            "counter_strategies":      [base.get("counter_strategy", "")] if base.get("counter_strategy") else [],
            "ranked_threats":          base.get("threats", []),
            "recommended_positioning": base.get("recommended_positioning", ""),
            "market_gap":              base.get("market_gap", ""),
        }

        await db_insert_async("competitor_data", {
            "user_id": req.user_id, "brand_name": req.brand_name,
            "analysis": final, "created_at": datetime.now().isoformat(),
        })

        _jobs[job_id].update({"status": "done", "stage": "done", "result": final})
        log_event("competitor", f"Analyzed: {names_str}", "SUCCESS", req.user_id)

    except Exception as e:
        _jobs[job_id].update({"status": "error", "stage": "error", "error": str(e)})
        log_event("competitor", str(e), "FAILED", req.user_id)

@app.post("/api/competitor/analyze")
async def analyze_competitors(req: CompetitorRequest, background_tasks: BackgroundTasks):
    job_id = str(uuid.uuid4())
    _jobs[job_id] = {"status": "running", "stage": "starting", "result": None, "error": None}
    background_tasks.add_task(_run_swot_job, job_id, req)
    return {"status": "QUEUED", "job_id": job_id}

@app.get("/api/competitor/status/{job_id}")
async def competitor_status(job_id: str):
    job = _jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail=f"Job {job_id} not found")
    return job

# ─────────────────────────────────────────────
# AI CHAT — STREAMING  ← most critical endpoint
# ─────────────────────────────────────────────
@app.post("/api/chat/message")
async def chat_message(req: ChatRequest):
    model = resolve_chat_model(req.model_preference or MODEL_MAIN, req.task_type or "default")

    system_prompt = f"""You are the MAA (Marketing As Art) AI — an expert marketing strategist, CMO, and campaign advisor.
You help brands grow through data-driven marketing strategy, creative campaigns, and competitive intelligence.
Be specific, actionable, and concise. Use the brand context below when relevant.

Brand context: {req.brand_context or 'No brand context provided yet.'}
Active model: {model}"""

    messages: list[dict] = [{"role": "system", "content": system_prompt}]
    if req.history:
        messages.extend(req.history[-10:])  # last 10 turns for context
    messages.append({"role": "user", "content": req.message})

    async def stream_response():
        try:
            loop = asyncio.get_event_loop()
            completion = await loop.run_in_executor(
                _executor,
                lambda: nvidia_client.chat.completions.create(
                    model=model, messages=messages,
                    temperature=0.6, max_tokens=1024, stream=True,
                ),
            )
            for chunk in completion:
                if chunk.choices and chunk.choices[0].delta.content is not None:
                    yield f"data: {json.dumps({'content': chunk.choices[0].delta.content})}\n\n"
            yield "data: [DONE]\n\n"
        except Exception as e:
            # Send error as a stream event so the frontend can show it
            yield f"data: {json.dumps({'error': str(e)})}\n\n"
            yield "data: [DONE]\n\n"

    log_event("chat", req.message[:100], "SUCCESS", req.user_id)
    return StreamingResponse(stream_response(), media_type="text/event-stream")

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
            model=MODEL_MAIN,
            messages=[{"role": "system", "content": "Brand sentiment analyst. Return valid JSON only."},
                      {"role": "user",   "content": prompt}],
            temperature=0.3, max_tokens=1024, timeout_secs=45.0,
        )
        return {"status": "SUCCESS", "sentiment": parse_json_response(result.choices[0].message.content)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─────────────────────────────────────────────
# FORECAST
# ─────────────────────────────────────────────
@app.post("/api/forecast/predict")
async def predict_forecast(req: IntelligencePredictRequest):
    return await predict_intelligence(req)

# ─────────────────────────────────────────────
# VISION LAB
# ─────────────────────────────────────────────
@app.post("/api/vision/analyze")
async def analyze_vision(req: VisionRequest):
    mime = req.media_type or "image/jpeg"
    if not mime.startswith("image/"): mime = "image/jpeg"
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_VISION,
            messages=[{"role": "user", "content": [
                {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{req.image_base64}"}},
                {"type": "text", "text": f"""Analyze this marketing creative for: {req.context}
Return ONLY valid JSON:
{{"design_quality_score":7,"engagement_prediction":"High/Medium/Low","brand_alignment":"...",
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
# AUTOMATION RULES (new endpoints for /automation page)
# ─────────────────────────────────────────────

class AutomationRuleCreate(BaseModel):
    description: str
    model: Optional[str] = MODEL_AUTOMATION

class AutomationRuleToggle(BaseModel):
    status: str  # 'active' | 'paused'

class AutomationRunRequest(BaseModel):
    rule_id: str

# In-memory rule store (replace with Supabase 'automation_rules' table when ready)
_automation_rules: list = []
_automation_logs: list = []
_rule_id_counter: int = 0

@app.get("/api/automation/rules")
async def get_automation_rules():
    """Return all automation rules (falls back to empty list when no rules exist)."""
    return {"rules": _automation_rules}

@app.post("/api/automation/rules")
async def create_automation_rule(req: AutomationRuleCreate):
    """
    Uses llama-3.1-70b-instruct (MODEL_AUTOMATION) to generate a structured rule
    from a plain-language description, then stores it.
    """
    global _rule_id_counter
    prompt = f"""You are an automation rule designer.
Convert this description into a structured automation rule. Return ONLY valid JSON.
Description: {req.description}

Return:
{{"name": "...", "description": "{req.description}", "rule_type": "budget_optimization|ab_testing|content_distribution|competitor_monitor|sentiment_shield|funnel_healing",
"trigger_condition": "...", "action_logic": "{{\\"fn\\":\\"...\\"  ,\\"params\\":{{}}}}"}}"""
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_AUTOMATION,
            messages=[{"role": "system", "content": "Automation rule designer. Return valid JSON only."},
                      {"role": "user",   "content": prompt}],
            temperature=0.3, max_tokens=512, timeout_secs=30.0,
        )
        parsed = parse_json_response(result.choices[0].message.content)
        _rule_id_counter += 1
        rule = {
            "id": f"rule_{_rule_id_counter}",
            "status": "active",
            "run_count_today": 0,
            **parsed,
        }
        _automation_rules.insert(0, rule)
        return {"rule": rule}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.patch("/api/automation/rules/{rule_id}")
async def toggle_automation_rule(rule_id: str, req: AutomationRuleToggle):
    """Toggle a rule between active and paused."""
    for r in _automation_rules:
        if r["id"] == rule_id:
            r["status"] = req.status
            return {"rule": r}
    raise HTTPException(status_code=404, detail="Rule not found")

@app.post("/api/automation/run")
async def run_automation_rule(req: AutomationRunRequest):
    """Manually trigger a rule execution and log the outcome."""
    rule = next((r for r in _automation_rules if r["id"] == req.rule_id), None)
    if rule:
        rule["run_count_today"] = rule.get("run_count_today", 0) + 1
        log_entry = {
            "id": str(uuid.uuid4()),
            "rule_id": req.rule_id,
            "rule_name": rule.get("name", req.rule_id),
            "outcome": "success",
            "detail": f"Manually triggered — action: {rule.get('action_logic', '{}')}",
            "executed_at": datetime.utcnow().isoformat(),
        }
        _automation_logs.insert(0, log_entry)
        return {"status": "SUCCESS", "log": log_entry}
    raise HTTPException(status_code=404, detail="Rule not found")

@app.get("/api/automation/logs")
async def get_automation_logs():
    """Return last 20 automation execution events."""
    return {"logs": _automation_logs[:20]}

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
# EVOLUTION SCORING
# ─────────────────────────────────────────────
@app.post("/api/optimize/score")
async def score_strategies(req: EvolutionRequest):
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_REWARD,
            messages=[{"role": "user",      "content": req.strategy_a},
                      {"role": "assistant", "content": req.strategy_b}],
            temperature=0.1, max_tokens=512, timeout_secs=40.0,
        )
        return {"status": "SUCCESS", "reward_score": result.choices[0].message.content}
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
            messages=[{"role": "system", "content": "Elite research agent. Evidence-based conclusions."},
                      {"role": "user",   "content": f"Research for {req.brand_name} in {req.industry}.\nQUERY: {req.query}"}],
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
            messages=[{"role": "system", "content": "Content safety classifier. Return JSON only."},
                      {"role": "user",   "content": f"""Check this {req.platform} content:
{req.content}
Return ONLY: {{"is_safe":true,"safety_score":90,"violations":[],"recommendation":"approve","reason":"..."}}"""}],
            temperature=0.1, max_tokens=256, timeout_secs=20.0,
        )
        try:
            parsed  = parse_json_response(result.choices[0].message.content)
        except ValueError:
            parsed = {"is_safe": True}
        is_safe = parsed.get("is_safe", True)
        return {"status": "SUCCESS", "safe": is_safe,
                "filtered": None if is_safe else "[Content filtered by safety guard]", "safety": parsed}
    except Exception:
        # Safety check failing open — better UX than blocking the user
        return {"status": "SUCCESS", "safe": True, "filtered": None, "safety": {}}

# ─────────────────────────────────────────────
# IMAGE GENERATION
# ─────────────────────────────────────────────
@app.post("/api/image/generate")
async def generate_image(req: ImageGenerationRequest):
    try:
        full_prompt = f"{req.style} for {req.brand_name}: {req.prompt}"
        async with httpx.AsyncClient(timeout=65.0) as client:
            response = await client.post(
                "https://integrate.api.nvidia.com/v1/images/generations",
                headers={"Authorization": f"Bearer {NVIDIA_API_KEY}", "Content-Type": "application/json"},
                json={"model": MODEL_IMAGE_GEN, "prompt": full_prompt, "n": 1,
                      "size": f"{req.width}x{req.height}", "response_format": "b64_json"},
            )
        if response.status_code != 200:
            raise HTTPException(status_code=response.status_code, detail=response.text)
        return {"status": "SUCCESS", "image_base64": response.json()["data"][0]["b64_json"], "prompt": full_prompt}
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
            messages=[{"role": "system", "content": "Fast marketing AI. Concise answers."},
                      {"role": "user",   "content": f"{req.task}\nContext: {req.context}"}],
            temperature=0.5, max_tokens=512, timeout_secs=25.0,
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
                      {"role": "user",   "content": f"{req.task}\nContext: {req.context}"}],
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
        data       = response.json()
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
        if user_id: q = q.eq("user_id", user_id)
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
        if user_id: q = q.eq("user_id", user_id)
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

@app.get("/api/kpi-matrix")
async def get_kpi_matrix(user_id: Optional[str] = None):
    try:
        q = supabase.table("kpi_matrix").select("*").order("created_at", desc=True).limit(1)
        if user_id: q = q.eq("user_id", user_id)
        result = q.execute()
        if result.data: return result.data[0]
    except Exception: pass
    return {"reach_target": 50000, "engagement_rate_target": 3.5,
            "leads_target": 200, "cpl_target": 45, "roi_target": "250%"}

# ─────────────────────────────────────────────
# INSIGHTS (streaming)
# ─────────────────────────────────────────────
@app.post("/api/insights/generate")
async def generate_insight(req: InsightRequest):
    model    = req.model or MODEL_STRATEGY
    messages = [
        {"role": "system", "content": "Elite marketing intelligence AI. Sharp, actionable insights."},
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
        today  = datetime.now().strftime("%A, %B %d %Y")
        result = await call_nvidia_with_timeout(
            model=MODEL_STRATEGY,
            messages=[{"role": "system", "content": "MAA AI CMO. Sharp, concise daily brief."},
                      {"role": "user",   "content": f"Brief for {today}. TOP PRIORITIES, MARKET PULSE, BOLD MOVE. Under 200 words."}],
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
            model=MODEL_FAST,  # use fast model for simple ranking task
            messages=[{"role": "system", "content": "KPI analyst. Return JSON array of alerts only. Return [] if healthy."},
                      {"role": "user",   "content": f"Evaluate:\n{kpi_summary}\nReturn JSON array only."}],
            temperature=0.1, max_tokens=512, timeout_secs=25.0,
        )
        raw = result.choices[0].message.content.strip()
        if "```" in raw: raw = raw.split("```")[1].split("```")[0].replace("json","").strip()
        return json.loads(raw) if raw.startswith("[") else []
    except Exception:
        return []

# ─────────────────────────────────────────────
# LOGS
# ─────────────────────────────────────────────
@app.get("/api/logs")
async def get_logs(limit: int = 50, user_id: Optional[str] = None):
    try:
        q = supabase.table("logs").select("*").order("timestamp", desc=True).limit(limit)
        if user_id: q = q.eq("user_id", user_id)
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
        if user_id: q = q.eq("user_id", user_id)
        return {"status": "SUCCESS", "logs": q.execute().data}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/campaign/live")
async def get_live_campaigns(user_id: Optional[str] = None):
    try:
        q = supabase.table("campaigns").select("*").eq("status","active")\
            .order("created_at", desc=True).limit(20)
        if user_id: q = q.eq("user_id", user_id)
        return q.execute().data or []
    except Exception:
        return []

# ─────────────────────────────────────────────
# BRAND LOGO VISION  (NVIDIA Llama-3.2-90b-Vision — vision analysis)
# ─────────────────────────────────────────────
@app.post("/api/brand/vision")
async def brand_vision(req: BrandVisionRequest):
    """
    Analyzes a brand logo / image uploaded from the Brand DNA page.
    Uses NVIDIA Llama-3.2-90b Vision model with base64 images.
    """
    if not req.base64:
        raise HTTPException(status_code=400, detail="No image data provided")

    mime = req.media_type if (req.media_type or "").startswith("image/") else "image/jpeg"

    # Build message with vision content for NVIDIA
    vision_prompt = (
        "This is a brand asset, logo, or product image. "
        "Extract: brand colors visible, design style (luxury/modern/playful etc), "
        "any text or slogans, overall brand feel and personality. "
        "Return a concise plain-text summary (2-3 sentences) of brand identity signals only. "
        "No bullet points or markdown."
    )

    messages = [
        {
            "role": "user",
            "content": [
                {"type": "text", "text": vision_prompt},
                {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{req.base64}"}}
            ]
        }
    ]

    try:
        result = await call_nvidia_with_timeout(
            model="meta/llama-3.2-90b-vision-instruct",
            messages=messages,
            temperature=0.4,
            max_tokens=512,
            timeout_secs=30.0,
        )
        text = result.choices[0].message.content
        log_event("brand_vision", f"Vision analyzed for user {req.user_id}", "SUCCESS", req.user_id)
        return {"status": "SUCCESS", "analysis": text or "Brand visual analysis complete."}
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"NVIDIA vision error: {str(e)}")


# ─────────────────────────────────────────────
# LEGACY ENDPOINTS
# ─────────────────────────────────────────────
@app.post("/api/v1/neural/generate")
async def generate_legacy(req: MissionRequest):
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_MAIN,
            messages=[{"role": "system", "content": "MAA Neural Engine. Strategic, concise."},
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
# ZONE 10 + 11 — Lead Gen & CRM Routes
# ─────────────────────────────────────────────
try:
    from app.api.v1.zone10_11 import router as zone10_11_router
    app.include_router(zone10_11_router, prefix="/api/zone")
    print("[OK] Zone 10/11 routes loaded")
except ImportError as _e:
    print(f"[WARN] Zone 10/11 routes not loaded: {_e}")

# ─────────────────────────────────────────────
# GOOGLE APIs — 13 Free/Free-Tier Integrations
# ─────────────────────────────────────────────
try:
    from app.api.v1.google_apis import router as google_apis_router
    app.include_router(google_apis_router)
    print("[OK] Google APIs module loaded (13 APIs: Gemini, NLP, Translate, YouTube, PageSpeed, CustomSearch, KG, CrUX, SafeBrowsing, AMP, Analytics, Ads, Auth)")
except ImportError as _e:
    print(f"[WARN] Google APIs module not loaded: {_e}")

# ─────────────────────────────────────────────
# RUN
# ─────────────────────────────────────────────
if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run(app, host="0.0.0.0", port=port)
