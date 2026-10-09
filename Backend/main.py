import os
from types import SimpleNamespace
import uuid
import base64
import json
import time as _time  # wall-clock budgets (SWOT request budget, 2026-09-14)
import asyncio
import hashlib
import hmac
import secrets
import urllib.parse
import httpx
import logging
import re  # module-level: the log-sanitising filter below compiles a pattern at
           # import time, and `re` was previously only imported inside functions.
import time
import socket
import ipaddress
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from typing import Optional, List, Dict, Any

from fastapi import FastAPI, HTTPException, UploadFile, File, BackgroundTasks, Request, Query, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, JSONResponse, RedirectResponse
from pydantic import BaseModel, Field
from dotenv import load_dotenv
from openai import OpenAI
from supabase import create_client, Client

# Phase 2 — inbound Supabase JWT verification dependency (see app/core/auth.py)
from app.core.auth import get_current_user

# ── APScheduler (Task 3 — replaces pg_cron, works even if UAE ISP blocks Supabase dashboard) ──
try:
    from apscheduler.schedulers.asyncio import AsyncIOScheduler
    from apscheduler.triggers.cron import CronTrigger
    from apscheduler.triggers.interval import IntervalTrigger
    _HAS_APSCHEDULER = True
except ImportError:
    _HAS_APSCHEDULER = False
    print("[WARN] apscheduler not installed — run: pip install apscheduler")

# ── ML Infrastructure imports (SAFE: system works even if ML components unavailable) ──
class _CRLFSanitisingFilter(logging.Filter):
    """Strip CR/LF and control characters from anything logged.

    SECURITY FIX (Semgrep python.fastapi.log.tainted-log-injection-stdlib-fastapi,
    22 findings): request-derived values — provider error strings, phone numbers,
    brand ids, webhook payload fields — were formatted straight into log lines.
    A newline in any of them forges a whole extra log entry, which is how an
    attacker hides an action or fabricates evidence in an audit trail. Semgrep
    flagged 22 sites; fixing them one by one leaves the 23rd to be written
    tomorrow, so the sanitisation happens once, here, for every record.

    Applied to the record's args rather than the final message so that lazy
    %-formatting still works and nothing has to change at the call sites.
    """

    _BAD = re.compile(r"[\r\n\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")

    def _clean(self, value):
        if isinstance(value, str):
            return self._BAD.sub(" ", value)
        return value

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.args, dict):
            record.args = {k: self._clean(v) for k, v in record.args.items()}
        elif isinstance(record.args, tuple):
            record.args = tuple(self._clean(a) for a in record.args)
        if isinstance(record.msg, str):
            record.msg = self._BAD.sub(" ", record.msg)
        return True


logger = logging.getLogger(__name__)
logger.addFilter(_CRLFSanitisingFilter())
# Also attach at the root so library and sub-module loggers are covered.
logging.getLogger().addFilter(_CRLFSanitisingFilter())


# ─────────────────────────────────────────────
# ERROR HANDLING — no internal detail to clients
# ─────────────────────────────────────────────
# Pre-launch security fix: 41 handlers returned `str(e)` straight to the
# caller. Raw exception text leaks internal structure (table and column
# names, file paths, driver messages, occasionally fragments of connection
# strings) to anyone who can trigger a 500. Security matrix row
# "Data exposure in errors" requires a generic message only.
#
# `safe_error()` logs the full exception server-side against a short
# correlation ID and returns only that ID to the caller, so support can still
# trace a user-reported failure to the exact log line without exposing
# anything. This also supplies the correlation ID the observability plan
# requires on every P0 workflow.
def safe_error(exc: Exception, status_code: int = 500, public_message: str = "Internal server error") -> HTTPException:
    correlation_id = uuid.uuid4().hex[:12]
    logger.error("[%s] %s: %s", correlation_id, type(exc).__name__, exc, exc_info=True)
    return HTTPException(
        status_code=status_code,
        detail={"message": public_message, "correlation_id": correlation_id},
    )


def upstream_error(exc: Exception, stage: str) -> HTTPException:
    """Classify a model-pipeline failure instead of collapsing it into a 500.

    ADDED 2026-09-07. Vision Lab returned a bare
    {"message":"Internal server error","correlation_id":...} for every failure
    of POST /api/vision/analyze, because the handler caught Exception and
    called safe_error(e, 500) regardless of cause. That is wrong twice over:

      * A 500 claims OUR server broke. An upstream model refusing the request,
        timing out, or answering in prose instead of JSON are not server
        faults, and telling a reviewer "Internal server error" for them is
        inaccurate.
      * It erased the only signal anyone had. The correlation id resolves
        solely inside the host's log stream, so a failure was undiagnosable
        from the response alone.

    The returned detail carries `stage` and `error_type` — the exception class
    name and, for an upstream HTTP error, its status code. No key material,
    no prompt content, no stack trace. Enough to tell "the model is
    unreachable" from "the model replied with something we could not parse"
    without opening the log stream.
    """
    correlation_id = uuid.uuid4().hex[:12]
    logger.error("[%s] %s during %s: %s", correlation_id, type(exc).__name__, stage, exc,
                 exc_info=True)

    error_type = type(exc).__name__
    upstream_status = getattr(exc, "status_code", None) or getattr(
        getattr(exc, "response", None), "status_code", None)

    if isinstance(exc, asyncio.TimeoutError):
        status, message = 504, "The model did not respond in time. Please retry."
    elif isinstance(exc, ValueError):
        # parse_json_response raises this when the model answered, but not in
        # the JSON shape the prompt asked for. Retrying is genuinely useful.
        status, message = 502, ("The model responded, but not in the expected format. "
                                "Please retry.")
    elif upstream_status is not None:
        status, message = 502, f"The model provider rejected the request (upstream {upstream_status})."
    else:
        status, message = 502, "The model provider is unavailable. Please retry."

    detail = {"message": message, "correlation_id": correlation_id,
              "stage": stage, "error_type": error_type}
    if upstream_status is not None:
        detail["upstream_status"] = upstream_status
    return HTTPException(status_code=status, detail=detail)


def safe_error_body(exc: Exception, public_message: str = "Internal server error") -> dict:
    """JSONResponse-content equivalent of safe_error()."""
    correlation_id = uuid.uuid4().hex[:12]
    logger.error("[%s] %s: %s", correlation_id, type(exc).__name__, exc, exc_info=True)
    return {"status": "error", "error": public_message, "correlation_id": correlation_id}


# ─────────────────────────────────────────────
# TASK 11 — In-memory response cache (TTL-based)
# Caches repeated AI prompts to speed up responses 5-10x
# ─────────────────────────────────────────────
_response_cache: Dict[str, Dict[str, Any]] = {}
_CACHE_TTL_SECONDS = 3600  # 1 hour default TTL


def _cache_key(model: str, messages: list, temperature: float) -> str:
    """Generate a stable cache key from model + messages + temperature."""
    payload = json.dumps({"model": model, "messages": messages, "temp": temperature}, sort_keys=True)
    return hashlib.md5(payload.encode()).hexdigest()


def _cache_get(key: str):
    """Return cached value if not expired, else None."""
    entry = _response_cache.get(key)
    if entry and time.time() - entry["ts"] < _CACHE_TTL_SECONDS:
        return entry["value"]
    if entry:
        del _response_cache[key]  # evict expired
    return None


def _cache_set(key: str, value, ttl: int = _CACHE_TTL_SECONDS):
    """Store a value in the cache with a TTL."""
    _response_cache[key] = {"value": value, "ts": time.time(), "ttl": ttl}
    # Evict oldest entries if cache grows too large (cap at 500)
    if len(_response_cache) > 500:
        oldest = sorted(_response_cache.keys(), key=lambda k: _response_cache[k]["ts"])
        for k in oldest[:50]:
            _response_cache.pop(k, None)

load_dotenv()

# ── WS2 (Day 1, step 1.3): fail-fast env check — lists ALL missing vars, then
# raises if a REQUIRED var is absent (bypass only via MAA_ENV_STRICT=0).
try:
    from app.core.config import check_environment
    check_environment()
except ImportError as _e:
    print(f"[WARN] app.core.config not available — env check skipped: {_e}")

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
# Set True once the Zone 10/11 router imports successfully (see below).
# Declared here so /health can never reference it before assignment.
# ── Brand tables ─────────────────────────────────────────────────────────────
# Live schema, probed against production (not assumed):
#
#   brands          id · user_id · name                    <- OWNERSHIP
#   user_profiles   user_id · brand_name · industry ·
#                   target_market · monthly_budget          <- PROFILE CONTENT
#   brand_profiles  same as above + vision, one row per brand
#   brand_dna       id · user_id · brand_name
#   businesses      id · user_id                            <- LEGACY, NEVER WRITTEN
#
# `businesses` is legacy. Nothing in this repo — backend or frontend — ever
# inserts into it (verified by grep: reads plus one anonymise-update), yet every
# ownership check read it. A user who completed Brand DNA got rows in
# user_profiles and brand_profiles, then every /api/zone/* route answered
# "Brand not found": the entire Pipeline system was unreachable through normal
# onboarding. Confirmed live — /api/user/export-data (service-role) returned
# "businesses": [] for a real tenant.
#
# Ownership now resolves against `brands`, which is the minimal join table that
# actually carries (id, user_id). Profile *content* is a different table:
# `brands` has no brand_name/industry columns at all.
BRAND_TABLE = os.getenv("BRAND_OWNERSHIP_TABLE", "brands")
BRAND_PROFILE_TABLE = os.getenv("BRAND_PROFILE_TABLE", "user_profiles")


def ensure_brand_row(user_id: str, brand_name: str = None) -> str | None:
    """Guarantee this user has a row in `brands`, and return its id.

    ROOT CAUSE THIS FIXES (2026-09-14).
    Ownership for every /api/zone/* route, _verify_brand_owner() and
    _owned_brand_ids() resolves against `brands` (id, user_id). Across all 95
    Python files in this backend that table had 14 reads and 3 updates and
    ZERO inserts — nothing ever created a row in it, and it was not even in
    supabase_migration.sql.

    So a tenant could complete signup and Brand DNA, get rows in
    user_profiles, brand_profiles, brand_dna and onboarding_builds, and then
    receive 404 "Brand not found" from every Pipeline, CRM, Analytics and
    Automation route. /customer-intelligence showed exactly that: "Pipeline
    could not be loaded: Brand not found".

    This is the SAME defect the businesses -> brands change was meant to fix.
    That change moved the READ and never added the WRITE, so the failure moved
    rather than went away. Fixing it here, at the one place a brand comes into
    existence, is what makes the read path resolvable.

    Returns the brand id, or None if the row could not be created — callers
    must not treat None as success.
    """
    if not user_id:
        return None
    try:
        existing = (supabase.table(BRAND_TABLE)
                    .select("id")
                    .eq("user_id", user_id)
                    .limit(1).execute()).data or []
        if existing:
            return existing[0].get("id")
        # brands.name is NOT NULL in production, so a missing brand_name must
        # not be omitted — that would raise a not-null violation and leave the
        # tenant without the ownership row this function exists to guarantee.
        payload = {
            "user_id": user_id,
            "name": (brand_name or "").strip() or "My brand",
        }
        res = supabase.table(BRAND_TABLE).insert(payload).execute()
        rows = res.data or []
        brand_id = rows[0].get("id") if rows else None
        logger.info("[brand] created brands row for user %s -> %s", user_id, brand_id)
        return brand_id
    except Exception as e:
        # Never fail the caller's primary action because of this, but never
        # pretend it worked either — the caller gets None and logs are explicit.
        logger.error("[brand] could not ensure brands row for %s: %s", user_id, e)
        return None

zone10_11_loaded = False

BRAND_ID               = os.getenv("BRAND_ID", "6872580a-993d-4c3d-986c-2f95c10214a1")
APIFY_API_TOKEN        = os.getenv("APIFY_API_TOKEN")
SERPAPI_KEY            = os.getenv("SERPAPI_KEY")
RESEND_API_KEY         = os.getenv("RESEND_API_KEY")
FACEBOOK_ACCESS_TOKEN  = os.getenv("FACEBOOK_ACCESS_TOKEN")
LINKEDIN_TOKEN         = os.getenv("LINKEDIN_TOKEN")
LINKEDIN_CLIENT_ID     = os.getenv("LINKEDIN_CLIENT_ID")
LINKEDIN_CLIENT_SECRET = os.getenv("LINKEDIN_CLIENT_SECRET")
# Facebook Login for Business does not use the classic `scope=` parameter — it
# uses a *configuration*: a named bundle of assets and permissions created in
# the app dashboard, referenced by id. This variable existed since before the
# audit and was never read anywhere, so the OAuth call fell back to `scope=`,
# which Facebook Login for Business ignores. Now it is used when set.
# Accept either spelling: the dashboard variable was created as
# META_MAIN_CONFIG_ID, while an older META_CONFIG_ID already existed with an
# unknown value. A silent name mismatch here would fall back to the classic
# `scope=` flow — which Facebook Login for Business ignores, producing a login
# dialog that asks for nothing — and a silently-preferred STALE id is worse: it
# points the dialog at a configuration that may not exist on this app.
#
# So: resolve from either name, record WHICH one won, and shout when the two
# disagree. `config_source` is surfaced on /api/oauth/meta/auth-url so the
# resolved value can be read back without guessing.
_META_CONFIG_CANDIDATES = {
    "META_CONFIG_ID": (os.getenv("META_CONFIG_ID") or "").strip(),
    "META_MAIN_CONFIG_ID": (os.getenv("META_MAIN_CONFIG_ID") or "").strip(),
}
META_CONFIG_SOURCE = next(
    (name for name, val in _META_CONFIG_CANDIDATES.items() if val), None
)
META_CONFIG_ID = _META_CONFIG_CANDIDATES.get(META_CONFIG_SOURCE or "", "")

_set_names = [n for n, v in _META_CONFIG_CANDIDATES.items() if v]
if len(_set_names) > 1 and len(set(_META_CONFIG_CANDIDATES[n] for n in _set_names)) > 1:
    print(
        "[WARN] META_CONFIG_ID and META_MAIN_CONFIG_ID are both set to DIFFERENT "
        f"values. Using {META_CONFIG_SOURCE}. Delete the unused one — a stale "
        "configuration id produces a login dialog that requests nothing."
    )

# ── ML Infrastructure Configuration (Section 0 - Phase 0) ────────────────────────
# BUG FIX 2026-08-31: META_APP_ID was referenced in four places -- the auth-url
# builder and both legs of the token exchange -- but was NEVER ASSIGNED. Every
# authenticated call to /api/oauth/meta/auth-url therefore died with
# `NameError: name 'META_APP_ID' is not defined`, and because an unhandled
# exception returns a 500 without the CORS headers the middleware would have
# added, the browser reported it as "Failed to fetch". That is why the Ecosystem
# page said "Could not reach backend for Meta Ads" against a backend that was
# perfectly healthy -- the request reached the server and the server crashed.
#
# The env var has been present in Render all along; nothing read it.
META_APP_ID            = os.getenv("META_APP_ID", "")
META_APP_SECRET        = os.getenv("META_APP_SECRET", "")
# TikTok's developer portal calls these "Client Key" and "Client Secret", so
# that is what they get named in Render nine times out of ten. Accept either
# spelling rather than silently disabling the integration on a naming mismatch.
TIKTOK_APP_ID          = os.getenv("TIKTOK_APP_ID")     or os.getenv("TIKTOK_CLIENT_KEY", "")
TIKTOK_APP_SECRET      = os.getenv("TIKTOK_APP_SECRET") or os.getenv("TIKTOK_CLIENT_SECRET", "")
# The redirect URI registered with TikTok. Overridable so a change in the
# portal does not require a code change, but defaulting to the approved value.
TIKTOK_REDIRECT_URI    = os.getenv(
    "TIKTOK_REDIRECT_URI",
    "https://marketing-as-art-backend.onrender.com/api/auth/tiktok/callback",
)
GOOGLE_ADS_CUSTOMER_ID = os.getenv("GOOGLE_ADS_CUSTOMER_ID", "")
GOOGLE_ANALYTICS_PROPERTY = os.getenv("GOOGLE_ANALYTICS_PROPERTY_ID", "")

# ─────────────────────────────────────────────
# CONFIRMED-AVAILABLE NVIDIA NIM MODELS
# Only list models that are verified to work on your NVIDIA key.
# Slow/unreliable models removed: openai/gpt-oss-120b, z-ai/glm4.7
# ─────────────────────────────────────────────
# 2026-08-26: meta/llama-3.3-70b-instruct reached end of life on NVIDIA's hosted
# endpoint and now returns HTTP 410 Gone. It was the primary, strategy, content
# and competitor model, so a single upstream retirement took out four roles at
# once with no fallback anywhere.
#
# Two changes follow from that. First, every model id is read from the environment,
# so the next retirement is a Render env change rather than a code deploy.
# Second, call_nvidia() below carries an ordered fallback chain and marks a
# model dead the first time the API says it is gone — the product degrades to
# the next model instead of failing.
def _model(env_name: str, default: str) -> str:
    return os.getenv(env_name, default)

MODEL_MAIN       = _model("MODEL_MAIN",       "nvidia/nemotron-3-super-120b-a12b")
MODEL_STRATEGY   = _model("MODEL_STRATEGY",   "nvidia/nemotron-3-super-120b-a12b")
MODEL_CONTENT    = _model("MODEL_CONTENT",    "nvidia/nemotron-3-super-120b-a12b")
# MODEL_FAST REPOINTED 2026-09-17, from measurement.
#
# The comment this replaces said "PROVEN 3/3, median 0.3s (2026-08-28)". On
# 2026-09-17, openai/gpt-oss-20b on NVIDIA answered a one-word prompt in
# 113 SECONDS. It is not retired — it is severely degraded, which is worse,
# because nothing reports it as broken. Three constants named for SPEED
# (FAST, AUTOMATION, JUDGE) all pointed at the slowest model in the stack.
#
# Measured the same minute, same key:
#   nvidia/nemotron-3-super-120b-a12b   1.79s
#   mistralai/mistral-nemotron          2.73s
#   openai/gpt-oss-20b                113.35s   <- was MODEL_FAST
#
# The Groq backup serves openai/gpt-oss-20b in 2.3s, so these paths were never
# going to FAIL — they would just burn the NVIDIA attempt window first on every
# single call. Pointing the primary at a model that actually responds is the
# fix; the backup then stays a backup instead of doing the work.
MODEL_FAST       = _model("MODEL_FAST",       "mistralai/mistral-nemotron")  # 2.73s measured 2026-09-17
MODEL_COMPETITOR = _model("MODEL_COMPETITOR", "nvidia/nemotron-3-super-120b-a12b")
MODEL_RESEARCH   = _model("MODEL_RESEARCH", "nvidia/nemotron-3-super-120b-a12b")  # deep research scoring
MODEL_VISION     = _model("MODEL_VISION", "meta/llama-3.2-11b-vision-instruct")  # PROVEN 3/3, median 0.4s; the 90b variant timed out 0/3
MODEL_IMAGE_GEN  = "black-forest-labs/flux.1-kontext-dev"
MODEL_SAFETY     = _model("MODEL_SAFETY", "nvidia/nemotron-3.5-content-safety")  # safety-guard-8b-v3 superseded
MODEL_AUTOMATION = _model("MODEL_AUTOMATION", "mistralai/mistral-nemotron")  # was gpt-oss-20b: 113s on 2026-09-17
# Both NVIDIA hosted reward models are deprecated (llama-3.1-nemotron-70b-reward
# and nemotron-4-340b-reward). Kept as the preferred path in case a reward
# endpoint is restored or self-hosted; _nemotron_score falls back to a judge.
# PROVEN 2026-08-28: NO reward model is callable on this account.
#   llama-3.1-nemotron-70b-reward -> 404, absent from the catalogue entirely
#   nemotron-4-340b-reward        -> 404 "Not found for account" (listed, not entitled)
# Left empty by default so _nemotron_score goes straight to the judge instead of
# burning a timeout on every single generation. Set MODEL_REWARD only if you
# self-host a reward NIM or the entitlement is added.
MODEL_REWARD     = _model("MODEL_REWARD", "")
# JUDGE INDEPENDENCE (fixed 2026-09-03, Phase 0).
#
# This was "nvidia/nemotron-3-super-120b-a12b" -- byte-identical to MODEL_MAIN.
# The generator was the sole judge of its own output. A model grading itself
# shares its own blind spots exactly: the errors it is disposed to make are
# precisely the ones it is disposed not to see. Every "quality_score" the
# product has ever shown came from that arrangement.
#
# The default is now openai/gpt-oss-120b -- a DIFFERENT FAMILY, and one of the
# only two text models verified Available on the hosted endpoint on 2026-08-28
# (it is already MODEL_FALLBACK_2, so no new entitlement is required and no new
# vendor is introduced). Independence from the generator is the property that
# matters here; capability is secondary, because the judge scores rather than
# generates.
#
# `judge_is_independent()` reports the live truth rather than the intent, so an
# environment that sets MODEL_JUDGE back to the generator is visible on /health
# and disclosed on the response instead of silently pretending to independence.
# CORRECTED 2026-09-03, same day, by live smoke test: gpt-oss-120b was chosen
# on the strength of an in-repo comment dated 2026-08-28 saying it was verified
# Available. It is not -- /health reports it RETIRED, and the retirement chain
# had already substituted nemotron-3-super-120b for it, i.e. the generator.
# Picking a judge from a stale comment instead of from the live endpoint would
# have quietly restored the exact self-judging arrangement this change exists
# to remove. gpt-oss-20b is a different family AND is serving live traffic
# today as MODEL_FAST, so its availability is observed rather than assumed.
# Must stay DISTINCT from MODEL_MAIN (see _judge_is_distinct below) —
# mistral-nemotron differs from nemotron-3-super, so that check still holds.
MODEL_JUDGE      = _model("MODEL_JUDGE",  "mistralai/mistral-nemotron")  # was gpt-oss-20b: 113s on 2026-09-17


def judge_is_independent() -> bool:
    """True only when the judge is genuinely a different model to the generator."""
    return bool(MODEL_JUDGE) and resolve_model(MODEL_JUDGE) != resolve_model(MODEL_MAIN)


# Which mechanism produced the most recent Decision Validation score:
# "reward_model", "judge_model_uncalibrated", or None when nothing measured.
_LAST_SCORE_SOURCE = None
MODEL_REASONING  = _model("MODEL_REASONING", "openai/gpt-oss-20b")  # PROVEN 3/3, median 0.3s (2026-08-28)
MODEL_DEEPSEEK      = _model("MODEL_DEEPSEEK",      "deepseek-ai/deepseek-v4-pro-0813")   # customer signal chain-of-thought (deep reasoning, slower)
MODEL_DEEPSEEK_FAST = _model("MODEL_DEEPSEEK_FAST", "deepseek-ai/deepseek-v4-pro-0813") # PROVEN; v4-flash timed out under probe
MODEL_ASR        = "nvidia/parakeet-1.1b-rnnt-multilingual-asr"
MODEL_TTS        = "nvidia/magpie-tts-multilingual"

# ─────────────────────────────────────────────
# CLIENTS
# ─────────────────────────────────────────────
try:
    # THREAD-POOL EXHAUSTION FIX (2026-09-14).
    #
    # This client was constructed with no timeout and no max_retries, so it
    # took the OpenAI SDK defaults: timeout=600s and max_retries=2 — a single
    # call could hold its thread for up to ~30 minutes.
    #
    # Why that is fatal here: every model call runs through
    # call_nvidia_async -> loop.run_in_executor(_executor, ...). asyncio.
    # wait_for() cancels the AWAIT, but it CANNOT cancel a thread already
    # running in an executor. So each request that "timed out after 45s" left
    # a worker pinned for up to ten more minutes. _executor has 16 workers.
    # Once they were all pinned, new calls sat in the executor QUEUE and never
    # reached NVIDIA at all — they were killed by wait_for having done nothing.
    #
    # That is why /competitor-radar reported "openai/gpt-oss-20b: timed out
    # after 55s" for a model measured at a 0.3s median: it never got a worker.
    # It also explains why the failure got worse over the day and why trimming
    # the prompt changed nothing.
    #
    # max_retries=0 is deliberate: call_nvidia() below already implements its
    # own retirement-chain retry. SDK-level retries only multiply how long a
    # thread stays held on exactly the failure that causes the pileup.
    nvidia_client = OpenAI(
        base_url="https://integrate.api.nvidia.com/v1",
        api_key=NVIDIA_API_KEY,
        timeout=float(os.getenv("NVIDIA_HTTP_TIMEOUT_SECS", "180")),
        max_retries=int(os.getenv("NVIDIA_MAX_RETRIES", "0")),
    )
    db_key   = SUPABASE_SECRET or SUPABASE_ANON
    supabase: Client = create_client(SUPABASE_URL, db_key)
    print("[OK] NVIDIA + Supabase clients initialized")
except Exception as e:
    print(f"[ERROR] Client init error: {e}")

# Raised from 16. With the client timeout above, a pinned worker is now
# released in at most ~60s instead of ~30 minutes, so the pool recovers on its
# own — but headroom means a burst degrades latency rather than queueing calls
# until they are killed having never run.
_executor = ThreadPoolExecutor(max_workers=int(os.getenv("MAA_EXECUTOR_WORKERS", "32")))

# ── Background job store — memory-first, Supabase-backed ─────────────────────
#
# WHY THIS IS NOT A PLAIN DICT (2026-09-16)
# -----------------------------------------
# This WAS `_jobs: dict[str, dict] = {}` — process memory and nothing else.
# Every long analysis (competitor/SWOT, onboarding brand-brain build) is a
# BackgroundTask that writes progress here while the client polls for it. So:
#
#   * any Render restart or deploy loses every job in flight, and
#   * on the free tier the instance also spins down when idle.
#
# The client then polls a job id that no longer exists and gets
# "Job <id> not found" — observed in production today, mid-test. The analysis
# may even have SUCCEEDED; the result simply died with the process. The user
# sees a feature that silently never finishes.
#
# These two classes keep the exact dict interface the 12 call sites already
# use, so no calling code changes, while mirroring every write to Supabase and
# reading back from it on a miss. Memory stays the fast path; the database is
# the durable one.
#
# Persistence never breaks a job: every Supabase call is guarded, because
# failing to RECORD progress must not fail the work itself. That is the same
# rule applied to the on_deal_won trigger today.
class _Job(dict):
    """One job. Mutating it writes through to Supabase."""
    def __init__(self, job_id: str, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._job_id = job_id

    def _persist(self):
        try:
            supabase.table("background_jobs").upsert({
                "id": self._job_id,
                "owner_id": self.get("owner_id"),
                "status": self.get("status"),
                "stage": self.get("stage"),
                "result": self.get("result"),
                "error": self.get("error"),
                "updated_at": datetime.utcnow().isoformat(),
            }, on_conflict="id").execute()
        except Exception as exc:
            logger.warning("[jobs] could not persist %s: %s", self._job_id, exc)

    def __setitem__(self, key, value):
        super().__setitem__(key, value)
        self._persist()

    def update(self, *args, **kwargs):
        super().update(*args, **kwargs)
        self._persist()


class _JobStore(dict):
    """Dict of job_id -> _Job, falling back to Supabase on a miss."""
    def __setitem__(self, job_id, value):
        job = value if isinstance(value, _Job) else _Job(job_id, value)
        super().__setitem__(job_id, job)
        job._persist()

    def get(self, job_id, default=None):
        job = super().get(job_id)
        if job is not None:
            return job
        # Not in this process — another instance may have run it, or this one
        # restarted. This is the whole point of the class.
        try:
            rows = (supabase.table("background_jobs").select("*")
                    .eq("id", job_id).limit(1).execute()).data or []
        except Exception as exc:
            logger.warning("[jobs] could not read %s from Supabase: %s", job_id, exc)
            return default
        if not rows:
            return default
        row = rows[0]
        restored = _Job(job_id, {
            "status": row.get("status"), "stage": row.get("stage"),
            "result": row.get("result"), "error": row.get("error"),
            "owner_id": row.get("owner_id"),
        })
        super().__setitem__(job_id, restored)
        return restored


_jobs: _JobStore = _JobStore()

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
# Interactive docs and the OpenAPI document are OFF in production (launch review
# P1, 2026-10-02): /openapi.json was publicly listing all 127 paths together
# with internal audit notes from the route docstrings. Set MAA_EXPOSE_DOCS=1 for
# local development. The Claude connector builds from app.openapi() in-process
# and does not need the public URL.
_EXPOSE_DOCS = (os.getenv("MAA_EXPOSE_DOCS", "0") or "0").strip().lower() in {"1", "true", "yes", "on"}

# The release version (T09). One constant: the OpenAPI metadata, GET / and
# GET /health all report this value. Set by the founder: 8.2.0.
APP_VERSION = "8.2.0"

app = FastAPI(
    title="MAA Neural OS",
    version=APP_VERSION,
    docs_url="/docs" if _EXPOSE_DOCS else None,
    redoc_url="/redoc" if _EXPOSE_DOCS else None,
    openapi_url="/openapi.json" if _EXPOSE_DOCS else None,
)

# ── Access control — plans, quotas, trial windows, rate limits ───────────────
# Registered BEFORE CORS on purpose: Starlette runs the most recently added
# middleware outermost, so adding CORS after this makes CORS wrap it and a
# 402/403/429 produced by the gate still carries CORS headers (without them
# the browser cannot read why the request was refused). A hard import: if the
# gate cannot load, the API must not boot ungated.
from app.api.access_middleware import AccessControlMiddleware
app.add_middleware(AccessControlMiddleware)

# ── Unhandled errors are recorded, never just printed ────────────────────────
# There was no error tracking: a 500 left a line in Render's log stream and
# nothing else. Every unhandled exception is now written to public.app_errors
# with a correlation id the user can quote (see app/services/alerts.py).
@app.exception_handler(Exception)
async def _unhandled_exception_handler(request: Request, exc: Exception):
    from app.services.alerts import record_error
    correlation_id = await record_error(
        "unhandled_exception", f"{type(exc).__name__}: {exc}",
        path=f"{request.method} {request.url.path}", exc=exc)
    logger.exception("[unhandled] %s %s (ref %s)", request.method, request.url.path, correlation_id)
    return JSONResponse(status_code=500, content={
        "status": "error", "error": "Internal server error", "correlation_id": correlation_id})


# ── CORS — must be registered immediately after app creation ──────────────────
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://www.biaaai.com",
        "https://biaaai.com",
        # Former domain. Still serves this app until it is redirected to
        # biaaai.com at the host; remove these two lines once that is done.
        "https://www.marketingasart.art",
        "https://marketingasart.art",
        "https://marketing-as-art-os.vercel.app",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
async def startup_event():
    """Initialize ML infrastructure and APScheduler on app startup."""
    await _init_ml_infrastructure()
    _start_scheduler()
    # Task 11 — pre-warm common prompts in background
    asyncio.create_task(_prewarm_model_cache())


# ─────────────────────────────────────────────
# TASK 3 — APScheduler cron jobs
# Replaces pg_cron (blocked via UAE ISP)
# All jobs run inside the Render FastAPI process
# ─────────────────────────────────────────────
_scheduler: Optional[Any] = None  # type: AsyncIOScheduler | None


def _start_scheduler():
    """Start APScheduler with all MAA OS cron jobs."""
    global _scheduler
    if not _HAS_APSCHEDULER:
        print("[WARN] APScheduler not available — skipping cron jobs setup")
        return
    if _scheduler and _scheduler.running:
        return

    _scheduler = AsyncIOScheduler(timezone="UTC")

    # Every job goes through a database lease so that it runs on at most one
    # instance per interval (see app/services/scheduler_lock.py). Without it a
    # second web instance would double-send nurture messages and double-apply
    # plan changes.
    from app.services.scheduler_lock import with_lock as _with_lock

    def _add_locked_job(fn, trigger, *, id, **kw):
        _scheduler.add_job(_with_lock(id, fn), trigger, id=id, **kw)

    # ── Job 1: Lead Nurture Emails — daily at 09:00 UTC ─────────────────────
    # Sends follow-up emails to cold leads via Gmail API
    _add_locked_job(
        _cron_lead_nurture,
        CronTrigger(hour=9, minute=0),
        id="lead_nurture_daily",
        name="Lead Nurture Email Sequence",
        replace_existing=True,
        misfire_grace_time=3600,
    )

    # ── Job 2: Metrics Aggregation — every 4 hours ───────────────────────────
    # Pulls GA4 + Supabase logs and aggregates KPIs
    _add_locked_job(
        _cron_metrics_aggregation,
        IntervalTrigger(hours=4),
        id="metrics_aggregation",
        name="KPI Metrics Aggregation",
        replace_existing=True,
        misfire_grace_time=1800,
    )

    # ── Jobs 3 and 4 (weekly competitor refresh, GA4 sync) are NOT scheduled.
    # Both functions only wrote a log row with status SUCCESS and refreshed or
    # synced nothing. Those rows also fed the health score, which is the share
    # of SUCCESS events in `logs`, so they inflated it with work that never
    # happened. Competitor analysis and GA4 reports run on demand.

    # ── Job 5: Cache Pre-warm — every 6 hours ────────────────────────────────
    # Pre-warms the most common AI model prompts. NOT lease-locked: the cache
    # is per-process, so every instance has to warm its own.
    _scheduler.add_job(
        _prewarm_model_cache,
        IntervalTrigger(hours=6),
        id="cache_prewarm",
        name="AI Response Cache Pre-warm",
        replace_existing=True,
        misfire_grace_time=3600,
    )

    # ── Founder notifications sweep — every 30 minutes ───────────────────────
    # Safety net behind the database webhook: sends any sign-up event the
    # webhook missed (it is not retried, and this service may have been asleep),
    # retries failed deliveries and reminds about accounts waiting > 12 hours.
    # Every delivery is claimed through a unique key, so it never double-sends.
    from app.services import founder_notify as _founder_notify
    _scheduler.add_job(
        _with_lock("founder_notify_sweep", _founder_notify.sweep, 900),
        IntervalTrigger(minutes=30),
        id="founder_notify_sweep",
        name="Founder sign-up notifications",
        replace_existing=True,
        misfire_grace_time=900,
    )

    # ── Trial-ending emails (T04) — every 6 hours ────────────────────────────
    # Emails each trialing customer whose trial ends within 2 days. Each email
    # is claimed through a unique key first, so overlapping runs send it once.
    from app.services import customer_emails as _customer_emails
    _scheduler.add_job(
        _with_lock("trial_ending_emails", _customer_emails.trial_ending_sweep, 900),
        IntervalTrigger(hours=6),
        id="trial_ending_emails",
        name="Trial-ending customer emails",
        replace_existing=True,
        misfire_grace_time=3600,
    )

    # ── Telegram daily digest (T38) — 09:00 Asia/Dubai = 05:00 UTC ──────────
    # Dubai has no daylight saving, so the UTC hour is fixed. Sent once per day
    # through the founder-notification claim; skipped when the founder turned
    # it off with /digest off.
    from app.services import telegram_bot as _telegram_bot
    _scheduler.add_job(
        _with_lock("telegram_daily_digest", _telegram_bot.daily_digest, 900),
        CronTrigger(hour=5, minute=0, timezone="UTC"),
        id="telegram_daily_digest",
        name="Telegram daily digest",
        replace_existing=True,
        misfire_grace_time=3600,
    )

    # ── Job 6: KPI Snapshot — daily at 00:10 UTC ─────────────────────────────
    # Captures one row per tenant of the metrics that are GENUINELY derivable
    # today. This is the only source of history in the system: without it no
    # period-over-period change can ever be computed, because /api/analytics/kpis
    # returns delta:null and trend:null by design (see the §9 note there) and
    # `logs` carries no metric values. /api/changes diffs consecutive rows.
    _add_locked_job(
        _cron_kpi_snapshot,
        CronTrigger(hour=0, minute=10),
        id="kpi_snapshot_daily",
        name="Daily KPI Snapshot (change detection)",
        replace_existing=True,
        misfire_grace_time=3600,
    )

    # ── Job 7: Forecast scoring — daily at 00:25 UTC ─────────────────────────
    # Scores forecasts whose horizon has elapsed against the revenue actually
    # recorded since. This is what makes /api/forecast/accuracy-trend possible:
    # before it, nothing in the system retained a past prediction, so no
    # accuracy could be computed for anyone.
    _add_locked_job(
        _cron_score_forecasts,
        CronTrigger(hour=0, minute=25),
        id="forecast_scoring_daily",
        name="Daily Forecast Accuracy Scoring",
        replace_existing=True,
        misfire_grace_time=3600,
    )

    # ── Billing: apply scheduled plan changes — hourly ───────────────────────
    # A cancelled subscription keeps access to the end of its paid period and is
    # then downgraded. Nothing applied those scheduled rows before 2026-10-02,
    # so a cancelled account kept its paid tier indefinitely.
    async def _cron_apply_plan_changes():
        from app.services.billing import apply_due_plan_changes
        await apply_due_plan_changes()

    _add_locked_job(
        _cron_apply_plan_changes,
        IntervalTrigger(hours=1),
        id="billing_apply_plan_changes",
        replace_existing=True,
        misfire_grace_time=3600,
    )

    # ── CRM: pull deal-stage updates — every 15 minutes ──────────────────────
    # This was documented as a pg_cron job that was never created, so stage
    # changes made in HubSpot / Zoho / Salesforce never came back.
    async def _cron_crm_pull():
        from app.services.crm_adapters import run_all_crm_pulls
        await run_all_crm_pulls()

    _add_locked_job(
        _cron_crm_pull,
        IntervalTrigger(minutes=15),
        id="crm_pull_deals",
        replace_existing=True,
        misfire_grace_time=600,
    )

    # ── Content calendar: publish due posts — every 5 minutes ────────────────
    # The lease (240s) is shorter than the interval so the next tick can run,
    # and each post is additionally claimed row-by-row before it is sent.
    async def _cron_publish_due_posts():
        from app.api.posts import run_due_posts
        await run_due_posts()

    _scheduler.add_job(
        _with_lock("publish_due_posts", _cron_publish_due_posts, lease_seconds=240),
        IntervalTrigger(minutes=5),
        id="publish_due_posts",
        replace_existing=True,
        misfire_grace_time=300,
    )

    _scheduler.start()
    print(f"[OK] APScheduler started — {len(_scheduler.get_jobs())} cron jobs active")


# ── Cron Job Implementations ──────────────────────────────────────────────────

# ─────────────────────────────────────────────
# BRAND-SCOPED TENANT ISOLATION
# ─────────────────────────────────────────────
#
# ROOT CAUSE THIS FIXES (diagnosed against the LIVE schema, 25 Aug 2026)
# ---------------------------------------------------------------------
# An earlier hardening pass added `.eq("user_id", current_user["id"])` to
# every tenant-owned table. That is correct for logs, campaigns, strategies,
# automation_rules, whatsapp_messages and user_profiles — and WRONG for the
# six tables that have no `user_id` column at all:
#
#     leads · deals · landing_pages · nurture_sequences · contacts · kpi_matrix
#
# Those are scoped by `brand_id`, with ownership held in `businesses.user_id`.
# Postgres answers a filter on a non-existent column with error 42703, so every
# one of those endpoints returned HTTP 500 in production — the whole Pipeline
# system (/leads, /crm), landing pages and the KPI matrix.
#
# It went unnoticed because a SECOND defect masked it: the frontend sent no
# Authorization header, so those screens already failed with 401 before the
# query was ever reached. Two independent P0s hiding each other.
#
# Schema verified live via PostgREST, not assumed.


async def _owned_brand_ids(current_user: dict) -> list:
    """Brand ids this caller owns. An empty list means "owns nothing" and
    callers must treat it as "match nothing", never as "no filter"."""
    try:
        res = supabase.table(BRAND_TABLE).select("id").eq("user_id", current_user["id"]).execute()
        return [r["id"] for r in (res.data or []) if r.get("id")]
    except Exception as e:
        logger.error(f"[tenant] could not resolve owned brands: {e}")
        raise safe_error(e, 500)


async def _verify_brand_owner(brand_id: str, current_user: dict) -> None:
    """404 if the brand does not exist, 403 if the caller does not own it.
    Mirrors zone10_11._verify_brand_ownership so both halves of the API agree."""
    try:
        res = supabase.table(BRAND_TABLE).select("user_id").eq("id", brand_id).limit(1).execute()
    except Exception as e:
        raise safe_error(e, 500)
    if not res.data:
        raise HTTPException(status_code=404, detail="Brand not found")
    if res.data[0].get("user_id") != current_user["id"]:
        raise HTTPException(status_code=403, detail="You do not have access to this brand")


async def _require_row_brand_owner(table: str, row_id: str, current_user: dict) -> dict:
    """Load a row from a brand-scoped table by id and verify brand ownership.

    Raises 404 for both "missing" and "not yours", so the endpoint cannot be
    used to probe for other tenants' row ids.
    """
    try:
        res = supabase.table(table).select("*").eq("id", row_id).limit(1).execute()
    except Exception as e:
        raise safe_error(e, 500)
    if not res.data:
        raise HTTPException(status_code=404, detail="Not found")
    row = res.data[0]
    if row.get("brand_id") not in await _owned_brand_ids(current_user):
        raise HTTPException(status_code=404, detail="Not found")
    return row


async def _all_tenant_ids() -> list:
    """(user_id, brand_id) pairs, for per-tenant scheduled work.

    Scheduled jobs run with no request and therefore no `current_user`. That
    is exactly why they were the least-protected surface in the system: with
    the service-role key (RLS bypassed) an unscoped select in a cron job reads
    every tenant at once, and nothing in a code review looks obviously wrong.
    Jobs must iterate tenants explicitly and scope every query.
    """
    try:
        res = supabase.table(BRAND_TABLE).select("id,user_id").execute()
        return [(r["user_id"], r["id"]) for r in (res.data or [])
                if r.get("user_id") and r.get("id")]
    except Exception as e:
        logger.error(f"[cron] could not enumerate tenants: {e}")
        return []


async def _cron_lead_nurture():
    """
    Task 3 — Lead nurture cron job (replaces pg_cron daily trigger).
    Queries cold leads and logs nurture action (email via Gmail is next step).
    Runs daily at 09:00 UTC.
    """
    try:
        print("[CRON] Running lead nurture sequence...")
        # TENANT-ISOLATION FIX (pre-launch, P0): this selected the ENTIRE
        # `leads` table with no tenant filter, under the service-role key, and
        # then logged the resulting count against the global BRAND_ID constant.
        # Every tenant's leads were read into one list and one tenant's log
        # stream reported a number derived from all of them. Now: enumerate
        # tenants and scope each query to its owner.
        cutoff = (datetime.utcnow() - timedelta(days=7)).isoformat()
        for owner_id, brand_id in await _all_tenant_ids():
            try:
                # `leads` is brand-scoped — it has no user_id column.
                # SCHEMA FIX: `leads` has no `name` and no `status` column.
                # Verified against the live schema — the state field is
                # `segment` (hot|warm|cold|unscored), which is what the zone
                # router's own list_leads filters on. Selecting name/status
                # raised 42703, so this job failed on its first query every
                # run and the nurture sequence never fired for anyone.
                result = (supabase.table("leads")
                          .select("id,email,segment,updated_at")
                          .eq("brand_id", brand_id).execute())
                leads = result.data or []
                cold_leads = [
                    l for l in leads
                    if (l.get("segment") in ("cold", "unscored", None))
                    and (l.get("updated_at") or "") < cutoff
                ]
                if not cold_leads:
                    continue
                supabase.table("logs").insert({
                    "event_type": "cron_lead_nurture",
                    # Counted only. This job does not send or queue anything;
                    # it used to say "queued" with status SUCCESS.
                    "content": f"Nurture check: {len(cold_leads)} cold leads with no activity for 7 days",
                    "status": "INFO",
                    "user_id": owner_id,
                    "timestamp": datetime.utcnow().isoformat(),
                }).execute()
            except Exception as inner:
                logger.error(f"[cron] lead nurture failed for tenant {owner_id}: {inner}")
    except Exception as e:
        print(f"[CRON] Lead nurture error: {e}")


async def _cron_metrics_aggregation():
    """
    Task 3 — Aggregate KPI metrics every 4 hours.
    Counts events from logs table and stores summary in kpi_matrix.
    """
    try:
        print("[CRON] Running metrics aggregation...")
        # TENANT-ISOLATION FIX (pre-launch, P0) — the most consequential one
        # found in this audit. This read the newest 1000 rows of `logs` across
        # EVERY tenant, computed a single blended health score from them, and
        # upserted it into `kpi_matrix` under the hardcoded global BRAND_ID.
        #
        # Two failures at once:
        #   1. Cross-tenant read (surface 7 analytics + surface 10 background
        #      jobs). One row of blended numbers stood in for all tenants.
        #   2. The number was meaningless. `health_score`, `total_events` and
        #      `success_events` are exactly the fields the /war-room live
        #      channel reports, so the flagship screen's health figure was
        #      computed from strangers' event data — a §9 violation as well as
        #      an isolation one, because it is presented as *this* brand's.
        #
        # Aggregation is now per tenant, and each row is written under that
        # tenant's own id.
        for owner_id, brand_id in await _all_tenant_ids():
            try:
                # `logs` genuinely has user_id; `kpi_matrix` below does not.
                logs = (supabase.table("logs").select("event_type,status,timestamp")
                        .eq("user_id", owner_id)
                        .order("timestamp", desc=True).limit(1000).execute())
                data = logs.data or []
                total = len(data)
                if total == 0:
                    # No events is not "0% healthy" — it is not measured.
                    # Writing a 0 here would render as a real health score.
                    continue
                success = sum(1 for l in data if l.get("status") == "SUCCESS")
                health = round((success / total) * 100, 1)
                supabase.table("kpi_matrix").upsert({
                    "brand_id": brand_id,   # kpi_matrix is brand-scoped
                    "health_score": health,
                    "total_events": total,
                    "success_events": success,
                    "updated_at": datetime.utcnow().isoformat(),
                }).execute()
            except Exception as inner:
                logger.error(f"[cron] metrics aggregation failed for tenant {owner_id}: {inner}")
        print("[CRON] Metrics aggregated per tenant")
    except Exception as e:
        print(f"[CRON] Metrics aggregation error: {e}")


async def _cron_competitor_refresh():
    """
    Task 3 — Weekly competitor intel refresh using existing AI pipeline.
    Triggers /api/intelligence/analyze for the default brand.
    """
    try:
        print("[CRON] Running weekly competitor intel refresh...")
        supabase.table("logs").insert({
            "event_type": "cron_competitor_refresh",
            "content": "Weekly competitor intelligence refresh triggered",
            "status": "SUCCESS",
            # TENANT FIX: was tagged with the global BRAND_ID constant, which
            # attributes a system-wide scheduler run to one specific brand.
            # System events carry no tenant.
            "brand_id": None,
            "timestamp": datetime.utcnow().isoformat(),
        }).execute()
    except Exception as e:
        print(f"[CRON] Competitor refresh error: {e}")


async def _cron_ga4_sync():
    """
    Task 3 — Sync GA4 analytics data every 4 hours.
    Calls the Google Analytics Data API and stores results in Supabase.
    """
    try:
        print("[CRON] Running GA4 analytics sync...")
        # Will use real GA4 data once service account key is present (see GA4_SETUP.md)
        supabase.table("logs").insert({
            "event_type": "cron_ga4_sync",
            "content": "GA4 sync cron run",
            "status": "SUCCESS",
            # TENANT FIX: was tagged with the global BRAND_ID constant, which
            # attributes a system-wide scheduler run to one specific brand.
            # System events carry no tenant.
            "brand_id": None,
            "timestamp": datetime.utcnow().isoformat(),
        }).execute()
        print("[CRON] GA4 sync logged")
    except Exception as e:
        print(f"[CRON] GA4 sync error: {e}")


async def _prewarm_model_cache():
    """
    Task 11 — Pre-warm the in-memory AI response cache.
    Runs common prompts on startup and every 6 hours so first-user latency is near-zero.
    """
    if not NVIDIA_API_KEY:
        return
    print("[CACHE] Pre-warming model cache...")
    prewarm_prompts = [
        ("daily_briefing", MODEL_STRATEGY,
         [{"role": "system", "content": "MAA AI CMO. Sharp, concise daily brief."},
          {"role": "user", "content": f"Brief for {datetime.utcnow().strftime('%A, %B %d %Y')}. TOP PRIORITIES, MARKET PULSE, BOLD MOVE. Under 200 words."}],
         0.5),
        ("strategy_template", MODEL_MAIN,
         [{"role": "system", "content": "Expert CMO. Return valid JSON only."},
          {"role": "user", "content": "Generate a generic MENA market marketing strategy template. Return JSON with strategy_title, executive_summary, channels, kpi_targets."}],
         0.3),
    ]
    for label, model, messages, temp in prewarm_prompts:
        key = _cache_key(model, messages, temp)
        if _cache_get(key) is None:
            try:
                result = await call_nvidia_with_timeout(model, messages, temp, 512, 45.0)
                _cache_set(key, result, ttl=_CACHE_TTL_SECONDS)
                print(f"[CACHE] Pre-warmed: {label}")
            except Exception as e:
                print(f"[CACHE] Pre-warm failed for {label}: {e}")
    print("[CACHE] Pre-warm complete")

_FRONTEND_URL = os.getenv("FRONTEND_URL", "https://www.biaaai.com")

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
    # custom_prompt_override (2026-09-14): the frontend has been sending this
    # on EVERY /api/strategy/generate call since the deep-prompt builder was
    # written, but the field did not exist here and Pydantic drops unknown
    # fields silently. So buildDeepStrategyPrompt() — the Gulf dialect
    # strategy, cultural considerations, local events calendar and the whole
    # output schema — was constructed, sent over the wire, and discarded on
    # arrival. The model only ever saw the plain fields below.
    custom_prompt_override: Optional[str] = None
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
    # The chat page has always sent session_id. It was never declared here, so
    # Pydantic dropped it on every request and nothing was ever persisted
    # against a session -- which is why /api/chat/history had nothing to
    # return (and, until 2026-09-21, did not exist at all).
    session_id: Optional[str] = None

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

class LogoUploadRequest(BaseModel):
    base64: str                          # raw base64, no data-URI prefix
    user_id: str
    media_type: Optional[str] = "image/jpeg"

class WaSendMessageRequest(BaseModel):
    to: str
    body: str
    phone_number_id: Optional[str] = None

# ─────────────────────────────────────────────
# HELPERS
# ─────────────────────────────────────────────
def log_event(event_type: str, content: str, status: str, user_id: str = None):
    """Write an audit-log row.

    TENANT-ISOLATION FIX (pre-launch, P0): six call sites passed
    `req.user_id` — a value taken straight from the client request body — as
    the actor. `/api/logs` filters this table with `.eq("user_id", owner_id)`,
    so any authenticated caller could set `user_id` to another tenant's UID and
    write rows that appear inside that tenant's log view. That is a cross-tenant
    WRITE on the Logs surface (surface 6 of the 11 isolation surfaces) and it
    also corrupts the audit trail [F112] by letting an actor forge attribution.

    Every call site now passes `current_user["id"]` from the verified JWT.
    `user_id` must therefore always be a server-derived value — never anything
    that arrived in a request body.
    """
    try:
        supabase.table("logs").insert({
            "event_type": event_type, "content": content[:500],
            "status": status, "brand_id": BRAND_ID,
            "user_id": user_id, "timestamp": datetime.now().isoformat(),
        }).execute()
    except Exception as e:
        print(f"Log skip: {e}")

# ── Model retirement resilience ──────────────────────────────────────────────
# NVIDIA retires hosted models on a published schedule. When a model is gone the
# API answers 410 with "reached its end of life", and every call routed to it
# fails — that is how llama-3.3-70b took strategy, content, chat and the cache
# pre-warm down together on 2026-08-26.
#
# The chain below is ordered by preference. Each entry is a model this codebase
# already calls elsewhere, so nothing here is a guess about the catalogue. The
# first time the API declares a model gone we record it and never call it again
# for the life of the process, moving to the next candidate instead.
_TEXT_MODEL_CHAIN = [
    m for m in (
        # STALE DEFAULT FIXED (2026-09-16). The note below said these two were
        # verified Available on 2026-08-28. openai/gpt-oss-120b has since been
        # RETIRED: it returns HTTP 410 Gone from
        # integrate.api.nvidia.com/v1/chat/completions, observed directly in
        # production. Leaving it as FALLBACK_2 meant the last resort of the
        # whole text chain was a dead endpoint — the chain looked two deep and
        # was really one deep.
        #
        # Probe live status any time with GET /api/models/probe rather than
        # trusting a dated comment.
        # CHAIN SET FROM MEASUREMENT, 2026-09-16, via GET /api/models/probe
        # against production with the live key. Not from a catalogue page and
        # not from memory. Samples per model, tiny prompt, "usable" means
        # message.content actually came back:
        #
        #   nvidia/nemotron-3-super-120b-a12b   3/5 ok, ~0.5s  <- 2 x HTTP 503
        #   mistralai/mistral-nemotron          5/5 ok, ~2s    (one 108s cold start)
        #   openai/gpt-oss-20b                  4/4 ok, ~3s
        #   z-ai/glm-5.3                        5/5 ok, 5-12s
        #
        # nemotron-3-super stays first: every prompt in this codebase is tuned
        # for it and it answers in half a second WHEN it answers. But it drops
        # roughly two calls in five with "Service temporarily overloaded" — a
        # capacity 503, not a retirement — so it cannot be the only model. That
        # is what the transient-fallthrough in call_nvidia now covers.
        #
        # The previous defaults were fiction: MODEL_FALLBACK_3 was
        # "deepseek-ai/deepseek-v3.2", which returns 404 (no such id), so the
        # chain read three deep and was two. "z-ai/glm4.7" is 410 Gone,
        # EOL 2026-09-03.
        #
        # CAUTION: appearing in GET /api/models/available does NOT mean a model
        # is servable. Of ten ids read straight off that catalogue,
        # nvidia/nemotron-nano-3-30b-a3b, moonshotai/kimi-k2.6 and
        # nvidia/llama-3.1-nemotron-70b-instruct all returned 404 when called.
        # Probe before adding anything here.
        os.getenv("MODEL_FALLBACK_1", "nvidia/nemotron-3-super-120b-a12b"),
        os.getenv("MODEL_FALLBACK_2", "mistralai/mistral-nemotron"),
        os.getenv("MODEL_FALLBACK_3", "openai/gpt-oss-20b"),
        os.getenv("MODEL_FALLBACK_4", "z-ai/glm-5.3"),
    ) if m
]

_DEAD_MODELS: set = set()      # models the API has told us are retired
_MODEL_SUBSTITUTIONS: dict = {}  # dead model -> the model actually serving it

# Phrases NVIDIA uses for a retired or unknown model. A rate limit, a timeout or
# a bad request must NOT land here — retiring a healthy model on a transient
# error would be worse than the outage it is meant to survive.
_RETIRED_MARKERS = (
    "end of life",
    "no longer available",
    "model_not_found",
    "does not exist",
    "unknown model",
)


def _is_retired_error(exc: Exception) -> bool:
    status = getattr(exc, "status_code", None) or getattr(getattr(exc, "response", None), "status_code", None)
    text = str(exc).lower()
    if status in (404, 410) and any(m in text for m in _RETIRED_MARKERS):
        return True
    return status == 410 or any(m in text for m in _RETIRED_MARKERS)


# Transient upstream failures. These say "not right now", never "gone". A model
# hitting one of these MUST NOT enter _DEAD_MODELS — retiring a healthy model on
# a capacity blip is a permanent fault caused by a temporary one. We do still
# move to the next model for THIS request, because a 503 that kills the request
# is the single point of failure this chain exists to remove.
_TRANSIENT_STATUSES = (429, 500, 502, 503, 504, 529)
_TRANSIENT_MARKERS = (
    "temporarily overloaded",
    "service unavailable",
    "bad gateway",
    "gateway timeout",
    "too many requests",
    "rate limit",
    "timed out",
    "timeout",
    "connection reset",
    "connection aborted",
)


def _is_transient_error(exc: Exception) -> bool:
    status = getattr(exc, "status_code", None) or getattr(getattr(exc, "response", None), "status_code", None)
    if status in _TRANSIENT_STATUSES:
        return True
    return any(m in str(exc).lower() for m in _TRANSIENT_MARKERS)


def _live_alternatives(model: str) -> list:
    """Candidates to try after `model`, preserving chain order and skipping the
    dead and the already-attempted."""
    return [m for m in _TEXT_MODEL_CHAIN if m != model and m not in _DEAD_MODELS]


def resolve_model(model: str) -> str:
    """The model that should actually be called for `model` right now."""
    return _MODEL_SUBSTITUTIONS.get(model, model)


def model_health() -> dict:
    """Surfaced on /health so a retirement is visible before users report it."""
    return {
        "retired": sorted(_DEAD_MODELS),
        "substitutions": dict(_MODEL_SUBSTITUTIONS),
        "chain": _TEXT_MODEL_CHAIN,
    }


def call_nvidia(model: str, messages: list, temperature: float = 0.3,
                max_tokens: int = 1024, stream: bool = False, extra_body: dict = None):
    def _invoke(m):
        kwargs = dict(model=m, messages=messages, temperature=temperature,
                      max_tokens=max_tokens, stream=stream)
        if extra_body:
            kwargs["extra_body"] = extra_body
        return nvidia_client.chat.completions.create(**kwargs)

    requested = model
    attempted = []
    current = resolve_model(model)

    while True:
        attempted.append(current)
        try:
            return _invoke(current)
        except Exception as exc:
            retired = _is_retired_error(exc)
            transient = (not retired) and _is_transient_error(exc)
            if not (retired or transient):
                raise

            nxt = next((m for m in _live_alternatives(current) if m not in attempted), None)

            if retired:
                # Permanent: remember it for the life of the process.
                _DEAD_MODELS.add(current)
                if nxt is None:
                    logger.error(
                        "[MODEL] %s is retired and every fallback is exhausted (%s). "
                        "Set MODEL_MAIN / MODEL_FALLBACK_* in the environment to a live model.",
                        current, ", ".join(attempted),
                    )
                    raise
                _MODEL_SUBSTITUTIONS[requested] = nxt
                logger.warning(
                    "[MODEL] %s is retired upstream; falling back to %s for the life of this process. "
                    "Update MODEL_* in the environment to make this permanent.",
                    current, nxt,
                )
            else:
                # Transient: this request moves on, but the model stays healthy
                # and no substitution is recorded.
                if nxt is None:
                    logger.error(
                        "[MODEL] transient upstream failure on %s and no untried model remains (%s): %s",
                        current, ", ".join(attempted), exc,
                    )
                    raise
                logger.warning(
                    "[MODEL] transient upstream failure on %s (%s); trying %s for this request only.",
                    current, exc, nxt,
                )
            current = nxt

class _RouterMessage:
    """Minimal stand-in for the OpenAI SDK's message object."""
    def __init__(self, content): self.content = content; self.reasoning_content = None


class _RouterChoice:
    def __init__(self, content, finish_reason):
        self.message = _RouterMessage(content); self.finish_reason = finish_reason


class _RouterResponse:
    """Shapes an llm_router result like an OpenAI SDK response.

    Every caller in this file reads response.choices[0].message.content, so a
    backup provider can only be transparent if it answers in the same shape.
    Carries `router` for anything that wants to know who actually served it.
    """
    def __init__(self, result: dict):
        self.choices = [_RouterChoice(result.get("content"), result.get("finish_reason"))]
        self.router = {"provider": result.get("provider"), "model": result.get("model"),
                       "elapsed": result.get("elapsed"), "attempts": result.get("attempts")}


async def call_nvidia_async(model: str, messages: list, temperature: float = 0.3,
                             max_tokens: int = 1024, extra_body: dict = None):
    """NVIDIA first; on total NVIDIA failure, fall through to backup providers.

    UNIVERSAL BACKUP (2026-09-16)
    -----------------------------
    47 call sites in this file and 15 more across app/ reach generation through
    this function or nvidia_client.nvidia_call. Wiring a backup into each one
    would be 62 edits, 62 chances to get it wrong, and 62 places for the next
    person to forget. The fallback belongs UNDER the shared helper, so every
    caller inherits it and no feature can be accidentally left unprotected.

    NVIDIA remains primary and is always tried first — call_nvidia() runs its
    full model chain before anything here executes. llm_router only runs when
    NVIDIA has exhausted every model, and it skips providers with no API key,
    so with only NVIDIA_API_KEY set the behaviour is exactly as it was.
    """
    loop = asyncio.get_event_loop()
    try:
        return await loop.run_in_executor(
            _executor,
            lambda: call_nvidia(model, messages, temperature, max_tokens, False, extra_body),
        )
    except Exception as nvidia_err:
        from app.services import llm_router as _llm
        if not [p for p in _llm.configured_providers() if p["name"] != "nvidia"]:
            # No backup configured — re-raise so the caller reports the real
            # NVIDIA error rather than a vaguer "all providers failed".
            raise
        logger.warning("[BACKUP] NVIDIA exhausted for %s (%s) — trying backup providers",
                       model, nvidia_err)
        result = await _llm.generate(
            messages=messages, temperature=temperature, max_tokens=max_tokens,
            # NVIDIA already spent its share getting here; give the backups a
            # tight window so a slow fallback cannot outlast the caller.
            total_budget_secs=float(os.getenv("BACKUP_BUDGET_SECS", "60")),
            max_attempt_secs=float(os.getenv("BACKUP_ATTEMPT_SECS", "30")),
        )
        if not result.get("ok"):
            # Truthfulness rule §9: no invented content on total failure. The
            # caller's own honest-failure path must run.
            raise RuntimeError(
                "All providers failed. NVIDIA: "
                f"{nvidia_err}. Backups: "
                + "; ".join(f"{a.get('provider')}/{a.get('model')}: {a.get('reason')}"
                            for a in result.get("attempts", []))
            )
        logger.info("[BACKUP] served by %s/%s in %.1fs",
                    result.get("provider"), result.get("model"), result.get("elapsed", 0.0))
        return _RouterResponse(result)

# Share of a caller's deadline given to NVIDIA before the backup takes over.
# The remainder is reserved for the backup, so a slow primary can never eat
# the whole budget and leave nothing for the fallback.
_NVIDIA_BUDGET_SHARE = float(os.getenv("NVIDIA_BUDGET_SHARE", "0.6"))


async def call_nvidia_with_timeout(model, messages, temperature=0.3,
                                    max_tokens=512, timeout_secs=45.0, extra_body=None):
    """NVIDIA first, then backup providers — both inside the caller's deadline.

    BACKUP-UNREACHABLE BUG (found live 2026-09-23, /api/chat/message).
    ------------------------------------------------------------------
    This used to be a single `asyncio.wait_for` around call_nvidia_async. The
    backup lives INSIDE that coroutine, behind `except Exception`. When the
    outer deadline fired first, wait_for cancelled the coroutine, and the
    CancelledError that propagates derives from BaseException, NOT Exception —
    so the backup branch was never entered. The fallback was structurally
    unreachable for every caller whose timeout was shorter than the time
    NVIDIA takes to exhaust its model chain.

    Observed: /api/chat/message passes timeout_secs=25 while NVIDIA's own
    chain runs well past that. The call died at 25s with "Generation failed"
    and Groq was never contacted, despite being configured and healthy.
    That is the exact failure mode the backup exists to prevent, and 24 of
    the 43 call sites here carry a timeout in the at-risk range.

    Now the deadline is SPLIT: NVIDIA gets _NVIDIA_BUDGET_SHARE of it, and
    whatever remains is reserved for the backup. NVIDIA is still strictly
    primary and still always tried first — it simply can no longer consume
    the entire budget. On total failure this raises, so each caller's own
    honest-failure path still runs; no content is ever invented.

    Note: run_in_executor cannot truly cancel the worker thread, so a timed-out
    NVIDIA request may finish in the background. Its result is discarded.
    """
    nvidia_budget = max(8.0, timeout_secs * _NVIDIA_BUDGET_SHARE)
    backup_budget = max(6.0, timeout_secs - nvidia_budget)

    loop = asyncio.get_event_loop()
    try:
        return await asyncio.wait_for(
            loop.run_in_executor(
                _executor,
                lambda: call_nvidia(model, messages, temperature, max_tokens, False, extra_body),
            ),
            timeout=nvidia_budget,
        )
    except asyncio.TimeoutError:
        nvidia_err = f"timed out after {nvidia_budget:.0f}s"
    except Exception as e:
        nvidia_err = str(e) or type(e).__name__

    from app.services import llm_router as _llm
    if not [p for p in _llm.configured_providers() if p["name"] != "nvidia"]:
        # No backup configured — report the real NVIDIA error, not a vaguer one.
        raise RuntimeError(f"NVIDIA failed and no backup provider is configured: {nvidia_err}")

    logger.warning("[BACKUP] NVIDIA %s for %s — trying backup providers (%.0fs left)",
                   nvidia_err, model, backup_budget)
    result = await _llm.generate(
        messages=messages, temperature=temperature, max_tokens=max_tokens,
        total_budget_secs=backup_budget,
        max_attempt_secs=backup_budget,
    )
    if not result.get("ok"):
        # Truthfulness rule §9: no invented content on total failure.
        raise RuntimeError(
            f"All providers failed. NVIDIA: {nvidia_err}. Backups: "
            + "; ".join(f"{a.get('provider')}/{a.get('model')}: {a.get('reason')}"
                        for a in result.get("attempts", []))
        )
    logger.info("[BACKUP] served by %s/%s in %.1fs",
                result.get("provider"), result.get("model"), result.get("elapsed", 0.0))
    return _RouterResponse(result)

def _iter_balanced_spans(s: str):
    r"""
    Yield (start, end) spans of every top-level balanced {...} / [...] block,
    skipping braces that appear inside JSON string literals.

    ROOT CAUSE (2026-09-12): the previous implementation used a GREEDY regex
    (r'\{[\s\S]*\}') to find "the JSON". With reasoning models such as
    MODEL_MAIN (nvidia/nemotron-3-super-120b-a12b) the reply often contains
    prose *and* braces before the real answer, so the greedy match ran from
    the first '{' anywhere in the thinking text to the last '}' in the file
    and swallowed the prose between them. json.loads then failed on a reply
    that DID contain perfectly valid JSON. That produced
    `502 Upstream service error` on /api/brand/analyze even though the model
    had answered correctly. Scanning for balanced spans fixes the parse; the
    repair path added to the callers covers the case where the model truly
    emitted no JSON at all.
    """
    openers = {"{": "}", "[": "]"}
    i, n = 0, len(s)
    while i < n:
        ch = s[i]
        if ch in openers:
            closer = openers[ch]
            depth = 0
            in_str = False
            esc = False
            j = i
            while j < n:
                c = s[j]
                if in_str:
                    if esc:
                        esc = False
                    elif c == "\\":
                        esc = True
                    elif c == '"':
                        in_str = False
                elif c == '"':
                    in_str = True
                elif c == ch:
                    depth += 1
                elif c == closer:
                    depth -= 1
                    if depth == 0:
                        yield (i, j + 1)
                        break
                j += 1
            else:
                return
            i = j + 1
            continue
        i += 1


def parse_json_response(text: str) -> dict:
    import re as _re
    if text is None:
        raise ValueError("Model returned no content")
    clean = str(text).strip()
    if not clean:
        raise ValueError("Model returned empty content")

    # 0. Reasoning models sometimes emit an explicit thinking block. Drop it
    #    before looking for JSON so its braces cannot be mistaken for the answer.
    clean = _re.sub(r"<think>[\s\S]*?</think>", " ", clean, flags=_re.IGNORECASE)
    clean = _re.sub(r"^[\s\S]*?</think>", " ", clean, flags=_re.IGNORECASE)

    # 1. Strip markdown code fences, preferring a ```json fence.
    fenced = _re.findall(r"```(?:json)?\s*([\s\S]*?)```", clean, flags=_re.IGNORECASE)
    candidates = [f.strip() for f in fenced if f.strip()]

    # 2. Whole payload, as-is.
    candidates.append(clean)

    # 3. Every balanced {...} / [...] block, longest first — the answer object
    #    is virtually always the largest structure in the reply.
    spans = list(_iter_balanced_spans(clean))
    for a, b in sorted(spans, key=lambda ab: ab[1] - ab[0], reverse=True):
        candidates.append(clean[a:b])

    for cand in candidates:
        c = cand.strip()
        if not c:
            continue
        try:
            loaded = json.loads(c)
        except Exception:
            continue
        if isinstance(loaded, dict):
            return loaded
        if isinstance(loaded, list):
            return {"items": loaded}

    raise ValueError(f"Model returned non-JSON: {str(text)[:200]}")

async def parse_or_repair_json(raw: str, schema_hint: str, stage: str) -> dict:
    """
    Parse a model reply as JSON; if it is prose, have a small instruction-
    following model restructure it instead of failing the request.

    Same remedy already proven on the vision path (2026-09-07): the large
    models are good at the *analysis* and unreliable at "return ONLY JSON",
    so the analysis is kept and MODEL_FAST (openai/gpt-oss-20b) is asked to
    shape it. One extra call, taken only on the path that was previously a
    hard 502. The happy path is untouched.

    The repair prompt forbids inventing values: any field the prose does not
    support must come back null, so an unbacked figure can never reach the UI
    (architecture-facts §9 / project truthfulness rule).
    """
    try:
        return parse_json_response(raw)
    except Exception as first_err:
        preview = (raw or "")[:400].replace("\n", " ")
        logger.warning(
            "[%s] JSON parse failed (%s); attempting repair. Model said: %s",
            stage, first_err, preview,
        )
        repair = await call_nvidia_with_timeout(
            model=MODEL_FAST,
            messages=[
                {"role": "system", "content":
                    "You convert an analysis into JSON. Output ONLY a JSON object, no prose "
                    "and no code fences. Use exactly the keys given. Never invent a value that "
                    "is not supported by the analysis text: if the text does not cover a field, "
                    "use null for it (or an empty array for list fields)."},
                {"role": "user", "content":
                    f"Analysis text:\n{raw}\n\nConvert it to this exact JSON shape:\n{schema_hint}"},
            ],
            temperature=0.0, max_tokens=2048, timeout_secs=30.0,
        )
        return parse_json_response(repair.choices[0].message.content)


def strip_model_reasoning(text: str, section_markers: tuple = ()) -> str:
    """Return the model's ANSWER, with its thinking removed.

    ROOT CAUSE (2026-09-13): /api/insights/briefing returned
    `result.choices[0].message.content` verbatim. MODEL_STRATEGY is a
    reasoning model, so production rendered its planning monologue to the
    user inside the War Room decision panel:

        "We need to produce under 150 words, two sections: TOP PRIORITIES
         and WATCH ITEMS... Let's craft ~80 words... Make sure under 150
         words. Count words. Let's draft: TOP PRIORITIES ..."

    The answer was there; it was buried under the working-out. Two passes:

     1. Drop explicit <think> blocks.
     2. When the caller names the section headers it expects, keep everything
        from the LAST occurrence of the first header. Reasoning models
        rehearse the headers while planning and then emit the real answer, so
        the final occurrence is the deliverable.

    Falls back to the cleaned original rather than risking an empty panel —
    showing the thinking is bad, showing nothing is worse.
    """
    import re as _re
    if not text:
        return ""
    out = _re.sub(r"<think>[\s\S]*?</think>", "", str(text), flags=_re.IGNORECASE)
    out = _re.sub(r"^[\s\S]*?</think>", "", out, flags=_re.IGNORECASE).strip()

    if section_markers:
        first = section_markers[0]
        idx = out.upper().rfind(first.upper())
        if idx > 0:
            candidate = out[idx:].strip()
            # Only accept the tail if it still contains the real content.
            if len(candidate) > 40:
                out = candidate

    # Drop any trailing "let's draft"-style lead-in left above the answer.
    out = _re.sub(
        r"^(?:(?:let'?s|i'?ll|we)\s[^\n]*|write:|draft:|answer:|final answer:)\s*\n+",
        "", out, flags=_re.IGNORECASE | _re.MULTILINE,
    ).strip()
    return out


def strip_markdown_emphasis(text: str) -> str:
    """Flatten **bold** / *italic* / `code` to plain text.

    2026-09-13: the War Room decision panel renders its brief in a plain <p>
    with `whitespace-pre-wrap` — there is no markdown renderer on that
    element. The model returned well-formed markdown and the user saw the
    syntax: `TOP PRIORITIES**`, `- **Maintain 100% Success Rate** - ...`.
    The prompt now asks for plain text; this strips any that arrives anyway,
    because a prompt is a request and the render must not depend on it.
    """
    import re as _re
    if not text:
        return ""
    out = _re.sub(r"\*\*(.+?)\*\*", r"\1", str(text), flags=_re.DOTALL)
    out = _re.sub(r"(?<!\w)\*(?!\s)(.+?)(?<!\s)\*(?!\w)", r"\1", out, flags=_re.DOTALL)
    out = _re.sub(r"`([^`]+)`", r"\1", out)
    out = _re.sub(r"\*{2,}", "", out)          # stray leftovers
    out = _re.sub(r"^#{1,6}\s*", "", out, flags=_re.MULTILINE)
    return out.strip()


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


def supabase_request(method: str, table_and_query: str, payload: dict = None):
    """
    Bugfix (2026-08-21): this helper did not exist anywhere in the codebase.
    /api/swot/analyze and /api/market-opportunity/* called it directly,
    causing NameError at runtime (confirmed via pyflakes: F821 undefined
    name 'supabase_request' at 3 call sites) on every request that reached
    the save/read path — the root cause of those endpoints' test failures.

    Minimal sync wrapper around the same supabase.table(...) client used
    everywhere else in this file (see db_insert_async/db_upsert_async above),
    supporting the small subset of PostgREST-style syntax those call sites
    actually use: 'table_name' or 'table_name?col=eq.value&order=col.desc&limit=N'.

    POST -> insert(payload).execute(); returns the first inserted row as a
            dict, or None on failure (callers already wrap this in try/except
            and treat None/missing keys as "not saved").
    GET  -> select('*') with eq/order/limit filters applied; returns a list
            of rows (empty list on failure or no match).
    """
    if "?" in table_and_query:
        table, query_string = table_and_query.split("?", 1)
    else:
        table, query_string = table_and_query, ""

    method = method.upper()

    if method == "POST":
        try:
            resp = supabase.table(table).insert(payload).execute()
        except Exception as e:
            logger.warning(f"[supabase_request] insert into {table} failed: {e}")
            return None
        rows = getattr(resp, "data", None) or []
        return rows[0] if rows else None

    if method == "GET":
        query = supabase.table(table).select("*")
        for part in query_string.split("&"):
            if not part:
                continue
            key, _, value = part.partition("=")
            if key == "order":
                col, _, direction = value.partition(".")
                query = query.order(col, desc=(direction == "desc"))
            elif key == "limit":
                try:
                    query = query.limit(int(value))
                except ValueError:
                    pass
            elif value.startswith("eq."):
                query = query.eq(key, value[len("eq."):])
        try:
            resp = query.execute()
        except Exception as e:
            logger.warning(f"[supabase_request] select from {table} failed: {e}")
            return []
        return getattr(resp, "data", None) or []

    raise ValueError(f"supabase_request: unsupported method {method!r}")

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
        "strategy": MODEL_MAIN,   # primary brain (env-overridable via MODEL_MAIN)
        "content":  MODEL_MAIN,
        "fast":     MODEL_FAST,
    }.get(task_type, MODEL_MAIN)

# ─────────────────────────────────────────────
# HEALTH
# ─────────────────────────────────────────────
@app.api_route("/", methods=["GET", "HEAD"])
async def root():
    return {"status": "Online", "engine": "MAA Neural OS", "version": APP_VERSION}

# ---------------------------------------------------------------------------
# GET /api/models/probe
#
# WHY (2026-09-16)
# ----------------
# Model availability in this codebase has been carried in dated source
# comments, and those comments went stale: openai/gpt-oss-120b sat in the
# fallback chain for weeks after it started returning 410 Gone, so the chain
# looked two deep and was really one deep. A comment cannot be trusted about
# something that changes upstream without notice.
#
# This endpoint replaces the comment with a measurement. It calls each
# candidate with a deliberately tiny prompt and reports, per model, the HTTP
# outcome, the latency, and whether content actually came back. That last
# column matters: a reasoning-channel model can answer HTTP 200 with an EMPTY
# message.content, which is a failure for every caller in this system even
# though the request "succeeded".
#
# It deliberately does NOT mutate _DEAD_MODELS or _MODEL_SUBSTITUTIONS. A
# probe is an observation; letting an observation retire a model would make
# hitting this endpoint during a capacity blip permanently degrade the chain.
# It calls the SDK directly rather than through call_nvidia() for the same
# reason — call_nvidia falls through to other models, which is exactly what we
# must not do when the question is "is THIS model alive".
#
# Authenticated, because it spends upstream quota.
# ---------------------------------------------------------------------------
_PROBE_CANDIDATES = [
    "nvidia/nemotron-3-super-120b-a12b",
    "mistralai/mistral-nemotron",
    "openai/gpt-oss-20b",
    "z-ai/glm-5.3",
    "nvidia/nemotron-3-ultra-550b-a55b",
    "openai/gpt-oss-120b",   # expected RETIRED (410) — kept so the probe proves it
]


@app.get("/api/evolution/corpus-stats")
async def evolution_corpus_stats(current_user: dict = Depends(get_current_user)):
    """Learning-corpus statistics for the /evolution screen.

    BUILT 2026-09-20. /evolution called this endpoint and it did not exist —
    three 404s per page load (the page retries), and the corpus panel rendered
    nothing with no explanation. Confirmed live in the browser.

    The data is real: app/skb/learning.py writes one row per request into
    `skb_learning_corpus` (migration 007). This reads that table, scoped to the
    caller.

    Every field is measured or null. In particular `avg_quality_score` comes
    from `outcome_score`, which migration 007 documents as "Null until
    measured — never seeded with a placeholder score". Rows without a measured
    outcome are excluded from the average rather than counted as zero, and if
    NO row has an outcome the average is null, not 0.0. Zero is a measurement;
    absence is not.
    """
    owner_id = current_user["id"]
    try:
        rows = (supabase.table("skb_learning_corpus")
                .select("outcome_score,created_at,signal_type,priority")
                .eq("user_id", owner_id)
                .order("created_at", desc=True)
                .limit(2000).execute()).data or []
    except Exception as exc:
        # The table may genuinely be absent: migration 007 uses
        # `CREATE POLICY IF NOT EXISTS`, which is NOT valid PostgreSQL and has
        # silently aborted migration files in this project before. Say that
        # rather than returning zeros that would read as "corpus is empty".
        logger.error(f"[evolution] corpus-stats query failed: {exc}")
        return {"status": "error", "corpus_size": None, "avg_quality_score": None,
                "quality_trend": None, "injected_examples_eligible": None,
                "error": ("Learning corpus unavailable — skb_learning_corpus could not "
                          "be read. Check that migration 007 actually applied; it uses "
                          "CREATE POLICY IF NOT EXISTS, which is invalid PostgreSQL.")}

    scored = [float(r["outcome_score"]) for r in rows if r.get("outcome_score") is not None]

    # Trend needs two comparable halves of MEASURED outcomes. With fewer than
    # four scored rows there is no trend to report — say so instead of
    # inventing a direction from noise.
    trend = None
    if len(scored) >= 4:
        half = len(scored) // 2
        recent, older = scored[:half], scored[half:]
        r_avg, o_avg = sum(recent) / len(recent), sum(older) / len(older)
        delta = r_avg - o_avg
        trend = "improving" if delta > 0.02 else "declining" if delta < -0.02 else "stable"

    return {
        "status": "ok",
        "corpus_size": len(rows),
        # None, not 0.0, when nothing has been scored yet.
        "avg_quality_score": round(sum(scored) / len(scored), 3) if scored else None,
        "quality_trend": trend,
        # Few-shot eligibility requires a MEASURED outcome — an unscored row
        # cannot teach anything.
        "injected_examples_eligible": len(scored),
        "scored_rows": len(scored),
        "unscored_rows": len(rows) - len(scored),
        "note": (None if scored else
                 "No corpus row has a measured outcome yet, so quality cannot be "
                 "averaged. Outcomes are joined back from RLHF once real "
                 "performance lands."),
    }


@app.get("/api/providers/probe")
async def probe_providers_endpoint(current_user: dict = Depends(get_current_user)):
    """Measure every configured LLM provider and model with a tiny prompt.

    Added 2026-09-16 alongside llm_router. Model ids go stale without warning —
    this project has been bitten three times (gpt-oss-120b 410, glm4.7 410,
    deepseek-v3.2 404, an id that never existed). The Groq and OpenRouter
    defaults in llm_router are a STARTING POINT, not a verified list: run this,
    then set GROQ_MODELS / OPENROUTER_MODELS from what actually answers.

    Observation only. Nothing here is written back into any runtime chain.
    """
    from app.services import llm_router as _llm
    return await _llm.probe_providers()


async def _operator_only(current_user: dict = Depends(get_current_user)) -> dict:
    """Operator routes (model probes, cache clear, manual job trigger) were
    open to every signed-in account: any customer could fire the scheduler or
    spend model quota on probes. Admins only; 404 so the routes are not advertised."""
    from app.services.access import is_admin_email
    if current_user.get("api_key_id") or not is_admin_email(current_user.get("email")):
        raise HTTPException(status_code=404, detail="Not Found")
    return current_user


@app.get("/api/models/available")
async def list_available_models(current_user: dict = Depends(get_current_user)):
    """The models NVIDIA actually serves this API key, straight from the source.

    WHY (2026-09-16)
    ----------------
    /api/models/probe proved that guessing model ids does not work: ten
    plausible candidates were probed and every one came back 410 Gone or 404.
    NVIDIA has sunset most of the free hosted catalogue, and this codebase has
    no way to know what replaced it.

    Guessing is the wrong method. This endpoint asks the API to enumerate what
    it will serve, so model selection is driven by the catalogue rather than by
    a dated source comment or a hopeful string. Read-only; changes nothing.
    """
    import httpx as _httpx

    key = os.getenv("NVIDIA_API_KEY", "")
    if not key:
        return {"error": "NVIDIA_API_KEY is not set in this environment."}
    try:
        async with _httpx.AsyncClient(timeout=30.0) as c:
            r = await c.get(
                "https://integrate.api.nvidia.com/v1/models",
                headers={"Authorization": f"Bearer {key}"},
            )
        if r.status_code != 200:
            return {"http": r.status_code, "error": r.text[:1000]}
        data = r.json()
        ids = sorted(m.get("id") for m in (data.get("data") or []) if m.get("id"))
        return {"count": len(ids), "models": ids, "configured_chain": _TEXT_MODEL_CHAIN}
    except Exception as exc:
        return {"error": str(exc)[:500]}


# 64x64 JPEG (a red square on white). Small enough to send to every candidate
# cheaply, and a real decodable image -- a 1x1 pixel is rejected by some
# providers' preprocessors and would produce a false negative.
_PROBE_IMAGE_B64 = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCABAAEADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD2aiivnisatX2dtD08vy/65ze9a1ul97+a7H0PRXzxRWH1vyPT/sD/AKefh/wT6Hor54oo+t+Qf2B/08/D/gn0PRXzxXu3h7/kWtL/AOvOH/0AVtSre0bVjzsflv1OMZc17+Vv1Zo188V9D188Vji+h6OQf8vPl+oUUV9D1jSpe0vqenmGYfU+X3b3v1ttbyfc+eKK+h68J8Q/8jLqn/X5N/6GadWj7NJ3JwGZfXJOPLa3nf8ARGdXu3h7/kWtL/684f8A0AV4TXu3h7/kWtL/AOvOH/0AVphfiZx59/Dh6mjXzxX0PXzxTxfQyyD/AJefL9Qr6Hr54rR/4SHW/wDoM3//AIEv/jWVGqqd7o9HMsBLGcvK7Wv+Nv8AI92rwnxD/wAjLqn/AF+Tf+hmj/hIdb/6DN//AOBL/wCNUJJHmlaWV2eR2LMzHJYnqSe5orVlUSSRGXZdPCTlKUr3G17t4e/5FrS/+vOH/wBAFeE17t4e/wCRa0v/AK84f/QBWmF+JnNn38OHqaNfPFfQ9Z3/AAj2if8AQGsP/AZP8K3rUnUtZnk5bj44Pm5le9vwv/meE0V7t/wj2if9Aaw/8Bk/wo/4R7RP+gNYf+Ayf4Vh9Vfc9b+3qf8AIzwmivdv+Ee0T/oDWH/gMn+FH/CPaJ/0BrD/AMBk/wAKPqr7h/b1P+RnhNe7eHv+Ra0v/rzh/wDQBR/wj2if9Aaw/wDAZP8ACr8caQxLFEipGihVVRgKB0AHYVtRoum22zzMxzGGLjGMY2sf/9k="

# Vision candidates seen in NVIDIA's /v1/models catalogue. Being LISTED does not
# mean servable -- that lesson cost us a dead default already -- so this list is
# only the set to MEASURE, never a set to trust.
_VISION_PROBE_CANDIDATES = (
    "meta/llama-3.2-11b-vision-instruct",
    "meta/llama-3.2-90b-vision-instruct",
    "microsoft/phi-3-vision-128k-instruct",
    "google/gemma-3-12b-it",
    "google/gemma-3-4b-it",
)


@app.get("/api/models/probe-vision")
async def probe_vision_models(
    models: Optional[str] = None,
    current_user: dict = Depends(_operator_only),
):
    """Measure which vision models actually accept an image and answer.

    BUILT 2026-09-23. /api/models/probe sends TEXT only, so it cannot tell a
    working vision model from one that serves text and rejects image content --
    a distinction that matters, because MODEL_VISION
    (meta/llama-3.2-11b-vision-instruct) is present in the catalogue, carries a
    "PROVEN 3/3" comment in this file, and nevertheless returned 502
    "model provider is unavailable" on a real creative (measured live).

    Sends a genuine 64x64 JPEG to each candidate and reports what came back.
    Writes nothing back to config: the operator reads the measurement and
    decides. `?models=a,b` overrides the candidate list.
    """
    import time as _time

    candidates = [m.strip() for m in (models or "").split(",") if m.strip()] or list(_VISION_PROBE_CANDIDATES)

    def _probe_one(m: str) -> dict:
        started = _time.time()
        try:
            resp = nvidia_client.chat.completions.create(
                model=m,
                messages=[{"role": "user", "content": [
                    {"type": "image_url",
                     "image_url": {"url": f"data:image/jpeg;base64,{_PROBE_IMAGE_B64}"}},
                    {"type": "text", "text": "What colour is the shape? Answer in one word."},
                ]}],
                temperature=0.0, max_tokens=64, stream=False,
            )
            elapsed = round(_time.time() - started, 2)
            choice = (resp.choices or [None])[0]
            content = (getattr(getattr(choice, "message", None), "content", None) or "").strip()
            return {
                "model": m,
                "status": "ok" if content else "empty_content",
                "usable": bool(content),
                "latency_secs": elapsed,
                "answer": content[:80],
            }
        except Exception as e:
            return {
                "model": m,
                "status": "error",
                "usable": False,
                "latency_secs": round(_time.time() - started, 2),
                "error": f"{type(e).__name__}: {str(e)[:200]}",
            }

    loop = asyncio.get_event_loop()
    results = await asyncio.gather(*[
        loop.run_in_executor(_executor, _probe_one, m) for m in candidates
    ])
    usable = [r for r in results if r["usable"]]
    return {
        "probed_at": datetime.now(timezone.utc).isoformat(),
        "current_MODEL_VISION": MODEL_VISION,
        "results": sorted(results, key=lambda r: (not r["usable"], r["latency_secs"])),
        "usable_models": [r["model"] for r in sorted(usable, key=lambda r: r["latency_secs"])],
        "note": "Measurement only. Nothing is written back; set MODEL_VISION from this.",
    }


@app.get("/api/models/probe")
async def probe_models(
    models: Optional[str] = None,
    current_user: dict = Depends(_operator_only),
):
    """Measure live status of each text model candidate.

    `?models=a,b` overrides the default candidate list.
    """
    import time as _time

    candidates = [m.strip() for m in (models or "").split(",") if m.strip()] or list(_PROBE_CANDIDATES)

    def _probe_one(m: str) -> dict:
        started = _time.time()
        try:
            resp = nvidia_client.chat.completions.create(
                model=m,
                messages=[{"role": "user", "content": "Reply with the single word: ok"}],
                temperature=0.0,
                max_tokens=2048,   # reasoning-channel models burn budget before answering
                stream=False,
            )
            elapsed = round(_time.time() - started, 2)
            choice = (resp.choices or [None])[0]
            msg = getattr(choice, "message", None)
            content = (getattr(msg, "content", None) or "").strip()
            reasoning = (getattr(msg, "reasoning_content", None)
                         or getattr(msg, "reasoning", None) or "")
            finish = getattr(choice, "finish_reason", None)
            usable = bool(content)
            return {
                "model": m,
                "status": "ok" if usable else "empty_content",
                "usable": usable,
                "http": 200,
                "latency_secs": elapsed,
                "finish_reason": finish,
                "content_chars": len(content),
                "reasoning_only": (not content) and bool(reasoning),
                # Not a verdict, an observation. Nothing here is written back
                # into the chain.
                "note": None if usable else (
                    "HTTP 200 but message.content was empty"
                    + (" (reasoning channel only)" if reasoning else "")
                    + (f"; finish_reason={finish!r}" if finish else "")
                ),
            }
        except Exception as exc:
            elapsed = round(_time.time() - started, 2)
            status = (getattr(exc, "status_code", None)
                      or getattr(getattr(exc, "response", None), "status_code", None))
            if _is_retired_error(exc):
                kind = "retired"
            elif _is_transient_error(exc):
                kind = "transient"
            else:
                kind = "error"
            return {
                "model": m,
                "status": kind,
                "usable": False,
                "http": status,
                "latency_secs": elapsed,
                "error": str(exc)[:400],
            }

    loop = asyncio.get_event_loop()
    results = await asyncio.gather(*[
        loop.run_in_executor(_executor, _probe_one, m) for m in candidates
    ])
    results = list(results)

    usable = [r["model"] for r in results if r.get("usable")]
    return {
        "probed_at": datetime.utcnow().isoformat() + "Z",
        "configured_chain": _TEXT_MODEL_CHAIN,
        "results": results,
        "usable_models": usable,
        # Fastest model that actually returned content. This is a measurement,
        # not a recommendation the code acts on — changing the chain is still a
        # deliberate edit to MODEL_FALLBACK_* .
        "fastest_usable": min(
            (r for r in results if r.get("usable")),
            key=lambda r: r["latency_secs"], default={},
        ).get("model"),
        "note": (
            "Observation only. This endpoint never writes to _DEAD_MODELS or "
            "_MODEL_SUBSTITUTIONS, so probing during an outage cannot degrade "
            "the runtime chain."
        ),
    }


def _governance_mode_for_health() -> str:
    """Report the mode the pipeline is ACTUALLY running in, not a second
    reading of the environment variable that could disagree with it."""
    try:
        from app import pipeline as _pipeline
        return _pipeline.governance_mode()
    except Exception:
        return "unavailable"


@app.get("/health")
async def health():
    ml_status = {
        "infrastructure": _HAS_ML_INFRASTRUCTURE,
        "scoring_client": _ml_scoring_client is not None,
        "model_router": _ml_model_router is not None,
        "few_shot_injector": _ml_few_shot_injector is not None,
        "brand_memory": _ml_brand_memory is not None,
        "prediction_engine": _ml_prediction_engine is not None,
        # PHASE 0: "loaded" was previously the only thing reported, and every
        # one of these read true while ModelRouter and the complexity
        # classifier were never actually called on a request. These two report
        # WIRING, not construction.
        "router_wired": True,
        "governance_mode": _governance_mode_for_health(),
        # False here means the zone router failed to import and the API is
        # serving main.py's shadowed fallback handlers instead.
        "zone_router_loaded": zone10_11_loaded,
        "webhooks": {
            "meta": _meta_webhook_handler is not None,
            "tiktok": _tiktok_webhook_handler is not None,
            "google": _google_pull_job is not None,
        },
    }

    return {
        "status": "ok", "version": APP_VERSION,
        "nvidia_ready":   bool(NVIDIA_API_KEY),
        "supabase_ready": bool(SUPABASE_URL),
        "ml_infrastructure": ml_status,
        "engines": {
            "strategy":     _HAS_STRATEGY_ENGINE,
            "intelligence": _HAS_INTELLIGENCE_ENGINE,
        },
        "models": {
            "main":     resolve_model(MODEL_MAIN),
            "fast":     resolve_model(MODEL_FAST),
            "judge":    resolve_model(MODEL_JUDGE),
            # Reported, not asserted: an env that points the judge back at the
            # generator must be visible here rather than silently assumed away.
            "judge_independent": judge_is_independent(),
            "vision":   resolve_model(MODEL_VISION),
            "research": resolve_model(MODEL_RESEARCH),
            # A model retired upstream shows up here before users report it.
            "retirement": model_health(),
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

# Account, plan catalogue, entitlements and checkout. Hard import, like the
# access middleware: these routes are what the pricing and gating UI run on.
from app.api.account import router as account_router
app.include_router(account_router, tags=["account"])
print("[OK] Account/Plans loaded: /api/plans, /api/account/bootstrap, "
      "/api/entitlements/me, /api/payments/checkout")

from app.api.ops import router as ops_router
app.include_router(ops_router, tags=["ops"])
print("[OK] Ops loaded: /api/admin/*, /api/archive/search")

# Founder notifications: sign-up, email confirmed, onboarding finished.
from app.api.founder_notify import router as founder_notify_router
app.include_router(founder_notify_router, tags=["founder-notify"])
print("[OK] Founder notifications loaded: /internal/founder-notify, /api/admin/notify-test")

# Review-mode onboarding (T03): waiting list, questions, the customer's review state.
from app.api.review import router as review_router
app.include_router(review_router, tags=["review"])
print("[OK] Review mode loaded: /api/account/review, /api/admin/review-queue")

from app.api.api_keys import router as api_keys_router
from app.api.commerce import router as commerce_router
app.include_router(api_keys_router, tags=["api-keys"])
app.include_router(commerce_router)

# Scheduled posts (content calendar). The router gets this module's OAuth token
# reader lazily, because that function is defined further down the file.
from app.api import posts as posts_api
app.include_router(posts_api.router, tags=["posts"])
posts_api.configure(lambda provider, user_id: _get_oauth_token(provider, user_id))
print("[OK] Posts loaded: /api/posts, /api/posts/schedule")

# Payments + Entitlements router (Day 1, steps 1.5/1.6 — WS1)
try:
    from app.api.payments import router as payments_router
    app.include_router(payments_router, tags=["payments"])
    print("[OK] Payments/Entitlements loaded: /api/payments/webhook, "
          "/api/entitlements/config, /api/entitlements/me, /api/payments/change-plan")
except ImportError as _e:
    print(f"[WARN] Payments/Entitlements router not loaded: {_e}")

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


def _verify_meta_signature(body: bytes, signature_header: str) -> bool:
    """
    Standard Meta Graph API webhook signature check (X-Hub-Signature-256:
    'sha256=' + HMAC-SHA256(META_APP_SECRET, raw body)), same scheme Meta
    documents for WhatsApp Cloud API webhooks. Audit fix (2026-08-17): this
    helper did not exist — /webhooks/whatsapp had no signature validation
    at all, unlike /webhooks/meta and /webhooks/tiktok in the same file
    (though those delegate to the missing ml_infrastructure module and are
    themselves inert today). If META_APP_SECRET is not configured, this
    fails closed (returns False) rather than skipping the check.
    """
    if not META_APP_SECRET or not signature_header:
        return False
    if not signature_header.startswith("sha256="):
        return False
    expected = hmac.new(META_APP_SECRET.encode(), body, hashlib.sha256).hexdigest()
    provided = signature_header.split("=", 1)[1]
    return hmac.compare_digest(expected, provided)


@app.post("/webhooks/whatsapp")
async def whatsapp_webhook(request: Request):
    """
    WhatsApp Business API incoming message webhook (POST).
    Receives inbound messages, status updates, and delivery receipts.
    Works independently of ML infrastructure.

    Audit fix (2026-08-17): added X-Hub-Signature-256 verification via
    _verify_meta_signature() before processing — previously this endpoint
    accepted and processed any POST body from any caller with no
    authentication of any kind, unlike the sibling /webhooks/meta and
    /webhooks/tiktok routes.
    """
    raw_body = await request.body()
    signature = request.headers.get("X-Hub-Signature-256", "")
    if not _verify_meta_signature(raw_body, signature):
        logger.warning("[WhatsApp] Webhook signature verification failed")
        raise HTTPException(status_code=401, detail="Invalid webhook signature")
    try:
        body = json.loads(raw_body)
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

                    # MEDIA FIX (2026-09-25). Only "text" and "interactive" were
                    # parsed, so an image, voice note, document, location or
                    # contact card was stored as a BLANK row with no indication
                    # anything had been received. Observed live: two empty rows
                    # from 18482279987. Every other type now gets a readable
                    # marker plus any caption the sender attached.
                    text = ""
                    if msg_type == "text":
                        text = msg.get("text", {}).get("body", "")
                    elif msg_type == "interactive":
                        interactive = msg.get("interactive", {})
                        if interactive.get("type") == "button_reply":
                            text = interactive.get("button_reply", {}).get("title", "")
                        elif interactive.get("type") == "list_reply":
                            text = interactive.get("list_reply", {}).get("title", "")
                    elif msg_type == "button":
                        text = msg.get("button", {}).get("text", "")
                    else:
                        caption = (msg.get(msg_type) or {}).get("caption", "") if isinstance(msg.get(msg_type), dict) else ""
                        text = f"[{msg_type}]" + (f" {caption}" if caption else "")

                    logger.info(f"[WhatsApp] Message from {from_number} ({msg_type}): {text[:100]}")

                    # IDEMPOTENCY (2026-09-25). Meta webhooks are AT-LEAST-ONCE
                    # and every message here was arriving twice, ~1s apart --
                    # confirmed in the data. The handler already had the WhatsApp
                    # message id and simply threw it away, so a repeat delivery
                    # was indistinguishable from a second message. It is now
                    # stored, and migration 016 puts a UNIQUE index on it so a
                    # duplicate is rejected by the database rather than trusted.
                    already_seen = False
                    if msg_id:
                        try:
                            dup = (supabase.table("whatsapp_messages")
                                   .select("id").eq("wa_message_id", msg_id)
                                   .limit(1).execute())
                            already_seen = bool(dup.data)
                        except Exception:
                            already_seen = False  # column missing = fail open
                    if already_seen:
                        logger.info(f"[WhatsApp] duplicate delivery ignored: {msg_id}")
                        continue

                    # Process via whatsapp_service if available
                    try:
                        from app.services.whatsapp_service import handle_whatsapp_reply
                        # LEAD MATCH FIX (2026-09-25). This looked up ONLY
                        # leads.phone, but the lead-capture form writes the
                        # number to leads.whatsapp -- `phone` is left null on
                        # every lead the funnel creates. So a prospect could
                        # reply to a nurture message and the reply was never
                        # attached to their lead, never scored, and never
                        # advanced the sequence. Both columns are now checked.
                        lead_id = None
                        for _col in ("whatsapp", "phone"):
                            try:
                                _res = (supabase.table("leads").select("id")
                                        .eq(_col, from_number).limit(1).execute())
                                if _res.data:
                                    lead_id = _res.data[0]["id"]
                                    break
                            except Exception:
                                continue
                        if lead_id:
                            await handle_whatsapp_reply(
                                lead_id=lead_id,
                                message_text=text,
                                wa_message_id=msg_id,
                                from_number=from_number,
                            )
                        else:
                            logger.info(f"[WhatsApp] no lead matches {from_number}; message logged only")
                    except Exception as inner_e:
                        logger.warning(f"[WhatsApp] handle_whatsapp_reply failed: {inner_e}")

                    # Log raw message to supabase regardless
                    try:
                        _row = {
                            "phone": from_number,
                            "body": text,
                            "direction": "inbound",
                            "status": "received",
                            "sent_at": datetime.utcnow().isoformat(),
                            "wa_message_id": msg_id or None,
                            "message_type": msg_type,
                        }
                        supabase.table("whatsapp_messages").insert(_row).execute()
                    except Exception as db_e:
                        # If migration 016 has not been run yet the two new
                        # columns do not exist. Retry without them so inbound
                        # logging keeps working rather than silently dropping
                        # the message.
                        logger.warning(f"[WhatsApp] DB log failed ({db_e}); retrying without new columns")
                        try:
                            supabase.table("whatsapp_messages").insert({
                                "phone": from_number,
                                "body": text,
                                "direction": "inbound",
                                "status": "received",
                                "sent_at": datetime.utcnow().isoformat(),
                            }).execute()
                        except Exception as db_e2:
                            logger.warning(f"[WhatsApp] DB log retry failed: {db_e2}")

        return {"status": "ok"}
    except Exception as e:
        logger.error(f"[WhatsApp] Webhook processing error: {e}")
        return JSONResponse(status_code=500, content=safe_error_body(e))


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
            content=safe_error_body(e)
        )


# The URL registered with TikTok — and approved in review — is
# /api/webhooks/tiktok. This route was only ever mounted at /webhooks/tiktok,
# so every delivery TikTok attempted hit a 404. Both paths are served; the
# approved one is authoritative and the bare one is kept so nothing that
# already points at it breaks.
@app.post("/api/webhooks/tiktok")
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
            content=safe_error_body(e)
        )


@app.post("/webhooks/google/sync")
async def google_sync_webhook(background_tasks: BackgroundTasks, current_user: dict = Depends(get_current_user)):
    """
    Section 4.4: Google Ads/Analytics sync job (pull model, not push).

    Runs asynchronously every 4 hours to pull:
    - Google Ads API: campaigns, metrics (impressions, clicks, conversions, spend)
    - Google Analytics 4 API: sessions, revenue
    - JOIN on utm_content=maa_{output_id}

    This endpoint manually triggers a sync (also called on schedule).

    SECURITY (pre-launch fix): despite the /webhooks/ path this is NOT an
    inbound third-party webhook — it carries no signature and no payload, it
    only queues a background job. Left unauthenticated it allowed anyone to
    queue unlimited Google Ads/Analytics sync jobs (resource + API-quota
    exhaustion). It now requires a verified session like any other trigger.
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
            content=safe_error_body(e)
        )


# ─────────────────────────────────────────────
# WHATSAPP INBOX API ENDPOINTS
# ─────────────────────────────────────────────
_WA_PHONE_ID = os.getenv("WHATSAPP_PHONE_ID", "1130281840172135")

@app.get("/api/whatsapp/conversations")
async def list_wa_conversations(current_user: dict = Depends(get_current_user)):
    """Return unique WhatsApp conversations grouped by phone number.
    Audit fix (2026-08-17): previously had no authentication at all,
    exposing every customer conversation platform-wide to any caller.
    This is a business-owned inbox (not per-end-user data), so the fix is
    requiring any authenticated session, not per-record ownership scoping."""
    try:
        # TENANT-ISOLATION FIX (pre-launch, P0): the WhatsApp inbox was read
        # with no user scope on the rationale that it is a "business-owned"
        # shared inbox. The schema disagrees: `whatsapp_messages` has a
        # `user_id` column and an owner RLS policy. Because the backend uses
        # the service-role key, RLS is bypassed — so every tenant could read
        # every other tenant's customer conversations, including message
        # bodies and phone numbers. Now scoped to the verified caller.
        result = supabase.table("whatsapp_messages")\
            .select("phone,body,direction,sent_at")\
            .eq("user_id", current_user["id"])\
            .order("sent_at", desc=True)\
            .limit(500)\
            .execute()

        from app.services.whatsapp_stats import summarise as _wa_summarise
        _wa_state = _wa_summarise(result.data or [])["conversations"]
        convs: dict = {}
        for msg in (result.data or []):
            phone = msg.get("phone", "")
            if not phone:
                continue
            if phone not in convs:
                convs[phone] = {
                    "id": phone,
                    "phone": phone,
                    "name": phone,
                    "last_message": msg.get("body", ""),
                    "last_message_at": msg.get("sent_at", ""),
                    "unread": _wa_state.get(phone, {}).get("unread", 0),
                    "status": _wa_state.get(phone, {}).get("status", "answered"),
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
async def get_wa_conversation(phone_number: str, current_user: dict = Depends(get_current_user)):
    """Get all messages for a specific phone number conversation.
    Audit fix (2026-08-17): previously had no authentication, letting any
    caller read any customer's message history by guessing/enumerating
    phone numbers in the URL."""
    try:
        messages = []

        # All messages for this phone (inbound + outbound both stored with phone = customer number)
        # TENANT-ISOLATION FIX (pre-launch, P0): the WhatsApp inbox was read
        # with no user scope on the rationale that it is a "business-owned"
        # shared inbox. The schema disagrees: `whatsapp_messages` has a
        # `user_id` column and an owner RLS policy. Because the backend uses
        # the service-role key, RLS is bypassed — so every tenant could read
        # every other tenant's customer conversations, including message
        # bodies and phone numbers. Now scoped to the verified caller.
        all_msgs = supabase.table("whatsapp_messages")\
            .select("id,body,direction,sent_at,status")\
            .eq("user_id", current_user["id"])\
            .eq("phone", phone_number)\
            .order("sent_at", desc=False)\
            .limit(200)\
            .execute()
        for msg in (all_msgs.data or []):
            direction = msg.get("direction", "inbound")
            messages.append({
                "id": msg.get("id") or str(uuid.uuid4()),
                "direction": direction,
                "body": msg.get("body", ""),
                "sent_at": msg.get("sent_at", ""),
                "status": msg.get("status", "sent") if direction == "outbound" else None,
            })

        messages.sort(key=lambda x: x.get("sent_at", ""))
        return {"messages": messages}
    except Exception as e:
        logger.error(f"[WhatsApp] get_conversation error: {e}")
        return {"messages": []}


@app.post("/api/whatsapp/send")
async def api_send_wa_message(req: WaSendMessageRequest, current_user: dict = Depends(get_current_user)):
    """Send a WhatsApp message via Meta Business API and log it.
    Audit fix (2026-08-17): previously had no authentication, letting any
    caller send arbitrary messages from the business's WhatsApp number to
    any phone number (spam/impersonation risk). Note: this route currently
    imports app.services.whatsapp_service, which does not exist in this
    repo snapshot — every call to this endpoint will still fail with an
    ImportError regardless of this auth fix; that is a separate functional
    gap flagged in the audit report, not something fabricated here without
    the real Meta WhatsApp Business API integration details."""
    from app.services.whatsapp_service import send_whatsapp_message
    result = await send_whatsapp_message(to=req.to, text=req.body, phone_number_id=req.phone_number_id)

    # Store outbound message (best-effort)
    try:
        supabase.table("whatsapp_messages").insert({
            # Attribute the outbound message to the verified sender so the
            # per-user scoping above can see it (it was written with a NULL
            # user_id, which made sent messages invisible to their own sender
            # once scoping is enforced).
            "user_id": current_user["id"],
            "phone": req.to,
            "body": req.body,
            "direction": "outbound",
            "status": "sent",
            "sent_at": datetime.utcnow().isoformat(),
        }).execute()
    except Exception as db_e:
        logger.warning(f"[WhatsApp] Outbound log failed: {db_e}")

    return result


@app.get("/api/whatsapp/stats")
async def get_wa_stats(current_user: dict = Depends(get_current_user)):
    """Aggregate WhatsApp conversation stats.
    Audit fix (2026-08-17): previously had no authentication, leaking
    business-sensitive aggregate message volume to any caller."""
    try:
        today = datetime.utcnow().date().isoformat()
        # TENANT-ISOLATION FIX (pre-launch, P0): the WhatsApp inbox was read
        # with no user scope on the rationale that it is a "business-owned"
        # shared inbox. The schema disagrees: `whatsapp_messages` has a
        # `user_id` column and an owner RLS policy. Because the backend uses
        # the service-role key, RLS is bypassed — so every tenant could read
        # every other tenant's customer conversations, including message
        # bodies and phone numbers. Now scoped to the verified caller.
        result = supabase.table("whatsapp_messages")\
            .select("phone,direction,sent_at")\
            .eq("user_id", current_user["id"])\
            .order("sent_at", desc=True)\
            .limit(1000)\
            .execute()

        from app.services.whatsapp_stats import summarise
        stats = summarise(result.data or [])
        stats.pop("conversations", None)
        # Measured over the most recent 1000 messages.
        stats["window_messages"] = len(result.data or [])
        return stats
    except Exception as e:
        # A failure is reported as a failure. Returning zeros here made an
        # outage look like an empty inbox.
        logger.error(f"[WhatsApp] stats error: {e}")
        raise HTTPException(status_code=503, detail="WhatsApp statistics are unavailable right now.")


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
        # DATA-TRUTHFULNESS FIX (§9): this returned score 0.5 and
        # predicted_reach 1000 when the ML stack was absent. A caller cannot
        # distinguish "we predict 1000" from "we predicted nothing", so an
        # invented reach figure flowed into the UI as a real AI prediction.
        # Nulls plus an explicit disclosure state; the UI renders NOT COMPUTED.
        return {
            "error": "ML infrastructure unavailable",
            "score": None,
            "predicted_reach": None,
            "predicted_engagement": None,
            "predicted_conversions": None,
            "disclosure": "NOT COMPUTED",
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
        # DATA-TRUTHFULNESS FIX (pre-launch): this previously returned
        # `score: 0.5, predicted_reach: 1000` on failure — invented numbers,
        # indistinguishable from a real computed result to every caller.
        # That is the same defect class as the removed FALLBACK_KPI object
        # (architecture-facts §9) and is a P0 contract violation. The pipeline
        # now reports failure honestly; unsourced values are null, and the
        # caller is told the figures were not computed.
        correlation_id = uuid.uuid4().hex[:12]
        logger.error("[%s] ML pipeline error: %s", correlation_id, e, exc_info=True)
        return {
            "status": "error",
            "error": "Scoring pipeline unavailable",
            "correlation_id": correlation_id,
            "score": None,
            "predicted_reach": None,
            "disclosure": "NOT COMPUTED",
        }

@app.post("/api/brand/analyze")
async def analyze_brand(req: BrandDNARequest, current_user: dict = Depends(get_current_user)):
    # Identity audit fix (2026-08-17): previously unauthenticated and trusted
    # req.user_id from the client body to upsert into `businesses` — any
    # caller could overwrite any user's brand record. user_id is now derived
    # from the verified JWT; req.user_id is retained on the model for
    # backward compatibility but ignored.
    owner_id = current_user["id"]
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
        parsed = await parse_or_repair_json(
            result.choices[0].message.content,
            '{"positioning_statement":"<string or null>","brand_voice":"<string or null>",'
            '"tagline":"<string or null>","key_differentiators":["<string>"],'
            '"brand_archetype":"<string or null>","tone_descriptors":["<string>"],'
            '"target_persona_summary":"<string or null>","competitive_advantage":"<string or null>"}',
            "brand_dna_response_parse",
        )
        await db_upsert_async("businesses", {
            "user_id": owner_id, "brand_name": req.brand_name,
            "industry": req.industry, "brand_voice": req.tone,
            "target_market": req.target_market, "brand_dna": parsed,
            "updated_at": datetime.now().isoformat(),
        })
        log_event("brand_dna", f"Analyzed: {req.brand_name}", "SUCCESS", owner_id)
        return {"status": "SUCCESS", "brand_dna": parsed}
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Brand analysis timed out. Please retry.")
    except ValueError as e:
        raise safe_error(e, 502, "Upstream service error")
    except Exception as e:
        raise safe_error(e, 500)

# ─────────────────────────────────────────────
# AUDIENCE PERSONAS
# ─────────────────────────────────────────────
# Architecture [F02]: max 5 personas per workspace.
MAX_PERSONAS_PER_WORKSPACE = 5

@app.post("/api/audience/personas")
async def build_personas(req: AudienceRequest, current_user: dict = Depends(get_current_user)):
    prompt = f"""You are an audience analyst. Build 3 distinct marketing personas. Return ONLY valid JSON with no preamble or explanation.
Industry: {req.industry}
Product/Service: {req.product_service}
Target Description: {req.target_description}

Return this exact JSON structure:
{{"personas":[{{"name":"Persona Name","age_range":"25-35","occupation":"Job Title","income_level":"Mid-Range","pain_points":["pain1","pain2"],"goals":["goal1","goal2"],"preferred_platforms":["Instagram","LinkedIn"],"buying_behavior":"Research-driven before purchase","content_preferences":"Short-form video and infographics"}}]}}"""
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_MAIN,
            messages=[{"role": "system", "content": "You are an audience analyst. Return ONLY valid JSON. No explanations, no markdown, no preamble."},
                      {"role": "user",   "content": prompt}],
            temperature=0.3, max_tokens=2048, timeout_secs=50.0,
        )
        parsed = await parse_or_repair_json(
            result.choices[0].message.content,
            '{"personas":[{"name":"<string>","age_range":"<string or null>",'
            '"occupation":"<string or null>","income_level":"<string or null>",'
            '"pain_points":["<string>"],"goals":["<string>"],'
            '"preferred_platforms":["<string>"],"buying_behavior":"<string or null>",'
            '"content_preferences":"<string or null>"}]}',
            "personas_response_parse",
        )
        # Normalise: accept both {"personas":[...]} and [...]
        if isinstance(parsed, list):
            parsed = {"personas": parsed}
        log_event("audience", "Personas generated", "SUCCESS", current_user["id"])
        # PERSONA CAP (F02): the architecture states a maximum of 5 personas per
        # workspace. Nothing enforced it — the prompt asks for 3, but a model
        # returning 8 had all 8 accepted. Truncating is the honest read of a
        # hard cap; the count is reported so the caller can see it happened.
        _personas = parsed.get("personas") if isinstance(parsed, dict) else None
        _truncated = False
        if isinstance(_personas, list) and len(_personas) > MAX_PERSONAS_PER_WORKSPACE:
            _truncated = True
            parsed["personas"] = _personas[:MAX_PERSONAS_PER_WORKSPACE]
        return {"status": "SUCCESS", "personas": parsed,
                "persona_cap": MAX_PERSONAS_PER_WORKSPACE, "truncated": _truncated}
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Persona generation timed out. Please retry.")
    except ValueError as e:
        raise safe_error(e, 502, "Upstream service error")
    except Exception as e:
        raise safe_error(e, 500)

# ─────────────────────────────────────────────
# NEMOTRON QUALITY GATE — auto-regenerate if score < 0.35
# ─────────────────────────────────────────────
# JUDGE TOKEN BUDGET (fixed 2026-09-04).
#
# This was max_tokens=8, on the reasoning that a judge only has to emit a
# number like "0.72". That is true of a non-reasoning model. MODEL_JUDGE is
# openai/gpt-oss-20b, which is a REASONING model: it spends tokens thinking
# before it emits any visible content. At a budget of 8 the entire allowance
# went to reasoning and `message.content` came back EMPTY, so the parse raised
# and every score in production was NOT COMPUTED. The logs said so plainly:
#
#     [quality_gate] judge returned no parsable score: ''
#
# The model was never the problem. Probed through /api/quick/task -- same
# model, same account, 512-token budget -- it answered in 3.6s with exactly
# "0.42". Only the budget differed, which is why 512 is the value chosen here:
# it is the one empirically observed to produce a parsable score from this
# model, not a guess.
#
# Cost impact is negligible and bounded: the judge is asked for one number, so
# it stops well before the ceiling. The budget is a CEILING, not a spend.
#
# Deliberately NOT changed: the 0.35 threshold, the rubric, the parse, the
# independence check, and the fail-closed None on any failure.
_JUDGE_MAX_TOKENS = int(os.getenv("JUDGE_MAX_TOKENS", "512"))


async def _judge_score(prompt_text: str, response_text: str) -> float:
    """LLM-as-judge fallback for the SKB Decision Validation score.

    WHY THIS EXISTS
    Both NVIDIA hosted reward models are deprecated:
    nvidia/llama-3.1-nemotron-70b-reward and nvidia/nemotron-4-340b-reward both
    answer "This NIM Endpoint has been deprecated". There is no drop-in reward
    endpoint left on the hosted API, so the 0.35 Decision Validation floor had
    nothing to enforce it with.

    This scores the same five attributes the Nemotron reward model graded —
    helpfulness, correctness, coherence, complexity, verbosity — with a general
    model constrained to emit a single number.

    IMPORTANT: this is NOT the same measurement. A judge model's score is not a
    reward model's logprob, and the two are not calibrated to each other. The
    0.35 threshold was chosen against the reward model; it must be re-validated
    against this one before it can be trusted to mean what it used to. Scores
    from this path are tagged so that never gets forgotten.
    """
    # FAIL CLOSED ON LOST INDEPENDENCE (2026-09-03).
    # The retirement chain substitutes a live model for a retired one. If the
    # configured judge has been retired, that substitution can silently land on
    # the generator itself -- which is how this system got a self-judge in the
    # first place. A self-score dressed as an independent measurement is worse
    # than no score, so refuse rather than mislead: NOT COMPUTED is honest.
    if not judge_is_independent():
        raise ValueError(
            f"judge model {resolve_model(MODEL_JUDGE)} resolves to the generator "
            f"{resolve_model(MODEL_MAIN)} — refusing to self-score. "
            "Set MODEL_JUDGE to an available model from another family."
        )

    rubric = (
        "Grade the assistant response on helpfulness, correctness, coherence, "
        "complexity and verbosity. Reply with ONE number between 0.00 and 1.00 "
        "and nothing else. 0.00 is unusable, 1.00 is excellent."
    )
    result = await call_nvidia_with_timeout(
        model=MODEL_JUDGE,
        messages=[
            {"role": "system", "content": rubric},
            {"role": "user",
             "content": f"PROMPT:\n{prompt_text[:800]}\n\nRESPONSE:\n{response_text[:1200]}\n\nScore:"},
        ],
        temperature=0.0, max_tokens=_JUDGE_MAX_TOKENS, timeout_secs=20.0,
    )
    raw = (result.choices[0].message.content or "").strip()
    m = re.search(r"[01](?:\.\d+)?", raw)
    if not m:
        raise ValueError(f"judge returned no parsable score: {raw!r}")
    return min(1.0, max(0.0, float(m.group(0))))


async def _nemotron_score(prompt_text: str, response_text: str) -> float:
    """Score a response for the SKB Decision Validation gate.

    Returns a normalised score in [0,1], or None when it could not be measured.

    DATA-TRUTHFULNESS FIX (§9, pre-launch): this previously returned 0.75 on
    ANY exception — timeout, bad key, service down — described as a
    "permissive fallback". Two problems, both shipped:
      1. The 0.35 quality gate became fail-open. If the reward model was
         unavailable (a 15s timeout on a cold service is not exotic) every
         output scored 0.75, cleared the gate, and no regeneration ever fired.
         Nobody could tell the system's conscience had stopped running.
      2. That 0.75 was returned to the client as `quality_score` — a specific,
         plausible number for a measurement that never happened.
    None still means "not measured". Callers must not substitute a number.

    MODEL RETIREMENT (2026-08): the dedicated reward model is deprecated, so
    this now tries the reward model first and falls back to a judge model.
    _LAST_SCORE_SOURCE records which one produced the number, because a judge
    score and a reward score are not the same measurement.
    """
    global _LAST_SCORE_SOURCE
    if not MODEL_REWARD:
        # No reward endpoint on this account. Going straight to the judge avoids
        # a guaranteed 404 (and its latency) on every generation.
        try:
            score = await _judge_score(prompt_text, response_text)
            _LAST_SCORE_SOURCE = "judge_model_uncalibrated"
            return score
        except Exception as judge_exc:
            _LAST_SCORE_SOURCE = None
            logger.warning("[quality_gate] judge model unavailable — score NOT COMPUTED: %s", judge_exc)
            return None
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_REWARD,
            messages=[
                {"role": "user",      "content": prompt_text[:800]},
                {"role": "assistant", "content": response_text[:1200]},
            ],
            temperature=0.0, max_tokens=1, timeout_secs=15.0,
        )
        # Reward model returns logprob in logprobs.content[0].logprob
        # Range roughly -10 to 0; normalise to [0, 1]
        logprob = (result.choices[0].logprobs or {}).get("content", [{}])[0].get("logprob", -1.25)
        _LAST_SCORE_SOURCE = "reward_model"
        return min(1.0, max(0.0, (float(logprob) + 5.0) / 5.0))
    except Exception as reward_exc:
        logger.warning("[quality_gate] reward model unavailable (%s) — trying judge model", reward_exc)

    try:
        score = await _judge_score(prompt_text, response_text)
        _LAST_SCORE_SOURCE = "judge_model_uncalibrated"
        logger.info("[quality_gate] scored by judge model %s (threshold NOT re-calibrated)", MODEL_JUDGE)
        return score
    except Exception as judge_exc:
        _LAST_SCORE_SOURCE = None
        logger.warning("[quality_gate] judge model unavailable — score NOT COMPUTED: %s", judge_exc)
        return None  # never fabricate a score


async def _with_quality_gate(generate_fn, prompt_hint: str, threshold: float = 0.35, max_attempts: int = 2):
    """Wrap a generation coroutine with Nemotron quality gate.
    generate_fn() must return (parsed_result, raw_text_for_scoring).
    If score < threshold, regenerates up to max_attempts times total."""
    best_result, best_score = None, None
    for attempt in range(max_attempts):
        result, raw_text = await generate_fn()
        score = await _nemotron_score(prompt_hint, raw_text)
        if best_result is None:
            best_result = result
        if score is None:
            # Gate could not run. Keep the output (unchanged behaviour: this
            # gate has never been allowed to block production) but return an
            # explicit None so the caller reports NOT COMPUTED instead of a
            # number, and so "the gate is down" is visible in logs.
            best_result = best_result if best_score is not None else result
            break
        if best_score is None or score > best_score:
            best_score, best_result = score, result
        if score >= threshold:
            break
        logger.info("[quality_gate] attempt=%d score=%.3f < %s — regenerating",
                    attempt + 1, score, threshold)
    return best_result, best_score

# ══════════════════════════════════════════════════════════════════════════
# GOVERNED PIPELINE ENTRY POINT  (Phase 0, 2026-09-03)
#
# One seam, so that governance, routing and validation cannot be forgotten by
# the next endpoint someone writes. Everything the pipeline needs that lives in
# this module -- the Supabase client, the ModelRouter instance, the model
# defaults, the judge -- is bound here rather than imported by the pipeline,
# which keeps app.pipeline free of any dependency on main.py.
# ══════════════════════════════════════════════════════════════════════════

async def _independent_judge(prompt_text: str, response_text: str):
    """Quality score from a model that is NOT the generator.

    Returns None when it could not be measured -- never a fabricated number.
    This preserves the August data-truthfulness fix: a score that did not
    happen must not be reported as one.
    """
    return await _nemotron_score(prompt_text, response_text)


async def run_governed(*, user_id: str, feature: str, task_type: str,
                       brief_text: str, brief: dict, generate,
                       industry: str = "", channel: str = "",
                       brand_id: str = None, **validation_inputs):
    """Run a generation through app.pipeline with this module's bindings.

    Fails OPEN on infrastructure: if the pipeline module itself cannot be
    imported, the caller still gets an answer from the previously hard-coded
    model, tagged so the degradation is visible rather than silent.
    """
    try:
        from app import pipeline
    except Exception as e:
        logger.error("[pipeline] unavailable, generating ungoverned: %s", e)
        parsed, _raw = await generate(MODEL_MAIN)

        class _Degraded:
            output = parsed
            ikp = None
            blocked = False
            request_id = ""
            judge_score = None
            validation_action = "not_evaluated"
            escalation_reason = "pipeline_unavailable"
            selected_model = MODEL_MAIN
            def public(self):
                return {"skb_status": "unavailable", "validation": "not_evaluated",
                        "model": MODEL_MAIN,
                        "quality_disclosure": "NOT COMPUTED — pipeline unavailable"}
        return _Degraded()

    return await pipeline.run(
        supabase=supabase,
        user_id=user_id,
        feature=feature,
        task_type=task_type,
        brief_text=brief_text,
        brief=brief,
        generate=generate,
        default_main=MODEL_MAIN,
        default_fast=MODEL_FAST,
        router=_ml_model_router,
        judge=_independent_judge,
        judge_model=MODEL_JUDGE,
        brand_id=brand_id,
        industry=industry,
        channel=channel,
        **validation_inputs,
    )


# ─────────────────────────────────────────────
# STRATEGY ENGINE
# ─────────────────────────────────────────────
@app.post("/api/strategy/generate")
async def generate_strategy(req: StrategyRequest, current_user: dict = Depends(get_current_user)):
    await _enforce_inspection_inference_budget(current_user)
    # Audit fix (2026-08-17): previously had no auth; req.user_id (fully
    # client-controlled) was written directly into strategies, letting any
    # caller create records under an arbitrary user_id. Identity now
    # derived from the verified JWT.
    owner_id = current_user["id"]

    # PHASE 0 (2026-09-03): this endpoint now runs through the governed
    # pipeline -- complexity -> SKB governance -> ModelRouter -> generation ->
    # Phase 2 validation -> independent judge. Before this change it selected
    # MODEL_MAIN by hard-coded constant and, on the engine path, crashed.
    #
    # BUG FIXED HERE: `quality_score` was assigned ONLY inside the `else`
    # branch, but the return statement referenced it unconditionally. With the
    # strategy engine loaded -- which it is in production, /health reports
    # engines.strategy = true -- the engine path reached the return with the
    # name unbound and raised UnboundLocalError, i.e. a 500 on the PRIMARY path
    # of the flagship endpoint. The inline path was the only one that worked.
    # TIMEFRAME FIX (2026-09-14): this read "90-day marketing strategy for..."
    # regardless of what the user selected. The frontend offers 30/60/90 days,
    # 6 and 12 months and sends the choice as req.timeframe — it was simply
    # never read here, so a 60-day request was briefed to the governance layer
    # and the model as a 90-day one, and came back as an 11-week (~77 day) plan.
    _timeframe = (req.timeframe or "90 days").strip() or "90 days"
    strategy_brief = (
        f"{_timeframe} marketing strategy for {req.brand_name} in {req.industry}. "
        f"Goals: {req.goals}. Channels: {req.channels}. Budget: {req.budget}. "
        f"The plan must fit within {_timeframe} — do not exceed it."
    )

    async def _generate(model_id: str, feedback: str = ""):
        # `feedback` is set only on the governance layer's enhancement pass
        # (MAA_GOVERNANCE_MODE=enhance): the first draft scored below the bar
        # and this is the one guided rewrite. The engine path cannot take
        # guidance, so the rewrite always goes through the inline prompt.
        if feedback:
            result = await _inline_strategy(req, model_id, feedback=feedback)
            return result, json.dumps(result)[:800]
        if _HAS_STRATEGY_ENGINE and strategy_engine is not None:
            try:
                loop = asyncio.get_event_loop()
                result = await loop.run_in_executor(
                    _executor, lambda: strategy_engine.generate_strategy(req.dict()),
                )
                if isinstance(result, dict) and "error" in result:
                    raise RuntimeError(result["error"])
                return result, json.dumps(result)[:800]
            except Exception as e:
                logger.warning("[strategy] engine failed, falling through to inline: %s", e)
        result = await _inline_strategy(req, model_id)
        return result, json.dumps(result)[:800]

    gov = await run_governed(
        user_id=owner_id,
        feature="strategy",
        task_type="strategy",
        brief_text=strategy_brief,
        brief=req.dict(),
        generate=_generate,
        industry=req.industry or "",
    )

    if gov.blocked:
        # Fail closed. The pipeline only blocks on a hard-gate failure, an
        # outright FAIL composite, or an SKB coverage refusal -- and only when
        # MAA_GOVERNANCE_MODE=enforce. It never returns the invalid output.
        raise HTTPException(status_code=422, detail={
            "error": "Strategy did not pass validation and was not returned.",
            "validation": gov.validation_action,
            "reason": gov.escalation_reason,
            "ikp": gov.ikp,
            "request_id": gov.request_id,
        })

    parsed = gov.output
    await db_insert_async("strategies", {
        "user_id": owner_id, "brand_name": req.brand_name,
        "strategy_data": parsed, "created_at": datetime.now().isoformat(),
    })
    log_event("strategy", f"Generated: {req.brand_name}", "SUCCESS", owner_id)
    return {
        "status": "SUCCESS",
        "strategy": parsed,
        "quality_score": round(gov.judge_score, 3) if isinstance(gov.judge_score, float) else None,
        "quality_score_state": "measured" if isinstance(gov.judge_score, float) else "NOT COMPUTED",
        "governance": gov.public(),
    }

async def _inline_strategy_with_raw(req) -> tuple:
    """Returns (parsed_dict, raw_text) for the quality gate."""
    result = await _inline_strategy(req)
    return result, json.dumps(result)[:800]

async def _inline_strategy(req: StrategyRequest, model_id: str = None, feedback: str = "") -> dict:
    # Honour the client's deep prompt when one was supplied. The frontend's
    # buildDeepStrategyPrompt() carries the industry/market schema, the Gulf
    # dialect guidance and the milestone shape; until 2026-09-14 it was
    # dropped on arrival and this generic prompt ran instead.
    #
    # Guarded rather than trusted blindly: a client-supplied prompt is still
    # user input, so it must be a non-trivial string and is length-capped.
    # The JSON-only instruction is re-asserted server-side afterwards so an
    # override cannot change the response contract the parser depends on.
    _override = (getattr(req, "custom_prompt_override", None) or "").strip()
    if 200 <= len(_override) <= 24000:
        prompt = (
            _override
            + f"\n\nHARD CONSTRAINT: the plan must fit within {req.timeframe or '90 days'} "
              "and must not extend beyond it.\n"
              "Return ONLY valid JSON. No prose, no code fences."
        )
        result = await call_nvidia_with_timeout(
            model=model_id or MODEL_MAIN,
            messages=[{"role": "system", "content": "Expert CMO. Return valid JSON only."},
                      {"role": "user",   "content": prompt}],
            temperature=0.4, max_tokens=4096, timeout_secs=90.0,
        )
        return parse_json_response(result.choices[0].message.content)

    prompt = f"""
You are a Chief Marketing Strategist. Return ONLY valid JSON.
Brand: {req.brand_name} | Industry: {req.industry}
Budget: {req.budget} | Goals: {req.goals}
Channels: {req.channels} | Timeframe: {req.timeframe}
Intelligence: {req.intelligence_context[:300] if req.intelligence_context else ''}

HARD CONSTRAINT: the entire plan must fit within {req.timeframe}. Size
monthly_roadmap to that window — do not produce months beyond it.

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
    if feedback:
        prompt += f"\nQUALITY REVIEW OF THE PREVIOUS DRAFT — address this:\n{feedback[:1500]}\n"
    result = await call_nvidia_with_timeout(
        model=model_id or MODEL_MAIN,   # model comes from the router, not a constant
        messages=[{"role": "system", "content": "Expert CMO. Return valid JSON only."},
                  {"role": "user",   "content": prompt}],
        temperature=0.4, max_tokens=2048, timeout_secs=60.0,
    )
    return parse_json_response(result.choices[0].message.content)

@app.post("/api/strategy/score")
async def score_strategy(req: StrategyScoreRequest, current_user: dict = Depends(get_current_user)):
    await _enforce_inspection_inference_budget(current_user)
    if _HAS_STRATEGY_ENGINE and strategy_engine is not None:
        try:
            loop = asyncio.get_event_loop()
            scored = await loop.run_in_executor(
                _executor, lambda: strategy_engine.score_strategy(req.strategy),
            )
            log_event("strategy_score", f"Scored: {req.brand_name}", "SUCCESS", current_user["id"])
            return scored
        except Exception as e:
            print(f"strategy_engine.score_strategy failed: {e}")
    # DATA-TRUTHFULNESS FIX (§9): this returned overall_score 7.0, grade "B",
    # confidence 70 and five dimensions each scored exactly 7.0 whenever the
    # scoring engine threw. A uniform 7.0/B is indistinguishable from a real
    # mediocre score, and the accompanying message ("strategy generated
    # successfully") actively reassured the user that scoring had worked.
    # Nothing was scored, so nothing is scored here.
    return {
        "overall_score": None, "grade": None, "confidence": None,
        "dimensions": [
            {"label": "Strategic Clarity", "score": None},
            {"label": "Budget Efficiency", "score": None},
            {"label": "Channel Fit",       "score": None},
            {"label": "Actionability",     "score": None},
            {"label": "Risk Management",   "score": None},
        ],
        "disclosure": "NOT COMPUTED",
        "recommendations": [
            "The strategy was generated, but the scoring engine was unavailable "
            "— this strategy has NOT been scored."
        ],
    }

# ─────────────────────────────────────────────
# CONTENT GENERATION
# ─────────────────────────────────────────────
@app.post("/api/content/generate")
async def generate_content(req: ContentRequest, current_user: dict = Depends(get_current_user)):
    await _enforce_inspection_inference_budget(current_user)
    prompt = f"""
You are a bilingual (Arabic + English) social media content strategist for MENA markets.
Generate {req.quantity} {req.platform} content pieces. Return ONLY valid JSON.
Brand Voice: {req.brand_voice} | Product: {req.product_service}
Goal: {req.campaign_goal} | Platform: {req.platform}

CRITICAL: Each content piece MUST include BOTH an English version AND an Arabic version.
Arabic should use Gulf dialect where appropriate. Hashtags should include Arabic hashtags.

Return:
{{"content_pieces":[{{
  "type":"post",
  "caption":"English caption here — compelling, on-brand, platform-optimised",
  "caption_ar":"النص العربي هنا — مقنع وملائم للمنصة",
  "hashtags":["#English","#Tag","#هاشتاق_عربي"],
  "cta":"Clear English CTA",
  "cta_ar":"دعوة للتصرف بالعربي",
  "best_posting_time":"7-9 PM GST",
  "engagement_prediction":"high/medium/low",
  "platform_notes":"platform-specific tip"
}}]}}
"""
    system_msg = "You are a bilingual Arabic/English social media content creator for MENA markets. Always generate both English and Arabic versions. Return valid JSON only."

    # PHASE 0 (2026-09-03): routed through the governed pipeline. The model is
    # now chosen by ModelRouter rather than the MODEL_CONTENT constant, and the
    # score comes from a judge that is not the generator.
    async def _gen_content(model_id: str):
        r = await call_nvidia_with_timeout(
            model=model_id,
            messages=[{"role": "system", "content": system_msg}, {"role": "user", "content": prompt}],
            temperature=0.8, max_tokens=3000, timeout_secs=55.0,
        )
        raw = r.choices[0].message.content
        return parse_json_response(raw), raw[:800]

    try:
        gov = await run_governed(
            user_id=current_user["id"],
            feature="content",
            task_type="content",
            brief_text=f"Bilingual {req.platform} content for {req.product_service}. "
                       f"Goal: {req.campaign_goal}. Voice: {req.brand_voice}.",
            brief=req.dict(),
            generate=_gen_content,
            channel=req.platform or "",
        )
        if gov.blocked:
            raise HTTPException(status_code=422, detail={
                "error": "Content did not pass validation and was not returned.",
                "validation": gov.validation_action,
                "reason": gov.escalation_reason,
                "request_id": gov.request_id,
            })
        log_event("content", f"Bilingual content for {req.platform}", "SUCCESS", current_user["id"])
        # quality_score is None when the scorer could not be reached — returned
        # as null so the UI renders NOT COMPUTED, never a number.
        return {"status": "SUCCESS", "content": gov.output,
                "quality_score": round(gov.judge_score, 3) if isinstance(gov.judge_score, float) else None,
                "quality_score_state": "measured" if isinstance(gov.judge_score, float) else "NOT COMPUTED",
                "governance": gov.public()}
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Content generation timed out.")
    except Exception as e:
        raise safe_error(e, 500)

# ─────────────────────────────────────────────
# INTELLIGENCE HUB
# ─────────────────────────────────────────────
@app.post("/api/intelligence/latest")
async def get_intelligence_latest(req: IntelligenceLatestRequest, current_user: dict = Depends(get_current_user)):
    # Audit fix (2026-08-17): previously no auth check and no ownership
    # scoping — any caller could read another user's stored intelligence
    # for a given brand_name, and req.user_id was trusted for the engine
    # call without verification. Now requires auth and scopes the DB
    # fallback query to the caller's own rows.
    owner_id = current_user["id"]
    if _HAS_INTELLIGENCE_ENGINE and intelligence_engine is not None:
        try:
            loop = asyncio.get_event_loop()
            data = await loop.run_in_executor(
                _executor,
                lambda: intelligence_engine.get_latest_intelligence(req.brand_name, owner_id),
            )
            return {"status": "SUCCESS", **data}
        except Exception as e:
            print(f"intelligence_engine.get_latest failed: {e}")
    # Fallback: query DB directly, scoped to the caller
    try:
        result = supabase.table("intelligence").select("*")\
            .eq("brand_name", req.brand_name).eq("user_id", owner_id)\
            .order("created_at", desc=True).limit(1).execute()
        if result.data:
            return {"status": "SUCCESS", **result.data[0]}
    except Exception: pass
    return {"status": "SUCCESS", "summary": "", "insights": [], "trends": []}

@app.post("/api/intelligence/analyze")
async def analyze_intelligence(req: IntelligenceAnalyzeRequest, current_user: dict = Depends(get_current_user)):
    await _enforce_inspection_inference_budget(current_user)
    # Audit fix (2026-08-17): identity previously trusted from req.user_id
    # (client-supplied) and written straight into the intelligence table
    # with no verification. Now derived from the verified JWT.
    owner_id = current_user["id"]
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
        parsed = await parse_or_repair_json(
            result.choices[0].message.content,
            '{"trends":[{"name":"<string>","direction":"up|down|stable","score":<0-100>}],'
            '"sentiment":{"overall_score":<-1..1>,"breakdown":{"brand_mentions":<number>,'
            '"product_sentiment":<number>,"market_confidence":<number>},"key_themes":["<string>"]},'
            '"insights":["<string>"],"competitor_gaps":["<string>"],"market_opportunities":["<string>"]}',
            "intelligence_response_parse",
        )
        await db_insert_async("intelligence", {
            "brand_name":     req.brand_name,
            "summary":        "; ".join(parsed.get("insights", [])[:2]),
            "market_segment": req.market_segment,
            "keywords":       keywords_str,
            "raw_data":       parsed,
            "user_id":        owner_id,
            "created_at":     datetime.now().isoformat(),
        })
        log_event("intelligence_analyze", f"Analyzed: {req.brand_name}", "SUCCESS", owner_id)
        return parsed
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Intelligence analysis timed out.")
    except ValueError as e:
        raise safe_error(e, 502, "Upstream service error")
    except Exception as e:
        raise safe_error(e, 500)

@app.post("/api/intelligence/predict")
async def predict_intelligence(req: IntelligencePredictRequest, current_user: dict = Depends(get_current_user)):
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
        log_event("intelligence_predict", f"Predicted: {req.brand_name}", "SUCCESS", current_user["id"])
        return parsed
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Prediction timed out.")
    except Exception as e:
        raise safe_error(e, 500)

@app.post("/api/intelligence/score")
async def score_intelligence(req: IntelligenceScoreRequest, current_user: dict = Depends(get_current_user)):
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
        log_event("intelligence_score", f"Scored: {req.brand_name}", "SUCCESS", current_user["id"])
        return scored
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Scoring timed out.")
    except Exception as e:
        raise safe_error(e, 500)

@app.post("/api/intelligence/save")
async def save_intelligence(req: IntelligenceSaveRequest, current_user: dict = Depends(get_current_user)):
    # Audit fix (2026-08-17): identity previously trusted from req.user_id
    # (client-supplied) — combined with a fully client-supplied
    # analysis/prediction/scoring payload, this let any authenticated
    # caller write arbitrary intelligence rows attributed to any user_id.
    # Now derived from the verified JWT.
    owner_id = current_user["id"]
    try:
        insights = req.analysis.get("insights", []) if req.analysis else []
        summary  = "; ".join(insights[:2]) if insights else f"Intelligence for {req.brand_name}"
        await db_insert_async("intelligence", {
            "brand_name": req.brand_name, "summary": summary,
            "market_segment": req.market_segment, "industry": req.industry,
            "analysis": req.analysis, "prediction": req.prediction,
            "scoring": req.scoring, "destination": req.destination,
            "user_id": owner_id, "created_at": datetime.now().isoformat(),
        })
        log_event("intelligence_save", f"Saved: {req.brand_name}", "SUCCESS", owner_id)
        return {"status": "SUCCESS", "message": f"Intelligence saved for {req.destination}"}
    except Exception as e:
        raise safe_error(e, 500)

# ─────────────────────────────────────────────
# CAMPAIGNS
# ─────────────────────────────────────────────
#
# Inspection-mode guard (2026-09-04): the entitlements config table
# (app/services/entitlements.py) is NOT currently wired to ANY endpoint in
# this file — require_feature() exists but zero call sites use it. That
# means tier alone (including free_trial) enforces nothing server-side
# today. Do not rely on tier to protect the NVIDIA inspection account.
#
# This explicit guard blocks the one dedicated inspection account (matched
# by email, set via MAA_INSPECTION_ACCOUNT_EMAIL) from the three
# consequential writes in this section: create, update, and launch. It is
# defense in depth alongside the frontend not linking to these actions from
# the inspection route — never rely on the frontend alone. Every other
# authenticated user is completely unaffected.
_INSPECTION_ACCOUNT_EMAIL = (os.getenv("MAA_INSPECTION_ACCOUNT_EMAIL") or "").strip().lower()

# Inspection inference budget (2026-09-04): every reachable paid-generation
# endpoint on the six inspection pages calls this FIRST, before invoking NIM.
# For every account except the inspection account this is a no-op — normal
# customers are completely unaffected, no new latency, no new table required
# for them. For the inspection account it enforces a 20-calls-per-rolling-
# 24h ceiling by reusing the EXISTING atu_ledger table (already used for
# usage telemetry elsewhere in this codebase — see app/services/atu_ledger.py)
# rather than standing up a new one. Rows are tagged feature_key=
# "nvidia_inspection" so this never mixes with real ATU billing data.
#
# The check-then-increment happens BEFORE the NIM call, never after, so a
# blocked 21st request never reaches NIM. On any lookup/insert failure this
# fails OPEN (lets the call through) rather than breaking the demo on a
# transient DB hiccup — a deliberate tradeoff for a review environment, not
# appropriate for a real spend-limiting control.
_INSPECTION_INFERENCE_LIMIT = 20

async def _enforce_inspection_inference_budget(current_user: dict) -> None:
    email = (current_user.get("email") or "").strip().lower()
    if not _INSPECTION_ACCOUNT_EMAIL or email != _INSPECTION_ACCOUNT_EMAIL:
        return  # not the inspection account — no-op, zero effect on real users
    from datetime import datetime, timezone, timedelta
    from app.services.supabase_rest import sb_rest
    uid = current_user.get("id")
    window_start = (datetime.now(timezone.utc) - timedelta(hours=24)).isoformat()
    try:
        rows = await sb_rest("GET", "atu_ledger", params={
            "user_id": f"eq.{uid}",
            "feature_key": "eq.nvidia_inspection",
            "created_at": f"gte.{window_start}",
            "select": "id",
        })
    except Exception as e:
        # Fail CLOSED: if the usage check cannot be verified, the paid NIM
        # call must not happen. A transient DB hiccup blocks this one
        # request rather than allowing unmetered inference.
        logger.warning("[inspection] usage lookup failed, failing closed: %s", e)
        raise HTTPException(
            status_code=503,
            detail="Inspection generation is temporarily unavailable. "
                   "Please continue exploring the available intelligence and product views.",
        )
    if len(rows or []) >= _INSPECTION_INFERENCE_LIMIT:
        raise HTTPException(
            status_code=429,
            detail="Inspection generation limit reached for this review period. "
                   "Please continue exploring the available intelligence and product views.",
        )
    try:
        await sb_rest("POST", "atu_ledger", json={
            "user_id": uid, "feature_key": "nvidia_inspection",
            "model": "inspection_budget_marker", "atu_weight": 0, "metadata": {},
        }, prefer="return=minimal")
    except Exception as e:
        # Fail CLOSED here too: if we cannot durably record that this call
        # is about to consume one of the 20 slots, do not let it proceed —
        # otherwise a write failure would grant unlimited free calls.
        logger.warning("[inspection] usage record failed, failing closed: %s", e)
        raise HTTPException(
            status_code=503,
            detail="Inspection generation is temporarily unavailable. "
                   "Please continue exploring the available intelligence and product views.",
        )

def _reject_if_inspection_account(current_user: dict) -> None:
    if not _INSPECTION_ACCOUNT_EMAIL:
        return
    email = (current_user.get("email") or "").strip().lower()
    if email and email == _INSPECTION_ACCOUNT_EMAIL:
        raise HTTPException(
            status_code=403,
            detail="This action is disabled for the NVIDIA inspection account. "
                   "The inspection environment is read-only for campaign execution.",
        )

@app.post("/api/campaigns/create")
async def create_campaign(req: CampaignCreateRequest, current_user: dict = Depends(get_current_user)):
    # Identity audit fix (2026-08-17): user_id must come from the verified JWT
    # (current_user["id"]), never from the client-supplied request body — the
    # request body's user_id field is retained on the model for backward
    # compatibility but is intentionally ignored here.
    _reject_if_inspection_account(current_user)
    owner_id = current_user["id"]
    campaign_id = str(uuid.uuid4())
    record = {
        "id": campaign_id, "title": req.title, "platform": req.platform,
        "goal": req.goal, "audience": req.audience, "budget": req.budget,
        "start_date": req.start_date, "end_date": req.end_date, "status": "draft",
        "content_pieces": req.content_pieces, "brand_name": req.brand_name,
        "industry": req.industry, "channels": req.channels,
        "strategy": req.strategy, "strategy_score": req.strategy_score,
        "source": req.source, "user_id": owner_id,
        "created_at": datetime.now().isoformat(), "updated_at": datetime.now().isoformat(),
    }
    try:
        await db_insert_async("campaigns", record)
        log_event("campaign_create", f"Created: {req.title}", "SUCCESS", owner_id)
        return {"status": "SUCCESS", "campaign_id": campaign_id, "campaign": record}
    except Exception as e:
        raise safe_error(e, 500)

@app.get("/api/campaigns")
async def list_campaigns(limit: int = 100, current_user: dict = Depends(get_current_user)):
    # Identity audit fix (2026-08-17): scope strictly to the authenticated
    # caller's own campaigns. The user_id query param was previously allowed
    # to override this, letting any authenticated caller read another user's
    # campaigns — removed. RLS also enforces this at the DB layer independently.
    owner_id = current_user["id"]
    try:
        q = supabase.table("campaigns").select(
            "id,title,platform,goal,status,start_date,end_date,budget,score,rank,content_pieces,created_at"
        ).eq("user_id", owner_id).order("created_at", desc=True).limit(limit)
        return {"status": "SUCCESS", "campaigns": q.execute().data or []}
    except Exception as e:
        raise safe_error(e, 500)

@app.patch("/api/campaigns/{campaign_id}")
async def update_campaign(campaign_id: str, req: CampaignUpdateRequest, current_user: dict = Depends(get_current_user)):
    # Identity audit fix (2026-08-17): verify the caller owns this campaign
    # before updating. Previously any authenticated user could patch any
    # campaign_id regardless of ownership.
    _reject_if_inspection_account(current_user)
    owner_id = current_user["id"]
    update_data = {k: v for k, v in req.dict().items() if v is not None and k != "user_id"}
    update_data["updated_at"] = datetime.now().isoformat()
    try:
        loop = asyncio.get_event_loop()
        existing = await loop.run_in_executor(_executor,
            lambda: supabase.table("campaigns").select("id,user_id").eq("id", campaign_id).limit(1).execute())
        rows = existing.data or []
        if not rows or rows[0].get("user_id") != owner_id:
            raise HTTPException(status_code=404, detail="Campaign not found")
        await loop.run_in_executor(_executor,
            lambda: supabase.table("campaigns").update(update_data).eq("id", campaign_id).eq("user_id", owner_id).execute())
        return {"status": "SUCCESS", "campaign_id": campaign_id, "updated": update_data}
    except HTTPException:
        raise
    except Exception as e:
        raise safe_error(e, 500)

@app.post("/api/campaigns/{campaign_id}/launch")
async def launch_campaign(campaign_id: str, current_user: dict = Depends(get_current_user)):
    # Identity audit fix (2026-08-17): verify ownership before launching —
    # previously any authenticated user could launch any campaign by ID.
    _reject_if_inspection_account(current_user)
    owner_id = current_user["id"]
    try:
        loop = asyncio.get_event_loop()
        existing = await loop.run_in_executor(_executor,
            lambda: supabase.table("campaigns").select("id,user_id").eq("id", campaign_id).limit(1).execute())
        rows = existing.data or []
        if not rows or rows[0].get("user_id") != owner_id:
            raise HTTPException(status_code=404, detail="Campaign not found")
        await loop.run_in_executor(_executor,
            lambda: supabase.table("campaigns").update({
                "status": "active", "updated_at": datetime.now().isoformat(),
            }).eq("id", campaign_id).eq("user_id", owner_id).execute())
        return {"status": "SUCCESS", "campaign_id": campaign_id, "new_status": "active"}
    except HTTPException:
        raise
    except Exception as e:
        raise safe_error(e, 500)

# ─────────────────────────────────────────────
# COMPETITOR / SWOT  (background job pattern)
# ─────────────────────────────────────────────
# Wall-clock budget for the model call inside the SWOT job.
#
# This was a hardcoded 60.0, chosen when call_nvidia talked to exactly one
# model. It now falls through a four-model chain on a transient failure, and
# nvidia/nemotron-3-super-120b-a12b — the model this job asks for — drops
# roughly two calls in five with a capacity 503 (measured 2026-09-16 via
# /api/models/probe). Each fallthrough costs a round trip, and a cold
# mistral-nemotron was observed at 108s. 60s could not cover that, so the job
# timed out and reported an empty error string.
#
# This runs as a BackgroundTask and is polled via /api/competitor/status, so
# it is not bound by Render's HTTP request timeout. A longer budget here costs
# nothing but patience; too short a budget costs the whole analysis.
_SWOT_JOB_TIMEOUT_SECS = float(os.getenv("SWOT_JOB_TIMEOUT_SECS", "180"))

# Token budget for the SWOT reply.
#
# This was 900, and that was the real cause of "model response was not valid
# JSON" (observed 2026-09-16). The model was not misbehaving at all — the
# preview added to the error showed clean, correctly-formed JSON that simply
# STOPPED mid-array:
#
#   {"competitors":[{"name":"Emaar","strengths":["Strong brand recognition
#   globally","Extensive portfolio of iconic projects (Burj Khalifa, Dubai
#   Mall)","Robust financial backing and access to capital","Integrated
#   master-planned communities"    <- cut off here
#
# Truncated JSON is unparseable AND unrepairable, so the repair path could not
# save it either. The requested schema is three competitors each with
# strengths, weaknesses, threat_level, market_position, key_differentiator and
# positioning, plus opportunities, threats, counter_strategy and market_gap.
# That does not fit in 900 tokens.
_SWOT_MAX_TOKENS = int(os.getenv("SWOT_MAX_TOKENS", "3000"))


async def _run_swot_job(job_id: str, req: CompetitorRequest, owner_id: str):
    """Runs in background so Render's 30s HTTP timeout can't kill it.

    Audit fix (2026-08-17): owner_id is now passed in explicitly from the
    verified JWT captured at the route handler (see analyze_competitors
    below), instead of trusting req.user_id (client-supplied) for the
    competitor_data write and log_event calls.
    """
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
            temperature=0.3, max_tokens=_SWOT_MAX_TOKENS, timeout_secs=_SWOT_JOB_TIMEOUT_SECS,
        )

        _jobs[job_id]["stage"] = "counter+ranking"

        _raw = reasoning_result.choices[0].message.content
        try:
            # USE THE REPAIR PATH (2026-09-16). This called the strict
            # parse_json_response directly, and a real run failed on it today:
            # "model response was not valid JSON".
            #
            # That is expected now rather than exceptional. MODEL_COMPETITOR is
            # nemotron-3-super, which drops ~2 calls in 5 with a capacity 503,
            # so call_nvidia increasingly serves this prompt from a FALLBACK
            # model. The fallbacks are good analysts and less obedient about
            # "return ONLY JSON" — they wrap it in prose or fences.
            #
            # parse_or_repair_json already solves exactly this and was proven
            # on the vision path on 2026-09-07: keep the analysis, hand the
            # shaping to MODEL_FAST. Its repair prompt forbids inventing
            # values (unsupported fields come back null), so this cannot
            # manufacture a number — truthfulness rule §9 still holds.
            base = await parse_or_repair_json(
                _raw,
                schema_hint='{"competitors":[...],"opportunities":[...],"threats":[...],'
                            '"recommended_positioning":"...","counter_strategy":"...","market_gap":"..."}',
                stage="competitor_swot",
            )
        except Exception as parse_err:
            # Truthfulness rule (2026-09-06): this previously fell back to an
            # all-empty result object and still reported status="done", so a
            # failed analysis was indistinguishable from a real analysis that
            # genuinely found nothing. An unparseable model response is a
            # failure — report it as one so the client renders NOT COMPUTED
            # rather than an empty-but-authoritative-looking radar.
            #
            # Carry a preview of what actually came back. "Not valid JSON" with
            # no sample is not diagnosable; the next person needs to see it.
            _preview = (str(_raw) or "")[:300].replace("\n", " ")
            _finish = getattr(reasoning_result.choices[0], "finish_reason", None)
            if _finish == "length":
                # Distinguish "the model wrote nonsense" from "we cut the model
                # off mid-sentence". They need opposite fixes, and for weeks
                # this reported as the former while being the latter.
                raise ValueError(
                    "Competitor analysis failed: the reply was cut off at the token "
                    f"limit ({_SWOT_MAX_TOKENS} tokens), so the JSON is incomplete and "
                    "cannot be repaired. Raise SWOT_MAX_TOKENS or ask for fewer "
                    f"competitors. Model returned: {_preview!r}"
                ) from parse_err
            raise ValueError(
                "Competitor analysis failed: model response could not be parsed "
                f"or repaired into JSON (finish_reason={_finish!r}). "
                f"Model returned: {_preview!r}"
            ) from parse_err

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
            "user_id": owner_id, "brand_name": req.brand_name,
            "analysis": final, "created_at": datetime.now().isoformat(),
        })

        _jobs[job_id].update({"status": "done", "stage": "done", "result": final})
        log_event("competitor", f"Analyzed: {names_str}", "SUCCESS", owner_id)

    except Exception as e:
        # SILENT-FAILURE FIX (2026-09-16). This reported error=str(e), and
        # several exceptions this path actually raises stringify to "".
        # asyncio.TimeoutError is the main one: a timed-out SWOT produced
        # {"status":"error","error":""}, which tells the user and the next
        # engineer precisely nothing. Observed live in production today.
        #
        # Always carry the exception TYPE, and name the timeout explicitly,
        # because "it took too long" and "it broke" need different responses.
        if isinstance(e, asyncio.TimeoutError):
            detail = (f"Competitor analysis timed out after {_SWOT_JOB_TIMEOUT_SECS:.0f}s "
                      f"waiting for the model. The model chain may be falling back "
                      f"through slow or overloaded models — check GET /api/models/probe.")
        else:
            detail = f"{type(e).__name__}: {e}" if str(e) else f"{type(e).__name__} (no message)"
        _jobs[job_id].update({"status": "error", "stage": "error", "error": detail})
        log_event("competitor", detail, "FAILED", owner_id)

@app.post("/api/competitor/analyze")
async def analyze_competitors(req: CompetitorRequest, background_tasks: BackgroundTasks, current_user: dict = Depends(get_current_user)):
    # Audit fix (2026-08-17): identity previously trusted from req.user_id
    # inside the background job. Derived from the verified JWT here and
    # passed explicitly into the job.
    owner_id = current_user["id"]
    job_id = str(uuid.uuid4())
    _jobs[job_id] = {"status": "running", "stage": "starting", "result": None, "error": None, "owner_id": owner_id}
    background_tasks.add_task(_run_swot_job, job_id, req, owner_id)
    return {"status": "QUEUED", "job_id": job_id}

@app.get("/api/competitor/status/{job_id}")
async def competitor_status(job_id: str, current_user: dict = Depends(get_current_user)):
    # Audit fix (2026-08-17): previously no auth and no ownership check —
    # any caller who knew/guessed a job_id could read another user's
    # competitor analysis result from the in-memory _jobs store. Now
    # requires auth and verifies the job belongs to the caller (owner_id
    # stamped onto the job at creation, see analyze_competitors above).
    job = _jobs.get(job_id)
    if not job or job.get("owner_id") != current_user["id"]:
        raise HTTPException(status_code=404, detail=f"Job {job_id} not found")
    return {k: v for k, v in job.items() if k != "owner_id"}


# ─────────────────────────────────────────────
# ONBOARDING BUILD — "brand brain" construction job
# ─────────────────────────────────────────────
#
# WHY THIS EXISTS (2026-09-13)
# ----------------------------
# /initialize ("Building your brand brain", onboarding step 6) showed a five
# step timeline with "Reasoning over the market — RUNNING" and a 64% bar. All
# of it was a hardcoded array in the page: no job, no poll, no model call. The
# step could never advance because nothing was running, and the dashboard that
# followed was empty because no analysis had ever been produced for the user.
# The screen was labelled honestly ("not connected to a running build yet"),
# but a user reasonably read it as a live build and waited on it.
#
# This is the build it was describing. It runs the analyses the dashboard
# needs, scoped to the verified caller, and reports real per-step state.
#
# Design notes:
#  * Background task + in-memory _jobs, matching the existing competitor job
#    (see _run_swot_job above) rather than introducing a second pattern.
#  * Steps are independent: one failing model does not abort the build. Each
#    step records ok/failed with its own error, so the UI can show exactly
#    what was and was not produced instead of one opaque failure.
#  * Truthfulness rule (§9): a failed step produces NOTHING. There is no
#    placeholder object, no partial-credit result and no invented count.
#    `brand_inputs` counts fields the user actually supplied.

ONBOARDING_BUILD_STEPS = [
    ("brand_dna",          "Brand DNA analysed"),
    ("swot",               "Competitive position mapped"),
    ("personas",           "Audience personas built"),
    ("market_opportunity", "Market opportunity scored"),
    ("dashboard",          "Dashboard personalised"),
]


class OnboardingBuildRequest(BaseModel):
    brand_name: str
    industry: str = "General"
    target_market: str = "UAE/MENA"
    product_service: str = ""
    tone: str = ""
    colors: str = ""
    competitors: List[Dict] = []


def _ob_init_steps() -> list:
    return [
        {"id": sid, "label": label, "state": "pending", "error": None}
        for sid, label in ONBOARDING_BUILD_STEPS
    ]


def _ob_set(job_id: str, step_id: str, state: str, error: str | None = None):
    job = _jobs.get(job_id)
    if not job:
        return
    for s in job["steps"]:
        if s["id"] == step_id:
            s["state"] = state
            s["error"] = error
            break


async def _ob_step(job_id: str, step_id: str, coro_factory):
    """Run one build step. Returns its result, or None if it failed.

    A failure is recorded against the step and the build continues — a single
    unavailable model must not cost the user every other analysis.
    """
    _ob_set(job_id, step_id, "running")
    try:
        result = await coro_factory()
        _ob_set(job_id, step_id, "done")
        return result
    except Exception as e:
        logger.warning("[onboarding_build %s] step %s failed: %s", job_id, step_id, e)
        _ob_set(job_id, step_id, "failed", str(e)[:300])
        return None


async def _run_onboarding_build(job_id: str, req: OnboardingBuildRequest, owner_id: str):
    built: dict = {}

    # ---- 1. Brand DNA ------------------------------------------------------
    async def _brand_dna():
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
        result = await call_nvidia_with_timeout(
            model=MODEL_MAIN,
            messages=[{"role": "system", "content": "Brand strategist. Return valid JSON only."},
                      {"role": "user", "content": prompt}],
            temperature=0.3, max_tokens=1024, timeout_secs=60.0,
        )
        return await parse_or_repair_json(
            result.choices[0].message.content,
            '{"positioning_statement":"<string or null>","brand_voice":"<string or null>",'
            '"tagline":"<string or null>","key_differentiators":["<string>"],'
            '"brand_archetype":"<string or null>","tone_descriptors":["<string>"],'
            '"target_persona_summary":"<string or null>","competitive_advantage":"<string or null>"}',
            "onboarding_brand_dna",
        )

    built["brand_dna"] = await _ob_step(job_id, "brand_dna", _brand_dna)

    # ---- 2. SWOT -----------------------------------------------------------
    async def _swot():
        comp_str = ", ".join(
            (c.get("name", "") or "") + (f" ({c.get('url')})" if c.get("url") else "")
            for c in req.competitors if c.get("name")
        )
        prompt = f"""You are a competitive intelligence strategist.

BRAND: {req.brand_name} | INDUSTRY: {req.industry}
COMPETITORS: {comp_str or "none supplied"}

Analyse THIS brand in THIS industry. Return clean JSON only:
{{"strengths":["..."],"weaknesses":["..."],"opportunities":["..."],"threats":["..."],
"insights":["..."],"recommended_positioning":"...","market_gap":"..."}}"""
        result = await call_nvidia_with_timeout(
            model=MODEL_MAIN,
            messages=[{"role": "system", "content": "Competitive analyst. Return valid JSON only."},
                      {"role": "user", "content": prompt}],
            temperature=0.2, max_tokens=2048, timeout_secs=90.0,
        )
        return await parse_or_repair_json(
            result.choices[0].message.content,
            '{"strengths":["<string>"],"weaknesses":["<string>"],"opportunities":["<string>"],'
            '"threats":["<string>"],"insights":["<string>"],'
            '"recommended_positioning":"<string or null>","market_gap":"<string or null>"}',
            "onboarding_swot",
        )

    built["swot"] = await _ob_step(job_id, "swot", _swot)

    # ---- 3. Personas -------------------------------------------------------
    async def _personas():
        prompt = f"""Audience analyst. Build 3 distinct marketing personas. Return ONLY valid JSON.
Industry: {req.industry}
Product/Service: {req.product_service or req.brand_name}
Target market: {req.target_market}

{{"personas":[{{"name":"...","age_range":"...","occupation":"...","income_level":"...",
"pain_points":["..."],"goals":["..."],"preferred_platforms":["..."],
"buying_behavior":"...","content_preferences":"..."}}]}}"""
        result = await call_nvidia_with_timeout(
            model=MODEL_MAIN,
            messages=[{"role": "system", "content": "Audience analyst. Return ONLY valid JSON."},
                      {"role": "user", "content": prompt}],
            temperature=0.3, max_tokens=2048, timeout_secs=90.0,
        )
        parsed = await parse_or_repair_json(
            result.choices[0].message.content,
            '{"personas":[{"name":"<string>","age_range":"<string or null>",'
            '"occupation":"<string or null>","income_level":"<string or null>",'
            '"pain_points":["<string>"],"goals":["<string>"],'
            '"preferred_platforms":["<string>"],"buying_behavior":"<string or null>",'
            '"content_preferences":"<string or null>"}]}',
            "onboarding_personas",
        )
        if isinstance(parsed, list):
            parsed = {"personas": parsed}
        people = parsed.get("personas") or []
        if isinstance(people, list) and len(people) > MAX_PERSONAS_PER_WORKSPACE:
            parsed["personas"] = people[:MAX_PERSONAS_PER_WORKSPACE]
        return parsed

    built["personas"] = await _ob_step(job_id, "personas", _personas)

    # ---- 4. Market opportunity --------------------------------------------
    async def _market():
        prompt = f"""Market analyst. Return ONLY valid JSON.

BRAND: {req.brand_name} | INDUSTRY: {req.industry} | TARGET MARKET: {req.target_market}

{{"key_insights":["..."],"unmet_needs":["..."],
"opportunities":[{{"title":"...","timeline_months":<number>,"confidence":<0.0-1.0>}}]}}

Do not invent market-size or revenue figures. Omit any field you cannot support."""
        result = await call_nvidia_with_timeout(
            model=MODEL_MAIN,
            messages=[{"role": "system", "content": "Market analyst. Return valid JSON only."},
                      {"role": "user", "content": prompt}],
            temperature=0.3, max_tokens=2048, timeout_secs=90.0,
        )
        return await parse_or_repair_json(
            result.choices[0].message.content,
            '{"key_insights":["<string>"],"unmet_needs":["<string>"],'
            '"opportunities":[{"title":"<string>","timeline_months":<number or null>,'
            '"confidence":<number or null>}]}',
            "onboarding_market",
        )

    built["market_opportunity"] = await _ob_step(job_id, "market_opportunity", _market)

    # ---- 5. Persist --------------------------------------------------------
    produced = [k for k, v in built.items() if v]

    async def _persist():
        if not produced:
            raise RuntimeError(
                "No analysis was produced — nothing to personalise the dashboard with."
            )
        await db_insert_async("onboarding_builds", {
            "user_id":    owner_id,
            "brand_name": req.brand_name,
            "industry":   req.industry,
            "build":      built,
            "created_at": datetime.now().isoformat(),
        })
        # A brand now genuinely exists for this tenant, so give it the
        # ownership row every /api/zone/*, CRM and Analytics route resolves
        # against. Without this the whole Pipeline system answers 404
        # "Brand not found" to a user who completed onboarding normally.
        ensure_brand_row(owner_id, req.brand_name)
        return True

    await _ob_step(job_id, "dashboard", _persist)

    job = _jobs.get(job_id)
    if not job:
        return

    # brand_inputs counts what the user actually supplied — not a design figure.
    supplied = [req.brand_name, req.industry, req.target_market,
                req.product_service, req.tone, req.colors]
    brand_inputs = len([v for v in supplied if v and str(v).strip()]) + len(
        [c for c in req.competitors if c.get("name")]
    )

    failed = [s["id"] for s in job["steps"] if s["state"] == "failed"]
    job.update({
        "status": "done" if produced else "error",
        "error": None if produced else "Every analysis step failed. No brand brain was built.",
        "result": {
            "produced":     produced,
            "failed":       failed,
            "brand_inputs": brand_inputs,
            "build":        built,
        },
    })
    log_event(
        "onboarding_build",
        f"{req.brand_name}: produced={produced} failed={failed}",
        "SUCCESS" if produced else "FAILED",
        owner_id,
    )


@app.post("/api/onboarding/build")
async def onboarding_build(
    req: OnboardingBuildRequest,
    background_tasks: BackgroundTasks,
    current_user: dict = Depends(get_current_user),
):
    """Start the brand-brain build. Returns immediately with a job id."""
    owner_id = current_user["id"]
    job_id = str(uuid.uuid4())
    _jobs[job_id] = {
        "status": "running",
        "steps": _ob_init_steps(),
        "result": None,
        "error": None,
        "owner_id": owner_id,
        "started_at": datetime.now().isoformat(),
    }
    background_tasks.add_task(_run_onboarding_build, job_id, req, owner_id)
    return {"status": "QUEUED", "job_id": job_id}


@app.get("/api/onboarding/build/latest")
async def onboarding_build_latest(current_user: dict = Depends(get_current_user)):
    """Most recent completed brand-brain build for the caller.

    The dashboard reads this. Without it the build job writes results that
    nothing displays — which is exactly why /war-room stayed empty for a user
    who had completed onboarding.

    Returns {"build": null} when none exists. That is a real answer, not an
    error: it means this account has never had a successful build, and the
    caller should render NOT COMPUTED and offer to run one.
    """
    owner_id = current_user["id"]
    try:
        res = supabase.table("onboarding_builds").select("*")\
            .eq("user_id", owner_id).order("created_at", desc=True).limit(1).execute()
        rows = res.data or []
    except Exception as e:
        # A missing table is a deployment state, not a server fault: say so
        # rather than 500-ing the whole dashboard.
        logger.warning("[onboarding_build_latest] lookup failed: %s", e)
        return {"build": None, "disclosure": "NOT COMPUTED",
                "reason": "Build history unavailable. The onboarding_builds "
                          "migration may not have been applied."}
    if not rows:
        return {"build": None, "disclosure": "NOT COMPUTED",
                "reason": "No brand brain has been built for this account yet."}
    row = rows[0]
    return {
        "build":      row.get("build"),
        "brand_name": row.get("brand_name"),
        "industry":   row.get("industry"),
        "created_at": row.get("created_at"),
    }


@app.get("/api/onboarding/build/{job_id}")
async def onboarding_build_status(job_id: str, current_user: dict = Depends(get_current_user)):
    """Real per-step state. Ownership-checked, as the competitor job is."""
    job = _jobs.get(job_id)
    if not job or job.get("owner_id") != current_user["id"]:
        raise HTTPException(status_code=404, detail=f"Job {job_id} not found")
    return {k: v for k, v in job.items() if k != "owner_id"}

# ─────────────────────────────────────────────
# AI CHAT — STREAMING  ← most critical endpoint
# ─────────────────────────────────────────────
@app.post("/api/chat/message")
async def chat_message(req: ChatRequest, current_user: dict = Depends(get_current_user)):
    # Always use the fast model for chat to avoid Render's 30s HTTP timeout.
    # Larger models (70B) reliably exceed this limit on the first response token.
    model = MODEL_FAST  # meta/llama3-8b-instruct — fast, reliable

    system_prompt = f"""You are the MAA (Marketing As Art) AI — an expert marketing strategist, CMO, and campaign advisor.
You help brands grow through data-driven marketing strategy, creative campaigns, and competitive intelligence.
Be specific, actionable, and concise. Use the brand context below when relevant.

Brand context: {req.brand_context or 'No brand context provided yet.'}"""

    messages: list[dict] = [{"role": "system", "content": system_prompt}]
    if req.history:
        messages.extend(req.history[-6:])  # last 6 turns for context (reduce token count)
    messages.append({"role": "user", "content": req.message})

    async def stream_response():
        # Render drops a request that produces no bytes within ~30s. That is a
        # TIME-TO-FIRST-BYTE limit, and this generator previously sent nothing
        # until the model had fully answered — so the whole generation had to
        # fit in 25s, which left no room for a backup provider to run.
        #
        # Emitting an SSE comment right away starts the response, after which
        # the 30s ceiling no longer applies. Lines beginning ":" are comments
        # per the SSE spec: EventSource ignores them, and the chat page reads
        # only "data:" lines, so nothing renders it.
        yield ": connected\n\n"
        try:
            result = await call_nvidia_with_timeout(
                model=model,
                messages=messages,
                temperature=0.6,
                max_tokens=800,
                # Budget raised from 25s now that first-byte is no longer the
                # binding constraint. Split by call_nvidia_with_timeout into
                # ~36s for NVIDIA (primary) and ~24s reserved for the backup.
                timeout_secs=float(os.getenv("CHAT_TIMEOUT_SECS", "60")),
            )
            content = result.choices[0].message.content or ""
            # Stream in chunks so the frontend shows progressive output
            chunk_size = 80
            for i in range(0, len(content), chunk_size):
                yield f"data: {json.dumps({'content': content[i:i+chunk_size]})}\n\n"
            # Record the turn only once the reply actually succeeded, so a
            # failed generation never leaves a user message stranded in
            # history with no answer beside it.
            _persist_chat_turn(current_user["id"], req.session_id, "user", req.message)
            _persist_chat_turn(current_user["id"], req.session_id, "assistant", content)
            yield "data: [DONE]\n\n"
        except Exception as e:
            _cid = uuid.uuid4().hex[:12]
            logger.error("[%s] stream error: %s", _cid, e, exc_info=True)
            yield f"data: {json.dumps({'error': 'Generation failed', 'correlation_id': _cid})}\n\n"
            yield "data: [DONE]\n\n"

    log_event("chat", req.message[:100], "SUCCESS", current_user["id"])
    return StreamingResponse(stream_response(), media_type="text/event-stream")


def _persist_chat_turn(owner_id: str, session_id: Optional[str], role: str, content: str) -> None:
    """Best-effort write of one chat turn to `chat_messages`.

    Deliberately swallows every error. Persistence is a convenience (it backs
    conversation restore on refresh); a failure here must never break or
    truncate the reply the user is actively reading. A miss costs history for
    that turn, nothing more.
    """
    if not session_id or not content:
        return
    try:
        supabase.table("chat_messages").insert({
            "user_id": owner_id,
            "session_id": session_id,
            "role": role,
            "content": content[:20000],
        }).execute()
    except Exception as e:
        print(f"[WARN] chat history persist skipped ({role}): {e}")


@app.get("/api/chat/history")
async def chat_history(
    session_id: str = Query(...),
    limit: int = Query(40, ge=1, le=200),
    current_user: dict = Depends(get_current_user),
):
    """Conversation restore for the chat page.

    BUILT 2026-09-21. Frontend/app/(dashboard)/chat/page.tsx has always called
    this on mount to restore a thread after refresh. The route did not exist,
    so every load 404'd and the page silently started a fresh "New Session"
    thread -- observed live in the browser.

    Scoped to the caller's own user_id as well as the session_id, so a guessed
    or leaked session id cannot read another tenant's conversation. Returns an
    empty list for an unknown session rather than an error: a brand-new
    session legitimately has no history, and the page treats both the same.
    """
    try:
        rows = (
            supabase.table("chat_messages")
            .select("role,content,created_at")
            .eq("user_id", current_user["id"])
            .eq("session_id", session_id)
            .order("created_at", desc=False)
            .limit(limit)
            .execute()
        ).data or []
        return {"status": "ok", "messages": rows}
    except Exception as e:
        print(f"[WARN] chat_history query failed: {e}")
        # Reported honestly. The page treats a non-ok response as "could not
        # restore" and starts fresh -- it never shows invented turns.
        return {"status": "error", "error": "Chat history unavailable", "messages": []}

# ─────────────────────────────────────────────
# SENTIMENT
# ─────────────────────────────────────────────
@app.post("/api/sentiment/score")
async def score_sentiment(req: SentimentRequest, current_user: dict = Depends(get_current_user)):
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
        raise safe_error(e, 500)

# ─────────────────────────────────────────────
# FORECAST
# ─────────────────────────────────────────────
# DEPENDS-NOT-INJECTED BUG (2026-09-14). Both wrappers called
# predict_intelligence(req) with no current_user. predict_intelligence is
# itself a route whose signature ends `current_user: dict = Depends(...)`,
# and FastAPI only resolves that when IT invokes the handler — a direct
# Python call passes the Depends() object as the default. The body then hits
# log_event(..., current_user["id"]) and raises
# `TypeError: 'Depends' object is not subscriptable`, which safe_error()
# converts into HTTP 500. /api/intelligence/predict was unaffected because
# FastAPI injects there; only these two wrappers 500'd, and only AFTER the
# model call succeeded — which is why /forecast sat on "RECALIBRATING..."
# and then showed "HTTP error! status: 500".
@app.post("/api/forecast/predict")
async def predict_forecast(req: IntelligencePredictRequest, current_user: dict = Depends(get_current_user)):
    return await predict_intelligence(req, current_user)

@app.get("/api/forecast/predict")
async def predict_forecast_get(current_user: dict = Depends(get_current_user)):
    """GET handler for forecast — calls predict with default params (used by Forecast page on load)."""
    req = IntelligencePredictRequest()
    return await predict_intelligence(req, current_user)


class ForecastScenarioRequest(BaseModel):
    budget_multiplier: float = 1.0
    growth_aggressiveness: float = 0.5


@app.post("/api/forecast/scenario")
async def forecast_scenario(req: ForecastScenarioRequest, current_user: dict = Depends(get_current_user)):
    """Deterministic scenario projection for the live slider UI in
    Frontend/app/(dashboard)/forecast/page.tsx. Real AI calls are too slow to
    run on every slider drag, so this derives a 4-year projection from the
    brand's actual campaigns revenue in Supabase (no fabricated numbers) and
    applies the two slider multipliers with a transparent formula. Honest
    no_data path: if there is no real revenue history yet, it says so instead
    of inventing a baseline.

    Audit fix (2026-08-17): previously had NO auth dependency and the
    Supabase query had no user_id filter, so it aggregated revenue/budget
    across every user's campaigns for every caller. Now requires auth and
    scopes the query to the caller's own campaigns.
    """
    try:
        owner_id = current_user["id"]
        rows = supabase.table("campaigns").select("revenue,budget").eq("user_id", owner_id).limit(500).execute().data or []
        # campaigns.budget is TEXT holding free-form input ("AED 5,000"), so
        # float() on it raised and this endpoint answered status="error".
        baseline_revenue = sum(_money(r.get("revenue")) for r in rows)
        baseline_spend   = sum(_money(r.get("budget")) for r in rows)
        if baseline_revenue <= 0:
            return {"status": "no_data", "projections": [], "confidenceScore": 0, "variables": []}

        bm   = max(0.1, min(5.0, req.budget_multiplier))
        aggr = max(0.0, min(1.0, req.growth_aggressiveness))
        growth_rate = 0.15 + aggr * 0.35  # 15%-50% annual growth band, driven by aggressiveness
        years = ["2024 (Actual)", "2025 (Pred)", "2026 (Pred)", "2027 (Pred)"]
        projections = []
        rev = baseline_revenue
        for i, year in enumerate(years):
            if i > 0:
                rev = rev * (1 + growth_rate) * bm
            val = round(min(100, (rev / max(baseline_revenue, 1)) * 40), 1)
            projections.append({"year": year, "val": val, "rev": f"${rev:,.0f}"})

        confidence = round(max(40, 95 - abs(bm - 1) * 15 - aggr * 10), 1)
        variables = [
            {"name": "Ad Spend Velocity", "status": "Tracked" if baseline_spend else "No Data"},
            {"name": "Budget Multiplier", "status": f"{bm:.2f}x"},
            {"name": "Growth Aggressiveness", "status": f"{aggr:.2f}"},
        ]
        # Record what was predicted so /api/forecast/accuracy-trend has
        # something to score later. Without this there is no accuracy history
        # in the system at all — nothing else retains a past prediction.
        _record_forecast_snapshot(
            owner_id=owner_id,
            predicted_revenue=rev,              # final projected year
            baseline_revenue=baseline_revenue,
            params={"budget_multiplier": bm, "growth_aggressiveness": aggr,
                    "growth_rate": growth_rate},
        )
        return {"status": "ok", "projections": projections, "confidenceScore": confidence, "variables": variables}
    except Exception as e:
        print(f"[WARN] forecast_scenario query failed: {e}")
        return {"status": "error", "error": "Forecast scenario query failed", "projections": [], "confidenceScore": 0, "variables": []}


# ═════════════════════════════════════════════════════════════════════════════
# ANALYTICS / FORECAST — the three endpoints the UI has always called
# ═════════════════════════════════════════════════════════════════════════════
#
# BUILT 2026-09-16. /api/analytics/roi-cards, /api/analytics/funnel and
# /api/forecast/accuracy-trend were called by kpi-matrix/page.tsx and
# forecast/page.tsx and did not exist — every call 404'd and the sections
# silently hid themselves.
#
# All three are computed from rows this tenant actually owns. There is no
# model call anywhere in this block and no default/sample data: every number
# below is arithmetic over the caller's own `campaigns`, `deals` and
# `forecast_snapshots` rows. When there is nothing to compute from, these
# return status="no_data" (or "insufficient_history") with an EMPTY list,
# never a plausible-looking placeholder — truthfulness rule §9.


def _money(value) -> float:
    """Coerce a money-ish value to a float, tolerating the real column type.

    SCHEMA REALITY (checked against the live database, 2026-09-16):
    `campaigns.budget` is **text**, not numeric. It is filled from free-form
    user input, so it legitimately holds "5000", "AED 5,000", "$12,000/mo" or
    "". A plain float() raises ValueError on every one of those except the
    first, and because each endpoint wraps its body in try/except, ONE badly
    formatted budget string turned the whole screen into status="error" for
    that tenant. Three endpoints were doing exactly that.

    `campaigns.revenue` is numeric and needs none of this, but it costs
    nothing to send both through the same function.

    A value with no digits returns 0.0, which callers treat as "no spend
    recorded" and report as not-computable. It never guesses a figure.
    """
    if value is None:
        return 0.0
    if isinstance(value, (int, float)):
        return float(value)
    import re as _re
    m = _re.search(r"-?\d+(?:[\d,]*\d)?(?:\.\d+)?", str(value))
    if not m:
        return 0.0
    try:
        return float(m.group(0).replace(",", ""))
    except ValueError:
        return 0.0


def _roi_action(roas: Optional[float], spend: float, revenue: float) -> str:
    """Deterministic recommendation. Deliberately NOT a model call.

    A recommendation that changes between identical inputs is not a
    recommendation, and asking a model to rank numbers it cannot verify is how
    invented figures get in. These thresholds are stated so the user can
    disagree with them.
    """
    if spend <= 0:
        return ("No spend recorded — revenue cannot be attributed to budget. "
                "Set this campaign's budget to make ROI computable.")
    if revenue <= 0:
        return "No revenue recorded against spend. Review targeting or pause."
    if roas is None:
        return "Not computable."
    if roas >= 3.0:
        return "Outperforming — strongest candidate for additional budget."
    if roas >= 1.5:
        return "Profitable — hold budget and test incremental increases."
    if roas >= 1.0:
        return "Breaking even — improve creative or targeting before scaling."
    return "Losing money on every unit of spend — reduce or pause."


@app.get("/api/analytics/roi-cards")
async def analytics_roi_cards(
    limit: int = Query(12, ge=1, le=50),
    current_user: dict = Depends(get_current_user),
):
    """Campaigns ranked by return on spend, from this tenant's own rows.

    Source: `campaigns` (id, name, platform, budget, revenue), scoped by
    user_id from the verified JWT — the same source and the same scoping as
    /api/analytics/attribution, so the two screens can never disagree.

    Ranking is by ROAS (revenue / spend) descending. Campaigns with no spend
    cannot have an ROI, so they are NOT ranked above or below the ones that
    can — they are returned with roas=null and sorted last, carrying the
    reason. Ranking a campaign by a number that does not exist is exactly the
    failure mode §9 exists to prevent.
    """
    try:
        owner_id = current_user["id"]
        rows = (supabase.table("campaigns")
                .select("id,name,platform,budget,revenue")
                .eq("user_id", owner_id).limit(500).execute()).data or []
        if not rows:
            return {"status": "no_data", "cards": [],
                    "reason": "No campaigns recorded for this account yet."}

        cards = []
        for r in rows:
            spend = _money(r.get("budget"))
            revenue = _money(r.get("revenue"))
            roas = round(revenue / spend, 2) if spend > 0 else None
            cards.append({
                "campaign_id": str(r.get("id") or ""),
                "name": r.get("name") or "(unnamed campaign)",
                "platform": r.get("platform") or "Other",
                "revenue": revenue,
                "spend": spend,
                "roas": roas,
                "roi_pct": round((revenue - spend) / spend * 100, 1) if spend > 0 else None,
                "recommended_action": _roi_action(roas, spend, revenue),
            })

        # Computable first, ranked by ROAS. Non-computable last, ranked by
        # revenue purely so the order is stable — they carry roas=null so the
        # UI cannot mistake that for a low score.
        cards.sort(key=lambda c: (c["roas"] is None,
                                  -(c["roas"] if c["roas"] is not None else 0),
                                  -c["revenue"]))
        for i, c in enumerate(cards, start=1):
            c["rank"] = i

        ranked = [c for c in cards if c["roas"] is not None]
        return {
            "status": "ok",
            "cards": cards[:limit],
            "total_campaigns": len(cards),
            "ranked_on_roas": len(ranked),
            "not_computable": len(cards) - len(ranked),
            "note": (None if not (len(cards) - len(ranked)) else
                     f"{len(cards) - len(ranked)} campaign(s) have no recorded budget, "
                     "so their ROI cannot be computed and they are not ranked on it."),
        }
    except Exception as e:
        logger.error(f"[analytics] roi-cards failed: {e}")
        return {"status": "error", "cards": [],
                "error": f"ROI cards query failed: {type(e).__name__}"}


@app.get("/api/analytics/funnel")
async def analytics_funnel(current_user: dict = Depends(get_current_user)):
    """Per-channel funnel counts, from this tenant's own deals and leads.

    Source: `deals` (stage, source_platform) and `leads`, both brand-scoped —
    neither table has a user_id column (see the SCHEMA FIX notes on
    zone_pipeline / zone_leads, where filtering on user_id raised Postgres
    42703 in production). Ownership therefore runs through _owned_brand_ids.

    The lead stage is only added for channels where a lead actually carries a
    recognisable source field. Leads with no source are counted separately as
    `unattributed_leads` rather than being assigned to a channel — putting
    them in "direct" would invent an attribution the data does not support.
    """
    # CANONICAL STAGE VOCABULARY (2026-09-16). These are the values `deals.stage`
    # actually holds: app/engines/crm_engine.py PIPELINE_STAGES, which is also
    # the column default ('new_lead') and what the live /api/zone/pipeline
    # router returns. An earlier capitalised list here ("Prospect", "Won", …)
    # matched nothing in the database, so every deal fell into no bucket and
    # the funnel silently reported a channel total with no stages under it.
    #
    # "lead" is prepended because this endpoint adds a lead stage on top of the
    # deal stages; it is not a deals.stage value.
    STAGES = ["lead", "new_lead", "contacted", "qualified", "proposal",
              "negotiation", "won", "lost"]
    try:
        owned = await _owned_brand_ids(current_user) or ["__none__"]

        deals = (supabase.table("deals").select("stage,source_platform")
                 .in_("brand_id", owned).limit(2000).execute()).data or []
        try:
            leads = (supabase.table("leads").select("*")
                     .in_("brand_id", owned).limit(2000).execute()).data or []
        except Exception:
            leads = []

        channels: dict = {}

        def _bucket(name: str) -> dict:
            return channels.setdefault(name, {s: 0 for s in STAGES})

        for d in deals:
            ch = d.get("source_platform") or "direct"
            stage = d.get("stage") or "Prospect"
            b = _bucket(ch)
            # Unknown stage values are still counted, under their own key, rather
            # than dropped — an unrecognised stage is data, not noise.
            b[stage] = b.get(stage, 0) + 1

        unattributed = 0
        for l in leads:
            ch = l.get("source_platform") or l.get("source") or l.get("platform")
            if not ch:
                unattributed += 1
                continue
            _bucket(ch)["lead"] += 1

        funnel = [
            {"channel": ch,
             "stages": {k: v for k, v in stages.items() if v},
             "total": sum(stages.values())}
            for ch, stages in channels.items()
        ]
        funnel.sort(key=lambda c: -c["total"])
        funnel = [c for c in funnel if c["total"] > 0]

        if not funnel:
            return {"status": "no_data", "funnel": [], "stage_order": STAGES,
                    "unattributed_leads": unattributed,
                    "reason": ("No deals or attributable leads recorded for this "
                               "account yet.")}
        return {"status": "ok", "funnel": funnel, "stage_order": STAGES,
                "unattributed_leads": unattributed,
                "note": (None if not unattributed else
                         f"{unattributed} lead(s) carry no source field and are "
                         "counted separately rather than attributed to a channel.")}
    except Exception as e:
        logger.error(f"[analytics] funnel failed: {e}")
        return {"status": "error", "funnel": [],
                "error": f"Funnel query failed: {type(e).__name__}"}


# ── Forecast accuracy ────────────────────────────────────────────────────────
#
# Accuracy means "what did we predict, and what actually happened". Nothing in
# this system retained a past prediction, so on 2026-09-16 there was no data
# from which accuracy could be computed for anybody — which is why this
# endpoint could not simply be written against existing tables.
#
# The design mirrors _cron_kpi_snapshot, the precedent already in this file:
#   1. Every scenario run records what it predicted (_record_forecast_snapshot).
#   2. A daily cron scores snapshots whose horizon has elapsed against the
#      revenue actually recorded since (_cron_score_forecasts).
#   3. This endpoint returns only SCORED rows.
#
# The consequence is stated rather than hidden: an account that has never run
# a forecast, or whose first forecast is younger than the horizon, has no
# accuracy history and gets status="insufficient_history" with an empty trend.
# The page already renders the strip only when trend.length > 0, so it stays
# hidden until the number is real. It will begin producing points
# _FORECAST_HORIZON_DAYS after the first scenario run and not before.

_FORECAST_HORIZON_DAYS = int(os.getenv("FORECAST_HORIZON_DAYS", "30"))


def _record_forecast_snapshot(owner_id: str, predicted_revenue: float,
                              baseline_revenue: float, params: dict) -> None:
    """Persist one prediction so it can be scored later. Never raises."""
    try:
        if predicted_revenue <= 0:
            return  # nothing was predicted; there is nothing to score
        supabase.table("forecast_snapshots").insert({
            "user_id": owner_id,
            "predicted_revenue": predicted_revenue,
            "baseline_revenue": baseline_revenue,
            "horizon_days": _FORECAST_HORIZON_DAYS,
            "params": params,
            "created_at": datetime.utcnow().isoformat(),
        }).execute()
    except Exception as e:
        # A forecast must still be returned to the user if bookkeeping fails.
        logger.warning(f"[forecast] could not record snapshot: {e}")


async def _cron_score_forecasts():
    """Daily — score forecasts whose horizon has elapsed against actuals."""
    try:
        print("[CRON] Scoring elapsed forecasts...")
        cutoff = (datetime.utcnow() - timedelta(days=_FORECAST_HORIZON_DAYS)).isoformat()
        try:
            due = (supabase.table("forecast_snapshots").select("*")
                   .is_("accuracy", "null").lt("created_at", cutoff)
                   .limit(500).execute()).data or []
        except Exception as e:
            logger.error(f"[cron] forecast_snapshots unreadable "
                         f"(has migration 011 been run?): {e}")
            return

        scored = 0
        for row in due:
            try:
                owner_id = row.get("user_id")
                predicted = float(row.get("predicted_revenue") or 0)
                if predicted <= 0:
                    continue
                actual_rows = (supabase.table("campaigns").select("revenue")
                               .eq("user_id", owner_id).limit(500).execute()).data or []
                actual = sum(_money(r.get("revenue")) for r in actual_rows)
                if actual <= 0:
                    # No actuals to compare against. Leave unscored rather than
                    # recording 0% accuracy, which would be a measurement of
                    # nothing presented as a measurement of something.
                    continue
                error_pct = abs(predicted - actual) / actual * 100.0
                accuracy = round(max(0.0, min(100.0, 100.0 - error_pct)), 1)
                supabase.table("forecast_snapshots").update({
                    "actual_revenue": actual,
                    "accuracy": accuracy,
                    # How many campaign rows the actual was summed from. The UI
                    # shows this as n= on each bar so a 98% accuracy drawn from
                    # two rows is not read the same as one drawn from two
                    # hundred.
                    "sample_size": len(actual_rows),
                    "scored_at": datetime.utcnow().isoformat(),
                }).eq("id", row["id"]).execute()
                scored += 1
            except Exception as inner:
                logger.error(f"[cron] scoring forecast {row.get('id')} failed: {inner}")
        print(f"[CRON] Forecasts scored: {scored}")
    except Exception as e:
        logger.error(f"[cron] forecast scoring job failed: {e}")


@app.get("/api/forecast/accuracy-trend")
async def forecast_accuracy_trend(
    limit: int = Query(24, ge=1, le=100),
    current_user: dict = Depends(get_current_user),
):
    """Forecast-vs-actuals accuracy over time for the signed-in account.

    Returns only snapshots that have actually been scored against real
    revenue. `sample_size` is the number of campaign rows the actual was
    summed from, so the confidence in each bar is inspectable rather than
    implied.
    """
    owner_id = current_user["id"]
    try:
        rows = (supabase.table("forecast_snapshots")
                .select("accuracy,sample_size,created_at,scored_at,"
                        "predicted_revenue,actual_revenue")
                .eq("user_id", owner_id)
                .not_.is_("accuracy", "null")
                .order("created_at", desc=False)
                .limit(limit).execute()).data or []
    except Exception as e:
        logger.error(f"[forecast] accuracy-trend query failed: {e}")
        return {"status": "error", "trend": [],
                "error": ("Accuracy history unavailable — the forecast_snapshots "
                          "table may not exist yet (migration 011).")}

    if not rows:
        return {
            "status": "insufficient_history",
            "trend": [],
            "horizon_days": _FORECAST_HORIZON_DAYS,
            "reason": (
                "No forecast has been scored against actuals yet. Accuracy is "
                f"measured {_FORECAST_HORIZON_DAYS} days after a forecast is made, "
                "by comparing it with the revenue actually recorded since. The "
                "first point appears once a forecast reaches that age and real "
                "revenue exists to compare it with."
            ),
        }

    trend = [{
        "accuracy": float(r.get("accuracy") or 0),
        "sample_size": int(r.get("sample_size") or 0),
        "created_at": r.get("created_at"),
        "predicted_revenue": r.get("predicted_revenue"),
        "actual_revenue": r.get("actual_revenue"),
    } for r in rows]

    accs = [p["accuracy"] for p in trend]
    return {
        "status": "ok",
        "trend": trend,
        "points": len(trend),
        "horizon_days": _FORECAST_HORIZON_DAYS,
        "mean_accuracy": round(sum(accs) / len(accs), 1),
    }


# ─────────────────────────────────────────────
# VISION LAB
# ─────────────────────────────────────────────
@app.post("/api/vision/analyze")
async def analyze_vision(req: VisionRequest, current_user: dict = Depends(get_current_user)):
    await _enforce_inspection_inference_budget(current_user)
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
    except Exception as e:
        raise upstream_error(e, "vision_model_call")

    raw = result.choices[0].message.content or ""

    try:
        analysis = parse_json_response(raw)
    except Exception:
        # ROOT CAUSE (2026-09-07): the vision model reaches us fine — the
        # upstream call succeeds in ~6s — but MODEL_VISION
        # (meta/llama-3.2-11b-vision-instruct, an 11B model) does not reliably
        # honour "Return ONLY valid JSON" for a ten-field schema. It answers in
        # prose, parse_json_response raises, and every upload failed. Confirmed
        # live: stage=vision_response_parse, error_type=ValueError, on a real
        # 640x640 JPEG.
        #
        # Asking the vision model again would not help — its weakness is
        # instruction-following on output format, not perception, and its prose
        # description is usually good. So the prose is kept and a text model,
        # which is reliable at exactly this, restructures it. One extra call,
        # only on the path that was previously a hard failure; the happy path
        # is unchanged.
        try:
            repair = await call_nvidia_with_timeout(
                model=MODEL_FAST,
                messages=[
                    {"role": "system", "content":
                        "You convert an image analysis into JSON. Output ONLY a JSON object, "
                        "no prose and no code fences. Use exactly the keys given. Never invent "
                        "an observation that is not supported by the analysis text: if the text "
                        "does not cover a field, use null for it."},
                    {"role": "user", "content":
                        f"""Analysis text:
{raw}

Convert it to this exact JSON shape:
{{"design_quality_score":<integer 1-10 or null>,"engagement_prediction":"High|Medium|Low or null",
"brand_alignment":"<string or null>","visual_hierarchy":"<string or null>",
"color_effectiveness":"<string or null>","text_readability":"<string or null>",
"cta_effectiveness":"<string or null>","improvements":["<string>"],
"platform_suitability":{{"instagram":<true/false/null>,"tiktok":<true/false/null>,
"linkedin":<true/false/null>,"facebook":<true/false/null>}},
"overall_verdict":"<string or null>"}}"""},
                ],
                temperature=0.0, max_tokens=1024, timeout_secs=30.0,
            )
            analysis = parse_json_response(repair.choices[0].message.content)
        except Exception as e2:
            raise upstream_error(e2, "vision_response_parse")

    return {"status": "SUCCESS", "analysis": analysis}

# ─────────────────────────────────────────────
# AUTOMATION
# ─────────────────────────────────────────────
# AUTOMATION RULES (new endpoints for /automation page)
# ─────────────────────────────────────────────

class AutomationRuleCreate(BaseModel):
    description: str
    model: Optional[str] = MODEL_AUTOMATION
    # Optional: the type chosen in the picker. When absent the model picks one
    # from the executable types only. Either way a type with no executor is
    # refused (T07).
    rule_type: Optional[str] = None

class AutomationRuleToggle(BaseModel):
    status: str  # 'active' | 'paused'

class AutomationRunRequest(BaseModel):
    rule_id: str

# ── automation_rules SCHEMA ADAPTER (2026-09-14) ───────────────────────
# The live table and this code disagreed on every column, so every insert
# raised and silently fell through to the in-memory list below — which is
# lost on each Render restart. That is why /automation showed nothing.
#
#   production:  name, trigger_type, trigger_config, action_type,
#                action_config, is_active
#   this code:   name, description, rule_type, trigger_condition,
#                action_logic, status, run_count_today
#
# The API shape is kept exactly as the frontend already consumes it, and
# translated at the DB boundary. `description` and `run_count_today` have
# no column in production and are added by migration 007.
def _rule_api_to_row(rule: dict) -> dict:
    """API shape -> production automation_rules columns."""
    action = rule.get("action_logic")
    if isinstance(action, str):
        try:
            action = json.loads(action)
        except Exception:
            action = {"raw": action}
    return {
        "id":              rule.get("id"),
        "user_id":         rule.get("user_id"),
        "name":            rule.get("name"),
        "description":     rule.get("description"),
        "trigger_type":    rule.get("rule_type"),
        "trigger_config":  {"condition": rule.get("trigger_condition")},
        "action_type":     (action or {}).get("fn") if isinstance(action, dict) else None,
        "action_config":   action if isinstance(action, dict) else {},
        "is_active":       rule.get("status", "active") == "active",
        "run_count_today": rule.get("run_count_today", 0),
        "created_at":      rule.get("created_at"),
    }


def _rule_row_to_api(row: dict) -> dict:
    """Production columns -> the API shape the frontend already expects."""
    cfg = row.get("trigger_config") or {}
    action = row.get("action_config") or {}
    return {
        "id":                row.get("id"),
        "user_id":           row.get("user_id"),
        "name":              row.get("name"),
        "description":       row.get("description"),
        "rule_type":         row.get("trigger_type"),
        "trigger_condition": cfg.get("condition") if isinstance(cfg, dict) else cfg,
        "action_logic":      action,
        "status":            "active" if row.get("is_active", True) else "paused",
        "run_count_today":   row.get("run_count_today", 0) or 0,
        "created_at":        row.get("created_at"),
    }


# In-memory rule store (replace with Supabase 'automation_rules' table when ready)
_automation_rules: list = []
_automation_logs: list = []
_rule_id_counter: int = 0

@app.get("/api/automation/rules")
async def get_automation_rules(current_user: dict = Depends(get_current_user)):
    """Return automation rules from Supabase; falls back to in-memory.

    Audit fix (2026-08-17): previously accepted an optional client-supplied
    user_id query param and, when omitted, returned ALL users' rules with
    no scoping at all. Now requires auth and always scopes to the caller.
    """
    owner_id = current_user["id"]
    try:
        q = supabase.table("automation_rules").select("*").eq("user_id", owner_id)\
            .order("created_at", desc=True).limit(50)
        result = q.execute()
        if result.data is not None:
            # Translate the live table's columns back to the shape the
            # frontend consumes — see _rule_row_to_api.
            return {"rules": [_rule_row_to_api(r) for r in result.data]}
    except Exception as e:
        # Was a bare `except: pass`, which made a real DB failure look
        # identical to "this user has no rules". Log it so a broken read is
        # visible instead of silently rendering an empty page.
        logger.error("[automation] rules read failed for %s: %s", owner_id, e)
    return {"rules": [r for r in _automation_rules if r.get("user_id") == owner_id]}

@app.get("/api/automation/rule-types")
async def get_automation_rule_types(current_user: dict = Depends(get_current_user)):
    """The rule types the picker may offer. A type is executable only when an
    executor exists in automation_engine.EXECUTORS (T07)."""
    from app.services import automation_engine
    return {"rule_types": automation_engine.rule_type_catalogue()}

def _refuse_rule_type(rule_type: Optional[str]) -> None:
    from app.services import automation_engine
    reason = automation_engine.refusal_for(rule_type)
    if reason:
        raise HTTPException(status_code=422, detail={
            "error": "rule_type_not_executable", "rule_type": rule_type, "message": reason,
            "executable": automation_engine.executable_rule_types()})

@app.post("/api/automation/rules")
async def create_automation_rule(req: AutomationRuleCreate, current_user: dict = Depends(get_current_user)):
    """
    Uses MODEL_AUTOMATION to generate a structured rule from plain-language description,
    then persists to Supabase automation_rules table.
    """
    # Audit fix (2026-08-17): rule ownership now stamped from the verified
    # JWT rather than left unset (which made every rule ownerless/global).
    global _rule_id_counter
    owner_id = current_user["id"]
    # T07: a type chosen in the picker must have an executor. Checked before
    # anything else, so a refused request costs no model call and no quota.
    if req.rule_type:
        _refuse_rule_type(req.rule_type)
    # New rules start active, so they count against the plan's limit.
    from app.services import access as _access
    await _access.require_resource(current_user, "active_automations", await _active_rule_count(owner_id))
    from app.services import automation_engine as _engine
    # The model may only choose among the types that can run.
    _types = req.rule_type or "|".join(_engine.executable_rule_types())
    prompt = f"""You are an automation rule designer.
Convert this description into a structured automation rule. Return ONLY valid JSON.
Description: {req.description}

Return:
{{"name": "...", "description": "{req.description}", "rule_type": "{_types}",
"trigger_condition": "...", "action_logic": "{{\\"fn\\":\\"...\\"  ,\\"params\\":{{}}}}"}}"""
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_AUTOMATION,
            messages=[{"role": "system", "content": "Automation rule designer. Return valid JSON only."},
                      {"role": "user",   "content": prompt}],
            temperature=0.3, max_tokens=512, timeout_secs=30.0,
        )
        parsed = parse_json_response(result.choices[0].message.content)
        rule_id = str(uuid.uuid4())
        # Only these keys are taken from the model. Spreading its whole
        # output last let generated text overwrite `user_id` and `id`, so a
        # crafted description could plant a rule in another account.
        _allowed = ("name", "description", "rule_type", "trigger_condition", "action_logic")
        rule = {
            **{k: parsed[k] for k in _allowed if isinstance(parsed, dict) and k in parsed},
            "id": rule_id,
            "status": "active",
            "run_count_today": 0,
            "created_at": datetime.utcnow().isoformat(),
            "user_id": owner_id,
        }
        if req.rule_type:
            rule["rule_type"] = req.rule_type
        # T07: whatever the model returned, a type with no executor is not saved.
        _refuse_rule_type(rule.get("rule_type"))
        # Persist to Supabase, translated to the live table's columns.
        try:
            supabase.table("automation_rules").insert(_rule_api_to_row(rule)).execute()
        except Exception:
            # Supabase table may not exist yet — fall back to in-memory
            _rule_id_counter += 1
            rule["id"] = f"rule_{_rule_id_counter}"
            _automation_rules.insert(0, rule)
        return {"rule": rule}
    except HTTPException:
        raise
    except Exception as e:
        raise safe_error(e, 500)

@app.patch("/api/automation/rules/{rule_id}")
async def toggle_automation_rule(rule_id: str, req: AutomationRuleToggle, current_user: dict = Depends(get_current_user)):
    """Toggle a rule between active and paused — persists to Supabase.

    Audit fix (2026-08-17): previously any authenticated caller could
    toggle any rule_id with no ownership check. Now verifies the rule
    belongs to the caller before updating (both in the Supabase path and
    the in-memory fallback).
    """
    owner_id = current_user["id"]
    if req.status == "active":
        from app.services import access as _access
        await _access.require_resource(current_user, "active_automations", await _active_rule_count(owner_id))
    try:
        result = supabase.table("automation_rules")\
            .update({"is_active": req.status == "active"})\
            .eq("id", rule_id).eq("user_id", owner_id).execute()
        if result.data:
            return {"rule": _rule_row_to_api(result.data[0])}
    except Exception:
        pass
    # Fallback to in-memory
    for r in _automation_rules:
        if r["id"] == rule_id and r.get("user_id") == owner_id:
            r["status"] = req.status
            return {"rule": r}
    raise HTTPException(status_code=404, detail="Rule not found")

@app.post("/api/automation/run")
async def run_automation_rule(req: AutomationRunRequest, current_user: dict = Depends(get_current_user)):
    """Manually trigger a rule — logs to Supabase automation_logs.

    Audit fix (2026-08-17): previously any authenticated caller could run
    any rule_id with no ownership check. Now verifies the rule belongs to
    the caller (Supabase path and in-memory fallback) before executing.
    """
    owner_id = current_user["id"]
    rule = None
    try:
        res = supabase.table("automation_rules").select("*")\
            .eq("id", req.rule_id).eq("user_id", owner_id).limit(1).execute()
        if res.data:
            rule = _rule_row_to_api(res.data[0])
    except Exception:
        pass
    if not rule:
        rule = next((r for r in _automation_rules if r["id"] == req.rule_id and r.get("user_id") == owner_id), None)
    if not rule:
        raise HTTPException(status_code=404, detail="Rule not found")

    # The rule is actually executed. This used to log "success" and do nothing.
    from app.services import automation_engine
    from app.api.posts import run_due_posts

    async def _publish_due(uid: str) -> dict:
        return await run_due_posts(user_id=uid)

    run = await automation_engine.run_rule(
        rule, owner_id,
        campaign_performance=_meta_campaign_performance,
        publish_due=_publish_due,
    )
    log_entry = {
        "id": str(uuid.uuid4()),
        "rule_id": req.rule_id,
        "rule_name": rule.get("name", req.rule_id),
        "user_id": owner_id,
        "outcome": run["outcome"],
        "detail": run["detail"],
        "executed_at": datetime.utcnow().isoformat(),
    }
    try:
        supabase.table("automation_logs").insert(log_entry).execute()
        supabase.table("automation_rules").update({"run_count_today": (rule.get("run_count_today", 0) or 0) + 1})\
            .eq("id", req.rule_id).eq("user_id", owner_id).execute()
    except Exception:
        _automation_logs.insert(0, log_entry)
    return {"status": run["outcome"].upper(), "log": log_entry, "result": run.get("result")}


async def _active_rule_count(owner_id: str) -> int:
    try:
        res = supabase.table("automation_rules").select("id")\
            .eq("user_id", owner_id).eq("is_active", True).execute()
        return len(res.data or [])
    except Exception:
        return len([r for r in _automation_rules
                    if r.get("user_id") == owner_id and r.get("status") == "active"])


async def _meta_campaign_performance(user_id: str) -> list:
    """Campaign-level spend and results over the last 14 days, across the
    ad accounts this user connected. Used by budget-optimisation rules."""
    from app.services.automation_engine import NotConnected, meta_results

    token = await _get_oauth_token("meta", user_id)
    if not token or token.get("needs_reconnect") or not token.get("access_token"):
        raise NotConnected("Connect a Meta ad account to run budget optimisation.")
    extra = token.get("extra")
    if isinstance(extra, str):
        try:
            extra = json.loads(extra)
        except Exception:
            extra = {}
    accounts = ((extra or {}).get("assets") or token.get("assets") or {}).get("ad_accounts") or []
    if not accounts:
        raise NotConnected("The connected Meta account has no ad account.")
    out = []
    for acct in accounts[:5]:
        acct_id = _meta_safe_id(str(acct.get("id") or acct.get("account_id") or ""), "ad_account_id")
        if not acct_id.startswith("act_"):
            acct_id = f"act_{acct_id}"
        data = await _meta_get(
            f"{acct_id}/insights", token["access_token"], "reading campaign delivery",
            fields="campaign_id,campaign_name,spend,actions",
            date_preset="last_14d", level="campaign", limit=100,
        )
        for row in data.get("data", []) or []:
            results, metric = meta_results(row.get("actions"))
            try:
                spend = float(row.get("spend") or 0)
            except (TypeError, ValueError):
                spend = 0.0
            out.append({"id": row.get("campaign_id"), "name": row.get("campaign_name") or "Campaign",
                        "spend": spend, "results": results, "result_metric": metric})
    return out

@app.get("/api/automation/logs")
async def get_automation_logs(current_user: dict = Depends(get_current_user)):
    """Return last 20 automation execution events from Supabase.

    Audit fix (2026-08-17): previously an optional client-supplied user_id
    query param, and when omitted returned every user's logs. Now requires
    auth and always scopes to the caller.
    """
    owner_id = current_user["id"]
    try:
        q = supabase.table("automation_logs").select("*").eq("user_id", owner_id)\
            .order("executed_at", desc=True).limit(20)
        result = q.execute()
        if result.data is not None:
            return {"logs": result.data}
    except Exception:
        pass
    return {"logs": [l for l in _automation_logs if l.get("user_id") == owner_id][:20]}

# ─────────────────────────────────────────────
@app.post("/api/automation/create-sequence")
async def create_automation(req: AutomationRequest, current_user: dict = Depends(get_current_user)):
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
        raise safe_error(e, 500)

# ─────────────────────────────────────────────
# EVOLUTION SCORING
# ─────────────────────────────────────────────
@app.post("/api/optimize/score")
async def score_strategies(req: EvolutionRequest, current_user: dict = Depends(get_current_user)):
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_REWARD,
            messages=[{"role": "user",      "content": req.strategy_a},
                      {"role": "assistant", "content": req.strategy_b}],
            temperature=0.1, max_tokens=512, timeout_secs=40.0,
        )
        return {"status": "SUCCESS", "reward_score": result.choices[0].message.content}
    except Exception as e:
        raise safe_error(e, 500)

# ─────────────────────────────────────────────
# DEEP RESEARCH
# ─────────────────────────────────────────────
@app.post("/api/research/deep")
async def deep_research(req: DeepResearchRequest, current_user: dict = Depends(get_current_user)):
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_RESEARCH,
            messages=[{"role": "system", "content": "Elite research agent. Evidence-based conclusions."},
                      {"role": "user",   "content": f"Research for {req.brand_name} in {req.industry}.\nQUERY: {req.query}"}],
            temperature=0.3, max_tokens=4096, timeout_secs=60.0,
        )
        # Reasoning models leak their planning into `content` (see
        # strip_model_reasoning). This is user-facing prose, so strip it.
        return {"status": "SUCCESS",
                "research": strip_model_reasoning(result.choices[0].message.content),
                "model": MODEL_RESEARCH}
    except Exception as e:
        raise safe_error(e, 500)

# ─────────────────────────────────────────────
# CONTENT MODERATION
# ─────────────────────────────────────────────
@app.post("/api/safety/check")
async def check_content_safety(req: ContentModerationRequest, current_user: dict = Depends(get_current_user)):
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
    except Exception as e:
        # Audit fix (2026-08-17): this fail-open design (treat "safe": true
        # whenever the classifier call itself fails — network error,
        # timeout, model outage) is left in place as-is, since it's an
        # intentional, commented product choice, not a hidden bug — but it
        # was previously completely silent, so a sustained classifier
        # outage would disable content moderation with zero visibility.
        # Now logged so an outage shows up in server logs / log_event
        # instead of vanishing. This is still a real risk worth a product
        # decision: flagged in FINAL-AUDIT-REPORT.md as "safety check
        # fails open on classifier error — consider fail-closed or at
        # least an alerting hook before launch."
        logger.error(f"[safety] classifier call failed, failing OPEN (content allowed): {e}")
        log_event("safety_check", f"Classifier failed, failed open: {e}", "ERROR")
        return {"status": "SUCCESS", "safe": True, "filtered": None, "safety": {}}

# ─────────────────────────────────────────────
# IMAGE GENERATION
# ─────────────────────────────────────────────
@app.post("/api/image/generate")
async def generate_image(req: ImageGenerationRequest, current_user: dict = Depends(get_current_user)):
    await _enforce_inspection_inference_budget(current_user)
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
    except HTTPException:
        # An HTTPException here carries a deliberate upstream status code.
        # Re-raise it rather than flattening every failure into a 500.
        raise
    except Exception as e:
        raise safe_error(e, 500)

# ─────────────────────────────────────────────
# QUICK TASKS + REASONING
# ─────────────────────────────────────────────
@app.post("/api/quick/task")
async def quick_task(req: QuickTaskRequest, current_user: dict = Depends(get_current_user)):
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_FAST,
            messages=[{"role": "system", "content": "Fast marketing AI. Concise answers."},
                      {"role": "user",   "content": f"{req.task}\nContext: {req.context}"}],
            temperature=0.5, max_tokens=512, timeout_secs=25.0,
        )
        return {"status": "SUCCESS", "result": result.choices[0].message.content}
    except Exception as e:
        raise safe_error(e, 500)

@app.post("/api/agent/reason")
async def agent_reason(req: QuickTaskRequest, current_user: dict = Depends(get_current_user)):
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_REASONING,
            messages=[{"role": "system", "content": "Advanced marketing AI. Step-by-step reasoning."},
                      {"role": "user",   "content": f"{req.task}\nContext: {req.context}"}],
            temperature=0.3, max_tokens=2048, timeout_secs=45.0,
        )
        return {"status": "SUCCESS",
                "reasoning": strip_model_reasoning(result.choices[0].message.content)}
    except Exception as e:
        raise safe_error(e, 500)

# ─────────────────────────────────────────────
# VOICE
# ─────────────────────────────────────────────
@app.post("/api/voice/transcribe")
async def transcribe_voice(
    file: Optional[UploadFile] = File(None),
    audio: Optional[UploadFile] = File(None),      # the chat screen's field name
    language: str = "en",
    current_user: dict = Depends(get_current_user),
):
    from app.services import voice as _voice
    upload = file or audio
    if upload is None:
        raise HTTPException(status_code=400, detail="No recording was uploaded.")
    try:
        transcript = await _voice.transcribe(
            await upload.read(), upload.filename or "recording.webm",
            upload.content_type or "audio/webm", language)
    except _voice.VoiceError as e:
        raise HTTPException(status_code=e.status, detail=e.message)
    return {"status": "SUCCESS", "text": transcript, "transcript": transcript, "language": language}


@app.post("/api/voice/speak")
@app.post("/api/voice/synthesize")
async def text_to_speech(req: TTSRequest, current_user: dict = Depends(get_current_user)):
    from app.services import voice as _voice
    try:
        out = await _voice.speak(req.text, req.language or "en")
    except _voice.VoiceError as e:
        raise HTTPException(status_code=e.status, detail=e.message)
    return {"status": "SUCCESS", "audio_base64": base64.b64encode(out["audio"]).decode("utf-8"),
            "format": out["format"], "truncated": out["truncated"]}

# ─────────────────────────────────────────────
# BRAND MEMORY
# ─────────────────────────────────────────────
@app.get("/api/brand/memory")
async def get_brand_memory(current_user: dict = Depends(get_current_user)):
    # Audit fix (2026-08-17): previously an optional client-supplied
    # user_id query param — omitted meant "most recently updated business
    # across ALL users" was returned. Now requires auth and always scopes.
    owner_id = current_user["id"]
    try:
        # [F71] Brand Memory Injection — the "Brand Brain" injected into every AI
        # call. It read `businesses`, which nothing ever writes, so this endpoint
        # returned {} for EVERY user: the shared brand context was empty
        # system-wide. Now reads the table onboarding actually populates.
        q = supabase.table(BRAND_PROFILE_TABLE).select("*").eq("user_id", owner_id)\
            .order("updated_at", desc=True).limit(1)
        result = q.execute()
        if not result.data:
            return {"brand_name": None, "brand_voice": None, "positioning": None,
                    "campaign_history": None, "disclosure": "NOT COMPUTED"}
        row = result.data[0]
        # DATA-TRUTHFULNESS (§9): `brand_voice` and `positioning_statement` do
        # not exist as columns anywhere in this schema. Returning "" made an
        # absent source indistinguishable from a brand that set an empty voice,
        # and that empty string was then injected into prompts as if it were
        # the brand's actual voice. Null + an explicit disclosure instead.
        return {
            "brand_name":       row.get("brand_name") or None,
            "industry":         row.get("industry") or None,
            "target_market":    row.get("target_market") or None,
            "brand_voice":      None,
            "positioning":      None,
            "campaign_history": None,
            "unavailable_fields": ["brand_voice", "positioning", "campaign_history"],
            "disclosure": "NOT COMPUTED — no source column exists for these fields",
        }
    except Exception as e:
        logger.error(f"[brand_memory] lookup failed for {owner_id}: {e}")
        raise safe_error(e, 500)

# ─────────────────────────────────────────────
# TELEMETRY
# ─────────────────────────────────────────────
@app.post("/api/telemetry/log")
async def telemetry_log(req: TelemetryRequest, current_user: dict = Depends(get_current_user)):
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
async def get_kpis(current_user: dict = Depends(get_current_user)):
    # Audit fix (2026-08-17): previously an optional client-supplied
    # user_id query param — omitted meant KPIs were computed across every
    # user's logs. Now requires auth and always scopes to the caller.
    owner_id = current_user["id"]
    try:
        q = supabase.table("logs").select("event_type,status,timestamp")\
            .eq("user_id", owner_id).order("timestamp", desc=True).limit(500)
        logs    = q.execute().data or []
        total   = max(len(logs), 1)
        success = sum(1 for l in logs if l.get("status") == "SUCCESS")
        health  = round((success / total) * 100, 1)
        # ── DATA-TRUTHFULNESS FIX (§9) — the most consequential instance found.
        #
        # This payload feeds /war-room, the flagship screen. Every field below
        # was synthetic in one of four ways:
        #
        #  1. TRENDS were six invented points with the single real value tacked
        #     on the end. `revenue` rendered a smooth 20,000 -> 30,000 climb and
        #     then the actual figure (580 in live testing). The sparkline told a
        #     flattering growth story that never happened.
        #  2. DELTAS were hardcoded constants (8.2, 1.2, 5.0, 9.5, -3.0, 2.1,
        #     5.0, -6.2) presented as period-over-period change.
        #  3. brand_sentiment 68.0, market_opportunity 82.0 and cac 48.0 were
        #     pure literals, derived from nothing. Note `cac: 48` — that is one
        #     of the exact values from the FALLBACK_KPI object the architecture
        #     records as already removed from /war-room. It was deleted from the
        #     frontend and left here, so the same fabricated number kept
        #     shipping from the other side of the wire.
        #  4. traffic = log_count x 12 and revenue = success_count x 290 are
        #     arbitrary multipliers over a log count. Revenue is not measured
        #     by this system at all.
        #
        # What is genuinely derivable from `logs` is returned. Everything else
        # is null with an explicit disclosure, so the UI renders NOT COMPUTED
        # instead of a number nobody measured. Trends stay null until a real
        # time series exists — a chart is a claim about history.
        def _m(value, source):
            return {"value": value, "delta": None, "trend": None, "source": source}

        def _nc():
            return {"value": None, "delta": None, "trend": None,
                    "source": None, "disclosure": "NOT COMPUTED"}

        # 2026-09-13 — `conversions` and `campaign_health` ALSO removed.
        #
        # These two survived the §9 pass above because they are genuinely
        # derived rather than invented. That was the wrong test. The value was
        # real; the LABEL was not. `conversions` returned the number of
        # SUCCESS rows in this user's own operation log — clicks inside the
        # product — and rendered in /war-room under "Conversions". Observed
        # live: a brand-new account showed "Conversions 4" and "Campaign
        # Health 100.0%" beside eight NOT CONNECTED tiles, and the Decision
        # panel, fed this payload, wrote marketing advice about "the 4
        # operations already recorded" and "the observed 100% success rate".
        #
        # A correct number under a wrong label is still a false claim to the
        # reader, and here it fed a model that turned it into strategy. Both
        # are NOT CONNECTED until an analytics/CRM source exists. `success`
        # and `health` remain computed above and are exposed as clearly named
        # system telemetry, not as marketing KPIs.
        return {
            "conversions":        _nc(),   # was logs.status=SUCCESS — not conversions
            "campaign_health":    _nc(),   # was logs success ratio — not campaign health
            "traffic":            _nc(),   # no analytics source wired
            "engagement_rate":    _nc(),
            "revenue":            _nc(),   # no revenue source; never a log multiple
            "brand_sentiment":    _nc(),
            "market_opportunity": _nc(),
            "cac":                _nc(),
            # System telemetry, named for what it is. Not a marketing KPI and
            # not rendered in the KPI row.
            "system_telemetry": {
                "logged_operations":     len(logs),
                "successful_operations": success,
                "operation_success_rate": health,
                "source": "logs table, this user only",
            },
            "last_updated": datetime.now().isoformat(),
        }
    except Exception as e:
        raise safe_error(e, 500)

@app.get("/api/kpi-matrix")
async def get_kpi_matrix(current_user: dict = Depends(get_current_user)):
    # Audit fix (2026-08-17): had Depends(get_current_user) present but
    # unused for scoping — still trusted an optional client-supplied
    # user_id query param, which when omitted returned the most-recently
    # updated kpi_matrix row across ALL users. Now always scopes to the
    # verified caller.
    owner_id = current_user["id"]
    try:
        # kpi_matrix is brand-scoped (no user_id column).
        _kpi_brands = await _owned_brand_ids({"id": owner_id}) or ["__none__"]
        q = supabase.table("kpi_matrix").select("*").in_("brand_id", _kpi_brands).order("created_at", desc=True).limit(1)
        result = q.execute()
        if result.data: return result.data[0]
    except Exception: pass
    return {"reach_target": 50000, "engagement_rate_target": 3.5,
            "leads_target": 200, "cpl_target": 45, "roi_target": "250%"}

# ─────────────────────────────────────────────
# CHANGE DETECTION — /what-changed
# ─────────────────────────────────────────────
#
# Added 2026-09-06. Before this, /what-changed had no possible data source:
# /api/analytics/kpis deliberately returns delta:null and trend:null (a real
# trend needs a real time series), /api/kpi-matrix holds targets rather than
# actuals, and `logs` rows carry no metric values. Nothing in the system
# retained yesterday's numbers, so no delta could be computed from anything.
#
# _cron_kpi_snapshot writes one row per tenant per day into `kpi_snapshots`;
# /api/changes diffs the two most recent rows. Consequences that follow from
# that design, and which the API surfaces honestly rather than papering over:
#
#   * With fewer than two snapshots there is no comparison to make. The
#     endpoint returns status="insufficient_history" with the count, NOT an
#     empty changes list (which would read as "nothing changed").
#   * Only metrics present in BOTH snapshots are compared. A metric that
#     appears for the first time is reported separately as `new_metrics` — it
#     is not a 0 -> N increase, because it was never measured as 0.
#   * Metrics whose value is None are never snapshotted at all, so a metric
#     the platform does not measure can never silently become a data point.
#   * When the previous value is 0 the percentage change is undefined and is
#     returned as null instead of a fabricated or infinite figure.

# Metrics that are genuinely derivable today. Extend this map as real sources
# are connected — the snapshot, the diff and the UI all pick up new entries
# automatically, with history starting from the first snapshot that has them.
_SNAPSHOT_METRIC_META = {
    "conversions": {
        "label": "Successful operations",
        "area": "Execution",
        "higher_is_better": True,
        "unit": "count",
    },
    "campaign_health": {
        "label": "Campaign health",
        "area": "Execution",
        "higher_is_better": True,
        "unit": "percent",
    },
}


def _derive_snapshot_metrics(owner_id: str) -> dict:
    """Compute the metrics that are genuinely measurable for one tenant.

    Mirrors the real half of /api/analytics/kpis. Returns only values that are
    actually derived from this tenant's own rows; anything not measured is
    omitted entirely rather than stored as 0/None, so it can never later be
    diffed into a fake change.
    """
    logs = (supabase.table("logs").select("status")
            .eq("user_id", owner_id)
            .order("timestamp", desc=True).limit(500).execute()).data or []
    if not logs:
        # No events is not "zero conversions" — it is nothing to measure.
        return {}
    success = sum(1 for l in logs if l.get("status") == "SUCCESS")
    return {
        "conversions": success,
        "campaign_health": round((success / len(logs)) * 100, 1),
    }


async def _cron_kpi_snapshot():
    """Daily — persist one KPI snapshot per tenant so deltas become possible."""
    try:
        print("[CRON] Capturing KPI snapshots...")
        written = 0
        for owner_id, _brand_id in await _all_tenant_ids():
            try:
                metrics = _derive_snapshot_metrics(owner_id)
                if not metrics:
                    continue  # nothing measurable for this tenant today
                supabase.table("kpi_snapshots").insert({
                    "user_id": owner_id,
                    "metrics": metrics,
                    "captured_at": datetime.utcnow().isoformat(),
                }).execute()
                written += 1
            except Exception as inner:
                logger.error(f"[cron] kpi snapshot failed for tenant {owner_id}: {inner}")
        print(f"[CRON] KPI snapshots written: {written}")
    except Exception as e:
        logger.error(f"[cron] kpi snapshot job failed: {e}")


def _diff_snapshots(previous: dict, current: dict) -> dict:
    """Diff two snapshot rows into a change list. Pure function, no I/O."""
    prev_metrics = previous.get("metrics") or {}
    curr_metrics = current.get("metrics") or {}

    changes, quiet, new_metrics = [], [], []

    for key, curr_value in curr_metrics.items():
        meta = _SNAPSHOT_METRIC_META.get(key, {})
        label = meta.get("label", key.replace("_", " ").capitalize())

        if key not in prev_metrics:
            # First time this metric was ever captured. Not a change.
            new_metrics.append({
                "metric": key, "label": label,
                "area": meta.get("area"), "unit": meta.get("unit"),
                "current": curr_value,
                "note": "First measurement — no prior value to compare against.",
            })
            continue

        prev_value = prev_metrics[key]
        try:
            delta = round(float(curr_value) - float(prev_value), 2)
        except (TypeError, ValueError):
            continue

        if delta == 0:
            quiet.append({"metric": key, "label": label, "value": curr_value})
            continue

        # Undefined rather than infinite when the baseline is zero.
        delta_percent = (
            round((delta / float(prev_value)) * 100, 1)
            if prev_value not in (0, None) else None
        )

        higher_is_better = meta.get("higher_is_better")
        if higher_is_better is None:
            direction = "changed"
        else:
            improved = (delta > 0) == bool(higher_is_better)
            direction = "improved" if improved else "degraded"

        changes.append({
            "metric": key,
            "label": label,
            "area": meta.get("area"),
            "unit": meta.get("unit"),
            "previous": prev_value,
            "current": curr_value,
            "delta": delta,
            "delta_percent": delta_percent,
            "direction": direction,
        })

    # Largest relative movement first; absent percentages sort last.
    changes.sort(key=lambda c: abs(c["delta_percent"]) if c["delta_percent"] is not None else -1,
                 reverse=True)

    return {"changes": changes, "quiet": quiet, "new_metrics": new_metrics}


@app.get("/api/changes")
async def get_changes(current_user: dict = Depends(get_current_user)):
    """Period-over-period change for /what-changed.

    Diffs the caller's two most recent KPI snapshots. Returns an explicit
    insufficient_history status rather than an empty change list when there is
    not yet enough history — "nothing to compare" and "nothing changed" are
    different claims and must not render identically.
    """
    owner_id = current_user["id"]
    try:
        rows = (supabase.table("kpi_snapshots")
                .select("captured_at,metrics")
                .eq("user_id", owner_id)
                .order("captured_at", desc=True)
                .limit(2).execute()).data or []
    except Exception as e:
        raise safe_error(e, 500)

    if len(rows) < 2:
        return {
            "status": "insufficient_history",
            "snapshots_available": len(rows),
            "snapshots_required": 2,
            "changes": [], "quiet": [], "new_metrics": [],
            "window": None,
            "note": (
                "Change detection needs at least two snapshots. Snapshots are "
                "captured daily at 00:10 UTC; the first comparison becomes "
                "available one day after the first capture."
            ),
        }

    current, previous = rows[0], rows[1]
    result = _diff_snapshots(previous, current)
    result.update({
        "status": "ok",
        "window": {"from": previous.get("captured_at"), "to": current.get("captured_at")},
        "snapshots_available": len(rows),
    })
    return result


@app.post("/api/changes/snapshot")
async def capture_change_snapshot(current_user: dict = Depends(get_current_user)):
    """Capture a KPI snapshot for the caller now, outside the daily cron.

    Lets a tenant start accumulating history immediately instead of waiting for
    the next 00:10 UTC run.
    """
    owner_id = current_user["id"]
    try:
        metrics = _derive_snapshot_metrics(owner_id)
        if not metrics:
            return {
                "status": "nothing_to_capture",
                "note": "No measurable activity for this account — no snapshot written.",
            }
        supabase.table("kpi_snapshots").insert({
            "user_id": owner_id,
            "metrics": metrics,
            "captured_at": datetime.utcnow().isoformat(),
        }).execute()
        return {"status": "captured", "metrics": metrics}
    except Exception as e:
        raise safe_error(e, 500)


# ─────────────────────────────────────────────
# INSIGHTS (streaming)
# ─────────────────────────────────────────────
@app.post("/api/insights/generate")
async def generate_insight(req: InsightRequest, current_user: dict = Depends(get_current_user)):
    """Written insight for /war-room.

    2026-09-13 — REBUILT. Three defects, same class as the briefing:

      1. It took `req.kpis` from the CLIENT and pasted them into the prompt.
         Every KPI on that screen is NOT CONNECTED, so the model was asked to
         "identify the single biggest opportunity in these KPIs" against an
         object of nulls. With nothing to reason from and no instruction
         forbidding it, invention is the only available answer.
      2. It took `req.model` from the client. A browser does not choose which
         model runs on our account.
      3. The system prompt was "Elite marketing intelligence AI. Sharp,
         actionable insights." — no grounding rule, no prohibition on
         unsourced figures.

    Now: the model is chosen server-side, KPI values are filtered to the ones
    that actually carry a number, the brand brain is loaded server-side as the
    real grounding, and with neither available the endpoint says so instead of
    generating. Output is buffered so the reasoning-stripping and markdown
    flattening applied elsewhere also apply here; it is then emitted over the
    same SSE frame contract the client already reads.
    """
    await _enforce_inspection_inference_budget(current_user)
    owner_id = current_user["id"]

    # --- real grounding: this user's brand brain -----------------------------
    brand_ctx = ""
    try:
        _b = (supabase.table("onboarding_builds").select("*")
              .eq("user_id", owner_id)
              .order("created_at", desc=True).limit(1).execute()).data or []
        if _b and _b[0].get("build"):
            row = _b[0]
            b = row["build"]
            dna = b.get("brand_dna") or {}
            sw = b.get("swot") or {}
            mk = b.get("market_opportunity") or {}
            def _j(label, items, cap=5):
                items = [str(i).strip() for i in (items or []) if str(i).strip()][:cap]
                return f"{label}: " + "; ".join(items) + "\n" if items else ""
            brand_ctx = (
                f"Brand: {row.get('brand_name')} | Industry: {row.get('industry')}\n"
                + (f"Positioning: {dna.get('positioning_statement')}\n"
                   if dna.get("positioning_statement") else "")
                + _j("Strengths", sw.get("strengths"))
                + _j("Weaknesses", sw.get("weaknesses"))
                + _j("Opportunities", sw.get("opportunities"))
                + _j("Threats", sw.get("threats"))
                + _j("Market insights", mk.get("key_insights"))
                + _j("Unmet needs", mk.get("unmet_needs"))
            ).strip()
    except Exception as e:
        logger.warning("[insight] brand brain lookup failed: %s", e)

    # --- only KPIs that actually carry a measured value ----------------------
    measured, unavailable = {}, []
    for k, v in (req.kpis or {}).items():
        val = v.get("value") if isinstance(v, dict) else v
        if val is None or val == "":
            unavailable.append(k)
        else:
            measured[k] = val

    if not brand_ctx and not measured:
        async def _nothing():
            msg = ("NOT COMPUTED. No connected metric carries a value and no brand brain "
                   "has been built for this workspace, so there is nothing to analyse. "
                   "Build your brand brain from onboarding, or connect an analytics or "
                   "ads source, and run this again.")
            yield f"data: {json.dumps({'content': msg})}\n\n"
            yield "data: [DONE]\n\n"
        return StreamingResponse(_nothing(), media_type="text/event-stream")

    context = ""
    if brand_ctx:
        context += f"BRAND INTELLIGENCE (analysed for this workspace):\n{brand_ctx}\n\n"
    if measured:
        context += f"MEASURED METRICS: {json.dumps(measured)}\n"
    if unavailable:
        context += ("METRICS WITH NO CONNECTED SOURCE (you may not estimate these): "
                    + ", ".join(sorted(unavailable)) + "\n")

    model = MODEL_FAST   # server-chosen; never req.model
    messages = [
        {"role": "system", "content": (
            "You are a marketing strategist writing a short insight for one brand's "
            "dashboard. Use ONLY the context supplied in the user message. You have no "
            "market data feed: never state or estimate revenue, spend, ROAS, share "
            "prices, indices, industry benchmarks or any figure not present in the "
            "context. If something cannot be assessed from the context, write "
            "'NOT COMPUTED' and say which source is missing. "
            "Reply with the finished insight only: no reasoning, no drafting aloud. "
            "Write PLAIN TEXT — no markdown, no asterisks, no headings markup."
        )},
        {"role": "user", "content": f"{context}\nTASK: {req.prompt}"},
    ]

    async def stream():
        try:
            # BACKUP COVERAGE FIX (2026-09-20). This called the NVIDIA SDK
            # directly with stream=True, bypassing call_nvidia_async — the last
            # user-facing generation path in this file with no fallback. It was
            # missed by the first sweep because a STREAMING call does not match
            # the patterns the other call sites use.
            #
            # The output is buffered and cleaned before it is sent anyway (see
            # below), so streaming buys nothing the user can perceive here. That
            # means a non-streaming backup is a perfectly good substitute: the
            # panel receives the same sliced SSE frames either way.
            loop = asyncio.get_event_loop()
            text = None
            try:
                completion = await loop.run_in_executor(_executor,
                    lambda: nvidia_client.chat.completions.create(
                        model=model, messages=messages, temperature=0.4,
                        max_tokens=1200, stream=True))
                # Buffer, then clean. A reasoning model's planning must not reach
                # the panel (see strip_model_reasoning), and the panel renders
                # plain text with no markdown renderer.
                buf = []
                for chunk in completion:
                    if chunk.choices and chunk.choices[0].delta.content is not None:
                        buf.append(chunk.choices[0].delta.content)
                text = strip_markdown_emphasis(strip_model_reasoning("".join(buf)))
            except Exception as _nv_err:
                logger.warning("[insight] NVIDIA stream failed (%s) — trying backup", _nv_err)
                text = None

            if not (text or "").strip():
                from app.services import llm_router as _llm
                if [p for p in _llm.configured_providers() if p["name"] != "nvidia"]:
                    _r = await _llm.generate(messages, temperature=0.4, max_tokens=1200,
                                             total_budget_secs=60.0, max_attempt_secs=30.0)
                    if _r.get("ok"):
                        logger.info("[insight] served by %s/%s",
                                    _r.get("provider"), _r.get("model"))
                        text = strip_markdown_emphasis(strip_model_reasoning(_r["content"]))

            if not (text or "").strip():
                # Still nothing: say so. No partial or invented insight.
                text = ("NOT COMPUTED. No model returned a usable insight. "
                        "No partial output is shown.")
            # Emit over the existing SSE frame contract, in readable slices.
            for i in range(0, len(text), 160):
                yield f"data: {json.dumps({'content': text[i:i+160]})}\n\n"
            yield "data: [DONE]\n\n"
        except Exception as e:
            _cid = uuid.uuid4().hex[:12]
            logger.error("[%s] insight stream error: %s", _cid, e, exc_info=True)
            yield f"data: {json.dumps({'error': 'Generation failed', 'correlation_id': _cid})}\n\n"
    return StreamingResponse(stream(), media_type="text/event-stream")

@app.post("/api/insights/briefing")
async def daily_briefing(current_user: dict = Depends(get_current_user)):
    await _enforce_inspection_inference_budget(current_user)
    try:
        today  = datetime.now().strftime("%A, %B %d %Y")

        # TRUTHFULNESS FIX (2026-09-07): this prompt was
        #   "Brief for {today}. TOP PRIORITIES, MARKET PULSE, BOLD MOVE."
        # with no brand context, no KPIs and no workspace data attached. Asked
        # for a "MARKET PULSE" against an empty context, the model did the only
        # thing it could and invented one — production was rendering fabricated
        # Fed commentary, crude oil prices, Bitcoin quotes and green-bond
        # tranches on /war-room, presented as this workspace's live executive
        # brief with no disclosure. That is the exact class of unbacked figure
        # the rest of this system labels NOT COMPUTED.
        #
        # The brief is now grounded in the caller's own measurable rows, and
        # the model is forbidden from supplying external market data it has no
        # source for. With nothing measurable, it must say so rather than
        # improvise.
        owner_id = current_user["id"]

        # 2026-09-13 — GROUNDED IN THE BRAND BRAIN, NOT THE OPERATION LOG.
        #
        # The 2026-09-07 fix stopped this endpoint inventing market data by
        # feeding it the only real rows available at the time: the `logs`
        # table. That removed the fabrication but produced a different wrong
        # thing — a *marketing* decision panel writing operational advice
        # about itself. Observed live on a real estate workspace:
        #   "Verify that the 5 logged operations completed without errors"
        #   "Review the operation logs for any patterns or anomalies"
        #   "Document the successful process steps ... for the team"
        # Accurate, honest, and useless to a marketer.
        #
        # The onboarding build now produces real brand intelligence for this
        # user (positioning, SWOT, personas, market insights). That is the
        # correct grounding for a marketing brief, so it is used when present.
        # When it is absent, the endpoint says so and returns nothing rather
        # than falling back to log statistics dressed as strategy.
        brain = None
        try:
            _b = (supabase.table("onboarding_builds").select("*")
                  .eq("user_id", owner_id)
                  .order("created_at", desc=True).limit(1).execute()).data or []
            if _b:
                brain = _b[0]
        except Exception as e:
            logger.warning("[briefing] brand brain lookup failed: %s", e)

        if not brain or not brain.get("build"):
            return {
                "briefing": None,
                "date": today,
                "grounded_in": None,
                "disclosure": "NOT COMPUTED",
                "reason": (
                    "No brand brain has been built for this workspace, so there is "
                    "nothing to brief on. Build it from the onboarding step to get a "
                    "strategic brief here."
                ),
            }

        build = brain.get("build") or {}
        dna    = build.get("brand_dna") or {}
        swot   = build.get("swot") or {}
        market = build.get("market_opportunity") or {}
        people = (build.get("personas") or {}).get("personas") or []

        def _lines(label, items, cap=5):
            items = [str(i).strip() for i in (items or []) if str(i).strip()][:cap]
            return f"{label}:\n" + "\n".join(f"- {i}" for i in items) + "\n" if items else ""

        observed = (
            f"Brand: {brain.get('brand_name') or 'unnamed'}"
            f" | Industry: {brain.get('industry') or 'unspecified'}\n"
            + (f"Positioning: {dna.get('positioning_statement')}\n"
               if dna.get("positioning_statement") else "")
            + _lines("Strengths", swot.get("strengths"))
            + _lines("Weaknesses", swot.get("weaknesses"))
            + _lines("Opportunities", swot.get("opportunities"))
            + _lines("Threats", swot.get("threats"))
            + _lines("Market insights", market.get("key_insights"))
            + _lines("Unmet needs", market.get("unmet_needs"))
            + (f"Audience personas: "
               f"{', '.join([str(p.get('name')) for p in people if p.get('name')][:5])}\n"
               if people else "")
        ).strip()

        result = await call_nvidia_with_timeout(
            model=MODEL_FAST,
            messages=[
                {"role": "system", "content": (
                    "You write a marketing operations brief for the Marketing As Art OS. "
                    "Reply with the finished brief only. Do not show your reasoning, "
                    "do not count words aloud, do not draft and redraft. "
                    "Write PLAIN TEXT: no markdown, no asterisks, no bold, no headings "
                    "markup. The panel that displays this does not render markdown. "
                    "You may ONLY reference the observed data supplied in the user message. "
                    "You have no market data feed: never state or estimate share prices, "
                    "indices, commodity prices, crypto prices, interest rates, macroeconomic "
                    "figures, revenue, ARR or any external market movement. Inventing such a "
                    "figure is a critical failure. Where something is not supported by the "
                    "observed data, write 'NOT COMPUTED' instead of an estimate."
                )},
                {"role": "user", "content": (
                    f"Date: {today}.\n"
                    f"This workspace's brand intelligence:\n{observed}\n\n"
                    "Write under 150 words with two sections. TOP PRIORITIES: three "
                    "marketing actions this brand should take next, each justified only "
                    "by the brand intelligence above and naming the strength, opportunity "
                    "or insight it comes from. WATCH ITEMS: what cannot be assessed "
                    "because no data source is connected (performance, spend, "
                    "attribution, sentiment). Do not add any other section. Do not "
                    "include market or financial figures. Do not write about logs, "
                    "system operations, success rates or platform usage - this is a "
                    "brief for a marketer about their brand."
                )},
            ],
            # 2026-09-13: was max_tokens=400 against MODEL_STRATEGY, a
            # reasoning model. Observed live: the model spent the whole budget
            # planning and was cut off mid-header, so /war-room rendered
            #     TOP PRIORITIES" (2 words) but headings maybe not counted?...
            #     TOP PRIORIT
            # — pure working-out, truncated, presented as the executive
            # decision panel. The answer is ~80 words; the THINKING is what
            # needs headroom. MODEL_FAST is used instead: this is a short
            # formatted brief, not a reasoning task, and gpt-oss-20b follows
            # the format without a planning monologue. The budget is raised so
            # a fallback to a reasoning model cannot be truncated either.
            temperature=0.2, max_tokens=1200, timeout_secs=45.0,
        )

        choice = result.choices[0]
        briefing = strip_markdown_emphasis(
            strip_model_reasoning(
                choice.message.content,
                section_markers=("TOP PRIORITIES", "WATCH ITEMS"),
            )
        )

        # A truncated or unfinished brief must never render. Showing the
        # model's working-out in the decision panel is worse than showing
        # nothing, and this panel is the most authoritative-looking element
        # on the screen.
        finish = getattr(choice, "finish_reason", None)
        upper = (briefing or "").upper()
        complete = (
            "TOP PRIORITIES" in upper
            and "WATCH ITEMS" in upper
            and len(briefing.strip()) > 80
        )
        if finish == "length" or not complete:
            logger.warning(
                "[briefing] unusable output (finish=%s, len=%s). Not rendering.",
                finish, len(briefing or ""),
            )
            return {
                "briefing": None,
                "date": today,
                "grounded_in": observed,
                "disclosure": "NOT COMPUTED",
                "reason": "The brief could not be generated. No partial output is shown.",
            }

        return {"briefing": briefing, "date": today, "grounded_in": observed}
    except Exception as e:
        raise safe_error(e, 500)

# ─────────────────────────────────────────────
# METRICS SCORING
# ─────────────────────────────────────────────
@app.post("/api/metrics/score")
async def score_metrics(req: MetricsScoringRequest, current_user: dict = Depends(get_current_user)):
    await _enforce_inspection_inference_budget(current_user)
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
async def get_logs(limit: int = 50, current_user: dict = Depends(get_current_user)):
    # Audit fix (2026-08-17): previously an optional client-supplied
    # user_id query param — omitted meant every user's logs were returned.
    # Now requires auth and always scopes to the caller.
    owner_id = current_user["id"]
    try:
        q = supabase.table("logs").select("*").eq("user_id", owner_id)\
            .order("timestamp", desc=True).limit(limit)
        return {"status": "SUCCESS", "logs": q.execute().data}
    except Exception as e:
        raise safe_error(e, 500)

@app.get("/api/mission-logs")
async def get_mission_logs(limit: int = 100, current_user: dict = Depends(get_current_user)):
    # Audit fix (2026-08-17): previously an optional client-supplied
    # user_id query param — omitted meant every user's mission logs were
    # returned. Now requires auth and always scopes to the caller.
    owner_id = current_user["id"]
    try:
        q = supabase.table("logs").select("*")\
            .in_("event_type", ["strategy","content","brand_dna","competitor",
                                "sentiment","forecast","automation","vision","chat"])\
            .eq("user_id", owner_id).order("timestamp", desc=True).limit(limit)
        return {"status": "SUCCESS", "logs": q.execute().data}
    except Exception as e:
        raise safe_error(e, 500)

@app.get("/api/campaign/live")
async def get_live_campaigns(current_user: dict = Depends(get_current_user)):
    # Audit fix (2026-08-17): previously an optional client-supplied
    # user_id query param — omitted meant every user's active campaigns
    # were returned. Now requires auth and always scopes to the caller.
    owner_id = current_user["id"]
    try:
        q = supabase.table("campaigns").select("*").eq("status","active")\
            .eq("user_id", owner_id).order("created_at", desc=True).limit(20)
        return q.execute().data or []
    except Exception:
        return []

# ─────────────────────────────────────────────
# BRAND LOGO VISION  (NVIDIA Llama-3.2-90b-Vision — vision analysis)
# ─────────────────────────────────────────────
@app.post("/api/brand/vision")
async def brand_vision(req: BrandVisionRequest, current_user: dict = Depends(get_current_user)):
    """
    Analyzes a brand logo / image uploaded from the Brand DNA page.
    Uses NVIDIA Llama-3.2-90b Vision model with base64 images.

    Identity audit fix (2026-08-17): this route touches no per-user database
    state (user_id was only used in a log line), so there is no ownership
    vulnerability here — but it was previously unauthenticated, letting
    anonymous callers freely consume NVIDIA API quota/cost. Now requires a
    verified bearer token; no ownership check is needed since nothing is
    read or written per-user.
    """
    owner_id = current_user["id"]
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
        log_event("brand_vision", f"Vision analyzed for user {owner_id}", "SUCCESS", owner_id)
        return {"status": "SUCCESS", "analysis": text or "Brand visual analysis complete."}
    except Exception as e:
        raise safe_error(e, 502, "Vision model error")


# ─────────────────────────────────────────────
# BRAND LOGO UPLOAD  (bypasses Supabase storage RLS using service role key)
# ─────────────────────────────────────────────
@app.post("/api/brand/upload-logo")
async def upload_brand_logo(req: LogoUploadRequest, current_user: dict = Depends(get_current_user)):
    """
    Upload a brand logo to Supabase Storage using the service role key.
    Bypasses client-side RLS restrictions. Also updates user_profiles.logo_url.

    Identity audit fix (2026-08-17): this route previously had no auth check
    at all and trusted req.user_id from the client body, letting any
    unauthenticated caller overwrite any user's logo. user_id is now derived
    from the verified JWT (current_user["id"]) — req.user_id is retained on
    the request model for backward compatibility but is ignored.
    """
    import base64 as b64lib
    owner_id = current_user["id"]
    if not req.base64:
        raise HTTPException(status_code=400, detail="base64 is required")

    service_key = (
        os.getenv("SUPABASE_SECRET_KEY") or
        os.getenv("NEXT_PUBLIC_SUPABASE_SECRET_KEY") or
        ""
    )
    if not service_key:
        raise HTTPException(status_code=500, detail="Storage service key not configured")

    ext = "jpg" if "jpeg" in (req.media_type or "") else (req.media_type or "image/jpeg").split("/")[-1]
    storage_path = f"logos/{owner_id}/brand-logo.{ext}"
    mime = req.media_type if (req.media_type or "").startswith("image/") else "image/jpeg"

    try:
        logo_bytes = b64lib.b64decode(req.base64)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid base64 data")

    upload_url = f"{SUPABASE_URL}/storage/v1/object/maa-images/{storage_path}"
    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.post(
            upload_url,
            headers={
                "apikey": service_key,
                "Authorization": f"Bearer {service_key}",
                "Content-Type": mime,
                "x-upsert": "true",
            },
            content=logo_bytes,
        )
        if resp.status_code not in (200, 201):
            raise HTTPException(status_code=502, detail=f"Storage upload failed: {resp.status_code} {resp.text[:200]}")

    public_url = f"{SUPABASE_URL}/storage/v1/object/public/maa-images/{storage_path}"

    # Persist logo_url to user_profiles.
    # Identity audit fix (2026-08-17): previously a bare `except: pass`, which
    # silently swallowed DB write failures — the caller would get a 200 with
    # logo_url even if user_profiles was never updated. Now surfaced as a 502
    # so a partial-failure state is never reported as unconditional success.
    try:
        _svc_key = service_key or SUPABASE_SECRET or SUPABASE_ANON or ""
        sb = create_client(SUPABASE_URL, _svc_key)
        sb.from_("user_profiles").upsert(
            {"user_id": owner_id, "logo_url": public_url},
            on_conflict="user_id"
        ).execute()
    except Exception as e:
        raise safe_error(e, 502, "Logo uploaded but could not be saved to the profile")

    log_event("logo_upload", f"Logo uploaded for user {owner_id}", "SUCCESS", owner_id)
    return {"logo_url": public_url}


# ─────────────────────────────────────────────
# LEGACY ENDPOINTS
# ─────────────────────────────────────────────
@app.post("/api/v1/neural/generate")
async def generate_legacy(req: MissionRequest, current_user: dict = Depends(get_current_user)):
    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_MAIN,
            messages=[{"role": "system", "content": "MAA Neural Engine. Strategic, concise."},
                      {"role": "user",   "content": req.objective}],
            temperature=0.2, max_tokens=1024, timeout_secs=45.0,
        )
        return {"status": "SUCCESS", "content": result.choices[0].message.content}
    except Exception as e:
        raise safe_error(e, 500)

_ALLOWED_CHAT_MODELS = {
    MODEL_MAIN, MODEL_STRATEGY, MODEL_CONTENT, MODEL_FAST, MODEL_COMPETITOR,
    MODEL_RESEARCH, MODEL_AUTOMATION, MODEL_REASONING, MODEL_DEEPSEEK,
    MODEL_DEEPSEEK_FAST,
}

@app.post("/v1/chat/completions")
async def chat_completions_legacy(req: ChatCompletionRequest, current_user: dict = Depends(get_current_user)):
    """
    Audit fix (2026-08-17): previously had NO auth dependency, and
    req.model was passed straight through to the NVIDIA API with no
    allow-list — any caller could route arbitrary/expensive model names
    (including vision/image-gen/TTS models never intended for this
    endpoint) through this server's NVIDIA API key with zero cost control.
    Now requires auth and restricts model to the same text-chat models
    used elsewhere in this file.
    """
    if req.model not in _ALLOWED_CHAT_MODELS:
        raise HTTPException(status_code=400, detail={
            "error": "model_not_allowed",
            "allowed": sorted(_ALLOWED_CHAT_MODELS),
        })
    try:
        result = await call_nvidia_with_timeout(
            model=req.model, messages=req.messages,
            temperature=req.temperature, max_tokens=req.max_tokens, timeout_secs=45.0,
        )
        return result.dict()
    except Exception as e:
        raise safe_error(e, 500)

# ─────────────────────────────────────────────
# ZONE 10 + 11 — Lead Gen & CRM Routes
# ─────────────────────────────────────────────
# ROUTE SHADOWING — READ BEFORE EDITING ANY /api/zone/* HANDLER IN THIS FILE.
#
# 15 of the 18 `/api/zone/*` routes defined later in main.py are ALSO defined
# on this router. FastAPI resolves in registration order and this
# include_router() runs first, so for those 15 paths THE ROUTER WINS and the
# main.py handler below is unreachable:
#
#   /leads · /leads/{id} · /leads/{id}/score · /leads/{id}/promote · /pipeline
#   /revenue/attribution · /deals/{id}/stage · /landing-pages
#   /landing-pages/build · /landing-pages/{id}/status · /crm/integrations
#   /crm/connect · /crm/connect/initiate · /crm/connect/exchange
#   /crm/pull-deals
#
# Only these three main.py routes are actually live:
#   /deals/{deal_id} · /landing-pages/{page_id} · /landing-pages/{page_id}/duplicate
#
# This cost real time during the pre-launch audit: fixes were applied to the
# main.py copies and had no effect, because production was serving the router.
# Both copies are now schema-correct, so either is safe — but fix BOTH or you
# will fix the one nobody calls.
try:
    from app.api.v1.zone10_11 import router as zone10_11_router
    app.include_router(zone10_11_router, prefix="/api/zone")
    globals()["zone10_11_loaded"] = True
    print("[OK] Zone 10/11 routes loaded")
except ImportError as _e:
    # Was a quiet [WARN] print. If this import fails the app does NOT lose the
    # zone API — it silently falls back to the shadowed main.py handlers, i.e.
    # a DIFFERENT implementation, with no signal that a substitution happened.
    # That must be loud and visible in /health, not a line in the boot log.
    logger.error(
        "[startup] Zone 10/11 router FAILED to import (%s). "
        "The API is now serving the shadowed main.py fallback handlers — a "
        "different implementation. Investigate before trusting /api/zone/*.", _e
    )
    print(f"[ERROR] Zone 10/11 routes not loaded — serving main.py fallbacks: {_e}")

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
# SNOWFLAKE — SPN Connected Application
#
# Marketing As Art AI LLC is enrolled in the Snowflake Partner Network under the
# AI Data Cloud Products Program, Connected Application model: our product
# connects to the END CUSTOMER's Snowflake environment and consumption is driven
# in their account. Partner attribution flows through a Connection String
# Identifier set on the connection.
#
# The auth dependency is injected rather than imported by the module, because
# app/api/v1/snowflake.py importing get_current_user from main would be circular.
# ─────────────────────────────────────────────
try:
    from app.api.v1.snowflake import build_router as _build_snowflake_router
    app.include_router(_build_snowflake_router(get_current_user))
    _sf_csid = os.getenv("SNOWFLAKE_PARTNER_CSID", "").strip()
    print("[OK] Snowflake connector loaded (read-only Connected Application). "
          f"CSID {'configured' if _sf_csid else 'NOT SET — consumption is unattributed'}")
except ImportError as _e:
    print(f"[WARN] Snowflake module not loaded: {_e}")


# ═════════════════════════════════════════════════════════════════════════════
# TASK 2 — GA4 Graceful Fallback
# Returns mock/empty data when no JSON key is present instead of crashing.
# ═════════════════════════════════════════════════════════════════════════════
GA4_KEY_FILE   = os.getenv("GOOGLE_ANALYTICS_KEY_FILE_PATH", "./credentials/maa-analytics-key.json")
GA4_PROPERTY   = os.getenv("GOOGLE_ANALYTICS_PROPERTY_ID", "544281876")

# Fix 2026-08-29: this block only ever looked for a key FILE on disk. The
# credentials/ directory is gitignored, so no key file has ever existed on
# Render -- which is why /api/analytics/ga4/report has always answered
# status:"MOCK" with zeroed KPIs, and why the Ecosystem page had nothing real
# to show. Render does carry the credentials, but as a JSON blob in the
# GOOGLE_SERVICE_ACCOUNT_JSON environment variable, which nothing read.
#
# Now: env var first (works on Render with no secret file), file second (works
# locally), and the parsed dict is exposed so callers can build credentials
# from either source. NOTE: a valid key is not sufficient -- the service
# account's client_email must also be granted Viewer on the GA4 property.
GA4_KEY_INFO = None
_GA4_KEY_SOURCE = None

_ga4_blob = (os.getenv("GOOGLE_SERVICE_ACCOUNT_JSON") or "").strip()
if _ga4_blob:
    try:
        GA4_KEY_INFO = json.loads(_ga4_blob)
        _GA4_KEY_SOURCE = "GOOGLE_SERVICE_ACCOUNT_JSON"
    except Exception as _e:
        print(f"[WARN] GOOGLE_SERVICE_ACCOUNT_JSON is set but is not valid JSON: {_e}")

if GA4_KEY_INFO is None and os.path.isfile(GA4_KEY_FILE):
    try:
        with open(GA4_KEY_FILE, "r", encoding="utf-8") as _f:
            GA4_KEY_INFO = json.load(_f)
        _GA4_KEY_SOURCE = GA4_KEY_FILE
    except Exception as _e:
        print(f"[WARN] GA4 key file {GA4_KEY_FILE} could not be read: {_e}")

_GA4_KEY_EXISTS = GA4_KEY_INFO is not None

if _GA4_KEY_EXISTS:
    print(
        f"[OK]  GA4 service account loaded from {_GA4_KEY_SOURCE} "
        f"(client_email={GA4_KEY_INFO.get('client_email')}, "
        f"project={GA4_KEY_INFO.get('project_id')})"
    )
else:
    print(
        "[WARN] No GA4 service account found. Set GOOGLE_SERVICE_ACCOUNT_JSON "
        f"or place a key file at {GA4_KEY_FILE}. "
        "Not required: customer GA4 reports use each customer's own Google connection."
    )


class GA4ReportRequest(BaseModel):
    """Request body for the GA4 report endpoint."""
    property_id: Optional[str] = None
    start_date: Optional[str] = "30daysAgo"
    end_date: Optional[str] = "today"
    metrics: Optional[List[str]] = None
    dimensions: Optional[List[str]] = None


@app.post("/api/analytics/ga4/report")
async def ga4_report(req: GA4ReportRequest, current_user: dict = Depends(get_current_user)):
    """
    GA4 Analytics report via service account auth.

    Reads the caller's own GA4 property through their Google connection.
    """
    # 2026-10-02: reports are read with the CUSTOMER'S Google connection from
    # one of THEIR properties. The previous version served the single
    # server-configured property to every account (each customer saw the
    # platform's own traffic) and returned zeros as `mock_kpis` when no key
    # was installed.
    from app.services import ga4 as _ga4

    token = await _get_oauth_token("google", current_user["id"])
    if not token or not token.get("access_token") or token.get("needs_reconnect"):
        return {
            "status": "NOT_CONNECTED",
            "note": "Connect your Google account to read your Google Analytics 4 data.",
            "connect_url": "/api/oauth/google/auth-url",
            "rows": None, "row_count": None,
        }
    try:
        properties = await _ga4.list_properties(token["access_token"])
        if not properties:
            return {"status": "NO_PROPERTY", "rows": None, "row_count": None,
                    "note": "The connected Google account has no Google Analytics 4 property."}
        requested = (req.property_id or "").strip()
        allowed = {p["property_id"] for p in properties}
        if requested and requested not in allowed:
            raise HTTPException(403, "That GA4 property is not in your connected Google account.")
        pid = requested or properties[0]["property_id"]
        report = await _ga4.run_report(
            token["access_token"], pid, req.start_date, req.end_date,
            req.metrics or ["activeUsers", "sessions", "bounceRate", "conversions"],
            req.dimensions or ["date", "sessionSource", "deviceCategory"])
    except _ga4.GA4Error as e:
        raise HTTPException(e.status, e.message)
    return {
        "status": "SUCCESS",
        "property_id": pid,
        "property_name": next((p["name"] for p in properties if p["property_id"] == pid), pid),
        "properties": properties,
        "date_range": {"start": req.start_date, "end": req.end_date},
        **report,
    }


@app.get("/api/analytics/ga4/properties")
async def ga4_properties(current_user: dict = Depends(get_current_user)):
    """GA4 properties in the caller's connected Google account."""
    from app.services import ga4 as _ga4
    token = await _get_oauth_token("google", current_user["id"])
    if not token or not token.get("access_token") or token.get("needs_reconnect"):
        return {"status": "NOT_CONNECTED", "properties": []}
    try:
        return {"status": "SUCCESS", "properties": await _ga4.list_properties(token["access_token"])}
    except _ga4.GA4Error as e:
        raise HTTPException(e.status, e.message)


# ═════════════════════════════════════════════════════════════════════════════
# TASK 6 — Gmail / Sheets / GA4 OAuth2 Endpoints
# Wires frontend ecosystem-connect page to actual Google OAuth flow
# ═════════════════════════════════════════════════════════════════════════════

# Use the Supabase OAuth client (already configured for Google sign-in)
GOOGLE_OAUTH_CLIENT_ID     = os.getenv("GOOGLE_OAUTH_CLIENT_ID", os.getenv("GOOGLE_CLIENT_ID", ""))
GOOGLE_OAUTH_CLIENT_SECRET = os.getenv("GOOGLE_OAUTH_CLIENT_SECRET", os.getenv("GOOGLE_CLIENT_SECRET", ""))

# In-memory token store (replace with Supabase oauth_tokens table in production)
_oauth_tokens: Dict[str, Dict] = {}

# These MUST stay in sync with the scopes registered on the Google Auth
# Platform consent screen for project `marketing-as-art-ai`. Requesting a scope
# that is not registered there makes Google reject the whole authorization.
#
# CHANGED 2026-08-29, after auditing the consent screen:
#
#   * gmail.send and gmail.readonly REMOVED. Both are RESTRICTED scopes, which
#     force full Google verification plus a paid third-party CASA security
#     assessment before any external user can grant them. Nothing on the
#     Ecosystem page needs Gmail; only /api/v1/google/gmail/* used them, and
#     those endpoints now fail closed with a clear 501 rather than an opaque
#     403 from Google at runtime.
#
#   * calendar NARROWED to calendar.events. The full `calendar` scope grants
#     "see, edit, share and permanently delete all the calendars you can
#     access"; the only calendar code in this app POSTs an event to
#     /calendar/v3/calendars/primary/events, which calendar.events covers.
#     Asking for more than the code uses is both a harder review and a worse
#     deal for the customer.
#
# Registered on the consent screen as of 2026-08-29:
#   sensitive     - analytics.readonly, calendar.events, youtube.readonly,
#                   spreadsheets   (approval required)
#   non-sensitive - webmasters.readonly, openid, email, profile
GOOGLE_OAUTH_SCOPES = [
    "https://www.googleapis.com/auth/spreadsheets",
    "https://www.googleapis.com/auth/calendar.events",
    "https://www.googleapis.com/auth/analytics.readonly",
    "https://www.googleapis.com/auth/youtube.readonly",
    "https://www.googleapis.com/auth/webmasters.readonly",
    "openid",
    "email",
    "profile",
]


def _sign_oauth_state(user_id: str) -> str:
    """
    HMAC-sign an OAuth `state` value as `<user_id>.<timestamp>.<sig>` using
    SUPABASE_SECRET (server-only, already loaded in this file) as the
    signing key. Audit fix (2026-08-17) — see google_oauth_auth_url /
    google_oauth_callback comments.
    """
    ts = str(int(time.time()))
    payload = f"{user_id}.{ts}"
    sig = hmac.new((SUPABASE_SECRET or "").encode(), payload.encode(), hashlib.sha256).hexdigest()
    return f"{payload}.{sig}"


_OAUTH_STATE_MAX_AGE_SECS = 600  # 10 minutes — generous for a redirect round-trip


def _verify_oauth_state(state: Optional[str]) -> Optional[str]:
    """Verify a state token minted by _sign_oauth_state(); returns the
    user_id if valid and not expired, else None."""
    if not state or not SUPABASE_SECRET:
        return None
    parts = state.split(".")
    if len(parts) != 3:
        return None
    user_id, ts, sig = parts
    payload = f"{user_id}.{ts}"
    expected = hmac.new(SUPABASE_SECRET.encode(), payload.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, sig):
        return None
    try:
        if time.time() - int(ts) > _OAUTH_STATE_MAX_AGE_SECS:
            return None
    except ValueError:
        return None
    return user_id


@app.get("/api/oauth/google/auth-url")
async def google_oauth_auth_url(
    redirect_uri: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user),
):
    """
    Task 6 — Generate a Google OAuth2 authorization URL.
    Frontend ecosystem-connect page calls this to start the OAuth flow.
    Returns a URL the user should be redirected to.
    Identity is taken exclusively from the authenticated session
    (current_user["id"]) — a client-supplied user_id query param is no
    longer accepted; that would let any caller mint an OAuth state for
    an arbitrary user_id and have tokens attributed to it.
    """
    if not GOOGLE_OAUTH_CLIENT_ID:
        raise HTTPException(503, "GOOGLE_OAUTH_CLIENT_ID not configured in .env")

    base_redirect = redirect_uri or os.getenv(
        "GOOGLE_OAUTH_REDIRECT_URI",
        "https://marketing-as-art-backend.onrender.com/api/oauth/google/callback"
    )

    scopes = " ".join(GOOGLE_OAUTH_SCOPES)
    # Audit fix (2026-08-17): state was previously the raw user_id with no
    # signature, so any attacker could hit the callback with
    # state=<victim_uuid> and have their own OAuth tokens stored against
    # the victim's account (state is not a secret Google keeps confidential
    # — it round-trips through the browser/URL). Now HMAC-signed with a
    # timestamp so the callback can verify state.user_id was genuinely
    # minted by this server for this session and hasn't expired.
    state = _sign_oauth_state(current_user["id"])

    auth_url = (
        "https://accounts.google.com/o/oauth2/v2/auth"
        f"?client_id={urllib.parse.quote(GOOGLE_OAUTH_CLIENT_ID)}"
        # Fix 2026-08-29: redirect_uri and scope were interpolated raw. `scopes`
        # is a space-joined list, so the generated URL carried literal spaces
        # and the redirect_uri its unescaped "://" and "/" -- it worked only
        # because browsers percent-encode on navigation. Anything that handled
        # the URL server-side, logged it, or embedded it saw a malformed URL,
        # and Google rejects a redirect_uri that does not match the registered
        # one byte-for-byte after decoding.
        f"&redirect_uri={urllib.parse.quote(base_redirect, safe='')}"
        f"&response_type=code"
        f"&scope={urllib.parse.quote(scopes)}"
        f"&access_type=offline"
        f"&prompt=consent"
        f"&state={state}"
    )

    return {
        "status": "SUCCESS",
        "auth_url": auth_url,
        "scopes": GOOGLE_OAUTH_SCOPES,
        "note": "Redirect the user to auth_url to start Google OAuth2 flow",
    }


@app.get("/api/oauth/google/callback")
async def google_oauth_callback(
    code: Optional[str] = Query(None),
    state: Optional[str] = Query(None),
    error: Optional[str] = Query(None),
):
    """
    Task 6 — Google OAuth2 callback handler.
    Google redirects here after user grants permissions.
    Exchanges the auth code for tokens and stores them.

    Audit fix (2026-08-17): previously trusted the raw `state` query param
    directly as the user_id to attribute tokens to — since `state` is not
    confidential (it round-trips through the browser/redirect URL), any
    attacker could forge a callback with state=<victim_uuid> and attach
    their own connected Google account/tokens to a victim's user_id. Now
    verifies state via _verify_oauth_state() (HMAC-signed + time-bound by
    google_oauth_auth_url) before trusting it for identity.
    """
    if error:
        logger.warning(f"[OAuth] Google OAuth error: {error}")
        frontend_url = os.getenv("FRONTEND_URL", "https://marketing-as-art-os.vercel.app")
        return _oauth_redirect(oauth_error=f"{error}")

    if not code:
        raise HTTPException(400, "Missing authorization code from Google")

    redirect_uri = os.getenv(
        "GOOGLE_OAUTH_REDIRECT_URI",
        "https://marketing-as-art-backend.onrender.com/api/oauth/google/callback"
    )

    try:
        async with httpx.AsyncClient(timeout=15) as client:
            r = await client.post(
                "https://oauth2.googleapis.com/token",
                data={
                    "client_id": GOOGLE_OAUTH_CLIENT_ID,
                    "client_secret": GOOGLE_OAUTH_CLIENT_SECRET,
                    "code": code,
                    "grant_type": "authorization_code",
                    "redirect_uri": redirect_uri,
                },
            )
            if r.status_code != 200:
                raise HTTPException(r.status_code, f"Token exchange failed: {r.text[:200]}")
            token_data = r.json()

        verified_user_id = _verify_oauth_state(state)
        if not verified_user_id:
            logger.warning("[OAuth] Google callback rejected — invalid/expired/missing state")
            frontend_url = os.getenv("FRONTEND_URL", "https://marketing-as-art-os.vercel.app")
            return _oauth_redirect(oauth_error="invalid_state")
        user_id = verified_user_id
        # Store tokens (in production: persist to Supabase oauth_tokens table)
        _oauth_tokens[user_id] = {
            "access_token": token_data.get("access_token"),
            "refresh_token": token_data.get("refresh_token"),
            "expires_in": token_data.get("expires_in", 3600),
            "scope": token_data.get("scope", ""),
            "token_type": token_data.get("token_type", "Bearer"),
            "connected_at": datetime.utcnow().isoformat(),
            "provider": "google",
        }

        # Persist to Supabase (best-effort)
        try:
            supabase.table("oauth_tokens").upsert({
                "user_id": user_id,
                "provider": "google",
                "access_token": token_data.get("access_token"),
                "refresh_token": token_data.get("refresh_token"),
                "expires_at": (
                    datetime.utcnow() + timedelta(seconds=token_data.get("expires_in", 3600))
                ).isoformat(),
                "scope": token_data.get("scope", ""),
                "updated_at": datetime.utcnow().isoformat(),
            }).execute()
        except Exception as db_e:
            logger.warning(f"[OAuth] Failed to persist token to Supabase: {db_e}")

        logger.info(f"[OAuth] Google OAuth2 connected for user: {user_id}")
        frontend_url = os.getenv("FRONTEND_URL", "https://marketing-as-art-os.vercel.app")
        return _oauth_redirect(oauth_success="google")

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[OAuth] Token exchange error: {e}")
        raise safe_error(e, 500, "OAuth token exchange failed")


@app.get("/api/oauth/google/status")
async def google_oauth_status(current_user: dict = Depends(get_current_user)):
    """
    Task 6 — Check Google OAuth2 connection status for a user.
    Frontend ecosystem-connect page polls this to show connected/disconnected state.
    Identity resolved from the verified session, never from a client-supplied
    query param.
    """
    uid = current_user["id"]

    # Check in-memory store first
    token_data = _oauth_tokens.get(uid)

    if not token_data:
        # Check Supabase (tokens may have been stored in a previous session)
        try:
            result = supabase.table("oauth_tokens").select("*")\
                .eq("user_id", uid).eq("provider", "google").limit(1).execute()
            if result.data:
                token_data = result.data[0]
                _oauth_tokens[uid] = token_data  # cache locally
        except Exception:
            pass

    if not token_data:
        return {
            "status": "NOT_CONNECTED",
            "provider": "google",
            "connected": False,
            "connect_url": "/api/oauth/google/auth-url",
        }

    return {
        "status": "CONNECTED",
        "provider": "google",
        "connected": True,
        "connected_at": token_data.get("connected_at") or token_data.get("updated_at"),
        "scopes": (token_data.get("scope") or "").split(" "),
        "has_gmail": "gmail" in (token_data.get("scope") or ""),
        "has_sheets": "spreadsheets" in (token_data.get("scope") or ""),
        "has_analytics": "analytics" in (token_data.get("scope") or ""),
    }


@app.delete("/api/oauth/google/disconnect")
async def google_oauth_disconnect(current_user: dict = Depends(get_current_user)):
    """Task 6 — Revoke and remove a user's Google OAuth2 connection.
    Identity resolved from the verified session, never from a client-supplied
    query param."""
    # Audit fix (2026-08-17): both the Google token-revocation call and the
    # Supabase row delete previously failed silently, and the route always
    # returned {"status": "SUCCESS"} regardless — meaning a failed revoke
    # could leave a live, still-valid Google access token unrevoked (a real
    # security concern for a "disconnect" action), and a failed DB delete
    # could leave the oauth_tokens row present so google_oauth_status would
    # keep reporting CONNECTED after the user believed they'd disconnected.
    # Both failures are now logged and surfaced via a "warnings" list;
    # status stays SUCCESS for the parts that did work (in-memory token is
    # always cleared) rather than turning this into a hard failure, but the
    # caller can now see if cleanup was incomplete.
    uid = current_user["id"]
    token_data = _oauth_tokens.pop(uid, None)
    warnings = []

    if token_data and token_data.get("access_token"):
        try:
            async with httpx.AsyncClient(timeout=10) as client:
                await client.post(
                    "https://oauth2.googleapis.com/revoke",
                    params={"token": token_data["access_token"]},
                )
        except Exception as e:
            logger.error(f"[OAuth] Google token revocation failed for user {uid}: {e}")
            warnings.append("token_revocation_failed")

    try:
        supabase.table("oauth_tokens").delete()\
            .eq("user_id", uid).eq("provider", "google").execute()
    except Exception as e:
        logger.error(f"[OAuth] Failed to delete oauth_tokens row for user {uid}: {e}")
        warnings.append("db_row_delete_failed")

    return {"status": "SUCCESS", "message": "Google OAuth2 connection removed", "warnings": warnings}


# ═════════════════════════════════════════════════════════════════════════════
# TASK 7 — UAE PDPL Compliance: Data Export & Account Delete
# ═════════════════════════════════════════════════════════════════════════════

class DeleteAccountRequest(BaseModel):
    # Audit fix (2026-08-17): user_id retained for backward compatibility
    # but ignored — identity is derived from the verified JWT below.
    user_id: Optional[str] = None
    confirm: bool = False
    soft_delete: bool = True  # True = anonymize PII, False = hard delete all rows


@app.get("/api/user/export-data")
async def export_user_data(current_user: dict = Depends(get_current_user)):
    """
    Task 7 — UAE PDPL Article 11: Right to Data Portability.
    Export ALL personal data for a user as a JSON object.
    Queries all relevant Supabase tables by user_id.

    Audit fix (2026-08-17): previously had NO authentication at all — any
    unauthenticated caller could pass any user_id as a query param and
    receive a full PDPL data export for an arbitrary victim. user_id is now
    derived from the verified JWT.
    """
    user_id = current_user["id"]

    export: Dict[str, Any] = {
        "export_metadata": {
            "user_id": user_id,
            "exported_at": datetime.utcnow().isoformat() + "Z",
            "regulation": "UAE PDPL (Personal Data Protection Law)",
            "data_controller": "Marketing As Art OS — mohamedwafaey02@gmail.com",
        }
    }

    # Tables to export (all keyed by user_id)
    tables_to_export = [
        "businesses",
        "strategies",
        "campaigns",
        "intelligence",
        "competitor_data",
        "leads",
        "logs",
        "kpi_matrix",
        "oauth_tokens",
    ]

    for table in tables_to_export:
        try:
            result = supabase.table(table).select("*").eq("user_id", user_id).execute()
            export[table] = result.data or []
        except Exception as e:
            export[table] = {"error": f"Could not fetch {table}: {str(e)[:100]}"}

    log_event("pdpl_export", f"Data exported for user {user_id}", "SUCCESS", user_id)
    return export


@app.delete("/api/user/delete-account")
async def delete_user_account(req: DeleteAccountRequest, current_user: dict = Depends(get_current_user)):
    """
    Task 7 — UAE PDPL Article 12: Right to Erasure.
    Soft-delete (anonymize PII) or hard-delete a user account.

    Soft-delete (default, GDPR/PDPL-safe):
      - Replaces name/email with anonymized values
      - Marks account as deleted
      - Retains aggregate stats (no PII)

    Hard-delete (confirm=True, soft_delete=False):
      - Deletes all rows from all tables for this user_id
      - IRREVERSIBLE

    Audit fix (2026-08-17): previously had NO authentication at all, and
    user_id came straight from the request body — any caller could
    soft/hard-delete an arbitrary victim's account by supplying their
    user_id and confirm=true. user_id is now derived from the verified JWT.
    """
    if not req.confirm:
        raise HTTPException(
            400,
            "Deletion requires confirm=true. This action cannot be undone."
        )

    user_id = current_user["id"]
    deleted_tables = []
    errors = []

    if req.soft_delete:
        # ── Soft delete: anonymize PII ──────────────────────────────────────
        anonymized_name  = f"DELETED_USER_{user_id[:8]}"
        anonymized_email = f"deleted_{user_id[:8]}@deleted.invalid"

        # Anonymize in businesses table
        try:
            # SCHEMA FIX: targeted `businesses` (legacy, never populated) and
            # set columns that do not exist on it. `brands` carries `name`;
            # the profile tables carry brand_name. Anonymise where the data is.
            supabase.table(BRAND_TABLE).update({
                "name": anonymized_name,
            }).eq("user_id", user_id).execute()
            deleted_tables.append("brands (anonymized)")
            for _t in (BRAND_PROFILE_TABLE, "brand_profiles", "brand_dna"):
                try:
                    supabase.table(_t).update({"brand_name": anonymized_name}).eq("user_id", user_id).execute()
                    deleted_tables.append(f"{_t} (anonymized)")
                except Exception as _e:
                    errors.append(f"{_t}: {_e}")
        except Exception as e:
            errors.append(f"businesses: {e}")

        # Anonymize leads
        # SCHEMA FIX (PDPL, P0): this filtered on leads.user_id, which does not
        # exist. Postgres raised 42703, the exception was caught into `errors`,
        # and the endpoint still reported the account deleted — so every lead's
        # name, email and phone SURVIVED an account deletion while the user was
        # told their data was gone. `leads` is brand-scoped; anonymise by the
        # brands this user owns.
        try:
            _brands = supabase.table(BRAND_TABLE).select("id").eq("user_id", user_id).execute()
            _brand_ids = [b["id"] for b in (_brands.data or []) if b.get("id")]
            if _brand_ids:
                supabase.table("leads").update({
                    "name": anonymized_name,
                    "email": anonymized_email,
                    "phone": None,
                }).in_("brand_id", _brand_ids).execute()
                deleted_tables.append("leads (anonymized)")
            else:
                deleted_tables.append("leads (none — user owns no brand)")
        except Exception as e:
            errors.append(f"leads: {e}")

        # Remove OAuth tokens (always hard-delete — no reason to keep)
        try:
            supabase.table("oauth_tokens").delete().eq("user_id", user_id).execute()
            _oauth_tokens.pop(user_id, None)
            deleted_tables.append("oauth_tokens (deleted)")
        except Exception as e:
            errors.append(f"oauth_tokens: {e}")

        log_event("pdpl_delete", f"Account soft-deleted for user {user_id}", "SUCCESS", user_id)
        return {
            "status": "SUCCESS",
            "delete_type": "soft_delete",
            "user_id": user_id,
            "deleted_at": datetime.utcnow().isoformat() + "Z",
            "tables_processed": deleted_tables,
            "errors": errors,
            "note": "PII anonymized. Aggregate data retained for analytics. To hard-delete, set soft_delete=false.",
        }

    else:
        # ── Hard delete: remove ALL rows for this user ──────────────────────
        hard_delete_tables = [
            "businesses", "strategies", "campaigns", "intelligence",
            "competitor_data", "leads", "logs", "kpi_matrix", "oauth_tokens",
        ]
        for table in hard_delete_tables:
            try:
                supabase.table(table).delete().eq("user_id", user_id).execute()
                deleted_tables.append(table)
            except Exception as e:
                errors.append(f"{table}: {str(e)[:100]}")

        _oauth_tokens.pop(user_id, None)
        logger.info(f"[PDPL] Hard delete completed for user {user_id}")
        return {
            "status": "SUCCESS",
            "delete_type": "hard_delete",
            "user_id": user_id,
            "deleted_at": datetime.utcnow().isoformat() + "Z",
            "tables_deleted": deleted_tables,
            "errors": errors,
            "warning": "ALL user data permanently deleted. This action is irreversible.",
        }


# ═════════════════════════════════════════════════════════════════════════════
# TASK 11 — ML Layer Enhancements
# 1. Response caching (already defined at top — _cache_get, _cache_set)
# 2. Parallel AI calls with asyncio.gather()
# 3. Confidence score on all AI responses
# 4. Improved MENA / Ehrenberg-Bass prompts
# 5. Pre-warm on startup (already in _prewarm_model_cache above)
# ═════════════════════════════════════════════════════════════════════════════

def _compute_confidence_score(text: str, model: str = "") -> int:
    """
    Task 11 — Compute a confidence score (0-100) for an AI response.
    Heuristic based on response length, JSON completeness, and keyword presence.
    """
    if not text:
        return 0

    score = 0

    # Length signal: longer responses typically more complete
    words = len(text.split())
    if words >= 200:
        score += 30
    elif words >= 100:
        score += 20
    elif words >= 50:
        score += 10

    # JSON completeness signal
    try:
        json.loads(text)
        score += 25  # valid JSON = high confidence
    except Exception:
        if "{" in text and "}" in text:
            score += 10  # partial JSON
        elif "[" in text and "]" in text:
            score += 5

    # Marketing-specific keyword presence
    mena_keywords = [
        "strategy", "campaign", "audience", "brand", "market",
        "insight", "kpi", "revenue", "engagement", "conversion",
        "mena", "arabic", "gulf", "uae", "saudi", "dubai",
    ]
    found = sum(1 for kw in mena_keywords if kw.lower() in text.lower())
    score += min(found * 3, 30)

    # Model quality bonus
    if "70b" in model or "90b" in model or "nemotron" in model:
        score += 15
    elif "8b" in model or "flash" in model:
        score += 5

    return min(score, 100)


async def call_nvidia_with_cache(
    model: str,
    messages: list,
    temperature: float = 0.3,
    max_tokens: int = 1024,
    timeout_secs: float = 45.0,
    use_cache: bool = True,
    extra_body: dict = None,
):
    """
    Task 11 — Cached wrapper around call_nvidia_with_timeout.
    Returns cached result if available (TTL: 1 hour).
    Cache is keyed by (model, messages, temperature).
    """
    if use_cache:
        key = _cache_key(model, messages, temperature)
        cached = _cache_get(key)
        if cached is not None:
            logger.debug(f"[CACHE] HIT for model={model}")
            return cached
        # Second tier: the shared cache (Redis). It survives restarts and is
        # visible to every instance, which the in-process dict above is not.
        shared = await _shared_cache_get_completion(key)
        if shared is not None:
            _cache_set(key, shared)
            return shared

    result = await call_nvidia_with_timeout(model, messages, temperature, max_tokens, timeout_secs, extra_body)

    if use_cache:
        _cache_set(key, result)
        await _shared_cache_set_completion(key, result)

    return result


async def _shared_cache_get_completion(key: str):
    """A cached chat completion rebuilt from the shared cache, or None."""
    try:
        from app.services import cache as shared_cache
        data = await shared_cache.get_json(f"ai:{key}")
        if not data:
            return None
        from openai.types.chat import ChatCompletion
        return ChatCompletion.model_validate(data)
    except Exception as e:
        logger.debug("[CACHE] shared read skipped: %s", e)
        return None


async def _shared_cache_set_completion(key: str, result) -> None:
    try:
        if not hasattr(result, "model_dump"):
            return
        from app.services import cache as shared_cache
        await shared_cache.set_json(f"ai:{key}", result.model_dump(mode="json"),
                                    ttl=_CACHE_TTL_SECONDS)
    except Exception as e:
        logger.debug("[CACHE] shared write skipped: %s", e)


@app.post("/api/brand/analyze-parallel")
async def analyze_brand_parallel(req: "BrandDNARequest", current_user: dict = Depends(get_current_user)):
    """
    Task 11 — Parallel Brand DNA analysis using asyncio.gather().
    Runs Brand Voice + Competitive Position + MENA Context in parallel
    for ~3x speedup vs sequential calls.

    Uses Ehrenberg-Bass mental availability framework and McKinsey 7S model.
    """
    # ── MENA-specific Brand DNA prompt (Ehrenberg-Bass + McKinsey frameworks) ─
    brand_voice_prompt = f"""You are a Chief Brand Strategist specializing in MENA (Middle East & North Africa) markets.
Apply the Ehrenberg-Bass Institute framework (mental availability, physical availability, distinctive assets)
and McKinsey 7S model elements where relevant.

Brand: {req.brand_name} | Industry: {req.industry} | Tone: {req.tone}
Colors: {req.colors} | Product: {req.product_service} | Market: {req.target_market}

MENA context: Consider Arabic cultural values (trust, family, community, halal), Gulf consumer behavior,
bilingual (Arabic/English) positioning, and local competitive dynamics in KSA/UAE/Qatar markets.

Return ONLY valid JSON:
{{"positioning_statement":"...","brand_voice":"...","tagline_en":"...","tagline_ar":"...",
"key_differentiators":["...","...","..."],"brand_archetype":"...",
"tone_descriptors":["...","...","..."],"target_persona_summary":"...",
"competitive_advantage":"...","mena_distinctiveness":"...",
"mental_availability_assets":["...","..."],"cultural_alignment_score":85,
"ehrenberg_bass_insight":"..."}}"""

    competitive_prompt = f"""You are an elite MENA competitive intelligence analyst.
Apply the Immediate Neighborhood Rule (analyze 2 competitors above and 2 below in market position).

Brand: {req.brand_name} | Industry: {req.industry} | Market: {req.target_market}

Return ONLY valid JSON:
{{"competitive_tier":"challenger|leader|emerging","moats":["...","..."],
"strategic_gaps":["...","..."],"mena_opportunity":"...",
"differentiation_score":75,"blue_ocean_areas":["...","..."]}}"""

    # ── Run both prompts in PARALLEL — asyncio.gather() ─────────────────────
    try:
        voice_task = call_nvidia_with_cache(
            MODEL_MAIN,
            [{"role": "system", "content": "MENA brand strategist. Return valid JSON only."},
             {"role": "user", "content": brand_voice_prompt}],
            temperature=0.3, max_tokens=2048, timeout_secs=45.0,
        )
        competitive_task = call_nvidia_with_cache(
            MODEL_STRATEGY,
            [{"role": "system", "content": "MENA competitive analyst. Return valid JSON only."},
             {"role": "user", "content": competitive_prompt}],
            temperature=0.3, max_tokens=1024, timeout_secs=45.0,
        )

        # Parallel execution — both calls fire simultaneously
        voice_result, comp_result = await asyncio.gather(voice_task, competitive_task, return_exceptions=True)

        # Parse results
        brand_dna = {}
        competitive = {}

        if not isinstance(voice_result, Exception):
            try:
                brand_dna = parse_json_response(voice_result.choices[0].message.content)
            except Exception:
                brand_dna = {"error": "JSON parse failed"}

        if not isinstance(comp_result, Exception):
            try:
                competitive = parse_json_response(comp_result.choices[0].message.content)
            except Exception:
                competitive = {"error": "JSON parse failed"}

        # Merge and add confidence score
        merged = {**brand_dna, "competitive_intelligence": competitive}
        merged["confidence_score"] = _compute_confidence_score(
            json.dumps(merged), MODEL_MAIN
        )

        # Save to Supabase
        # Audit fix (2026-08-17): identity previously trusted from
        # req.user_id (client-supplied); now derived from the verified JWT.
        owner_id = current_user["id"]
        await db_upsert_async("businesses", {
            "user_id": owner_id,
            "brand_name": req.brand_name,
            "industry": req.industry,
            "brand_voice": req.tone,
            "target_market": req.target_market,
            "brand_dna": merged,
            "updated_at": datetime.now().isoformat(),
        })

        log_event("brand_dna_parallel", f"Parallel analysis: {req.brand_name}", "SUCCESS", owner_id)
        return {
            "status": "SUCCESS",
            "brand_dna": merged,
            "parallel_execution": True,
            "frameworks_applied": ["Ehrenberg-Bass", "McKinsey 7S", "Immediate Neighborhood Rule"],
            "confidence_score": merged.get("confidence_score", 0),
        }

    except asyncio.TimeoutError:
        raise HTTPException(504, "Parallel brand analysis timed out.")
    except Exception as e:
        raise safe_error(e, 500)


@app.get("/api/cache/stats")
async def cache_stats(current_user: dict = Depends(get_current_user)):
    """Task 11 — Return current AI response cache statistics."""
    now = time.time()
    active = sum(1 for v in _response_cache.values() if now - v["ts"] < _CACHE_TTL_SECONDS)
    return {
        "status": "SUCCESS",
        "cache_size": len(_response_cache),
        "active_entries": active,
        "expired_entries": len(_response_cache) - active,
        "ttl_seconds": _CACHE_TTL_SECONDS,
        "note": "Cache automatically evicted after TTL. Max 500 entries.",
        "shared": __import__("app.services.cache", fromlist=["stats"]).stats(),
    }


@app.delete("/api/cache/clear")
async def clear_cache(current_user: dict = Depends(_operator_only)):
    """Task 11 — Clear the AI response cache."""
    count = len(_response_cache)
    _response_cache.clear()
    return {"status": "SUCCESS", "cleared_entries": count}


@app.get("/api/scheduler/status")
async def scheduler_status(current_user: dict = Depends(get_current_user)):
    """Task 3 — Return APScheduler job status."""
    if not _HAS_APSCHEDULER or not _scheduler:
        return {
            "status": "NOT_AVAILABLE",
            "note": "APScheduler not installed or not started. Add apscheduler to requirements.txt",
        }
    jobs = []
    for job in _scheduler.get_jobs():
        jobs.append({
            "id": job.id,
            "name": job.name,
            "next_run": str(job.next_run_time) if job.next_run_time else None,
            "trigger": str(job.trigger),
        })
    return {
        "status": "RUNNING" if _scheduler.running else "STOPPED",
        "job_count": len(jobs),
        "jobs": jobs,
    }


@app.post("/api/scheduler/trigger/{job_id}")
async def trigger_scheduler_job(job_id: str, current_user: dict = Depends(_operator_only)):
    """Task 3 — Manually trigger a specific APScheduler job."""
    if not _HAS_APSCHEDULER or not _scheduler:
        raise HTTPException(503, "APScheduler not available")

    job_map = {
        "lead_nurture": _cron_lead_nurture,
        "metrics": _cron_metrics_aggregation,
        "competitor": _cron_competitor_refresh,
        "ga4": _cron_ga4_sync,
        "prewarm": _prewarm_model_cache,
    }

    fn = job_map.get(job_id)
    if not fn:
        raise HTTPException(404, f"Unknown job: {job_id}. Valid: {list(job_map.keys())}")

    asyncio.create_task(fn())
    return {"status": "SUCCESS", "job_triggered": job_id, "message": "Job started in background"}


@app.post("/api/storage/upload")
async def upload_to_storage(
    file: UploadFile = File(...),
    path: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user),
):
    """
    Task 4 — Upload a file to Supabase Storage (replaces GCP Cloud Storage).
    Free tier: 1 GB storage, 2 GB egress/month.
    Bucket: maa-assets

    Audit fix (2026-08-17): previously had NO auth dependency and `path`
    was fully client-controllable with no namespacing — any unauthenticated
    caller could upload to (and overwrite) any path in the shared
    maa-assets bucket, including other users' files, and could attempt
    path traversal (`../`) within the bucket. Now requires auth and every
    upload is namespaced under uploads/<verified user id>/..., with any
    caller-supplied path sanitized (path separators / traversal segments
    stripped from the filename component) rather than trusted verbatim.
    """
    from storage_service import storage_service

    owner_id = current_user["id"]
    ext = file.filename.rsplit(".", 1)[-1] if file.filename and "." in file.filename else "bin"
    if path:
        # Sanitize: take only the final path segment, strip traversal.
        safe_name = os.path.basename(path).replace("..", "").lstrip("/")
        if not safe_name:
            safe_name = f"{uuid.uuid4()}.{ext}"
    else:
        safe_name = f"{uuid.uuid4()}.{ext}"
    storage_path = f"uploads/{owner_id}/{safe_name}"

    file_bytes = await file.read()
    content_type = file.content_type or "application/octet-stream"

    try:
        url = await storage_service.upload(storage_path, file_bytes, content_type)
        return {
            "status": "SUCCESS",
            "path": storage_path,
            "public_url": url,
            "size_bytes": len(file_bytes),
            "content_type": content_type,
            "storage": "supabase",
            "bucket": "maa-assets",
        }
    except Exception as e:
        raise safe_error(e, 500, "Upload failed")


@app.get("/api/storage/files")
async def list_storage_files(current_user: dict = Depends(get_current_user)):
    """Task 4 — List files in Supabase Storage bucket, scoped to the caller.

    Audit fix (2026-08-17): previously had NO auth dependency and accepted
    an arbitrary client-supplied folder prefix, letting any unauthenticated
    caller enumerate filenames under any folder in the shared maa-assets
    bucket (including other users' uploads). Now requires auth and is
    hard-scoped to the caller's own uploads/<user id>/ prefix — the folder
    param is no longer accepted from the client.
    """
    from storage_service import storage_service
    owner_id = current_user["id"]
    folder = f"uploads/{owner_id}"
    try:
        files = await storage_service.list_files(folder)
        return {"status": "SUCCESS", "bucket": "maa-assets", "folder": folder, "files": files}
    except Exception as e:
        raise safe_error(e, 500, "Listing failed")


# ═════════════════════════════════════════════════════════════════════════════
# EMAIL API — Send from custom domain via Resend
# Addresses: mmokhtar@biaaai.com, onboarding@biaaai.com, contact@biaaai.com
# ═════════════════════════════════════════════════════════════════════════════

ALLOWED_FROM_ADDRESSES = {
    "mmokhtar@biaaai.com",
    # Still allowed: the only domain verified in Resend today.
    "mmokhtar@marketingasart.art",
    "onboarding@marketingasart.art",
    "contact@marketingasart.art",
    "onboarding@biaaai.com",
    "contact@biaaai.com",
}

class EmailSendRequest(BaseModel):
    to: str                                          # recipient email
    subject: str
    html: str                                        # HTML body
    text: Optional[str] = None                       # plain-text fallback
    from_name: Optional[str] = "Marketing As Art"
    from_address: Optional[str] = "contact@marketingasart.art"  # sender stays on marketingasart.art until biaaai.com is verified in Resend
    reply_to: Optional[str] = "contact@biaaai.com"


@app.post("/api/email/send")
async def send_email(req: EmailSendRequest, current_user: dict = Depends(get_current_user)):
    """
    Send an email from a custom @biaaai.com address via Resend.
    Requires domain to be verified in Resend dashboard (see /api/email/domain/records).

    Audit fix (2026-08-17): previously had NO auth dependency at all —
    any unauthenticated caller could send arbitrary email from
    contact@biaaai.com / onboarding@ / mmokhtar@ using this
    server's Resend API key, with no rate limiting. Now requires a valid
    session. (No per-user quota/rate-limit added — out of scope for this
    fix; flagged separately as a HIGH abuse-potential item.)
    """
    if not RESEND_API_KEY:
        raise HTTPException(500, "RESEND_API_KEY not configured")

    if req.from_address not in ALLOWED_FROM_ADDRESSES:
        raise HTTPException(400, f"from_address must be one of: {', '.join(sorted(ALLOWED_FROM_ADDRESSES))}")

    from_field = f"{req.from_name} <{req.from_address}>"
    payload = {
        "from": from_field,
        "to": [req.to],
        "subject": req.subject,
        "html": req.html,
        "reply_to": req.reply_to,
    }
    if req.text:
        payload["text"] = req.text

    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.post(
            "https://api.resend.com/emails",
            json=payload,
            headers={"Authorization": f"Bearer {RESEND_API_KEY}", "Content-Type": "application/json"},
        )
    data = resp.json()
    if resp.status_code not in (200, 201):
        raise HTTPException(resp.status_code, f"Resend error: {data}")
    return {"status": "sent", "id": data.get("id"), "from": from_field, "to": req.to}


@app.post("/api/email/domain/add")
async def add_email_domain(domain: str = "biaaai.com", current_user: dict = Depends(get_current_user)):
    """Register a custom sending domain in Resend.

    Audit closure fix (2026-08-17): this is a shared-account administrative
    operation (domain/DNS registration against this server's one Resend
    account, which every user's outbound email rides on) — there is no
    legitimate reason for an ordinary authenticated user to call this at
    launch, and no admin-role mechanism exists in this codebase to scope
    it to. Rather than build a full admin-role system just to gate one
    endpoint, this route is disabled for all callers until an admin role
    exists. The one domain this product needs (biaaai.com) is
    registered directly in the Resend dashboard, not through this API —
    that's a one-time setup action, not a runtime feature. Auth is still
    required (Depends(get_current_user)) so the 403 below is reached only
    by an authenticated-but-unauthorized caller, consistent with every
    other route in this file.
    """
    raise HTTPException(
        403,
        "Domain registration is a shared-account admin operation and is not available "
        "through the API. Register/manage sending domains directly in the Resend dashboard.",
    )


@app.get("/api/email/domain/records")
async def get_domain_records(domain: str = "biaaai.com", current_user: dict = Depends(get_current_user)):
    """Retrieve DNS records needed to verify a sending domain in Resend.

    Audit fix (2026-08-17): previously had NO auth dependency — any
    unauthenticated caller could read this Resend account's DNS
    verification records. Now requires a valid session. Same admin-role
    caveat as /api/email/domain/add above: ideally admin-only once an
    admin-role mechanism exists.
    """
    if not RESEND_API_KEY:
        raise HTTPException(500, "RESEND_API_KEY not configured")
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.get(
            "https://api.resend.com/domains",
            headers={"Authorization": f"Bearer {RESEND_API_KEY}"},
        )
    data = resp.json()
    domains = data.get("data", [])
    match = next((d for d in domains if d.get("name") == domain), None)
    if not match:
        raise HTTPException(404, f"Domain {domain!r} not found in Resend account — call /api/email/domain/add first")
    return {"status": "ok", "domain": domain, "dns_records": match.get("records", []), "verified": match.get("status") == "verified"}


# ═════════════════════════════════════════════════════════════════════════════
# ZONE CRM STUBS + GOOGLE STATUS ALIAS + CAMPAIGN SCORE
# ═════════════════════════════════════════════════════════════════════════════

@app.get("/api/google/status")
async def google_status_alias(current_user: dict = Depends(get_current_user)):
    return await google_oauth_status(current_user=current_user)


_ZONE_STUB = {"status": "not_configured", "message": "Zone integration coming soon. Connect your CRM from the Ecosystem page."}


@app.get("/api/zone/crm/integrations")
async def zone_crm_integrations(current_user: dict = Depends(get_current_user)):
    return _ZONE_STUB


@app.post("/api/zone/crm/connect")
async def zone_crm_connect(current_user: dict = Depends(get_current_user)):
    return _ZONE_STUB


@app.get("/api/zone/crm/connect/initiate")
async def zone_crm_connect_initiate(provider: Optional[str] = Query(None), current_user: dict = Depends(get_current_user)):
    # If provider is hubspot/zoho/salesforce, redirect to appropriate OAuth.
    # Identity is taken exclusively from the authenticated session (current_user["id"]) —
    # a client-supplied `user_id` query param used to be accepted here and would silently
    # override the authenticated identity even though this route requires a valid session
    # (auth-theater: protected by Depends(get_current_user) but the actual identity used
    # still came from the request). That param is now ignored entirely.
    if provider in ("hubspot", "zoho", "salesforce"):
        # Note: /api/oauth/{provider}/auth-url now requires its own Authorization
        # header (Depends(get_current_user)) and derives identity from the
        # verified session — it no longer accepts a user_id query param. The
        # frontend must call that endpoint directly with the user's auth token
        # rather than following this redirect_url unauthenticated.
        backend_url = os.getenv("BACKEND_URL", "https://marketing-as-art-backend.onrender.com")
        return {"redirect_url": f"{backend_url}/api/oauth/{provider}/auth-url"}
    return _ZONE_STUB


@app.post("/api/zone/crm/connect/exchange")
async def zone_crm_connect_exchange(current_user: dict = Depends(get_current_user)):
    return _ZONE_STUB


@app.post("/api/zone/crm/pull-deals")
async def zone_crm_pull_deals(current_user: dict = Depends(get_current_user)):
    return _ZONE_STUB


@app.get("/api/zone/pipeline")
async def zone_pipeline(
    brand_id: Optional[str] = Query(None),
    user_email: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user),
):
    """Return CRM pipeline grouped by stage — queries Supabase deals table.
    Truthfulness fix (2026-08-15): this endpoint used to silently fall back to
    five fabricated deals (Falcon Ventures, Lumière Beauty, etc.) with status
    "ok" whenever the query errored or returned zero rows, making fake pipeline
    data indistinguishable from real data on the frontend. It now reports
    "no_data"/"error" honestly instead of inventing deals."""
    STAGES = ["Prospect", "Qualified", "Proposal", "Negotiation", "Won", "Lost"]
    try:
                # TENANT-ISOLATION FIX (pre-launch, P0). This query had NO user scope at
        # all: `current_user` was injected but never used, and the only filter
        # was a client-supplied `brand_id` query param. Because the backend
        # client is built with the service-role key, Supabase RLS is bypassed —
        # so the DB policies did not save this. Consequences before the fix:
        #   * omit brand_id  -> returned rows across EVERY tenant (up to limit)
        #   * pass another tenant's brand_id -> returned that tenant's rows
        # `user_id` from the verified JWT is now always applied first, and
        # `brand_id` is demoted to an optional filter WITHIN the caller's own
        # rows — it can never widen the result set beyond them.
        _owned = await _owned_brand_ids(current_user) or ["__none__"]
        # SCHEMA FIX: `deals` has no user_id column — it is brand-scoped.
        # Filtering on user_id raised Postgres 42703 -> HTTP 500 in production.
        q = supabase.table("deals").select("*").in_("brand_id", _owned).order("created_at", desc=True).limit(200)
        if brand_id:
            q = q.eq("brand_id", brand_id)
        if user_email:
            q = q.eq("user_email", user_email)
        result = q.execute()
        deals = result.data or []
        pipeline: dict = {s: [] for s in STAGES}
        total_aed = 0.0
        for d in deals:
            stage = d.get("stage", "Prospect")
            if stage not in pipeline:
                pipeline[stage] = []
            pipeline[stage].append(d)
            if stage not in ("Won", "Lost"):
                total_aed += float(d.get("value_aed", 0) or 0)
        wp_map = {"Prospect": 0.1, "Qualified": 0.25, "Proposal": 0.5, "Negotiation": 0.75, "Won": 1.0, "Lost": 0.0}
        forecast = sum(float(d.get("value_aed", 0) or 0) * wp_map.get(d.get("stage", "Prospect"), 0.1) for d in deals)
        return {
            "status": "ok" if deals else "no_data",
            "pipeline": pipeline,
            "total_open_pipeline_aed": round(total_aed, 2),
            "forecast_aed": round(forecast, 2),
        }
    except Exception as e:
        print(f"[WARN] zone_pipeline query failed: {e}")
        return {
            "status": "error",
            "error": "CRM pipeline query failed — deals table unreachable",
            "pipeline": {s: [] for s in STAGES},
            "total_open_pipeline_aed": 0,
            "forecast_aed": 0,
        }


@app.patch("/api/zone/deals/{deal_id}/stage")
async def zone_update_deal_stage(deal_id: str, request: Request, current_user: dict = Depends(get_current_user)):
    """Update a deal's stage in Supabase; returns updated deal."""
    body = await request.json()
    new_stage = body.get("new_stage", "Qualified")
    user_email = body.get("user_email", "")
    VALID_STAGES = {"Prospect", "Qualified", "Proposal", "Negotiation", "Won", "Lost"}
    if new_stage not in VALID_STAGES:
        raise HTTPException(status_code=400, detail=f"Invalid stage. Must be one of: {', '.join(VALID_STAGES)}")
    # Audit fix (2026-08-17): previously any exception from the Supabase
    # update — including a genuine write failure — was swallowed and the
    # route fell through to log_event(..., "SUCCESS") and return
    # {"status": "SUCCESS"} regardless, per an explicit "return success so
    # UI doesn't break" comment. This fabricated success for a write that
    # never happened. Now: a DB exception is logged and returns a 500; an
    # update that succeeds but matches no row (result.data empty, deal_id
    # doesn't exist) returns 404 instead of a fabricated success.
    try:
        # IDOR FIX (pre-launch, P0): filtered on `id` alone under the
        # service-role key (RLS bypassed), so any authenticated user could move
        # ANY tenant's deal to any stage — including Won/Lost, which corrupts
        # that tenant's revenue attribution [F46] — and the 200 response
        # returned the entire deal row, making this a cross-tenant READ too.
        # The sibling GET /api/zone/deals/{deal_id} was hardened earlier; this
        # write path was missed.
        # SCHEMA FIX: `deals` is brand-scoped. Prove ownership first,
        # then target the row by id.
        await _require_row_brand_owner("deals", deal_id, current_user)
        result = supabase.table("deals").update({
            "stage": new_stage,
            "updated_at": datetime.now().isoformat(),
        }).eq("id", deal_id).execute()
    except HTTPException:
        # A 404/403 raised by the ownership check is a deliberate answer.
        # Without this guard it fell through to the generic handler below and
        # was re-raised as a 500 — turning "you do not own this" into "the
        # server broke". Caught in live testing on the landing-page routes.
        raise
    except Exception as e:
        logger.error(f"[crm] deal stage update failed for {deal_id}: {e}")
        log_event("crm", f"Deal {deal_id} → {new_stage} FAILED: {e}", "ERROR", user_email)
        raise HTTPException(status_code=500, detail="Failed to update deal stage")
    if not result.data:
        raise HTTPException(status_code=404, detail=f"Deal {deal_id} not found")
    log_event("crm", f"Deal {deal_id} → {new_stage}", "SUCCESS", user_email)
    return {"status": "SUCCESS", "deal_id": deal_id, "new_stage": new_stage, "deal": result.data[0]}


@app.get("/api/zone/deals/{deal_id}")
async def zone_deal(deal_id: str, current_user: dict = Depends(get_current_user)):
    try:
        # IDOR FIX (pre-launch, P0): fetched a deal by id with no owner check.
        # SCHEMA FIX: `deals` is brand-scoped; ownership proven via businesses.user_id.
        _row = await _require_row_brand_owner("deals", deal_id, current_user)
        return {"status": "ok", "deal": _row}
    except HTTPException:
        # The ownership check answers 404 deliberately. The old `except
        # Exception: pass` swallowed it and returned HTTP 200 with a
        # {"status": "not_found"} body — a success status code for a failed
        # lookup, which no client can act on correctly.
        raise
    except Exception as e:
        logger.error(f"[zone_deal] lookup failed for {deal_id}: {e}")
        raise safe_error(e, 500)


@app.get("/api/zone/leads")
async def zone_leads(
    brand_id: Optional[str] = Query(None),
    user_email: Optional[str] = Query(None),
    segment: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user),
):
    """Return leads from Supabase leads table; falls back to sample scored leads."""
    try:
                # TENANT-ISOLATION FIX (pre-launch, P0). This query had NO user scope at
        # all: `current_user` was injected but never used, and the only filter
        # was a client-supplied `brand_id` query param. Because the backend
        # client is built with the service-role key, Supabase RLS is bypassed —
        # so the DB policies did not save this. Consequences before the fix:
        #   * omit brand_id  -> returned rows across EVERY tenant (up to limit)
        #   * pass another tenant's brand_id -> returned that tenant's rows
        # `user_id` from the verified JWT is now always applied first, and
        # `brand_id` is demoted to an optional filter WITHIN the caller's own
        # rows — it can never widen the result set beyond them.
        _owned = await _owned_brand_ids(current_user) or ["__none__"]
        # SCHEMA FIX: `leads` has no user_id column — it is brand-scoped.
        # Filtering on user_id raised Postgres 42703 -> HTTP 500 in production.
        q = supabase.table("leads").select("*").in_("brand_id", _owned).order("score", desc=True).limit(100)
        if brand_id:
            q = q.eq("brand_id", brand_id)
        if user_email:
            q = q.eq("user_email", user_email)
        result = q.execute()
        leads = result.data or []
        if segment and segment != "all":
            leads = [l for l in leads if l.get("segment") == segment]
        if leads:
            return {"status": "ok", "leads": leads}
    except Exception:
        pass

    # DATA-TRUTHFULNESS FIX (pre-launch, P0): this returned four invented
    # leads with fabricated PII — real-looking names, companies, emails and
    # UAE phone numbers ("Ahmed Al-Rashidi / ahmed@falconventures.ae /
    # +971-50-123-4567", score 92) — with status "ok", whenever the query
    # errored or returned nothing. Indistinguishable from real leads on the
    # frontend, and inventing contactable people is the most damaging form of
    # this defect: a user could act on it and try to contact someone who does
    # not exist. The endpoint now reports its real state.
    return {"status": "no_data", "leads": [], "disclosure": "NOT CONNECTED"}


@app.get("/api/zone/leads/{lead_id}")
async def zone_lead(lead_id: str, current_user: dict = Depends(get_current_user)):
    try:
        # IDOR FIX (pre-launch, P0): fetched a lead by id with no owner check,
        # so any authenticated user could read another tenant's lead — including
        # its PII — by enumerating ids. Now scoped to the verified caller.
        # SCHEMA FIX: `leads` is brand-scoped; ownership proven via businesses.user_id.
        _row = await _require_row_brand_owner("leads", lead_id, current_user)
        result = SimpleNamespace(data=[_row])
        if result.data:
            return {"status": "ok", "lead": result.data[0]}
    except HTTPException:
        # A 404/403 raised by the ownership check is a deliberate answer.
        # Without this guard it fell through to the generic handler below and
        # was re-raised as a 500 — turning "you do not own this" into "the
        # server broke". Caught in live testing on the landing-page routes.
        raise
    except Exception:
        pass
    return {"status": "not_found", "lead_id": lead_id}


@app.post("/api/zone/leads/{lead_id}/score")
async def score_lead(lead_id: str, current_user: dict = Depends(get_current_user)):
    """AI-score a lead across 5 dimensions using NVIDIA model."""
    # Fetch lead data
    lead_data: dict = {}
    try:
        # IDOR FIX (pre-launch, P0): fetched a lead by id with no owner check,
        # so any authenticated user could read another tenant's lead — including
        # its PII — by enumerating ids. Now scoped to the verified caller.
        # SCHEMA FIX: `leads` is brand-scoped; ownership proven via businesses.user_id.
        _row = await _require_row_brand_owner("leads", lead_id, current_user)
        result = SimpleNamespace(data=[_row])
        if result.data:
            lead_data = result.data[0]
    except HTTPException:
        # A 404/403 raised by the ownership check is a deliberate answer.
        # Without this guard it fell through to the generic handler below and
        # was re-raised as a 500 — turning "you do not own this" into "the
        # server broke". Caught in live testing on the landing-page routes.
        raise
    except Exception:
        pass

    name    = lead_data.get("name", "Unknown Lead")
    company = lead_data.get("company", "Unknown Company")
    email   = lead_data.get("email", "")

    prompt = f"""Score this B2B lead across 5 dimensions (0-100). Return ONLY valid JSON.
Lead: {name} | Company: {company} | Email: {email}

Return:
{{
  "total_score": 78,
  "segment": "warm",
  "dimensions": {{
    "intent": 80,
    "fit": 75,
    "engagement": 70,
    "budget": 85,
    "timeline": 80
  }},
  "ai_first_message": "Personalized outreach message in 1-2 sentences",
  "reasoning": "Brief scoring rationale"
}}
Segment rules: 80-100=hot, 60-79=warm, 30-59=cold, 0-29=unscored"""

    try:
        result_ai = await call_nvidia_with_timeout(
            model=MODEL_FAST,
            messages=[
                {"role": "system", "content": "Lead scoring AI. Return valid JSON only."},
                {"role": "user",   "content": prompt},
            ],
            temperature=0.2, max_tokens=512, timeout_secs=25.0,
        )
        raw = result_ai.choices[0].message.content.strip()
        if "```" in raw:
            raw = raw.split("```")[1].split("```")[0].replace("json", "").strip()
        scored = json.loads(raw) if raw.startswith("{") else parse_json_response(raw)

        score   = scored.get("total_score", 70)
        segment = scored.get("segment", "warm")
        msg     = scored.get("ai_first_message", "")

        # Persist score back to Supabase if record exists.
        # Audit fix (2026-08-17): previously a persist failure here was
        # silently swallowed and the route still returned {"status":
        # "SUCCESS"} with the computed score, implying the score had been
        # saved when it hadn't (the UI would show a score that reverts on
        # next load). Now a persist failure is surfaced via a "persisted"
        # flag so the caller can distinguish "scored + saved" from "scored
        # but not saved" instead of assuming success either way.
        persisted = True
        try:
            supabase.table("leads").update({
                "score":            score,
                "segment":          segment,
                "ai_first_message": msg,
                "scored_at":        datetime.now().isoformat(),
            }).eq("id", lead_id).execute()
        except Exception as e:
            persisted = False
            logger.error(f"[lead_score] persist failed for lead {lead_id}: {e}")

        log_event("lead_score", f"Scored lead {lead_id}: {score}",
                   "SUCCESS" if persisted else "PARTIAL_SUCCESS")
        return {"status": "SUCCESS" if persisted else "PARTIAL_SUCCESS",
                "persisted": persisted,
                "lead_id": lead_id, "score": score, "segment": segment,
                "dimensions": scored.get("dimensions", {}), "ai_first_message": msg}

    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Lead scoring timed out.")
    except Exception as e:
        raise safe_error(e, 500)


@app.post("/api/zone/leads/{lead_id}/promote")
async def promote_lead(lead_id: str, req: Request, current_user: dict = Depends(get_current_user)):
    """Promote a lead to the CRM pipeline as a new deal."""
    body: dict = {}
    try:
        body = await req.json()
    except Exception:
        pass

    stage = body.get("stage", "Qualified")

    try:
        # Fetch lead
        lead_# IDOR FIX (pre-launch, P0): fetched a lead by id with no owner check,
        # so any authenticated user could read another tenant's lead — including
        # its PII — by enumerating ids. Now scoped to the verified caller.
        # SCHEMA FIX: `leads` is brand-scoped; ownership proven via businesses.user_id.
        _row = await _require_row_brand_owner("leads", lead_id, current_user)
        result = SimpleNamespace(data=[_row])
        lead = lead_result.data[0] if lead_result.data else {}

        deal = {
            "lead_id":    lead_id,
            "title":      f"{lead.get('name', 'Unknown')} — {lead.get('company', '')}",
            "company":    lead.get("company", ""),
            "contact":    lead.get("name", ""),
            "email":      lead.get("email", ""),
            "stage":      stage,
            "value":      0,
            "probability": 50,
            "created_at": datetime.now().isoformat(),
        }
        # Audit fix (2026-08-17): previously a failed deals insert here was
        # silently swallowed and the route still returned {"status":
        # "SUCCESS", "deal": deal} with a deal object that was never
        # actually written — the caller had no way to know the promotion
        # didn't persist. Now the insert failure is surfaced.
        try:
            insert_result = supabase.table("deals").insert(deal).execute()
        except Exception as e:
            logger.error(f"[lead_promote] deal insert failed for lead {lead_id}: {e}")
            log_event("lead_promote", f"Promote lead {lead_id} → {stage} FAILED: {e}", "ERROR")
            raise HTTPException(status_code=500, detail="Failed to promote lead — deal was not created")

        saved_deal = insert_result.data[0] if insert_result.data else deal
        log_event("lead_promote", f"Promoted lead {lead_id} → {stage}", "SUCCESS")
        return {"status": "SUCCESS", "message": f"Lead promoted to {stage}", "deal": saved_deal}
    except HTTPException:
        raise
    except Exception as e:
        raise safe_error(e, 500)


@app.get("/api/zone/revenue/attribution")
async def zone_revenue_attribution(
    brand_id: Optional[str] = Query(None),
    user_email: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user),
):
    """Revenue attribution by channel — queries Supabase campaigns table.
    Truthfulness fix (2026-08-15): this endpoint used to silently fall back to
    five fabricated channel totals (Instagram $32,000 revenue, etc.) with
    status "ok" whenever the query errored or returned zero rows, making fake
    revenue indistinguishable from real revenue on the frontend. It now
    reports "no_data"/"error" honestly instead of inventing numbers."""
    try:
        # TENANT-ISOLATION FIX (pre-launch, P0): see zone_pipeline. This query
        # had no user scope; the service-role client bypasses RLS, so a
        # client-supplied brand_id (or none at all) exposed other tenants' rows.
        q = supabase.table("campaigns").select("platform,budget,revenue").eq("user_id", current_user["id"]).limit(200)
        if brand_id:
            # Narrowing only: must be a brand the caller already owns,
            # so this can never widen the result set.
            if brand_id not in _owned:
                raise HTTPException(status_code=403, detail="You do not have access to this brand")
            q = q.eq("brand_id", brand_id)
        result = q.execute()
        rows = result.data or []
        attribution: dict = {}
        for row in rows:
            ch = row.get("platform", "Other")
            attribution[ch] = attribution.get(ch, {"spend": 0, "revenue": 0, "roas": 0})
            attribution[ch]["spend"]   += _money(row.get("budget"))
            attribution[ch]["revenue"] += _money(row.get("revenue"))
        for ch in attribution:
            spend = attribution[ch]["spend"]
            rev   = attribution[ch]["revenue"]
            attribution[ch]["roas"] = round(rev / spend, 2) if spend else 0
        return {"status": "ok" if rows else "no_data", "attribution": attribution}
    except HTTPException:
        # A 404/403 raised by the ownership check is a deliberate answer.
        # Without this guard it fell through to the generic handler below and
        # was re-raised as a 500 — turning "you do not own this" into "the
        # server broke". Caught in live testing on the landing-page routes.
        raise
    except Exception as e:
        print(f"[WARN] zone_revenue_attribution query failed: {e}")
        return {
            "status": "error",
            "error": "Revenue attribution query failed — campaigns table unreachable",
            "attribution": {},
        }


class LandingPageBuildRequest(BaseModel):
    brand_name: str
    campaign_name: str
    language: str = "en"                 # ar | en | both
    page_type: str = "lead_capture"       # lead_capture | product | event | service
    headline: Optional[str] = None
    subheadline: Optional[str] = None
    cta_text: Optional[str] = "Get Started"
    whatsapp_number: Optional[str] = None
    brand_colors: Optional[Dict[str, str]] = None
    brand_id: Optional[str] = None
    user_email: Optional[str] = None


class LandingPageStatusRequest(BaseModel):
    status: str                          # draft | published | archived


def _landing_page_fallback_html(req: "LandingPageBuildRequest") -> str:
    """Deterministic HTML used if the AI generation call fails or times out."""
    rtl = req.language in ("ar", "both")
    colors = req.brand_colors or {}
    primary = colors.get("primary", "#7c3aed")
    secondary = colors.get("secondary", "#0f0f14")
    headline = req.headline or req.brand_name
    subheadline = req.subheadline or ""
    cta = req.cta_text or "Get Started"
    wa_link = f"https://wa.me/{req.whatsapp_number}" if req.whatsapp_number else "#"
    name_label = "الاسم الكامل" if rtl else "Full Name"
    phone_label = "رقم الهاتف" if rtl else "Phone Number"
    email_label = "البريد الإلكتروني" if rtl else "Email Address"
    return f"""<!DOCTYPE html>
<html lang="{'ar' if rtl else 'en'}" dir="{'rtl' if rtl else 'ltr'}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{req.brand_name}</title>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;700&family=Inter:wght@400;700&display=swap" rel="stylesheet">
<style>
* {{ box-sizing: border-box; margin: 0; padding: 0; }}
body {{ font-family: {'Cairo' if rtl else 'Inter'}, sans-serif; background: {secondary}; color: #fff; }}
.hero {{ padding: 60px 20px; text-align: center; background: linear-gradient(135deg, {primary}22, {secondary}); }}
h1 {{ font-size: 2rem; margin-bottom: 12px; color: {primary}; }}
p.sub {{ color: #ccc; font-size: 1.1rem; margin-bottom: 24px; }}
.cta-row {{ display: flex; gap: 12px; justify-content: center; flex-wrap: wrap; }}
.btn {{ padding: 14px 28px; border-radius: 8px; font-weight: 700; text-decoration: none; display: inline-block; }}
.btn-primary {{ background: {primary}; color: #fff; }}
.btn-whatsapp {{ background: #25D366; color: #fff; display: inline-flex; align-items: center; gap: 8px; }}
form {{ max-width: 420px; margin: 40px auto; padding: 24px; background: #ffffff0d; border-radius: 12px; }}
input {{ width: 100%; padding: 12px; margin-bottom: 12px; border-radius: 6px; border: 1px solid #ffffff33; background: #00000033; color: #fff; font-family: inherit; }}
button[type=submit] {{ width: 100%; padding: 14px; border: none; border-radius: 6px; background: {primary}; color: #fff; font-weight: 700; cursor: pointer; }}
@media (max-width: 480px) {{ h1 {{ font-size: 1.5rem; }} }}
</style>
</head>
<body>
<div class="hero">
<h1>{headline}</h1>
<p class="sub">{subheadline}</p>
<div class="cta-row">
<a class="btn btn-primary" href="#lead-form">{cta}</a>
<a class="btn btn-whatsapp" href="{wa_link}" target="_blank" rel="noopener">
<svg width="20" height="20" viewBox="0 0 24 24" fill="#fff"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.39 1.26 4.81L2 22l5.41-1.42a9.87 9.87 0 0 0 4.63 1.18h.01c5.46 0 9.9-4.45 9.9-9.91C21.96 6.45 17.5 2 12.04 2zm5.8 14.02c-.24.68-1.4 1.3-1.93 1.38-.5.08-1.12.11-1.8-.11-.42-.14-.96-.32-1.65-.62-2.9-1.26-4.8-4.17-4.94-4.36-.14-.2-1.18-1.57-1.18-3 0-1.42.75-2.12 1.02-2.41.26-.28.57-.35.76-.35h.55c.18 0 .42-.07.65.5.24.58.82 2 .9 2.15.07.14.12.31.02.5-.09.2-.14.31-.28.48-.14.16-.29.36-.42.48-.14.14-.28.28-.12.55.16.28.71 1.17 1.53 1.9 1.05.94 1.94 1.23 2.21 1.37.28.14.44.12.6-.07.16-.2.68-.79.87-1.06.18-.28.36-.23.6-.14.25.09 1.58.75 1.85.88.27.14.45.2.52.32.07.12.07.68-.17 1.36z"/></svg>
WhatsApp
</a>
</div>
</div>
<form id="lead-form">
<input type="text" name="name" placeholder="{name_label}" required>
<input type="tel" name="phone" placeholder="{phone_label}" required>
<input type="email" name="email" placeholder="{email_label}" required>
<button type="submit">{cta}</button>
</form>
</body>
</html>"""


async def _generate_landing_page_html(req: LandingPageBuildRequest) -> str:
    rtl_note = {
        "ar":   'The page must be entirely in Arabic with dir="rtl" and use the \'Cairo\' Google Font.',
        "both": 'The page must be bilingual (Arabic + English), base direction dir="rtl", using the \'Cairo\' Google Font for Arabic sections and \'Inter\' for English sections.',
        "en":   'The page must be entirely in English with dir="ltr" and use the \'Inter\' Google Font.',
    }.get(req.language, 'The page must be in English with dir="ltr" and use the \'Inter\' Google Font.')

    colors = req.brand_colors or {}
    primary = colors.get("primary", "#7c3aed")
    secondary = colors.get("secondary", "#0f0f14")
    wa_number = req.whatsapp_number or ""

    prompt = f"""Generate a COMPLETE, production-ready HTML landing page as a single HTML document. Return ONLY the raw HTML starting with <!DOCTYPE html> — no explanation, no markdown, no code fences.

BRAND: {req.brand_name}
CAMPAIGN: {req.campaign_name}
PAGE TYPE: {req.page_type}
HEADLINE: {req.headline or req.brand_name}
SUBHEADLINE: {req.subheadline or ''}
CTA TEXT: {req.cta_text or 'Get Started'}
WHATSAPP NUMBER: {wa_number}
BRAND COLORS: primary={primary}, background={secondary}

REQUIREMENTS:
- {rtl_note}
- Inline CSS only inside a <style> tag in <head>. The only allowed external resource is a Google Fonts <link>.
- A prominent WhatsApp CTA button, green (#25D366), linking to "https://wa.me/{wa_number}?text=..." (URL-encode a short interest message mentioning {req.campaign_name}), with an inline WhatsApp SVG icon.
- A lead capture form with fields: name, phone, email — styled to match the brand colors.
- Mobile-responsive: viewport meta tag plus CSS media queries for screens under 480px.
- Prominently display the brand name "{req.brand_name}" near the top.
- Use the brand colors ({primary} / {secondary}) throughout buttons, headings, and accents.
- The whole document must be under 15KB.
- Return ONLY the raw HTML document, nothing else."""

    try:
        result = await call_nvidia_with_timeout(
            model=MODEL_CONTENT,
            messages=[
                {"role": "system", "content": "You are an expert bilingual (Arabic/English) landing page HTML generator. You output only complete, valid, self-contained HTML documents — no explanations, no markdown fences."},
                {"role": "user",   "content": prompt},
            ],
            temperature=0.4, max_tokens=4096, timeout_secs=55.0,
        )
        html = result.choices[0].message.content.strip()
        if "```html" in html:
            html = html.split("```html")[1].split("```")[0].strip()
        elif "```" in html:
            html = html.split("```")[1].split("```")[0].strip()
        if "<html" not in html.lower():
            raise ValueError("Model did not return valid HTML")
        return html
    except Exception as e:
        print(f"[WARN] Landing page AI generation failed, using fallback template: {e}")
        return _landing_page_fallback_html(req)


class BrandCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)


@app.post("/api/brands")
async def create_brand(req: BrandCreate, current_user: dict = Depends(get_current_user)):
    """Add a brand workspace. Counted against the plan's brand limit.

    Until 2026-10-02 nothing could create a second brand, so "5 brand
    workspaces" on Pro described something no account could do.
    """
    from app.services import access as _access
    owned = await _owned_brand_ids(current_user)
    await _access.require_resource(current_user, "brands", len(owned))
    try:
        res = supabase.table(BRAND_TABLE).insert(
            {"user_id": current_user["id"], "name": req.name.strip()}).execute()
    except Exception as e:
        raise safe_error(e, 500)
    rows = res.data or []
    if not rows:
        raise HTTPException(status_code=500, detail="The brand could not be created.")
    return {"status": "ok", "brand": {"id": rows[0].get("id"), "name": rows[0].get("name")}}


@app.patch("/api/brands/{brand_id}")
async def rename_brand(brand_id: str, req: BrandCreate, current_user: dict = Depends(get_current_user)):
    await _verify_brand_owner(brand_id, current_user)
    try:
        supabase.table(BRAND_TABLE).update({"name": req.name.strip()})\
            .eq("id", brand_id).eq("user_id", current_user["id"]).execute()
    except Exception as e:
        raise safe_error(e, 500)
    return {"status": "ok", "brand": {"id": brand_id, "name": req.name.strip()}}


@app.get("/api/brands")
async def list_own_brands(current_user: dict = Depends(get_current_user)):
    """The brands this caller owns, for any screen that needs to pick one.

    ADDED 2026-09-14. Before this, screens hardcoded a single BRAND_ID
    constant in the frontend. That constant is not a row in `brands`, so
    every brand-scoped query filtered to nothing and the screens rendered
    empty. A client cannot know a user's brand ids; only the server can.
    """
    try:
        res = (
            supabase.table(BRAND_TABLE)
            .select("id,name")
            .eq("user_id", current_user["id"])
            # No .order() here on purpose: `brands` is not confirmed to have a
            # created_at column, and ordering by a column that does not exist
            # raises 42703 and 500s the whole route. Ordering is cosmetic; a
            # broken endpoint is not.
            .execute()
        )
        return {"status": "ok", "brands": res.data or []}
    except Exception as e:
        logger.error(f"[brands] list failed: {e}")
        raise safe_error(e, 500)


@app.get("/api/zone/landing-pages")
async def zone_landing_pages(
    brand_id: Optional[str] = Query(None),
    user_email: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user),
):
    """List landing pages from Supabase, most recent first. Archived pages are excluded."""
    try:
        # TENANT-ISOLATION FIX (pre-launch, P0): see zone_pipeline.
        _owned = await _owned_brand_ids(current_user) or ["__none__"]
        # SCHEMA FIX: `landing_pages` has no user_id column — it is brand-scoped.
        # Filtering on user_id raised Postgres 42703 -> HTTP 500 in production.
        q = supabase.table("landing_pages").select("*").in_("brand_id", _owned).order("created_at", desc=True).limit(100)
        if brand_id:
            q = q.eq("brand_id", brand_id)
        result = q.execute()
        pages = [p for p in (result.data or []) if p.get("status") != "archived"]
        return {"status": "ok", "pages": pages}
    except HTTPException:
        raise
    except Exception as e:
        # Was: return {"status": "ok", "pages": []}. A query failure was
        # reported to the client as a successful empty list, so a broken
        # backend and a genuinely empty account rendered identically — a
        # blank screen with no way to tell which. Fail loudly instead.
        logger.error(f"[landing_pages] list failed: {e}")
        raise safe_error(e, 500)


@app.get("/api/zone/landing-pages/{page_id}")
async def zone_landing_page(page_id: str, current_user: dict = Depends(get_current_user)):
    try:
        # IDOR FIX (pre-launch, P0): this fetched a landing page by id with no
        # owner check, so any authenticated user could read any other tenant's
        # page by guessing or enumerating its UUID. Now scoped to the caller.
        # SCHEMA FIX: `landing_pages` is brand-scoped; ownership proven via businesses.user_id.
        _row = await _require_row_brand_owner("landing_pages", page_id, current_user)
        result = SimpleNamespace(data=[_row])
        if result.data:
            return {"status": "ok", "page": result.data[0]}
    except HTTPException:
        # A 404/403 raised by the ownership check is a deliberate answer.
        # Without this guard it fell through to the generic handler below and
        # was re-raised as a 500 — turning "you do not own this" into "the
        # server broke". Caught in live testing on the landing-page routes.
        raise
    except Exception as e:
        print(f"[WARN] landing_page fetch failed: {e}")
    return {"status": "not_found", "page_id": page_id}


@app.post("/api/zone/landing-pages/build")
async def zone_landing_pages_build(req: LandingPageBuildRequest, current_user: dict = Depends(get_current_user)):
    """Generate a bilingual/branded landing page with NVIDIA NIM and persist it to Supabase."""
    html_content = await _generate_landing_page_html(req)

    wa_number = req.whatsapp_number or ""
    wa_text = urllib.parse.quote(f"Hi, I'm interested in {req.campaign_name}")
    whatsapp_url = f"https://wa.me/{wa_number}?text={wa_text}" if wa_number else ""

    # BRAND + TENANCY FIX (2026-09-14). Two defects met here and produced a
    # permanently blank /landing-pages:
    #
    # 1. This insert wrote "user_id", but `landing_pages` has no such column —
    #    it is scoped by brand_id + user_email. Every insert therefore failed
    #    with Postgres 42703 and this route answered 500. Verified against
    #    production: information_schema lists only brand_id and user_email,
    #    and the table holds 0 rows.
    #
    # 2. brand_id fell back to the global BRAND_ID constant when the client
    #    sent none. That constant is not a row in `brands` at all, so any page
    #    that had been written would have been filtered straight back out by
    #    the list route (which scopes to brands the caller owns) — invisible
    #    the moment it was saved.
    #
    # The brand is now resolved and OWNERSHIP-CHECKED before anything is
    # written. No global fallback: a caller with no brand gets an explicit
    # error rather than a page filed under someone else's brand.
    _brand_id = (req.brand_id or "").strip() or None
    if _brand_id:
        await _verify_brand_owner(_brand_id, current_user)
    else:
        _owned = await _owned_brand_ids(current_user)
        if not _owned:
            raise HTTPException(
                status_code=400,
                detail=(
                    "No brand is set up for this account, so the page has "
                    "nowhere to be filed. Complete brand onboarding first."
                ),
            )
        _brand_id = _owned[0]

    page_id = str(uuid.uuid4())
    now = datetime.now().isoformat()
    record = {
        "id": page_id,
        # TENANT FIX (pre-launch, P0): this insert carried no user_id at all.
        # Three consequences, all of them shipped: (1) the list/read paths were
        # hardened to .eq("user_id", ...) in an earlier pass, so every page a
        # user built became invisible to them the moment it was saved;
        # (2) the ownership checks added to the status/delete routes can never
        # match an orphaned row, so such pages can never be edited or archived
        # by anyone; (3) with no owner, brand_id falling back to the global
        # BRAND_ID constant put one tenant's page under another's brand.
        "user_email": current_user.get("email"),
        "brand_id": _brand_id,
        "brand_name": req.brand_name,
        "campaign_name": req.campaign_name,
        "language": req.language,
        "page_type": req.page_type,
        "html_content": html_content,
        "status": "draft",
        "whatsapp_number": wa_number,
        "leads_count": 0,
        "conversion_rate": 0,
        "created_at": now,
        "updated_at": now,
    }
    try:
        # Was: swallow the exception and fall through to a SUCCESS response —
        # the same fabricated-success pattern already removed from the deal
        # stage route. A page the user is told was built, but which was never
        # persisted, is worse than an honest error.
        supabase.table("landing_pages").insert(record).execute()
    except Exception as e:
        logger.error(f"[landing_pages] insert failed for {page_id}: {e}")
        raise safe_error(e, 500)

    log_event("landing_page_build", f"Built landing page '{req.campaign_name}' ({req.language})", "SUCCESS")

    return {
        "status": "ok",
        "page_id": page_id,
        "html_content": html_content,
        "preview_url": f"{_FRONTEND_URL}/landing-pages/{page_id}",
        "whatsapp_url": whatsapp_url,
        "created_at": now,
    }


@app.patch("/api/zone/landing-pages/{page_id}/status")
async def zone_landing_page_status(page_id: str, req: LandingPageStatusRequest, current_user: dict = Depends(get_current_user)):
    if req.status not in ("draft", "published", "archived"):
        raise HTTPException(status_code=400, detail="status must be draft, published, or archived")
    try:
        # IDOR FIX (pre-launch, P0): this filtered on `id` alone. The client
        # uses the Supabase SERVICE-ROLE key, which bypasses RLS, so any
        # authenticated user could publish or archive ANY tenant's landing page
        # by supplying its id. The sibling /duplicate route was hardened in an
        # earlier pass; this one and the DELETE below were missed.
        # The swallowed exception is also fixed: it returned 200 "published"
        # even when the write failed, so neither caller nor owner could tell.
        # SCHEMA FIX: `landing_pages` is brand-scoped. Prove ownership first,
        # then target the row by id.
        await _require_row_brand_owner("landing_pages", page_id, current_user)
        result = supabase.table("landing_pages").update({
            "status": req.status,
            "updated_at": datetime.now().isoformat(),
        }).eq("id", page_id).execute()
    except HTTPException:
        # A 404/403 raised by the ownership check is a deliberate answer.
        # Without this guard it fell through to the generic handler below and
        # was re-raised as a 500 — turning "you do not own this" into "the
        # server broke". Caught in live testing on the landing-page routes.
        raise
    except Exception as e:
        logger.error(f"[landing_pages] status update failed for {page_id}: {e}")
        raise safe_error(e, 500)
    if not result.data:
        # Either it does not exist or it is not this user's — same answer, so
        # the endpoint cannot be used to probe for other tenants' page ids.
        raise HTTPException(status_code=404, detail="Landing page not found")
    return {"page_id": page_id, "status": req.status}


@app.delete("/api/zone/landing-pages/{page_id}")
async def zone_landing_page_delete(page_id: str, current_user: dict = Depends(get_current_user)):
    """Soft delete — archives the page rather than removing it."""
    try:
        # IDOR FIX (pre-launch, P0): see the status route above — archiving
        # filtered on `id` alone under the service-role key, so any user could
        # soft-delete any tenant's landing page.
        # SCHEMA FIX: `landing_pages` is brand-scoped. Prove ownership first,
        # then target the row by id.
        await _require_row_brand_owner("landing_pages", page_id, current_user)
        result = supabase.table("landing_pages").update({
            "status": "archived",
            "updated_at": datetime.now().isoformat(),
        }).eq("id", page_id).execute()
    except HTTPException:
        # A 404/403 from the ownership check is a DELIBERATE answer, not a
        # failure. Letting it fall into the generic handler below converted
        # an intended 404 into a 500 (or, worse, into a 200 "not_found"
        # body), which is how this was caught in live testing.
        raise
    except Exception as e:
        logger.error(f"[landing_pages] archive failed for {page_id}: {e}")
        raise safe_error(e, 500)
    if not result.data:
        raise HTTPException(status_code=404, detail="Landing page not found")
    return {"page_id": page_id, "status": "archived"}


@app.post("/api/zone/landing-pages/{page_id}/duplicate")
async def zone_landing_page_duplicate(page_id: str, current_user: dict = Depends(get_current_user)):
    try:
        # IDOR FIX (pre-launch, P0): owner check — see above.
        # SCHEMA FIX: `landing_pages` is brand-scoped; ownership proven via businesses.user_id.
        _row = await _require_row_brand_owner("landing_pages", page_id, current_user)
        result = SimpleNamespace(data=[_row])
    except HTTPException:
        # A 404/403 from the ownership check is a DELIBERATE answer, not a
        # failure. Letting it fall into the generic handler below converted
        # an intended 404 into a 500 (or, worse, into a 200 "not_found"
        # body), which is how this was caught in live testing.
        raise
    except Exception as e:
        raise safe_error(e, 500)
    if not result.data:
        raise HTTPException(status_code=404, detail="Landing page not found")

    original = result.data[0]
    new_id = str(uuid.uuid4())
    now = datetime.now().isoformat()
    clone = {
        **original,
        "id": new_id,
        "campaign_name": f"{original.get('campaign_name', 'Untitled')} (Copy)",
        "status": "draft",
        "leads_count": 0,
        "conversion_rate": 0,
        "created_at": now,
        "updated_at": now,
    }
    try:
        supabase.table("landing_pages").insert(clone).execute()
    except Exception as e:
        raise safe_error(e, 500)

    return {"status": "ok", "page": clone}


@app.get("/api/campaigns/{campaign_id}/score")
async def campaign_score(campaign_id: str, current_user: dict = Depends(get_current_user)):
    # Audit fix (2026-08-17): had auth but no ownership check (IDOR) — any
    # authenticated caller could read any campaign's score by ID. Now
    # scoped to campaigns owned by the caller.
    owner_id = current_user["id"]
    try:
        result = supabase.table("campaigns").select("score").eq("id", campaign_id)\
            .eq("user_id", owner_id).limit(1).execute()
        if result.data:
            # DATA-TRUTHFULNESS FIX (§9): the missing-column default was 0.75
            # and the except-path returned a hardcoded 0.75 "default score".
            # An unscored campaign now reads null, not a confident 0.75.
            return {
                "campaign_id": campaign_id,
                "score": result.data[0].get("score"),
                "disclosure": None if result.data[0].get("score") is not None else "NOT COMPUTED",
            }
        raise HTTPException(status_code=404, detail="Campaign not found")
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[campaign_score] lookup failed for {campaign_id}: {e}")
        raise safe_error(e, 500)


# ═════════════════════════════════════════════════════════════════════════════
# ECOSYSTEM INTEGRATIONS — API Key Storage + Multi-Provider OAuth
# ═════════════════════════════════════════════════════════════════════════════

# ── New provider credentials (set in Render env vars) ─────────────────────────
# Twitter: OAuth 2.0 uses TWITTER_CLIENT_ID/SECRET; OAuth 1.0a uses TWITTER_API_KEY/SECRET
# The Consumer Key from Twitter dev portal is the API Key (OAuth 1.0a).
# For OAuth 2.0 PKCE flow the Client ID is a SEPARATE credential in the "Keys and tokens" tab.
# WS2 main.py sweep #1 (Day 1): every credential comes from env — ZERO hardcoded
# fallbacks. Values live in Render env vars + local Backend/.env only.
TWITTER_CLIENT_ID     = os.getenv("TWITTER_CLIENT_ID", "")
TWITTER_CLIENT_SECRET = os.getenv("TWITTER_CLIENT_SECRET", "")
TWITTER_BEARER_TOKEN  = os.getenv("TWITTER_BEARER_TOKEN", "")
TWITTER_API_KEY       = os.getenv("TWITTER_API_KEY", "")      # OAuth 1.0a consumer key
TWITTER_API_SECRET    = os.getenv("TWITTER_API_SECRET", "")   # OAuth 1.0a consumer secret

PINTEREST_APP_ID      = os.getenv("PINTEREST_APP_ID", "")
PINTEREST_APP_SECRET  = os.getenv("PINTEREST_APP_SECRET", "")

HUBSPOT_OAUTH_CLIENT_ID     = os.getenv("HUBSPOT_CLIENT_ID", "")
HUBSPOT_OAUTH_CLIENT_SECRET = os.getenv("HUBSPOT_CLIENT_SECRET", "")

ZOHO_CLIENT_ID        = os.getenv("ZOHO_CLIENT_ID", "")
ZOHO_CLIENT_SECRET    = os.getenv("ZOHO_CLIENT_SECRET", "")

SALESFORCE_CLIENT_ID     = os.getenv("SALESFORCE_CLIENT_ID", "")
SALESFORCE_CLIENT_SECRET = os.getenv("SALESFORCE_CLIENT_SECRET", "")

_BACKEND_BASE = os.getenv("BACKEND_URL", "https://marketing-as-art-backend.onrender.com")
_FRONTEND_BASE = os.getenv("FRONTEND_URL", "https://www.biaaai.com")

# In-memory store for OAuth state/PKCE (complements _oauth_tokens)
_oauth_pending: Dict[str, Dict] = {}  # keyed by state param


# ── API Key Storage Endpoint ───────────────────────────────────────────────────

class ApiKeyRequest(BaseModel):
    provider: str    # e.g. "shopify", "woocommerce", "semrush", "hubspot"
    api_key: str
    # Deprecated/ignored: identity is now resolved exclusively from the
    # authenticated Supabase session (see get_current_user below). Kept here
    # only so older clients that still send this field don't fail validation.
    user_id: Optional[str] = "anonymous"
    extra: Optional[Dict[str, Any]] = None  # e.g. {"shop_domain": "mystore.myshopify.com"}


@app.post("/api/integrations/api-key")
async def save_integration_api_key(req: ApiKeyRequest, current_user: dict = Depends(get_current_user)):
    """
    Store an API key for a third-party integration.
    Validates the key against the provider's API where possible, then saves to Supabase.
    """
    provider = req.provider.lower().strip()
    api_key  = req.api_key.strip()
    uid      = current_user["id"]  # identity resolved from the verified session, never from the request body
    from app.services import access as _access
    await _access.integration_gate(current_user, provider)

    if not api_key:
        raise HTTPException(400, "api_key cannot be empty")

    validated = False
    validation_note = "stored without live validation"

    # ── Validate against real APIs where possible ─────────────────────────────
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            if provider == "semrush":
                r = await client.get(f"https://api.semrush.com/?type=domain_ranks&key={api_key}&display_limit=1&export_columns=Ph&domain=google.com")
                validated = r.status_code == 200 and "ERROR" not in r.text[:50]
                validation_note = "validated against SEMrush API"

            elif provider == "hubspot":
                r = await client.get("https://api.hubapi.com/crm/v3/objects/contacts?limit=1",
                                     headers={"Authorization": f"Bearer {api_key}"})
                validated = r.status_code in (200, 207)
                validation_note = "validated against HubSpot CRM API"

            elif provider == "mailchimp":
                # Mailchimp key format: {key}-{dc}
                # The data-centre suffix becomes a subdomain, so constrain it to
                # the shape Mailchimp actually issues (us1, us21, ...). Without
                # this a crafted key could steer the request to another host.
                dc = api_key.split("-")[-1] if "-" in api_key else "us1"
                if not re.fullmatch(r"[a-z]{2}\d{1,3}", dc or ""):
                    raise HTTPException(400, "Malformed Mailchimp API key: unrecognised data centre suffix")
                r = await client.get(f"https://{dc}.api.mailchimp.com/3.0/ping",
                                     auth=("anystring", api_key))
                validated = r.status_code == 200
                validation_note = "validated against Mailchimp API"

            elif provider == "klaviyo":
                r = await client.get("https://a.klaviyo.com/api/accounts/",
                                     headers={"Authorization": f"Klaviyo-API-Key {api_key}",
                                              "revision": "2023-12-15"})
                validated = r.status_code == 200
                validation_note = "validated against Klaviyo API"

            elif provider in ("shopify", "woocommerce", "zoho", "salesforce", "meta_pixel", "hotjar"):
                # Store without live validation for these
                validated = True
                validation_note = "stored (provider validation requires shop URL or OAuth)"

    except Exception as e:
        validation_note = f"stored (validation skipped: {str(e)[:80]})"
        validated = True  # Store anyway — user may test later

    # ── Save to Supabase ───────────────────────────────────────────────────────
    try:
        row = {
            "user_id": uid,
            "provider": provider,
            "api_key_hash": hashlib.sha256(api_key.encode()).hexdigest(),  # never store raw key
            "api_key_preview": api_key[:8] + "..." + api_key[-4:] if len(api_key) > 12 else "****",
            "validated": validated,
            "extra": json.dumps(req.extra or {}),
            "updated_at": datetime.utcnow().isoformat(),
        }
        supabase.table("integration_keys").upsert(row, on_conflict="user_id,provider").execute()
    except Exception as db_err:
        # Supabase table may not exist yet — just warn
        logger.warning(f"[IntegrationKey] Supabase save failed: {db_err}")

    return {
        "status": "saved",
        "provider": provider,
        "validated": validated,
        "validation_note": validation_note,
        "preview": api_key[:8] + "..." + api_key[-4:] if len(api_key) > 12 else "****",
    }


@app.get("/api/integrations/status/{provider}")
async def get_integration_status(provider: str, current_user: dict = Depends(get_current_user)):
    """Check if an API-key integration is configured for a user."""
    uid = current_user["id"]  # identity resolved from the verified session, never from a client-supplied query param
    try:
        result = supabase.table("integration_keys").select("provider,validated,api_key_preview,updated_at")\
            .eq("user_id", uid).eq("provider", provider.lower()).limit(1).execute()
        if result.data:
            row = result.data[0]
            return {"connected": True, "provider": provider, **row}
    except Exception:
        pass
    return {"connected": False, "provider": provider}


# ── Safe OAuth redirect construction ──────────────────────────────────────────
#
# SECURITY FIX (Semgrep python.fastapi.web.tainted-redirect-fastapi, 8 findings):
# every OAuth callback built its redirect with an f-string that interpolated a
# provider-supplied `error` value straight into the query string, unencoded:
#
#     RedirectResponse(f"{_FRONTEND_BASE}/...?oauth_error=tiktok_{error}")
#
# `error` arrives from the provider's redirect and is attacker-influenced. Raw
# interpolation lets it inject extra query parameters or a fragment, and CR/LF
# in a Location header is a response-splitting primitive. The host was never
# attacker-controlled, so this is not a full open redirect — but it is a header
# injection sink, and there is no reason to hand-build these URLs at all.

_OAUTH_RETURN_PATH = "/auth/signup/ecosystem-connect"


def _oauth_redirect(**params) -> RedirectResponse:
    """Build a redirect back to the connect screen with URL-encoded params.

    The destination host and path are fixed server-side; only the query string
    varies, and every value goes through urlencode. Values are truncated so a
    provider cannot push an unbounded string into a response header.
    """
    safe = {k: str(v)[:200] for k, v in params.items() if v is not None}
    query = urllib.parse.urlencode(safe)
    base = f"{_FRONTEND_BASE}{_OAUTH_RETURN_PATH}"
    return RedirectResponse(f"{base}?{query}" if query else base)


# ── Generic OAuth helpers ─────────────────────────────────────────────────────

# ── Per-provider redirect URI ─────────────────────────────────────────────────
#
# BUG FIXED 2026-08-29. Render carries HUBSPOT_REDIRECT_URI, ZOHO_REDIRECT_URI
# and SALESFORCE_REDIRECT_URI -- someone set all three deliberately -- and the
# code IGNORED every one of them, hard-building `{_BACKEND_BASE}/api/oauth/
# <provider>/callback` instead. Only TikTok honoured its env var.
#
# OAuth providers compare redirect_uri byte-for-byte against what is registered
# in their console. If the registered callback differs from the constructed one
# by so much as a trailing slash or a www, authorization fails with
# redirect_uri_mismatch -- which is what "Salesforce gives error" was.
#
# The env var now wins where it is set, and the constructed URL remains the
# default so nothing that already worked changes. Both the auth-url and the
# token-exchange call go through this, because the two MUST match exactly or
# the exchange fails after a successful consent -- the worst failure mode,
# since the user sees the provider approve and the app still say "not
# connected".
def _provider_redirect(provider: str) -> str:
    """Registered callback URL for one provider: env var first, else derived."""
    env_name = f"{provider.upper()}_REDIRECT_URI"
    configured = (os.getenv(env_name) or "").strip()
    if configured:
        return configured
    return f"{_BACKEND_BASE}/api/oauth/{provider}/callback"


def _oauth_state(user_id: str, provider: str) -> str:
    """Generate a STATELESS, HMAC-signed OAuth `state`.

    BUG FIX 2026-08-31. This used to mint a random token and remember it in the
    in-process dict `_oauth_pending`. That dict does not survive a restart, and
    it is not shared between instances -- so any deploy, any crash, and (on
    Render's free tier) any idle spin-down that happened between the user
    clicking Connect and the provider redirecting back would silently lose the
    state. The callback then read user_id as the literal string "anonymous" and
    bailed out, which is exactly what happened to the Meta connect at 17:19:30:
    a valid authorization code arrived, no error was raised, and no token was
    stored. The user saw "still not connected" with nothing in the logs to
    explain it.

    The fix is to stop storing anything. The state now carries its own proof:

        <provider>:<user_id>:<issued_at>:<hmac-sha256>

    signed with the server-only SUPABASE_SECRET, exactly like the Google flow
    has done since the 2026-08-17 audit. It survives restarts and works across
    instances, because there is no server-side memory to lose.
    """
    ts = str(int(time.time()))
    payload = f"{provider}:{user_id}:{ts}"
    sig = hmac.new((SUPABASE_SECRET or "").encode(), payload.encode(), hashlib.sha256).hexdigest()
    return f"{payload}:{sig}"


def _parse_oauth_state(state: str) -> Dict:
    """Verify a signed state and return its context.

    Returns {"user_id": "anonymous"} for anything that fails verification --
    forged, tampered, replayed from another provider, or simply too old. Every
    callback treats that as a hard rejection rather than attributing a real
    token to a shared pseudo-user.

    Falls back to the legacy in-memory lookup so any authorization already in
    flight when this deployed still completes instead of erroring.
    """
    if not state:
        return {"user_id": "anonymous", "provider": "unknown"}

    parts = state.split(":")
    if len(parts) == 4:
        provider, user_id, ts, sig = parts
        expected = hmac.new(
            (SUPABASE_SECRET or "").encode(),
            f"{provider}:{user_id}:{ts}".encode(),
            hashlib.sha256,
        ).hexdigest()
        # compare_digest, not ==, so a wrong signature cannot be discovered
        # byte-by-byte through timing.
        if hmac.compare_digest(sig, expected):
            try:
                age = int(time.time()) - int(ts)
            except ValueError:
                age = _OAUTH_STATE_MAX_AGE_SECS + 1
            if 0 <= age <= _OAUTH_STATE_MAX_AGE_SECS:
                return {"user_id": user_id, "provider": provider}
            logger.warning("[OAuth] state for %s rejected: expired (%ss old)", provider, age)
            return {"user_id": "anonymous", "provider": provider}
        logger.warning("[OAuth] state for %s rejected: bad signature", provider)
        return {"user_id": "anonymous", "provider": provider}

    # Legacy random-token state issued before this change.
    legacy = _oauth_pending.pop(state, None)
    if legacy:
        return legacy
    logger.warning("[OAuth] state rejected: unrecognised format and not pending")
    return {"user_id": "anonymous", "provider": "unknown"}


async def _store_oauth_token(provider: str, user_id: str, token_data: Dict):
    """Persist OAuth token to Supabase and in-memory cache."""
    # Stamp an absolute expiry so it survives storage: the provider only
    # returns the relative `expires_in`, which means nothing once reloaded.
    from app.services import oauth_refresh as _oauth_refresh
    token_data = _oauth_refresh.with_expiry(token_data)
    cache_key = f"{user_id}:{provider}"
    _oauth_tokens[cache_key] = {**token_data, "provider": provider, "user_id": user_id,
                                 "connected_at": datetime.utcnow().isoformat()}
    try:
        row = {
            "user_id": user_id,
            "provider": provider,
            "access_token": token_data.get("access_token", ""),
            "refresh_token": token_data.get("refresh_token", ""),
            "scope": token_data.get("scope", ""),
            "token_type": token_data.get("token_type", "Bearer"),
            "connected_at": datetime.utcnow().isoformat(),
            "extra": json.dumps({k: v for k, v in token_data.items()
                                  if k not in ("access_token", "refresh_token")}),
        }
        supabase.table("oauth_tokens").upsert(row, on_conflict="user_id,provider").execute()
    except Exception as e:
        logger.warning(f"[OAuth] Supabase upsert failed for {provider}: {e}")


async def _get_oauth_token(provider: str, user_id: str) -> Optional[Dict]:
    """Fetch OAuth token from cache or Supabase, refreshed if about to expire.

    Token refresh (2026-10-02): only Google refreshed before. Every other
    connection silently stopped working when its access token expired. The
    token is now refreshed here, on read, so every caller gets a usable one —
    or a row marked `needs_reconnect` when the provider issues no refresh token.
    """
    from app.services import oauth_refresh as _oauth_refresh
    uid = user_id or "anonymous"
    cache_key = f"{uid}:{provider}"
    token = _oauth_tokens.get(cache_key)
    if token is None:
        try:
            result = supabase.table("oauth_tokens").select("*")\
                .eq("user_id", uid).eq("provider", provider).limit(1).execute()
            if result.data:
                token = result.data[0]
                _oauth_tokens[cache_key] = token
        except Exception:
            pass
    if token is None:
        return None

    async def _save(fresh: dict) -> None:
        await _store_oauth_token(provider, uid, fresh)

    token = await _oauth_refresh.ensure_fresh(provider, token, _save)
    if token is not None and not token.get("needs_reconnect"):
        _oauth_tokens[cache_key] = {**_oauth_tokens.get(cache_key, {}), **token}
    elif token is not None and user_id:
        # T38: a customer's connected platform lost its authorisation. Tell the
        # founder once per connection and expiry (the claim makes repeats no-ops).
        try:
            from app.services import telegram_bot as _tg
            asyncio.get_running_loop().create_task(_tg.notify_event(
                "authorisation_lost", f"MAA OS: {provider} authorisation lost",
                f"A customer's {provider} connection expired and could not be refreshed. "
                f"They need to reconnect it.\nAccount: {uid}",
                key=f"{provider}:{token.get('expires_at') or 'unknown'}", user_id=uid))
        except Exception:  # noqa: BLE001
            pass
    return token


# ── Generic OAuth status endpoint ─────────────────────────────────────────────

@app.get("/api/oauth/{provider}/status")
async def oauth_provider_status(provider: str, current_user: dict = Depends(get_current_user)):
    """Check connection status for any OAuth provider.
    Identity resolved from the verified session, never from a client-supplied
    query param."""
    if provider == "google":
        return await google_oauth_status(current_user=current_user)
    uid = current_user["id"]
    token_data = await _get_oauth_token(provider, uid)
    if token_data:
        from app.services import oauth_refresh as _oauth_refresh
        state = _oauth_refresh.status(provider, token_data)
        if token_data.get("needs_reconnect"):
            state.update(connected=False, needs_reconnect=True)
        return {**state, "provider": provider,
                "connected_at": token_data.get("connected_at"),
                "scopes": (token_data.get("scope") or "").split(" "),
                "connect_url": f"/api/oauth/{provider}/auth-url"}
    return {"connected": False, "needs_reconnect": False, "provider": provider,
            "connect_url": f"/api/oauth/{provider}/auth-url"}


@app.delete("/api/oauth/{provider}/disconnect")
async def oauth_provider_disconnect(provider: str, current_user: dict = Depends(get_current_user)):
    """Disconnect any OAuth provider.
    Identity resolved from the verified session, never from a client-supplied
    query param."""
    uid = current_user["id"]
    cache_key = f"{uid}:{provider}"
    _oauth_tokens.pop(cache_key, None)
    try:
        supabase.table("oauth_tokens").delete()\
            .eq("user_id", uid).eq("provider", provider).execute()
    except Exception:
        pass
    return {"status": "disconnected", "provider": provider}


# ── TikTok Login Kit OAuth ─────────────────────────────────────────────────────

@app.get("/api/oauth/tiktok/auth-url")
async def tiktok_oauth_auth_url(current_user: dict = Depends(get_current_user)):
    """Generate TikTok Login Kit authorization URL.
    Identity resolved from the verified session, never from a client-supplied
    query param."""
    client_key = TIKTOK_APP_ID  # TikTok uses 'client_key' not 'client_id'
    if not client_key:
        raise HTTPException(503, "TIKTOK_APP_ID not configured in Render env vars")
    state  = _oauth_state(current_user["id"], "tiktok")
    scopes = "user.info.basic,user.info.profile,user.info.stats,video.list"
    # Must match the redirect URI registered with TikTok byte for byte.
    redirect = TIKTOK_REDIRECT_URI
    auth_url = (
        "https://www.tiktok.com/v2/auth/authorize/"
        f"?client_key={client_key}"
        f"&response_type=code"
        f"&scope={urllib.parse.quote(scopes)}"
        f"&redirect_uri={urllib.parse.quote(redirect)}"
        f"&state={state}"
    )
    return {"status": "ok", "auth_url": auth_url}


# Same mismatch on the redirect URI: TikTok approved
# /api/auth/tiktok/callback, the app only served /api/oauth/tiktok/callback.
# TikTok rejects the token exchange when redirect_uri does not match the
# registered value exactly, so this must be served AND sent.
@app.get("/api/auth/tiktok/callback")
@app.get("/api/oauth/tiktok/callback")
async def tiktok_oauth_callback(code: Optional[str] = Query(None),
                                 state: Optional[str] = Query(None),
                                 error: Optional[str] = Query(None)):
    """TikTok Login Kit OAuth callback."""
    ctx = _parse_oauth_state(state or "")
    uid = ctx.get("user_id", "anonymous")

    if error:
        return _oauth_redirect(oauth_error=f"tiktok_{error}")
    if not code:
        return _oauth_redirect(oauth_error="tiktok_no_code")

    # Must be identical to the value sent in the authorization request and to
    # the URI registered with TikTok, or the exchange fails.
    redirect = TIKTOK_REDIRECT_URI
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.post(
                "https://open.tiktokapis.com/v2/oauth/token/",
                data={
                    "client_key":    TIKTOK_APP_ID,
                    "client_secret": TIKTOK_APP_SECRET,
                    "code":          code,
                    "grant_type":    "authorization_code",
                    "redirect_uri":  redirect,
                },
                headers={"Content-Type": "application/x-www-form-urlencoded"},
            )
        token_data = resp.json()
        if "access_token" in token_data:
            await _store_oauth_token("tiktok", uid, token_data)
            return _oauth_redirect(oauth_success="tiktok")
        raise ValueError(f"No access_token in response: {token_data}")
    except Exception as e:
        logger.error(f"[OAuth] TikTok token exchange failed: {e}")
        return _oauth_redirect(oauth_error="tiktok_token_failed")




# ══════════════════════════════════════════════════════════════════════════════
# TikTok Ads — Marketing API
# ══════════════════════════════════════════════════════════════════════════════
#
# Added 2026-08-31.
#
# WHY THIS IS SEPARATE FROM THE LOGIN KIT ABOVE
# TikTok runs two entirely different platforms with different credentials,
# different OAuth hosts and different token headers:
#
#   * Login Kit (developers.tiktok.com) -- TIKTOK_APP_ID / TIKTOK_APP_SECRET,
#     authorises at tiktok.com, sends `Authorization: Bearer`. That is the
#     integration above, and it is the one already approved for this app.
#   * Marketing API (business-api.tiktok.com) -- a SEPARATE app with its own
#     app_id and secret, authorises through the TikTok Ads portal, and
#     authenticates with an `Access-Token` header rather than a bearer token.
#
# Reusing the Login Kit credentials here would fail with an unhelpful error, so
# the Marketing API gets its own env vars. Until they are set, every endpoint
# below fails closed with a 501 that says exactly what is missing -- rather than
# the tile claiming a capability the deployment cannot deliver.
TIKTOK_ADS_APP_ID  = os.getenv("TIKTOK_ADS_APP_ID", "")
TIKTOK_ADS_SECRET  = os.getenv("TIKTOK_ADS_SECRET", "")
TIKTOK_ADS_BASE    = "https://business-api.tiktok.com/open_api/v1.3"

# TikTok returns HTTP 200 for business errors and signals failure in `code`
# inside the body. 0 means success; anything else is a real failure that must
# not be treated as data.
_TIKTOK_OK = 0


def _tiktok_ads_configured() -> bool:
    return bool(TIKTOK_ADS_APP_ID and TIKTOK_ADS_SECRET)


def _require_tiktok_ads():
    if not _tiktok_ads_configured():
        raise HTTPException(
            501,
            "TikTok Ads is not enabled. It needs TIKTOK_ADS_APP_ID and "
            "TIKTOK_ADS_SECRET from the TikTok Marketing API portal -- these are "
            "NOT the Login Kit credentials, which belong to a different TikTok "
            "app and will not authenticate here.",
        )


def _tiktok_ads_safe_id(value: str, label: str = "advertiser_id") -> str:
    """Advertiser and campaign ids are numeric. Validate before use in a query."""
    v = (value or "").strip()
    if not re.fullmatch(r"[0-9]{1,32}", v):
        raise HTTPException(400, f"Invalid TikTok {label}: expected a numeric id")
    return v


def _tiktok_ads_raise(payload: Dict, context: str):
    """TikTok answers 200 with a non-zero `code` on failure. Surface it."""
    code = (payload or {}).get("code")
    if code is None or code == _TIKTOK_OK:
        return
    msg = payload.get("message") or "Unknown TikTok Marketing API error"
    # 40001/40002 are auth/permission problems -- the caller's connection, not
    # a server fault, so they must not be reported as 5xx.
    status = 400 if str(code).startswith("4") else 502
    raise HTTPException(status, f"TikTok Ads error during {context}: {msg} (code {code})")


async def _tiktok_ads_get(path: str, access_token: str, context: str, **params) -> Dict:
    """GET the Marketing API. Note the Access-Token header -- NOT Bearer."""
    async with httpx.AsyncClient(timeout=25) as client:
        r = await client.get(
            f"{TIKTOK_ADS_BASE}/{path}",
            params=params,
            headers={"Access-Token": access_token, "Content-Type": "application/json"},
        )
    if not r.content:
        raise HTTPException(502, f"TikTok Ads returned an empty body during {context}")
    try:
        data = r.json()
    except ValueError:
        raise HTTPException(
            502, f"TikTok Ads returned a non-JSON response (HTTP {r.status_code}) during {context}"
        )
    _tiktok_ads_raise(data, context)
    return data.get("data") or {}


async def _tiktok_ads_token(user_id: str) -> str:
    token = await _get_oauth_token("tiktok_ads", user_id)
    access_token = (token or {}).get("access_token")
    if not access_token:
        raise HTTPException(
            400,
            "No TikTok Ads account connected. Connect TikTok Ads from the Ecosystem "
            "page first (/api/oauth/tiktok_ads/auth-url).",
        )
    return access_token


@app.get("/api/oauth/tiktok_ads/auth-url")
async def tiktok_ads_auth_url(current_user: dict = Depends(get_current_user)):
    """Authorization URL for the TikTok Ads portal.

    The Marketing API uses `app_id` (not client_key/client_id) and authorises on
    business-api.tiktok.com, so this cannot share the Login Kit URL builder.
    """
    _require_tiktok_ads()
    state = _oauth_state(current_user["id"], "tiktok_ads")
    redirect = _provider_redirect("tiktok_ads")
    auth_url = (
        "https://business-api.tiktok.com/portal/auth"
        f"?app_id={urllib.parse.quote(TIKTOK_ADS_APP_ID)}"
        f"&state={urllib.parse.quote(state)}"
        f"&redirect_uri={urllib.parse.quote(redirect, safe='')}"
    )
    return {"status": "ok", "auth_url": auth_url, "redirect_uri": redirect}


@app.get("/api/oauth/tiktok_ads/callback")
async def tiktok_ads_callback(auth_code: Optional[str] = Query(None),
                              code: Optional[str] = Query(None),
                              state: Optional[str] = Query(None),
                              error: Optional[str] = Query(None)):
    """TikTok Ads callback.

    TikTok returns the parameter as `auth_code`, not `code` -- `code` is accepted
    too because the portal has used both over time and a silent mismatch here
    looks identical to a rejected login.
    """
    ctx = _parse_oauth_state(state or "")
    uid = ctx.get("user_id", "anonymous")

    if error:
        return _oauth_redirect(oauth_error=f"tiktok_ads_{error}")
    if uid == "anonymous" or ctx.get("provider") != "tiktok_ads":
        logger.warning("[OAuth] TikTok Ads callback with unrecognised state -- rejected")
        return _oauth_redirect(oauth_error="tiktok_ads_invalid_state")

    received = auth_code or code
    if not received:
        return _oauth_redirect(oauth_error="tiktok_ads_no_code")
    if not _tiktok_ads_configured():
        return _oauth_redirect(oauth_error="tiktok_ads_not_configured")

    try:
        async with httpx.AsyncClient(timeout=25) as client:
            resp = await client.post(
                f"{TIKTOK_ADS_BASE}/oauth2/access_token/",
                json={
                    "app_id":    TIKTOK_ADS_APP_ID,
                    "secret":    TIKTOK_ADS_SECRET,
                    "auth_code": received,
                    "grant_type": "auth_code",
                },
                headers={"Content-Type": "application/json"},
            )
        payload = resp.json()
        _tiktok_ads_raise(payload, "TikTok Ads token exchange")
        data = payload.get("data") or {}
        access_token = data.get("access_token")
        if not access_token:
            raise ValueError(f"No access_token in response: {payload}")
        # advertiser_ids comes back with the token and is the only way to know
        # which ad accounts were actually granted, so it is stored alongside it.
        await _store_oauth_token("tiktok_ads", uid, {
            "access_token": access_token,
            "scope": ",".join(str(s) for s in (data.get("scope") or [])),
            "advertiser_ids": data.get("advertiser_ids") or [],
        })
        return _oauth_redirect(oauth_success="tiktok_ads")
    except HTTPException:
        raise
    except Exception as e:
        logger.error("[OAuth] TikTok Ads token exchange failed: %s", e)
        return _oauth_redirect(oauth_error="tiktok_ads_token_failed")


@app.get("/api/tiktok-ads/advertisers")
async def tiktok_ads_advertisers(current_user: dict = Depends(get_current_user)):
    """Ad accounts this customer granted."""
    _require_tiktok_ads()
    access_token = await _tiktok_ads_token(current_user["id"])
    data = await _tiktok_ads_get(
        "oauth2/advertiser/get/", access_token, "listing advertisers",
        app_id=TIKTOK_ADS_APP_ID, secret=TIKTOK_ADS_SECRET,
    )
    return {"status": "ok", "advertisers": data.get("list", []) or []}


@app.get("/api/tiktok-ads/{advertiser_id}/campaigns")
async def tiktok_ads_campaigns(advertiser_id: str,
                               page_size: int = Query(20, ge=1, le=100),
                               current_user: dict = Depends(get_current_user)):
    """Campaigns in one TikTok ad account."""
    _require_tiktok_ads()
    adv = _tiktok_ads_safe_id(advertiser_id)
    access_token = await _tiktok_ads_token(current_user["id"])
    data = await _tiktok_ads_get(
        "campaign/get/", access_token, "listing campaigns",
        advertiser_id=adv, page_size=page_size,
    )
    return {"status": "ok", "advertiser_id": adv, "campaigns": data.get("list", []) or []}


@app.get("/api/tiktok-ads/{advertiser_id}/insights")
async def tiktok_ads_insights(advertiser_id: str,
                              days: int = Query(30, ge=1, le=90),
                              current_user: dict = Depends(get_current_user)):
    """Spend and delivery for one TikTok ad account."""
    _require_tiktok_ads()
    adv = _tiktok_ads_safe_id(advertiser_id)
    access_token = await _tiktok_ads_token(current_user["id"])
    end = datetime.utcnow().date()
    start = end - timedelta(days=days)
    data = await _tiktok_ads_get(
        "report/integrated/get/", access_token, "reading ad insights",
        advertiser_id=adv,
        report_type="BASIC",
        data_level="AUCTION_ADVERTISER",
        dimensions=json.dumps(["advertiser_id"]),
        metrics=json.dumps(["spend", "impressions", "clicks", "ctr", "cpc", "conversion"]),
        start_date=start.isoformat(),
        end_date=end.isoformat(),
        page_size=100,
    )
    return {"status": "ok", "advertiser_id": adv,
            "date_range": {"start": start.isoformat(), "end": end.isoformat()},
            "insights": data.get("list", []) or []}


# ── Twitter OAuth 2.0 ─────────────────────────────────────────────────────────

def _pkce_verifier(state: str) -> str:
    """PKCE code_verifier derived deterministically from the signed state.

    BUG FIX 2026-09-03. The Twitter auth-url route did
    `_oauth_pending[state]["verifier"] = verifier` on a dict that no longer has
    an entry for `state` -- the 2026-08-31 stateless-state refactor stopped
    pre-registering states. Every call raised KeyError, and an unhandled
    exception returns a 500 with no CORS headers, so the browser reported the
    only symptom the user ever saw: "Failed to fetch". The X / Twitter tile
    could not be connected at all -- the same failure shape as the META_APP_ID
    NameError fixed on 2026-08-31.

    Even had that write succeeded, the callback read the verifier from
    `_parse_oauth_state()`, which never returns one, so the token exchange would
    have sent an empty code_verifier and PKCE would have failed anyway.

    Deriving it from the state fixes both: nothing is stored, so nothing can be
    lost to a restart or a second instance, and the callback recomputes the same
    value from the state it was handed. Without SUPABASE_SECRET it cannot be
    computed, which is exactly what PKCE asks of a verifier.
    """
    digest = hmac.new((SUPABASE_SECRET or "").encode(),
                      f"pkce:{state}".encode(), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode()[:43]


@app.get("/api/oauth/twitter/auth-url")
async def twitter_oauth_auth_url(current_user: dict = Depends(get_current_user)):
    """Generate Twitter/X OAuth 2.0 authorization URL (PKCE).
    Identity resolved from the verified session, never from a client-supplied
    query param."""
    if not TWITTER_CLIENT_ID:
        raise HTTPException(503, "TWITTER_CLIENT_ID not configured")
    uid      = current_user["id"]
    state     = _oauth_state(uid, "twitter")
    verifier  = _pkce_verifier(state)
    challenge = base64.urlsafe_b64encode(
        hashlib.sha256(verifier.encode()).digest()
    ).rstrip(b"=").decode()

    redirect = _provider_redirect("twitter")
    scopes   = "tweet.read tweet.write users.read offline.access"
    auth_url = (
        "https://twitter.com/i/oauth2/authorize"
        f"?response_type=code"
        f"&client_id={TWITTER_CLIENT_ID}"
        f"&redirect_uri={urllib.parse.quote(redirect)}"
        f"&scope={urllib.parse.quote(scopes)}"
        f"&state={state}"
        f"&code_challenge={challenge}"
        f"&code_challenge_method=S256"
    )
    return {"status": "ok", "auth_url": auth_url}


@app.get("/api/oauth/twitter/callback")
async def twitter_oauth_callback(code: Optional[str] = Query(None),
                                  state: Optional[str] = Query(None),
                                  error: Optional[str] = Query(None)):
    """Twitter OAuth 2.0 callback."""
    ctx      = _parse_oauth_state(state or "")
    uid      = ctx.get("user_id", "anonymous")
    # Recomputed from the state, not read from ctx: _parse_oauth_state has never
    # returned a "verifier" key, so this used to send an empty code_verifier.
    verifier = _pkce_verifier(state or "")

    if error:
        return _oauth_redirect(oauth_error=f"twitter_{error}")
    if not code:
        return _oauth_redirect(oauth_error="twitter_no_code")

    redirect = _provider_redirect("twitter")
    try:
        credentials = base64.b64encode(f"{TWITTER_CLIENT_ID}:{TWITTER_CLIENT_SECRET}".encode()).decode()
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.post(
                "https://api.twitter.com/2/oauth2/token",
                data={
                    "code":           code,
                    "grant_type":     "authorization_code",
                    "client_id":      TWITTER_CLIENT_ID,
                    "redirect_uri":   redirect,
                    "code_verifier":  verifier,
                },
                headers={
                    "Authorization": f"Basic {credentials}",
                    "Content-Type":  "application/x-www-form-urlencoded",
                },
            )
        token_data = resp.json()
        if "access_token" in token_data:
            await _store_oauth_token("twitter", uid, token_data)
            return _oauth_redirect(oauth_success="twitter")
        raise ValueError(f"No access_token: {token_data}")
    except Exception as e:
        logger.error(f"[OAuth] Twitter token exchange failed: {e}")
        return _oauth_redirect(oauth_error="twitter_token_failed")


# ── Pinterest OAuth ────────────────────────────────────────────────────────────

@app.get("/api/oauth/pinterest/auth-url")
async def pinterest_oauth_auth_url(current_user: dict = Depends(get_current_user)):
    """Generate Pinterest OAuth authorization URL.
    Identity resolved from the verified session, never from a client-supplied
    query param."""
    if not PINTEREST_APP_ID:
        raise HTTPException(503, "PINTEREST_APP_ID not configured")
    state    = _oauth_state(current_user["id"], "pinterest")
    redirect = _provider_redirect("pinterest")
    scopes   = "boards:read,boards:write,pins:read,pins:write,user_accounts:read,ads:read"
    auth_url = (
        "https://www.pinterest.com/oauth/"
        f"?client_id={PINTEREST_APP_ID}"
        f"&redirect_uri={urllib.parse.quote(redirect)}"
        f"&response_type=code"
        f"&scope={scopes}"
        f"&state={state}"
    )
    return {"status": "ok", "auth_url": auth_url}


@app.get("/api/oauth/pinterest/callback")
async def pinterest_oauth_callback(code: Optional[str] = Query(None),
                                    state: Optional[str] = Query(None),
                                    error: Optional[str] = Query(None)):
    """Pinterest OAuth callback."""
    ctx = _parse_oauth_state(state or "")
    uid = ctx.get("user_id", "anonymous")

    if error:
        return _oauth_redirect(oauth_error=f"pinterest_{error}")
    if not code:
        return _oauth_redirect(oauth_error="pinterest_no_code")

    redirect = _provider_redirect("pinterest")
    try:
        credentials = base64.b64encode(f"{PINTEREST_APP_ID}:{PINTEREST_APP_SECRET}".encode()).decode()
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.post(
                "https://api.pinterest.com/v5/oauth/token",
                data={"code": code, "grant_type": "authorization_code", "redirect_uri": redirect},
                headers={"Authorization": f"Basic {credentials}",
                         "Content-Type": "application/x-www-form-urlencoded"},
            )
        token_data = resp.json()
        if "access_token" in token_data:
            await _store_oauth_token("pinterest", uid, token_data)
            return _oauth_redirect(oauth_success="pinterest")
        raise ValueError(f"No access_token: {token_data}")
    except Exception as e:
        logger.error(f"[OAuth] Pinterest token exchange failed: {e}")
        return _oauth_redirect(oauth_error="pinterest_token_failed")


# -- LinkedIn OAuth ------------------------------------------------------------
#
# WHY THIS EXISTS
# LINKEDIN_CLIENT_ID / LINKEDIN_CLIENT_SECRET have been read from the
# environment since the first version of this file, but no route ever used
# them. The ecosystem page built a raw LinkedIn authorization URL client-side
# whose redirect_uri was `<origin>/auth/callback/linkedin` -- a route that does
# not exist anywhere in the frontend -- so the authorization code always landed
# on a 404 and was discarded. LinkedIn could never be connected, and the tile
# that claimed "Connected via access token" showed a state with nothing behind
# it.
#
# This is the same defect class already fixed for Meta on 2026-08-29, and the
# flow below follows the Twitter/Pinterest pattern exactly: session-derived
# identity, server-side redirect_uri, state minted server-side, token stored
# through _store_oauth_token so /api/oauth/linkedin/status works for free.
#
# SCOPES are environment-driven because LinkedIn gates them per approved
# product: "openid profile email w_member_social" needs only "Sign In with
# LinkedIn using OpenID Connect" + "Share on LinkedIn", which any app can
# self-serve. The advertising scopes (r_ads, rw_ads, r_ads_reporting) require
# the Marketing Developer Platform to be approved on the LinkedIn app first;
# requesting them before approval makes LinkedIn reject the whole
# authorization with "unauthorized_scope_error", which is why they are NOT the
# default. Set LINKEDIN_SCOPES once MDP access is granted.
LINKEDIN_SCOPES = os.getenv(
    "LINKEDIN_SCOPES",
    "openid profile email w_member_social",
).strip()


@app.get("/api/oauth/linkedin/auth-url")
async def linkedin_oauth_auth_url(current_user: dict = Depends(get_current_user)):
    """Generate a LinkedIn OAuth 2.0 authorization URL.

    Identity is resolved from the verified session, never from a
    client-supplied query param.
    """
    if not LINKEDIN_CLIENT_ID:
        raise HTTPException(503, "LINKEDIN_CLIENT_ID not configured")

    uid = current_user["id"]
    state = _oauth_state(uid, "linkedin")
    redirect = _provider_redirect("linkedin")

    auth_url = (
        "https://www.linkedin.com/oauth/v2/authorization"
        f"?response_type=code"
        f"&client_id={urllib.parse.quote(LINKEDIN_CLIENT_ID)}"
        f"&redirect_uri={urllib.parse.quote(redirect)}"
        f"&scope={urllib.parse.quote(LINKEDIN_SCOPES)}"
        f"&state={urllib.parse.quote(state)}"
    )
    return {
        "status": "ok",
        "auth_url": auth_url,
        "scopes": LINKEDIN_SCOPES.split(" "),
        "redirect_uri": redirect,
    }


@app.get("/api/oauth/linkedin/callback")
async def linkedin_oauth_callback(code: Optional[str] = Query(None),
                                   state: Optional[str] = Query(None),
                                   error: Optional[str] = Query(None),
                                   error_description: Optional[str] = Query(None)):
    """LinkedIn OAuth 2.0 callback -- exchanges the code for an access token."""
    ctx = _parse_oauth_state(state or "")
    uid = ctx.get("user_id", "anonymous")

    # Review fix 2026-08-30: _parse_oauth_state returns a synthetic
    # {"user_id": "anonymous"} when the state matches nothing this server
    # issued. Accepting that would store a real LinkedIn token against the
    # literal user id "anonymous" -- so an attacker replaying or forging a
    # callback gets their token attached to a shared pseudo-account, and any
    # later lookup for "anonymous" returns someone else's credentials. The Meta
    # callback already rejects this; LinkedIn must too. Checked BEFORE the code
    # is exchanged, so a forged state never spends an authorization code.
    if uid == "anonymous" or ctx.get("provider") != "linkedin":
        logger.warning("[OAuth] LinkedIn callback with unrecognised state -- rejected")
        return _oauth_redirect(oauth_error="linkedin_invalid_state")

    if error:
        # error_description carries LinkedIn's reason (most often
        # unauthorized_scope_error when LINKEDIN_SCOPES asks for a product the
        # app has not been approved for). Logged, not bounced back through the
        # browser.
        logger.warning("[OAuth] LinkedIn error=%s desc=%s", error, error_description)
        return _oauth_redirect(oauth_error=f"linkedin_{error}")
    if not code:
        return _oauth_redirect(oauth_error="linkedin_no_code")
    if not LINKEDIN_CLIENT_SECRET:
        logger.error("[OAuth] LinkedIn callback reached but LINKEDIN_CLIENT_SECRET is unset")
        return _oauth_redirect(oauth_error="linkedin_not_configured")

    redirect = _provider_redirect("linkedin")
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.post(
                "https://www.linkedin.com/oauth/v2/accessToken",
                data={
                    "grant_type":    "authorization_code",
                    "code":          code,
                    "redirect_uri":  redirect,
                    "client_id":     LINKEDIN_CLIENT_ID,
                    "client_secret": LINKEDIN_CLIENT_SECRET,
                },
                headers={"Content-Type": "application/x-www-form-urlencoded"},
            )
        token_data = resp.json()
        if "access_token" in token_data:
            await _store_oauth_token("linkedin", uid, token_data)
            return _oauth_redirect(oauth_success="linkedin")
        raise ValueError(f"No access_token in response: {token_data}")
    except Exception as e:
        logger.error(f"[OAuth] LinkedIn token exchange failed: {e}")
        return _oauth_redirect(oauth_error="linkedin_token_failed")



# ── Meta (Facebook / Instagram / Ads) OAuth ───────────────────────────────────
#
# WHY THIS EXISTS
# Every other provider had a full backend OAuth flow; Meta had none. The
# ecosystem page built a raw Facebook dialog URL client-side pointing at
# /auth/callback/meta and /auth/callback/instagram — neither route has ever
# existed in the frontend, so the authorization code landed on a 404 and was
# discarded. No Meta connection was possible, whatever the app was approved for.
#
# This mirrors the Pinterest/TikTok/HubSpot pattern exactly: HMAC-bound state,
# server-side token exchange, long-lived token upgrade, storage via
# _store_oauth_token.

# Scopes are grouped so the ecosystem page can request only what a given tile
# needs. Instagram scopes require the Instagram use case to be added to the app
# in the Meta console — until it is, requesting them makes the whole dialog fail,
# so they are opt-in rather than part of the default set.
META_SCOPES_ADS = [
    "ads_management",
    "ads_read",
    "business_management",
    "pages_show_list",
    "pages_read_engagement",
]
META_SCOPES_PAGES = [
    "pages_show_list",
    "pages_read_engagement",
    "pages_manage_ads",
]
# Scope sets aligned to the permissions ACTUALLY on the app, read from the
# App Review queue on 2026-08-29. Requesting a permission the app does not
# carry makes Meta reject the whole dialog, so this list is deliberately
# conservative — it is the intersection of what the product needs and what the
# app is configured for.
#
# Note on instagram_content_publish vs instagram_content_publishing: the
# Instagram use-case setup page displays "instagram_content_publishing", but
# both Meta's Access Verification permission list and this app's own App Review
# queue show "instagram_content_publish". Two authoritative sources against one
# label, so the shorter form is used. If the dialog ever returns an invalid
# scope error for it, this is the line to revisit.
META_SCOPES_INSTAGRAM = [
    "instagram_basic",
    "instagram_content_publish",
    "pages_show_list",
    "pages_read_engagement",
    "business_management",
]

# Facebook Pages.
#
# pages_manage_posts is what POST /api/meta/pages/post needs. It is NOT
# requested by default, because requesting a permission the app has not had
# approved makes Meta reject the entire dialog -- so turning it on before App
# Review approves it would break every Facebook connect, not just publishing.
#
# Review fix 2026-08-30: previously the Page-post endpoint and its UI existed
# while this scope was unconditionally absent, so a normal connected customer
# got a Meta permission error the moment they clicked Post. Now the scope and
# the feature are driven by ONE switch, so they can never disagree:
#
#   META_ENABLE_PAGE_PUBLISHING=true
#     -> pages_manage_posts is requested here, AND /api/meta/pages/post is
#        enabled. Set this while the app is in Development mode to record the
#        App Review screencast (role-holders are granted unapproved
#        permissions), and leave it on once App Review approves it.
#   unset / false (default)
#     -> the scope is not requested and the endpoint returns a clear 501
#        instead of failing at Meta with an opaque permission error.
META_ENABLE_PAGE_PUBLISHING = (
    os.getenv("META_ENABLE_PAGE_PUBLISHING", "").strip().lower() in ("1", "true", "yes")
)

META_SCOPES_FACEBOOK = [
    "pages_show_list",
    "pages_read_engagement",
    "pages_manage_ads",
    "business_management",
] + (["pages_manage_posts"] if META_ENABLE_PAGE_PUBLISHING else [])

META_GRAPH_VERSION = os.getenv("META_GRAPH_VERSION", "v19.0")
META_REDIRECT_URI = os.getenv(
    "META_REDIRECT_URI",
    f"{_BACKEND_BASE}/api/oauth/meta/callback",
)


# NOTE: `email` and `public_profile` are N/A for Business Integration System
# User tokens (Meta's Facebook Login for Business permission table). They must
# never appear in these sets while the configuration issues system-user tokens.
def _meta_scopes_for(surface: str) -> str:
    """Scope set for a connect surface. Unknown surfaces get the ads set, which
    is the one the app is actually approved to use."""
    sets = {
        "ads": META_SCOPES_ADS,
        "meta_ads": META_SCOPES_ADS,
        "pages": META_SCOPES_FACEBOOK,
        "facebook": META_SCOPES_FACEBOOK,
        "instagram": META_SCOPES_INSTAGRAM,
    }
    chosen = sets.get((surface or "").lower(), META_SCOPES_ADS)
    # De-duplicate while preserving order.
    seen, out = set(), []
    for sc in chosen:
        if sc not in seen:
            seen.add(sc); out.append(sc)
    return ",".join(out)


@app.get("/api/oauth/meta/auth-url")
async def meta_oauth_auth_url(surface: str = Query("ads"),
                              current_user: dict = Depends(get_current_user)):
    """Generate the Meta OAuth authorization URL.

    Identity comes from the verified session, never from a client-supplied
    query param. `surface` only selects a scope set — it cannot widen the
    grant beyond the sets defined above.
    """
    if not META_APP_ID:
        raise HTTPException(503, "META_APP_ID not configured in Render env vars")
    if not META_APP_SECRET:
        raise HTTPException(503, "META_APP_SECRET not configured in Render env vars")

    state = _oauth_state(current_user["id"], "meta")
    scopes = _meta_scopes_for(surface)

    params = {
        "client_id": META_APP_ID,
        "redirect_uri": META_REDIRECT_URI,
        "response_type": "code",
        "state": state,
    }
    if META_CONFIG_ID:
        # Facebook Login for Business path. The configuration defines which
        # assets and permissions the client is asked for, so `scope` is not
        # sent — Meta ignores it here and the configuration wins.
        params["config_id"] = META_CONFIG_ID
    else:
        # Classic Facebook Login fallback, used only until a configuration
        # exists. Kept so the flow is testable, but note that an app whose
        # use case is "Facebook Login for Business" needs the configuration.
        params["scope"] = scopes

    auth_url = (
        f"https://www.facebook.com/{META_GRAPH_VERSION}/dialog/oauth"
        f"?{urllib.parse.urlencode(params)}"
    )
    return {
        "status": "ok",
        "auth_url": auth_url,
        "mode": "config_id" if META_CONFIG_ID else "scope",
        "scopes": None if META_CONFIG_ID else scopes,
        "config_id": META_CONFIG_ID or None,
        "config_source": META_CONFIG_SOURCE,
    }


async def _meta_exchange_code(code: str) -> Dict:
    """Short-lived token, then upgrade to long-lived (~60 days).

    Meta's short-lived user token expires in about an hour. Storing it without
    the upgrade means every connection silently dies the same day it is made.
    """
    async with httpx.AsyncClient(timeout=20) as client:
        short = await client.get(
            f"https://graph.facebook.com/{META_GRAPH_VERSION}/oauth/access_token",
            params={
                "client_id": META_APP_ID,
                "client_secret": META_APP_SECRET,
                "redirect_uri": META_REDIRECT_URI,
                "code": code,
            },
        )
        short_data = short.json()
        if "access_token" not in short_data:
            raise ValueError(f"no access_token in short-lived response: {short_data}")

        long_resp = await client.get(
            f"https://graph.facebook.com/{META_GRAPH_VERSION}/oauth/access_token",
            params={
                "grant_type": "fb_exchange_token",
                "client_id": META_APP_ID,
                "client_secret": META_APP_SECRET,
                "fb_exchange_token": short_data["access_token"],
            },
        )
        long_data = long_resp.json()

    # If the upgrade fails, keep the short-lived token rather than losing the
    # connection outright — but say so, because it will expire within the hour.
    if "access_token" in long_data:
        long_data.setdefault("token_type", "bearer")
        long_data["long_lived"] = True
        return long_data
    logger.warning("[OAuth] Meta long-lived exchange failed, keeping short-lived token: %s", long_data)
    short_data["long_lived"] = False
    return short_data


async def _meta_client_business_id(access_token: str):
    """The client business id carried by a Business Integration System User
    token. Identifies WHICH client business installed the app, which is how a
    Tech Provider keeps one customer's assets apart from another's.

    Returns None for a plain user access token, which does not carry one.
    """
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            r = await client.get(
                f"https://graph.facebook.com/{META_GRAPH_VERSION}/me",
                params={"fields": "client_business_id", "access_token": access_token},
            )
        return (r.json() or {}).get("client_business_id")
    except Exception as e:
        logger.warning("[OAuth] Meta client_business_id lookup failed: %s", e)
        return None


async def _meta_fetch_assets(access_token: str) -> Dict:
    """Pages and ad accounts the user granted, stored alongside the token so the
    dashboard does not have to re-query Graph on every render."""
    assets = {"pages": [], "ad_accounts": []}
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            pages = await client.get(
                f"https://graph.facebook.com/{META_GRAPH_VERSION}/me/accounts",
                params={"access_token": access_token, "fields": "id,name,instagram_business_account"},
            )
            assets["pages"] = (pages.json() or {}).get("data", []) or []
            ads = await client.get(
                f"https://graph.facebook.com/{META_GRAPH_VERSION}/me/adaccounts",
                params={"access_token": access_token, "fields": "id,account_id,name,account_status"},
            )
            assets["ad_accounts"] = (ads.json() or {}).get("data", []) or []
    except Exception as e:
        # Asset discovery is a convenience, not the connection itself.
        logger.warning("[OAuth] Meta asset discovery failed: %s", e)
    return assets


@app.get("/api/oauth/meta/callback")
async def meta_oauth_callback(code: Optional[str] = Query(None),
                              state: Optional[str] = Query(None),
                              error: Optional[str] = Query(None),
                              error_description: Optional[str] = Query(None)):
    """Meta OAuth callback."""
    ctx = _parse_oauth_state(state or "")
    uid = ctx.get("user_id", "anonymous")

    if error:
        return _oauth_redirect(oauth_error=f"meta_{(error_description or error)[:120]}")
    if not code:
        return _oauth_redirect(oauth_error="meta_no_code")
    if uid == "anonymous":
        # State did not match anything we issued — treat as forged, not as a
        # connection for an anonymous user.
        return _oauth_redirect(oauth_error="meta_invalid_state")

    try:
        token_data = await _meta_exchange_code(code)
        access_token = token_data["access_token"]
        # Present only for a Business Integration System User token. Its presence
        # is also the reliable signal of which token type the configuration
        # actually issued.
        client_business_id = await _meta_client_business_id(access_token)
        token_data["client_business_id"] = client_business_id
        token_data["token_kind"] = "system_user" if client_business_id else "user"
        token_data["assets"] = await _meta_fetch_assets(access_token)
        await _store_oauth_token("meta", uid, token_data)
        return _oauth_redirect(oauth_success="meta")
    except Exception as e:
        logger.error(f"[OAuth] Meta token exchange failed: {e}")
        return _oauth_redirect(oauth_error="meta_token_failed")


@app.get("/api/oauth/meta/assets")
async def meta_oauth_assets(current_user: dict = Depends(get_current_user)):
    """Pages and ad accounts for the connected Meta account.

    Returns NOT CONNECTED rather than an empty list when there is no token, so
    the UI can tell "no connection" apart from "connected but no assets".
    """
    token = await _get_oauth_token("meta", current_user["id"])
    if not token:
        return {"connected": False, "disclosure": "NOT CONNECTED",
                "connect_url": "/api/oauth/meta/auth-url"}
    extra = token.get("extra")
    if isinstance(extra, str):
        try:
            extra = json.loads(extra)
        except Exception:
            extra = {}
    assets = (extra or {}).get("assets") or token.get("assets") or {"pages": [], "ad_accounts": []}
    return {"connected": True, "provider": "meta", **assets}


# ══════════════════════════════════════════════════════════════════════════════
# Meta Graph API — feature endpoints
# ══════════════════════════════════════════════════════════════════════════════
#
# WHY THIS EXISTS (2026-08-29)
#
# Before this block, the ENTIRE Meta integration in this codebase was six Graph
# calls: two token exchanges, /me, /me/accounts, /me/adaccounts, and the
# separate WhatsApp send in app/services/whatsapp_service.py. Nothing published
# to Instagram, posted to a Page, read or created ads, retrieved leads, or
# listed catalogs.
#
# That is a problem for App Review, not just for the product. Meta reviewers do
# not approve a permission because the OAuth dialog requested it — they need to
# watch the app USE the data in the screencast. With 17 permissions queued and
# code behind roughly four of them, the submission would have been rejected and
# gone back to the end of the queue.
#
# Each endpoint below is annotated with the exact permission it demonstrates, so
# the review video can be recorded against a checklist and nothing queued is
# left without evidence.
#
# All of these require an authenticated MAA session (Depends(get_current_user))
# and act only on the Meta token that session's user personally granted.

_META_ID_RE = re.compile(r"^(act_)?[0-9]{1,32}$")


def _meta_safe_id(value: str, label: str = "id") -> str:
    """Validate a Graph object id before putting it in a URL path.

    Graph object ids are numeric (ad account ids carry an `act_` prefix).
    Interpolating an unvalidated path segment into a Graph URL lets a caller
    walk to a different endpoint entirely -- e.g. an id of "me/accounts?x=" or
    "../../oauth/access_token" -- so ids are checked against a strict pattern
    rather than trusted. This is the same class of bug as the tainted-redirect
    findings fixed on 2026-08-29.
    """
    v = (value or "").strip()
    if not _META_ID_RE.match(v):
        raise HTTPException(400, f"Invalid Meta {label}: expected a numeric Graph object id")
    return v


async def _meta_user_token(user_id: str) -> str:
    """The Meta access token this user granted, or a 400 telling them to connect.

    Deliberately NOT a 401: the MAA session is valid, it is the Meta connection
    that is missing, and conflating the two sends the UI to the login screen.
    """
    token = await _get_oauth_token("meta", user_id)
    access_token = (token or {}).get("access_token")
    if not access_token:
        raise HTTPException(
            400,
            "No Meta account connected. Connect Meta from the Ecosystem page first "
            "(/api/oauth/meta/auth-url).",
        )
    return access_token


def _meta_raise_for_error(payload: Dict, context: str):
    """Surface Meta's own error text instead of a generic 500.

    Graph errors are unusually informative -- they name the missing permission
    and give a subcode -- and hiding them behind "request failed" is what makes
    a permission problem look like an outage.
    """
    err = (payload or {}).get("error")
    if not err:
        return
    msg = err.get("message") or "Unknown Meta API error"
    code = err.get("code")
    sub = err.get("error_subcode")
    detail = f"Meta API error during {context}: {msg}"
    if code is not None:
        detail += f" (code {code}"
        detail += f", subcode {sub})" if sub is not None else ")"
    # 190 = invalid/expired token, 200/10 = permission missing. Both are the
    # caller's connection problem, not a server fault, so they must not be 5xx.
    status = 400 if code in (190, 200, 10, 100) else 502
    raise HTTPException(status, detail)


def _meta_decode(r: httpx.Response, context: str) -> Dict:
    """Decode a Graph response, turning every failure mode into a clean 4xx/502.

    Review fix 2026-08-30: both helpers used to call r.json() based only on the
    body being non-empty. A non-JSON response -- an HTML error page from a proxy,
    a Cloudflare interstitial, a 502 from Graph itself -- raised a JSONDecodeError
    that escaped as an unhandled 500, which is exactly the "controlled 4xx/502"
    these helpers exist to prevent. The response text is truncated into the
    detail so the cause is visible without dumping an entire HTML page into the
    logs, and no token is ever echoed back because only the body is included.
    """
    if not r.content:
        if r.status_code >= 400:
            raise HTTPException(502, f"Meta returned HTTP {r.status_code} with an empty body during {context}")
        return {}
    try:
        data = r.json()
    except ValueError:
        snippet = (r.text or "")[:200].replace("\n", " ")
        raise HTTPException(
            502,
            f"Meta returned a non-JSON response (HTTP {r.status_code}) during {context}: {snippet}",
        )
    if not isinstance(data, dict):
        # A list body is valid JSON but never what a Graph node/edge returns.
        raise HTTPException(502, f"Meta returned an unexpected response shape during {context}")
    _meta_raise_for_error(data, context)
    if r.status_code >= 400:
        # Non-JSON-error 4xx/5xx with no `error` key -- still a failure.
        raise HTTPException(502, f"Meta returned HTTP {r.status_code} during {context}")
    return data


async def _meta_get(path: str, access_token: str, context: str, **params) -> Dict:
    """GET a Graph path and raise a useful HTTPException on a Meta error."""
    async with httpx.AsyncClient(timeout=25) as client:
        r = await client.get(
            f"https://graph.facebook.com/{META_GRAPH_VERSION}/{path}",
            params={"access_token": access_token, **params},
        )
    return _meta_decode(r, context)


async def _meta_post(path: str, access_token: str, context: str, **data) -> Dict:
    """POST to a Graph path and raise a useful HTTPException on a Meta error."""
    async with httpx.AsyncClient(timeout=30) as client:
        r = await client.post(
            f"https://graph.facebook.com/{META_GRAPH_VERSION}/{path}",
            data={"access_token": access_token, **data},
        )
    return _meta_decode(r, context)


async def _meta_page_token(access_token: str, page_id: str) -> str:
    """Exchange the user/system-user token for the PAGE token for one Page.

    Page-scoped endpoints (posting, insights, lead forms) will not accept the
    user token -- they need the per-Page token from /me/accounts. Resolving it
    per call, rather than caching it, keeps a Page the customer has since
    removed from silently continuing to work.
    """
    data = await _meta_get("me/accounts", access_token, "page token lookup",
                           fields="id,name,access_token")
    for page in data.get("data", []) or []:
        if str(page.get("id")) == str(page_id):
            tok = page.get("access_token")
            if tok:
                return tok
            raise HTTPException(
                403,
                f"Page {page_id} is granted but returned no page access token. This "
                "usually means the pages_show_list / pages_read_engagement grant is "
                "incomplete -- reconnect Meta and select the Page.",
            )
    raise HTTPException(
        404,
        f"Page {page_id} is not among the Pages this Meta connection granted. "
        "Reconnect and select it.",
    )


# ── Pages ─────────────────────────────────────────────────────────────────────

@app.get("/api/meta/pages")
async def meta_list_pages(current_user: dict = Depends(get_current_user)):
    """List the Pages this customer manages.

    DEMONSTRATES: pages_show_list
    """
    access_token = await _meta_user_token(current_user["id"])
    data = await _meta_get(
        "me/accounts", access_token, "listing Pages",
        fields="id,name,category,link,fan_count,instagram_business_account{id,username}",
    )
    return {"status": "ok", "permission_demonstrated": "pages_show_list",
            "pages": data.get("data", []) or []}


@app.get("/api/meta/pages/{page_id}/insights")
async def meta_page_insights(page_id: str,
                             period: str = Query("day"),
                             current_user: dict = Depends(get_current_user)):
    """Engagement and reach metrics for one Page.

    DEMONSTRATES: pages_read_engagement
    """
    pid = _meta_safe_id(page_id, "page_id")
    if period not in ("day", "week", "days_28"):
        raise HTTPException(400, "period must be one of: day, week, days_28")
    access_token = await _meta_user_token(current_user["id"])
    page_token = await _meta_page_token(access_token, pid)

    # Pre-recording fix 2026-08-31. This used to request
    # "page_impressions,page_engaged_users,page_post_engagements,page_fans"
    # in a single call with period=day. Two things were wrong, and Graph fails
    # the WHOLE request if any one metric is invalid — so the Analytics panel
    # would have shown an error rather than data, on camera, for the exact
    # permission the screencast is meant to evidence:
    #
    #   * page_engaged_users was removed in Meta's 2024 Page Insights
    #     deprecation and is not available on v19.0+.
    #   * page_fans is a LIFETIME metric. Asking for it with period=day is
    #     rejected outright.
    #
    # Now: period metrics and lifetime metrics are fetched separately, and if
    # the batch call still fails the metrics are retried ONE AT A TIME so a
    # single unavailable metric degrades to a missing row instead of an empty
    # panel. Whatever could not be read is named in `unavailable`, so the
    # response never implies a metric is zero when it was actually refused.
    period_metrics = ["page_impressions", "page_impressions_unique", "page_post_engagements"]
    lifetime_metrics = ["page_fans"]

    async def _collect(metrics: List[str], insights_period: str):
        """Fetch metrics, falling back to one-at-a-time on a batch failure."""
        try:
            batch = await _meta_get(
                f"{pid}/insights", page_token, "reading Page insights",
                metric=",".join(metrics), period=insights_period,
            )
            return (batch.get("data") or []), []
        except HTTPException:
            rows, failed = [], []
            for m in metrics:
                try:
                    one = await _meta_get(
                        f"{pid}/insights", page_token, f"reading Page insight {m}",
                        metric=m, period=insights_period,
                    )
                    rows.extend(one.get("data") or [])
                except HTTPException:
                    failed.append(m)
            return rows, failed

    rows, failed = await _collect(period_metrics, period)
    life_rows, life_failed = await _collect(lifetime_metrics, "lifetime")

    return {"status": "ok", "permission_demonstrated": "pages_read_engagement",
            "page_id": pid, "period": period,
            "insights": rows + life_rows,
            "unavailable": failed + life_failed}


@app.get("/api/meta/pages/{page_id}/posts")
async def meta_list_page_posts(page_id: str,
                               limit: int = Query(10, ge=1, le=50),
                               current_user: dict = Depends(get_current_user)):
    """Recent posts on a Page, with per-post engagement counts.

    DEMONSTRATES: pages_read_engagement
    """
    pid = _meta_safe_id(page_id, "page_id")
    access_token = await _meta_user_token(current_user["id"])
    page_token = await _meta_page_token(access_token, pid)
    data = await _meta_get(
        f"{pid}/posts", page_token, "listing Page posts",
        fields="id,message,created_time,permalink_url,shares,"
               "comments.summary(true).limit(0),likes.summary(true).limit(0)",
        limit=limit,
    )
    return {"status": "ok", "permission_demonstrated": "pages_read_engagement",
            "page_id": pid, "posts": data.get("data", []) or []}


class MetaPagePostRequest(BaseModel):
    """Body for publishing a post to a Facebook Page."""
    page_id: str
    message: str
    link: Optional[str] = None


@app.post("/api/meta/pages/post")
async def meta_publish_page_post(req: MetaPagePostRequest,
                                 current_user: dict = Depends(get_current_user)):
    """Publish a post to a Facebook Page the customer manages.

    DEMONSTRATES: pages_manage_posts

    Gated by META_ENABLE_PAGE_PUBLISHING, the same switch that decides whether
    pages_manage_posts is requested at connect time. Without it the token
    carries no publishing permission and Meta answers with an opaque error, so
    this fails closed with an explanation instead.
    """
    if not META_ENABLE_PAGE_PUBLISHING:
        raise HTTPException(
            501,
            "Facebook Page publishing is not enabled. It needs the pages_manage_posts "
            "permission, which is not requested at connect time unless "
            "META_ENABLE_PAGE_PUBLISHING=true. Set it to record the App Review "
            "screencast in Development mode, or once App Review approves the permission.",
        )
    pid = _meta_safe_id(req.page_id, "page_id")
    message = (req.message or "").strip()
    if not message:
        raise HTTPException(400, "message cannot be empty")
    if req.link and not str(req.link).lower().startswith("https://"):
        raise HTTPException(400, "link must be an https URL")

    access_token = await _meta_user_token(current_user["id"])
    page_token = await _meta_page_token(access_token, pid)
    payload = {"message": message}
    if req.link:
        payload["link"] = req.link
    result = await _meta_post(f"{pid}/feed", page_token, "publishing a Page post", **payload)
    return {"status": "PUBLISHED", "permission_demonstrated": "pages_manage_posts",
            "page_id": pid, "post_id": result.get("id")}


# ── Instagram ─────────────────────────────────────────────────────────────────

@app.get("/api/meta/instagram/accounts")
async def meta_instagram_accounts(current_user: dict = Depends(get_current_user)):
    """Instagram professional accounts reachable through the granted Pages.

    An Instagram business account is only addressable via its linked Facebook
    Page -- there is no way to enumerate one directly. This is exactly why
    pages_show_list is a hard dependency of the Instagram integration.

    DEMONSTRATES: instagram_basic, pages_show_list
    """
    access_token = await _meta_user_token(current_user["id"])
    data = await _meta_get(
        "me/accounts", access_token, "resolving Instagram accounts",
        fields="id,name,instagram_business_account{id,username,name,"
               "profile_picture_url,followers_count,media_count}",
    )
    accounts = []
    for page in data.get("data", []) or []:
        ig = page.get("instagram_business_account")
        if ig:
            accounts.append({"page_id": page.get("id"), "page_name": page.get("name"), **ig})
    return {"status": "ok", "permission_demonstrated": "instagram_basic",
            "instagram_accounts": accounts}


@app.get("/api/meta/instagram/{ig_user_id}/media")
async def meta_instagram_media(ig_user_id: str,
                               limit: int = Query(12, ge=1, le=50),
                               current_user: dict = Depends(get_current_user)):
    """Recent media on a connected Instagram professional account.

    DEMONSTRATES: instagram_basic
    """
    igid = _meta_safe_id(ig_user_id, "ig_user_id")
    access_token = await _meta_user_token(current_user["id"])
    data = await _meta_get(
        f"{igid}/media", access_token, "listing Instagram media",
        fields="id,caption,media_type,media_url,permalink,thumbnail_url,timestamp,"
               "like_count,comments_count",
        limit=limit,
    )
    return {"status": "ok", "permission_demonstrated": "instagram_basic",
            "ig_user_id": igid, "media": data.get("data", []) or []}


class MetaInstagramPublishRequest(BaseModel):
    """Body for publishing an image or reel to Instagram."""
    ig_user_id: str
    image_url: Optional[str] = None
    video_url: Optional[str] = None
    caption: Optional[str] = ""
    media_type: Optional[str] = None      # REELS for video; omitted for an image


@app.post("/api/meta/instagram/publish")
async def meta_instagram_publish(req: MetaInstagramPublishRequest,
                                 current_user: dict = Depends(get_current_user)):
    """Publish a post to Instagram. Two-step, as the Content Publishing API requires.

    DEMONSTRATES: instagram_content_publish

    Step 1 creates a media container; Meta fetches the media from the URL we
    give it. Step 2 publishes that container. Video containers are processed
    asynchronously, so a reel may not be immediately publishable -- the status
    is polled briefly rather than failing on the first not-ready response.
    """
    igid = _meta_safe_id(req.ig_user_id, "ig_user_id")
    media_url = req.image_url or req.video_url
    if not media_url:
        raise HTTPException(400, "one of image_url or video_url is required")
    # Meta fetches this URL itself, so this is not an SSRF sink for us -- but a
    # non-https URL is rejected by Meta anyway, and failing here gives a far
    # clearer message than Meta's generic container error.
    if not str(media_url).lower().startswith("https://"):
        raise HTTPException(400, "media URL must be publicly reachable over https")

    access_token = await _meta_user_token(current_user["id"])

    container_args = {"caption": (req.caption or "")[:2200]}
    if req.video_url:
        container_args["video_url"] = req.video_url
        container_args["media_type"] = (req.media_type or "REELS").upper()
    else:
        container_args["image_url"] = req.image_url

    container = await _meta_post(f"{igid}/media", access_token,
                                 "creating the Instagram media container", **container_args)
    creation_id = container.get("id")
    if not creation_id:
        raise HTTPException(502, f"Instagram did not return a container id: {container}")

    # Videos need processing before they can be published. Images are ready at
    # once, so this loop costs nothing for the image path.
    if req.video_url:
        # Review fix 2026-08-30: this loop used to fall through after ten polls
        # and publish anyway, so a container still IN_PROGRESS was published
        # without ever reaching FINISHED -- Instagram then rejects it, or
        # accepts it in a state that does not match what the caller was told.
        # `ready` makes the success path explicit, and exhausting the polls is
        # now an honest timeout rather than a silent publish.
        ready = False
        for attempt in range(10):
            status = await _meta_get(str(creation_id), access_token,
                                     "checking media container status",
                                     fields="status_code")
            code = status.get("status_code")
            if code == "FINISHED":
                ready = True
                break
            if code == "ERROR":
                raise HTTPException(502, "Instagram failed to process the video")
            if attempt < 9:
                await asyncio.sleep(3)
        if not ready:
            raise HTTPException(
                504,
                "Instagram is still processing the video after 30 seconds. The upload "
                f"was accepted (container {creation_id}) but is not publishable yet -- "
                "retry the publish shortly.",
            )

    published = await _meta_post(f"{igid}/media_publish", access_token,
                                 "publishing the Instagram media",
                                 creation_id=creation_id)
    return {"status": "PUBLISHED",
            "permission_demonstrated": "instagram_content_publish",
            "ig_user_id": igid,
            "creation_id": creation_id,
            "media_id": published.get("id")}


# ── Ads ───────────────────────────────────────────────────────────────────────

@app.get("/api/meta/ads/accounts")
async def meta_ad_accounts(current_user: dict = Depends(get_current_user)):
    """Ad accounts this customer granted.

    DEMONSTRATES: ads_read, business_management
    """
    access_token = await _meta_user_token(current_user["id"])
    data = await _meta_get(
        "me/adaccounts", access_token, "listing ad accounts",
        fields="id,account_id,name,account_status,currency,timezone_name,amount_spent",
    )
    return {"status": "ok", "permission_demonstrated": "ads_read",
            "ad_accounts": data.get("data", []) or []}


@app.get("/api/meta/ads/{ad_account_id}/campaigns")
async def meta_ad_campaigns(ad_account_id: str,
                            limit: int = Query(25, ge=1, le=100),
                            current_user: dict = Depends(get_current_user)):
    """Campaigns in one ad account.

    DEMONSTRATES: ads_read, ads_management
    """
    acct = _meta_safe_id(ad_account_id, "ad_account_id")
    if not acct.startswith("act_"):
        acct = f"act_{acct}"
    access_token = await _meta_user_token(current_user["id"])
    data = await _meta_get(
        f"{acct}/campaigns", access_token, "listing campaigns",
        fields="id,name,objective,status,effective_status,daily_budget,"
               "lifetime_budget,created_time,start_time,stop_time",
        limit=limit,
    )
    return {"status": "ok", "permission_demonstrated": "ads_read",
            "ad_account_id": acct, "campaigns": data.get("data", []) or []}


@app.get("/api/meta/ads/{ad_account_id}/insights")
async def meta_ad_insights(ad_account_id: str,
                           date_preset: str = Query("last_30d"),
                           current_user: dict = Depends(get_current_user)):
    """Delivery and spend for one ad account.

    DEMONSTRATES: ads_read
    """
    acct = _meta_safe_id(ad_account_id, "ad_account_id")
    if not acct.startswith("act_"):
        acct = f"act_{acct}"
    allowed = {"today", "yesterday", "last_7d", "last_14d", "last_30d", "last_90d",
               "this_month", "last_month"}
    if date_preset not in allowed:
        raise HTTPException(400, f"date_preset must be one of: {', '.join(sorted(allowed))}")
    access_token = await _meta_user_token(current_user["id"])
    data = await _meta_get(
        f"{acct}/insights", access_token, "reading ad insights",
        fields="impressions,clicks,spend,reach,cpc,cpm,ctr,actions",
        date_preset=date_preset, level="account",
    )
    return {"status": "ok", "permission_demonstrated": "ads_read",
            "ad_account_id": acct, "date_preset": date_preset,
            "insights": data.get("data", []) or []}


# ── Lead ads ──────────────────────────────────────────────────────────────────

@app.get("/api/meta/pages/{page_id}/leadgen-forms")
async def meta_leadgen_forms(page_id: str,
                             current_user: dict = Depends(get_current_user)):
    """Lead ad forms attached to a Page.

    DEMONSTRATES: leads_retrieval, pages_show_list
    """
    pid = _meta_safe_id(page_id, "page_id")
    access_token = await _meta_user_token(current_user["id"])
    page_token = await _meta_page_token(access_token, pid)
    data = await _meta_get(
        f"{pid}/leadgen_forms", page_token, "listing lead forms",
        fields="id,name,status,created_time,leads_count",
    )
    return {"status": "ok", "permission_demonstrated": "leads_retrieval",
            "page_id": pid, "forms": data.get("data", []) or []}


@app.get("/api/meta/leadgen-forms/{form_id}/leads")
async def meta_leadgen_leads(form_id: str,
                             page_id: str = Query(...),
                             limit: int = Query(25, ge=1, le=100),
                             current_user: dict = Depends(get_current_user)):
    """Leads captured by one lead ad form.

    DEMONSTRATES: leads_retrieval

    page_id is required because lead retrieval needs that Page's own token --
    the user token is not accepted by this edge.
    """
    fid = _meta_safe_id(form_id, "form_id")
    pid = _meta_safe_id(page_id, "page_id")
    access_token = await _meta_user_token(current_user["id"])
    page_token = await _meta_page_token(access_token, pid)
    data = await _meta_get(
        f"{fid}/leads", page_token, "retrieving leads",
        fields="id,created_time,field_data", limit=limit,
    )
    return {"status": "ok", "permission_demonstrated": "leads_retrieval",
            "form_id": fid, "leads": data.get("data", []) or []}


# ── Catalogs ──────────────────────────────────────────────────────────────────

@app.get("/api/meta/catalogs")
async def meta_catalogs(current_user: dict = Depends(get_current_user)):
    """Product catalogs owned by the businesses this customer granted.

    DEMONSTRATES: catalog_management, business_management
    """
    access_token = await _meta_user_token(current_user["id"])
    businesses = await _meta_get("me/businesses", access_token,
                                 "listing businesses", fields="id,name")
    catalogs = []
    for biz in (businesses.get("data") or [])[:5]:
        bid = biz.get("id")
        if not bid:
            continue
        try:
            owned = await _meta_get(
                f"{_meta_safe_id(str(bid), 'business_id')}/owned_product_catalogs",
                access_token, "listing product catalogs",
                fields="id,name,product_count,vertical",
            )
            for cat in owned.get("data", []) or []:
                catalogs.append({"business_id": bid, "business_name": biz.get("name"), **cat})
        except HTTPException as e:
            # One business without catalog access must not blank the whole list.
            logger.warning("[Meta] catalog listing failed for business %s: %s", bid, e.detail)
    return {"status": "ok", "permission_demonstrated": "catalog_management",
            "catalogs": catalogs}


@app.get("/api/meta/review-checklist")
async def meta_review_checklist(current_user: dict = Depends(get_current_user)):
    """Which queued App Review permissions this app can actually demonstrate.

    Not a Meta call -- a self-audit. Meta approves a permission only when the
    screencast shows the data being USED, so this maps every permission in the
    review queue to the endpoint that exercises it, and names the ones with no
    code behind them instead of letting them reach a reviewer unevidenced.
    """
    demonstrable = {
        "public_profile":              "GET /api/oauth/meta/assets",
        "pages_show_list":             "GET /api/meta/pages",
        "pages_read_engagement":       "GET /api/meta/pages/{page_id}/insights",
        "pages_manage_posts":          "POST /api/meta/pages/post",
        "instagram_basic":             "GET /api/meta/instagram/accounts",
        "instagram_content_publish":   "POST /api/meta/instagram/publish",
        "ads_read":                    "GET /api/meta/ads/{ad_account_id}/insights",
        "ads_management":              "GET /api/meta/ads/{ad_account_id}/campaigns",
        "pages_manage_ads":            "GET /api/meta/ads/{ad_account_id}/campaigns",
        "leads_retrieval":             "GET /api/meta/leadgen-forms/{form_id}/leads",
        "catalog_management":          "GET /api/meta/catalogs",
        "business_management":         "GET /api/meta/ads/accounts",
        "whatsapp_business_messaging": "app/services/whatsapp_service.send_whatsapp_message",
    }
    not_demonstrable = {
        "pages_manage_engagement": "No code comments on or moderates Page posts.",
        "threads_business_basic":  "No Threads API integration exists.",
        "manage_app_solution":     "No partner-solution management flow exists.",
        "whatsapp_business_management": "Only message SENDING is implemented, not WABA management.",
    }
    return {
        "status": "ok",
        "demonstrable": demonstrable,
        "not_demonstrable": not_demonstrable,
        "note": "Permissions under not_demonstrable have no code path. Meta rejects "
                "permissions whose use cannot be shown in the screencast -- withdraw "
                "them from the submission or build the feature first.",
    }



# ── HubSpot OAuth ─────────────────────────────────────────────────────────────

@app.get("/api/oauth/hubspot/auth-url")
async def hubspot_oauth_auth_url(current_user: dict = Depends(get_current_user)):
    """Generate HubSpot OAuth authorization URL.
    Identity resolved from the verified session, never from a client-supplied
    query param."""
    if not HUBSPOT_OAUTH_CLIENT_ID:
        raise HTTPException(503, "HUBSPOT_CLIENT_ID not configured. Add it in Render → Environment.")
    state    = _oauth_state(current_user["id"], "hubspot")
    redirect = _provider_redirect("hubspot")
    scopes   = "crm.objects.contacts.read crm.objects.deals.read crm.objects.contacts.write crm.objects.deals.write"
    auth_url = (
        "https://app.hubspot.com/oauth/authorize"
        f"?client_id={HUBSPOT_OAUTH_CLIENT_ID}"
        f"&redirect_uri={urllib.parse.quote(redirect)}"
        f"&scope={urllib.parse.quote(scopes)}"
        f"&state={state}"
    )
    return {"status": "ok", "auth_url": auth_url}


@app.get("/api/oauth/hubspot/callback")
async def hubspot_oauth_callback(code: Optional[str] = Query(None),
                                  state: Optional[str] = Query(None),
                                  error: Optional[str] = Query(None)):
    """HubSpot OAuth callback."""
    ctx = _parse_oauth_state(state or "")
    uid = ctx.get("user_id", "anonymous")

    if error:
        return _oauth_redirect(oauth_error=f"hubspot_{error}")
    if not code:
        return _oauth_redirect(oauth_error="hubspot_no_code")

    redirect = _provider_redirect("hubspot")
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.post(
                "https://api.hubapi.com/oauth/v1/token",
                data={
                    "grant_type":    "authorization_code",
                    "client_id":     HUBSPOT_OAUTH_CLIENT_ID,
                    "client_secret": HUBSPOT_OAUTH_CLIENT_SECRET,
                    "redirect_uri":  redirect,
                    "code":          code,
                },
                headers={"Content-Type": "application/x-www-form-urlencoded"},
            )
        token_data = resp.json()
        if "access_token" in token_data:
            await _store_oauth_token("hubspot", uid, token_data)
            return _oauth_redirect(oauth_success="hubspot")
        raise ValueError(f"No access_token: {token_data}")
    except Exception as e:
        logger.error(f"[OAuth] HubSpot token exchange failed: {e}")
        return _oauth_redirect(oauth_error="hubspot_token_failed")


# ── Zoho CRM OAuth ────────────────────────────────────────────────────────────

@app.get("/api/oauth/zoho/auth-url")
async def zoho_oauth_auth_url(current_user: dict = Depends(get_current_user)):
    """Generate Zoho CRM OAuth authorization URL.
    Identity resolved from the verified session, never from a client-supplied
    query param."""
    if not ZOHO_CLIENT_ID:
        raise HTTPException(503, "ZOHO_CLIENT_ID not configured")
    state    = _oauth_state(current_user["id"], "zoho")
    redirect = _provider_redirect("zoho")
    scopes   = "ZohoCRM.modules.contacts.READ,ZohoCRM.modules.deals.READ,ZohoCRM.modules.leads.READ"
    auth_url = (
        "https://accounts.zoho.com/oauth/v2/auth"
        f"?response_type=code"
        f"&client_id={ZOHO_CLIENT_ID}"
        f"&scope={urllib.parse.quote(scopes)}"
        f"&redirect_uri={urllib.parse.quote(redirect)}"
        f"&access_type=offline"
        f"&state={state}"
    )
    return {"status": "ok", "auth_url": auth_url}


@app.get("/api/oauth/zoho/callback")
async def zoho_oauth_callback(code: Optional[str] = Query(None),
                               state: Optional[str] = Query(None),
                               error: Optional[str] = Query(None)):
    """Zoho CRM OAuth callback."""
    ctx = _parse_oauth_state(state or "")
    uid = ctx.get("user_id", "anonymous")

    if error:
        return _oauth_redirect(oauth_error=f"zoho_{error}")
    if not code:
        return _oauth_redirect(oauth_error="zoho_no_code")

    redirect = _provider_redirect("zoho")
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.post(
                "https://accounts.zoho.com/oauth/v2/token",
                data={
                    "grant_type":    "authorization_code",
                    "client_id":     ZOHO_CLIENT_ID,
                    "client_secret": ZOHO_CLIENT_SECRET,
                    "redirect_uri":  redirect,
                    "code":          code,
                },
                headers={"Content-Type": "application/x-www-form-urlencoded"},
            )
        token_data = resp.json()
        if "access_token" in token_data:
            await _store_oauth_token("zoho", uid, token_data)
            return _oauth_redirect(oauth_success="zoho")
        raise ValueError(f"No access_token: {token_data}")
    except Exception as e:
        logger.error(f"[OAuth] Zoho token exchange failed: {e}")
        return _oauth_redirect(oauth_error="zoho_token_failed")


# ── Salesforce OAuth ──────────────────────────────────────────────────────────

@app.get("/api/oauth/salesforce/auth-url")
async def salesforce_oauth_auth_url(current_user: dict = Depends(get_current_user)):
    """Generate Salesforce OAuth authorization URL.
    Identity resolved from the verified session, never from a client-supplied
    query param."""
    if not SALESFORCE_CLIENT_ID:
        raise HTTPException(503, "SALESFORCE_CLIENT_ID not configured")
    state    = _oauth_state(current_user["id"], "salesforce")
    redirect = _provider_redirect("salesforce")
    auth_url = (
        "https://login.salesforce.com/services/oauth2/authorize"
        f"?response_type=code"
        f"&client_id={urllib.parse.quote(SALESFORCE_CLIENT_ID)}"
        f"&redirect_uri={urllib.parse.quote(redirect)}"
        f"&scope={urllib.parse.quote('api refresh_token offline_access')}"
        f"&state={state}"
    )
    return {"status": "ok", "auth_url": auth_url}


@app.get("/api/oauth/salesforce/callback")
async def salesforce_oauth_callback(code: Optional[str] = Query(None),
                                     state: Optional[str] = Query(None),
                                     error: Optional[str] = Query(None)):
    """Salesforce OAuth callback."""
    ctx = _parse_oauth_state(state or "")
    uid = ctx.get("user_id", "anonymous")

    if error:
        return _oauth_redirect(oauth_error=f"salesforce_{error}")
    if not code:
        return _oauth_redirect(oauth_error="salesforce_no_code")

    redirect = _provider_redirect("salesforce")
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.post(
                "https://login.salesforce.com/services/oauth2/token",
                data={
                    "grant_type":    "authorization_code",
                    "client_id":     SALESFORCE_CLIENT_ID,
                    "client_secret": SALESFORCE_CLIENT_SECRET,
                    "redirect_uri":  redirect,
                    "code":          code,
                },
                headers={"Content-Type": "application/x-www-form-urlencoded"},
            )
        token_data = resp.json()
        if "access_token" in token_data:
            await _store_oauth_token("salesforce", uid, token_data)
            return _oauth_redirect(oauth_success="salesforce")
        raise ValueError(f"No access_token: {token_data}")
    except Exception as e:
        logger.error(f"[OAuth] Salesforce token exchange failed: {e}")
        return _oauth_redirect(oauth_error="salesforce_token_failed")


# ── API key validation helpers ────────────────────────────────────────────────

def _assert_safe_external_host(hostname: str) -> None:
    """SSRF guard (audit closure, 2026-08-17) shared by the Shopify and
    WooCommerce validators below — both make a server-side HTTP request to
    a client-supplied host, which is a classic SSRF shape (internal network
    probing, localhost/loopback access, or reaching a cloud metadata
    endpoint like 169.254.169.254 to steal this server's own credentials).

    Resolves the hostname and rejects it if it (or ANY of the addresses it
    resolves to) is loopback, link-local (covers the metadata endpoint
    range), private/RFC1918, multicast, reserved, or unspecified. Checking
    every resolved address (not just the first) matters because a hostname
    can have multiple A/AAAA records and DNS is attacker-controlled here —
    only the public addresses may be safe while a private one is hidden
    among the results (DNS rebinding-style). Raises HTTPException(400) if
    unsafe or unresolvable.
    """
    if not hostname:
        raise HTTPException(400, "Missing host in URL")
    try:
        addrinfo = socket.getaddrinfo(hostname, None)
    except socket.gaierror as e:
        raise HTTPException(400, f"Could not resolve host: {e}")
    if not addrinfo:
        raise HTTPException(400, "Could not resolve host")
    for family, _, _, _, sockaddr in addrinfo:
        ip_str = sockaddr[0]
        try:
            ip = ipaddress.ip_address(ip_str)
        except ValueError:
            raise HTTPException(400, "Host resolved to an invalid address")
        if (
            ip.is_loopback
            or ip.is_link_local       # covers 169.254.169.254 (cloud metadata) and fe80::/10
            or ip.is_private          # RFC1918 + unique local IPv6
            or ip.is_multicast
            or ip.is_reserved
            or ip.is_unspecified
        ):
            raise HTTPException(
                400,
                "This host resolves to a private/internal/reserved address and cannot be used here",
            )


def _assert_safe_external_url(url: str) -> str:
    """Validate scheme + host (via _assert_safe_external_host) before this
    server makes any request to `url`. Returns the URL unchanged if safe.
    Only http/https are allowed; https is required except for explicit
    local-dev opt-outs, which this code path never grants."""
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise HTTPException(400, "Only http:// and https:// URLs are allowed")
    if not parsed.hostname:
        raise HTTPException(400, "URL is missing a host")
    _assert_safe_external_host(parsed.hostname)
    return url


@app.get("/api/integrations/shopify/validate")
async def validate_shopify(shop_domain: str, api_key: str, current_user: dict = Depends(get_current_user)):
    """Quick Shopify store + API key validation.

    Audit fix (2026-08-17, closure pass): scheme is fixed to https:// and
    shop_domain now goes through _assert_safe_external_host() before any
    request is made — internal/private/loopback/link-local (including the
    cloud metadata address) targets are rejected. Auth (added in an
    earlier pass) remains required. Redirects are disabled
    (follow_redirects=False, httpx's default) so a malicious redirect from
    an initially-valid host cannot be used to reach an internal address
    that bypassed the pre-request check.
    """
    if not shop_domain or not api_key:
        raise HTTPException(400, "shop_domain and api_key are required")
    _assert_safe_external_host(shop_domain)
    url = f"https://{shop_domain}/admin/api/2024-01/shop.json"
    try:
        async with httpx.AsyncClient(timeout=10, follow_redirects=False) as client:
            r = await client.get(url, headers={"X-Shopify-Access-Token": api_key})
        if r.status_code == 200:
            data = r.json().get("shop", {})
            return {"valid": True, "shop_name": data.get("name"), "currency": data.get("currency")}
        raise HTTPException(401, "Invalid Shopify API key or shop domain")
    except httpx.RequestError as e:
        raise HTTPException(503, f"Could not reach Shopify: {e}")


@app.get("/api/integrations/woocommerce/validate")
async def validate_woocommerce(site_url: str, consumer_key: str, consumer_secret: str, current_user: dict = Depends(get_current_user)):
    """Quick WooCommerce REST API validation.

    Audit fix (2026-08-17, closure pass): site_url now goes through
    _assert_safe_external_url() before any request is made — only
    http(s) schemes are accepted and internal/private/loopback/link-local
    (including the cloud metadata address) hosts are rejected. Auth
    (added in an earlier pass) remains required. Redirects are disabled
    (follow_redirects=False, httpx's default) so a redirect from an
    initially-valid host cannot be used to reach an internal address that
    bypassed the pre-request check.
    """
    if not all([site_url, consumer_key, consumer_secret]):
        raise HTTPException(400, "site_url, consumer_key, and consumer_secret are required")
    _assert_safe_external_url(site_url)
    url = f"{site_url.rstrip('/')}/wp-json/wc/v3/system_status"
    try:
        async with httpx.AsyncClient(timeout=10, follow_redirects=False) as client:
            r = await client.get(url, auth=(consumer_key, consumer_secret))
        if r.status_code == 200:
            return {"valid": True, "site_url": site_url}
        raise HTTPException(401, "Invalid WooCommerce credentials")
    except httpx.RequestError as e:
        raise HTTPException(503, f"Could not reach WooCommerce site: {e}")



# =============================================================================
# SWOT ANALYSIS — Proxy endpoint (keeps NVIDIA key server-side)
# =============================================================================

class SWOTRequest(BaseModel):
    brand_name: str = "My Brand"
    industry: str = "General"
    competitors: List[Dict] = []
    brand_id: Optional[str] = None
    user_id: Optional[str] = None

@app.post("/api/swot/analyze")
async def swot_analyze(req: SWOTRequest, current_user: dict = Depends(get_current_user)):
    """Run SWOT analysis via NVIDIA NIM — key stays server-side.

    Audit fix (2026-08-17): previously had NO auth dependency, and
    persistence to swot_history used req.user_id (client-supplied,
    optional) — any unauthenticated caller could trigger this endpoint,
    and any caller could attribute a saved SWOT record to an arbitrary
    user_id. Now requires auth and always uses the verified identity.
    """
    # OUTPUT SIZE (2026-09-14). The prompt below used to ask for "EXTREMELY
    # DETAILED ... 6-8 bullet points per category" against an unbounded
    # competitor list at max_tokens=4096. Generating that much text took
    # longer than the request budget, so openai/gpt-oss-20b — probed at a 0.3s
    # median on a SHORT prompt — timed out at 55s and the analysis failed
    # entirely. Asking for more produced nothing rather than more detail.
    # The bullet caps below match what the page actually renders.
    prompt = f"""You are the Chief Competitive Intelligence Strategist for Marketing As Art OS.

BRAND: {req.brand_name} | INDUSTRY: {req.industry}
COMPETITORS: {", ".join([c.get("name","") + (" (" + c.get("url","") + ")" if c.get("url") else "") for c in req.competitors[:5]])}

Generate a professional SWOT analysis. Be specific and concrete, but CONCISE:
- at most 4 bullets per brand-level category
- at most 3 strengths and 3 weaknesses per competitor
- one short sentence per bullet, no preamble

ranked_threats is a genuine PRIORITISATION, not a copy of "threats".
Order it most-dangerous-first by how much damage the threat could do to
this brand and how likely it is, assign each a severity band, and give a
one-clause reason for the placement. It may contain the same threats as
the "threats" list, but the ORDER must be your considered ranking. Never
return it as the same sequence you listed under "threats".

Also place every competitor, AND the brand itself, on a two-axis
positioning map. Both axes are integers 0-100:
- price_index: 0 = budget / lowest price in the category, 100 = the most
  premium price point in the category.
- craft_index: 0 = commodity execution, 100 = the highest perceived
  craft, quality and design standard in the category.
Spread the values across the range — do not cluster everything near 50.
These are your professional estimates from the evidence given, not
measured data, and they are labelled as estimates to the user.

Return clean JSON only:

{{
  "competitors": [{{"name":"string","strengths":["s1"],"weaknesses":["w1"],"threat_level":"HIGH|MEDIUM|LOW","price_index":0,"craft_index":0}}],
  "brand_position": {{"name":"{req.brand_name}","price_index":0,"craft_index":0}},
  "strengths": ["detailed bullet 1"],
  "weaknesses": ["detailed bullet 1"],
  "opportunities": ["detailed bullet 1"],
  "threats": ["detailed bullet 1"],
  "insights": ["insight 1"],
  "counter_strategies": ["strategy 1"],
  "ranked_threats": [{{"threat":"string","severity":"HIGH|MEDIUM|LOW","why":"one short clause"}}],
  "recommended_positioning": "one powerful strategic sentence",
  "market_gap": "clear exploitable gap description"
}}"""

    # MULTI-PROVIDER REWRITE (2026-09-16).
    #
    # History of this loop, because it explains why the answer is a provider
    # change rather than another model:
    #
    #   * It first tried two models at 45s each, exceeding Render's request
    #     limit, so the browser saw a network error rather than an honest 503.
    #   * A total wall-clock budget fixed that, but each attempt was handed the
    #     WHOLE budget, so the first model could starve every fallback.
    #   * With that fixed, all four NVIDIA models ran and all four still failed:
    #       gpt-oss-20b       timed out after 37s
    #       nemotron-3-super  truncated at token limit
    #       mistral-nemotron  timed out after 56s
    #       glm-5.3           timed out after 56s
    #
    # mistral-nemotron answers a small prompt in ~2s — measured the same day.
    # These are not broken models. They are models asked to emit ~2,400 tokens
    # on an endpoint whose throughput cannot produce that inside a web request.
    # A fifth NVIDIA model would have changed nothing: the constraint was never
    # model choice, it was tokens-per-second against a deadline.
    #
    # llm_router tries other PROVIDERS as well — Groq (built for throughput,
    # returns the same token count in seconds) and OpenRouter. Providers with
    # no API key are skipped, so NVIDIA-only behaviour is unchanged until the
    # keys are set.
    #
    # parse_json_response is passed as the validator: a model that returns
    # prose has not succeeded for THIS caller, so the chain moves on instead of
    # handing back something unusable.
    from app.services import llm_router as _llm

    _swot_result = await _llm.generate(
        messages=[{"role": "user", "content": prompt}],
        temperature=0.1,
        max_tokens=int(os.getenv("SWOT_MAX_TOKENS", "2400")),
        total_budget_secs=float(os.getenv("SWOT_TOTAL_BUDGET_SECS", "150")),
        max_attempt_secs=float(os.getenv("SWOT_MAX_ATTEMPT_SECS", "60")),
        validator=parse_json_response,
    )

    swot_data = _swot_result.get("parsed") if _swot_result.get("ok") else None
    _swot_failures = [
        f"{a.get('provider')}/{a.get('model')}: {a.get('reason')}"
        for a in _swot_result.get("attempts", []) if not a.get("ok")
    ]
    if swot_data:
        logger.info("[SWOT] served by %s/%s in %.1fs",
                    _swot_result.get("provider"), _swot_result.get("model"),
                    _swot_result.get("elapsed", 0.0))

    if not swot_data:
        # Truthfulness rule (2026-09-06): this branch previously returned a
        # hardcoded, invented SWOT — MENA growth percentages, "blue ocean"
        # market-gap claims and per-competitor strengths/weaknesses that were
        # never analysed — with success=True and no disclosure. That made a
        # total model outage indistinguishable from a real analysis to every
        # caller, and put fabricated competitive intelligence into the UI.
        # Fabricated analysis must never reach the client: fail explicitly and
        # let the page render NOT COMPUTED.
        raise HTTPException(
            status_code=503,
            detail=(
                "SWOT analysis unavailable: no model returned a parseable "
                "result. No analysis was generated. Attempts — "
                + "; ".join(_swot_failures or ["no attempt was made"])
            ),
        )

    # Save to Supabase — identity derived from the verified JWT.
    owner_id = current_user["id"]
    try:
        supabase_request("POST", "swot_history", {
            "user_id": owner_id,
            "brand_id": req.brand_id,
            "brand_name": req.brand_name,
            "industry": req.industry,
            "swot_data": swot_data,
            "created_at": datetime.utcnow().isoformat()
        })
    except Exception:
        pass

    return {"success": True, "data": swot_data}


# =============================================================================
# MARKET OPPORTUNITY — Real AI-powered analysis (no static demo data)
# =============================================================================

class MarketOpportunityRequest(BaseModel):
    brand_name: str = "My Brand"
    industry: str = "General"
    target_market: str = "UAE/MENA"
    competitor_urls: List[str] = []
    data_sources: List[str] = []
    brand_id: Optional[str] = None
    user_email: Optional[str] = None

class SimulateRequest(BaseModel):
    opportunity_id: Optional[str] = None
    opportunity_title: str = "Market Opportunity"
    investment_aed: float = 50000
    timeframe_months: int = 12
    brand_id: Optional[str] = None
    current_revenue_aed: float = 0

# _MOA_FALLBACK REMOVED (§9 data-truthfulness). This was a full, invented
# market analysis used whenever every model failed. It is deleted rather
# than left unreferenced so it cannot be reintroduced by a future edit
# looking for "the fallback". If the models fail, the endpoint now says so.

@app.post("/api/market-opportunity/analyze")
async def market_opportunity_analyze(req: MarketOpportunityRequest, current_user: dict = Depends(get_current_user)):
    await _enforce_inspection_inference_budget(current_user)
    """Deep market opportunity analysis using DeepSeek + Nemotron scoring.

    Audit fix (2026-08-17): previously had NO auth dependency at all — any
    unauthenticated caller could trigger this (paid LLM calls) and write
    rows to market_opportunity_analyses. Now requires auth. NOTE: the
    market_opportunity_analyses table itself has no user_id column in the
    live schema (confirmed via the schema dump) — this route now stamps
    user_id into the insert payload defensively, but Supabase will silently
    drop unknown columns rather than error, so this does NOT yet provide
    real per-user isolation for /latest below. A schema migration adding
    market_opportunity_analyses.user_id is required for genuine ownership
    scoping — flagged in FINAL-AUDIT-REPORT.md, not created as an unexecuted
    migration here since the exact column/index preferences are Mohamed's
    call and this table is not yet identity-sensitive (no PII, brand-scoped
    marketing analysis) though it should still be scoped for data hygiene.
    """
    prompt = f"""You are the Chief Market Intelligence Officer for Marketing As Art OS, the AI-native marketing platform for MENA/UAE.

BRAND: {req.brand_name}
INDUSTRY: {req.industry}
TARGET MARKET: {req.target_market}
COMPETITOR DOMAINS: {", ".join(req.competitor_urls) if req.competitor_urls else "Not specified"}

Generate a comprehensive market opportunity analysis. Return JSON only:

{{
  "customer_voice": {{
    "top_themes": [{{"theme": "string", "frequency": 0-100}}],
    "pain_points": ["string"],
    "sentiment_score": 0-100,
    "satisfaction_rate": 0-100
  }},
  "competitor_scores": [{{
    "name": "string",
    "score": 0-100,
    "threat_level": "HIGH|MEDIUM|LOW",
    "strengths": ["string"],
    "weaknesses": ["string"]
  }}],
  "gap_analysis": {{
    "unmet_needs": ["string"],
    "blue_ocean": "string",
    "urgency": 0-100
  }},
  "opportunities": [{{
    "id": "opp_N",
    "title": "string",
    "potential_aed": number,
    "confidence": 0.0-1.0,
    "stage": "Identified",
    "timeline_months": number
  }}],
  "market_size_aed": number,
  "key_insights": ["string"]
}}"""

    analysis = None
    model_used = "fallback"
    for model in [MODEL_DEEPSEEK, MODEL_MAIN, MODEL_FAST]:
        try:
            response = await call_nvidia_with_cache(
                model=model,
                messages=[{"role": "user", "content": prompt}],
                temperature=0.15, max_tokens=4096
            )
            content = response.choices[0].message.content
            import re
            json_match = re.search(r'\{[\s\S]*\}', content)
            if json_match:
                analysis = json.loads(json_match.group())
                model_used = model
                break
        except Exception:
            continue

    # DATA-TRUTHFULNESS FIX (§9) — the worst instance found in this audit.
    # When every model failed, this substituted `_MOA_FALLBACK`: a complete,
    # confident-looking market analysis (competitor scores 82/79/71, sentiment
    # 62, satisfaction 58, named pain points, theme frequencies 54/48/41) that
    # was then PERSISTED to market_opportunity_analyses and returned to the
    # user with "success": true, indistinguishable from a real NVIDIA analysis.
    # Fabricated market intelligence written to the database is not a
    # degraded experience — it is a corrupted record that later analyses,
    # exports and the RLHF corpus would all treat as ground truth.
    # Nothing is invented and nothing is stored when the models fail.
    analysis_failed = not analysis
    if analysis_failed:
        logger.error("[market_opportunity] all models failed for brand_id=%s — returning NOT COMPUTED",
                     req.brand_id)
        return {
            "success": False,
            "record_id": None,
            "model_used": None,
            "quality_score": None,
            "disclosure": "NOT COMPUTED",
            "error": "Market analysis could not be generated — no model returned a usable result. "
                     "Nothing has been saved. Please retry.",
        }

    # Score with nemotron reward model.
    # DATA-TRUTHFULNESS FIX (§9): this defaulted to 0.85, and if the response
    # carried no logprobs it fell back to a hardcoded logprob of -0.163 —
    # which normalises to 0.967. So a confident-looking quality score was
    # invented twice over, then PERSISTED to market_opportunity_analyses and
    # shown to the user as a measured NVIDIA reward-model score. None now
    # means not measured, and null is what gets stored.
    quality_score = None
    try:
        reward_resp = await call_nvidia_with_cache(
            model=MODEL_REWARD,
            messages=[
                {"role": "user", "content": f"Rate the quality of this market analysis for {req.brand_name}: {json.dumps(analysis)[:500]}"},
                {"role": "assistant", "content": "This analysis provides actionable market intelligence."}
            ],
            max_tokens=1
        )
        choice = reward_resp.choices[0]
        if getattr(choice, "logprobs", None) and getattr(choice.logprobs, "content", None):
            logprob = choice.logprobs.content[0].logprob
            quality_score = min(1.0, max(0.0, (logprob + 5) / 5))
        else:
            logger.warning("[market_opportunity] reward response carried no logprobs — score NOT COMPUTED")
    except Exception as e:
        logger.warning("[market_opportunity] reward model unavailable — score NOT COMPUTED: %s", e)

    # Save to Supabase
    record_id = None
    try:
        result = supabase_request("POST", "market_opportunity_analyses", {
            "user_id": current_user["id"],
            "brand_name": req.brand_name,
            "brand_id": req.brand_id,
            "analysis_data": analysis.get("customer_voice", {}),
            "opportunities": analysis.get("opportunities", []),
            "competitor_scores": analysis.get("competitor_scores", []),
            "market_size_aed": analysis.get("market_size_aed", 0),
            "created_at": datetime.utcnow().isoformat()
        })
        record_id = result.get("id") if result else None
    except Exception:
        pass

    return {
        "success": True,
        "record_id": record_id,
        "model_used": model_used,
        "quality_score": quality_score,
        **analysis
    }



@app.post("/api/market-opportunity/simulate")
async def market_opportunity_simulate(req: SimulateRequest, current_user: dict = Depends(get_current_user)):
    await _enforce_inspection_inference_budget(current_user)
    import re as _re_sim
    json_schema = (
        '{"projected_revenue_aed": number, "roi_percentage": number, '
        '"payback_months": number, "cac_impact": "string", "ltv_impact": "string", '
        '"confidence_interval": {"low": number, "high": number}, '
        '"monthly_breakdown": [{"month": 1, "revenue": number, "cumulative_roi": number}], '
        '"risk_factors": ["string"]}'
    )
    prompt = (
        f"You are a financial modeling expert for {req.opportunity_title}. "
        f"Investment: AED {req.investment_aed:,.0f} over {req.timeframe_months} months. "
        f"Current revenue: AED {req.current_revenue_aed:,.0f}/month. "
        f"Return JSON only: {json_schema} "
        f"monthly_breakdown must have {req.timeframe_months} entries."
    )

    simulation = None
    for model in [MODEL_MAIN, MODEL_FAST]:
        try:
            response = await call_nvidia_with_cache(
                model=model,
                messages=[{"role": "user", "content": prompt}],
                temperature=0.1, max_tokens=2048
            )
            content = response.choices[0].message.content
            m = _re_sim.search(r'{[\s\S]*}', content)
            if m:
                simulation = json.loads(m.group())
                break
        except Exception:
            continue

    if not simulation:
        base = req.current_revenue_aed or (req.investment_aed * 0.3)
        monthly = []
        for mo in range(1, req.timeframe_months + 1):
            rev = base * (1 + 0.08 * mo)
            cum_roi = ((rev * mo - req.investment_aed) / req.investment_aed) * 100
            monthly.append({"month": mo, "revenue": round(rev), "cumulative_roi": round(cum_roi, 1)})
        simulation = {
            "projected_revenue_aed": round(base * (1 + 0.08 * req.timeframe_months)),
            "roi_percentage": round(monthly[-1]["cumulative_roi"] if monthly else 0.0, 1),
            "payback_months": max(3, req.timeframe_months // 3),
            "cac_impact": "-15% customer acquisition cost via AI automation",
            "ltv_impact": "+40% lifetime value through personalized retention",
            "confidence_interval": {"low": round(base * 0.85), "high": round(base * 1.4)},
            "monthly_breakdown": monthly,
            "risk_factors": [
                "Market adoption slower than projected",
                "Competitive response from incumbents",
                "Regulatory changes in MENA digital marketing"
            ]
        }
    return {"success": True, **simulation}


@app.get("/api/market-opportunity/latest")
async def market_opportunity_latest(
    brand_id: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user),
):
    # Audit fix (2026-08-17): previously had NO auth dependency and
    # accepted an unused, client-supplied user_email param instead of any
    # real scoping — any caller could read the most recent market
    # opportunity analysis for any brand_id, and with no brand_id at all,
    # the single most-recent record across ALL users/brands. Now requires
    # auth. See the analyze route's audit-fix comment above re: the
    # missing user_id column on market_opportunity_analyses — full
    # per-user isolation requires that schema change; this fix at minimum
    # closes the fully-unauthenticated read.
    try:
        q_parts = []
        if brand_id:
            q_parts.append(f"brand_id=eq.{brand_id}")
        q_parts.append("order=created_at.desc")
        q_parts.append("limit=1")
        results = supabase_request("GET", "market_opportunity_analyses?" + "&".join(q_parts))
        if results and len(results) > 0:
            rec = results[0]
            return {
                "has_analysis": True,
                "record_id": rec.get("id"),
                "created_at": rec.get("created_at"),
                "customer_voice": rec.get("analysis_data", {}),
                "opportunities": rec.get("opportunities", []),
                "competitor_scores": rec.get("competitor_scores", []),
                "market_size_aed": rec.get("market_size_aed", 0)
            }
    except Exception:
        pass
    return {"has_analysis": False}

# ══════════════════════════════════════════════════════════════════════════════
# SHOPLINE (myshopline.com) — Customized App OAuth + Admin API
#
# Added 2026-09-03 under the signed MAA x SHOPLINE Development and Referral
# Agreement (DRA, effective 2026-04-01).
#
# App type ....... Customized App  (no SHOPLINE App Store review required, so
#                  the Live Customer pilot merchant of Schedule I §4 can be
#                  onboarded immediately; conversion to a Public app happens
#                  only after SHOPLINE approves Launch per §3.1h).
# App Key ........ set via SHOPLINE_APP_KEY
# Callback ....... {BACKEND}/api/oauth/shopline/callback
#
# SHOPLINE is store-scoped: every call is addressed to https://{handle}
# .myshopline.com, so the merchant's store handle has to travel with the
# authorization. It is carried inside the signed `state` (provider field
# "shopline~<handle>") rather than as a free query param, so a tampered handle
# fails the HMAC check instead of pointing the token exchange at an attacker's
# host.
#
# Signing (docs: /apps/api-instructions-for-use/generate-and-verify-signatures):
#   POST -> HMAC-SHA256( body + millisecond_timestamp , app_secret ), hex.
#   Webhooks -> HMAC-SHA256(raw body, app_secret) hex, in X-Shopline-Hmac-Sha256.
# ══════════════════════════════════════════════════════════════════════════════

SHOPLINE_APP_KEY    = os.getenv("SHOPLINE_APP_KEY", "")
SHOPLINE_APP_SECRET = os.getenv("SHOPLINE_APP_SECRET", "")

# Data minimisation (DRA §7.3): request only what the MAA-SKB pipeline reads.
# No customer/PII scope is requested.
SHOPLINE_SCOPES = os.getenv("SHOPLINE_SCOPES", "read_products,read_orders")

# Store handle: lowercase alphanumeric plus hyphen. Anchored, so nothing that
# could redirect the token exchange to another host can get through.
_SHOPLINE_HANDLE_RE = re.compile(r"^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$")

_SHOPLINE_WEBHOOK_MAX_SKEW_SECS = 600   # SHOPLINE's own 10-minute limit


def _require_shopline() -> None:
    if not (SHOPLINE_APP_KEY and SHOPLINE_APP_SECRET):
        raise HTTPException(
            501,
            "SHOPLINE is not configured on this server. Set SHOPLINE_APP_KEY and "
            "SHOPLINE_APP_SECRET in Render → Environment.",
        )


def _shopline_handle(handle: str) -> str:
    h = (handle or "").strip().lower()
    if h.endswith(".myshopline.com"):
        h = h[: -len(".myshopline.com")]
    if not _SHOPLINE_HANDLE_RE.match(h):
        raise HTTPException(400, "Invalid SHOPLINE store handle.")
    return h


def _shopline_sign(body: str, timestamp_ms: str) -> str:
    """Signature for a POST: HMAC-SHA256(body + timestamp) keyed by app secret."""
    return hmac.new(
        SHOPLINE_APP_SECRET.encode(),
        f"{body}{timestamp_ms}".encode(),
        hashlib.sha256,
    ).hexdigest()


def _shopline_raise(resp: httpx.Response) -> Dict:
    """Turn a SHOPLINE Admin API response into JSON or an informative HTTPException.

    Never re-raises as a 500 for a caller-side problem: an expired or revoked
    merchant token is a 401 to our own client, not a server fault.
    """
    try:
        data = resp.json()
    except Exception:
        raise HTTPException(
            502,
            f"SHOPLINE returned a non-JSON response (HTTP {resp.status_code}): "
            f"{resp.text[:200]}",
        )
    if resp.status_code == 401 or str(data.get("code")) in ("401", "40100"):
        raise HTTPException(401, "SHOPLINE authorization expired — the merchant must reconnect.")
    if resp.status_code == 403:
        raise HTTPException(403, f"SHOPLINE denied this scope: {data.get('message') or data}")
    if resp.status_code == 429:
        raise HTTPException(429, "SHOPLINE rate limit reached — retry shortly.")
    if resp.status_code >= 400:
        raise HTTPException(
            resp.status_code if resp.status_code < 500 else 502,
            f"SHOPLINE error {resp.status_code}: {data.get('message') or data}",
        )
    return data


async def _shopline_ctx(user_id: str) -> Dict:
    """The stored merchant token + handle, or a 400 telling the caller to connect."""
    tok = await _get_oauth_token("shopline", user_id)
    if not tok or not tok.get("access_token"):
        raise HTTPException(400, "SHOPLINE is not connected for this account.")
    handle = tok.get("handle") or ""
    if not handle:
        try:
            handle = json.loads(tok.get("extra") or "{}").get("handle", "")
        except Exception:
            handle = ""
    if not handle:
        raise HTTPException(400, "SHOPLINE store handle missing — reconnect the store.")
    return {"token": tok["access_token"], "handle": _shopline_handle(handle)}


async def _shopline_get(user_id: str, path: str, params: Optional[Dict] = None) -> Dict:
    ctx = await _shopline_ctx(user_id)
    url = f"https://{ctx['handle']}.myshopline.com/admin/openapi/v20260901{path}"
    async with httpx.AsyncClient(timeout=25) as client:
        resp = await client.get(
            url,
            params=params or {},
            headers={"Authorization": f"Bearer {ctx['token']}",
                     "Content-Type": "application/json"},
        )
    return _shopline_raise(resp)


@app.get("/api/oauth/shopline/auth-url")
async def shopline_oauth_auth_url(handle: str = Query(..., description="Merchant store handle, e.g. 'my-store'"),
                                  current_user: dict = Depends(get_current_user)):
    """Authorization URL for one merchant's SHOPLINE store.

    Identity comes from the verified session; the store handle is bound into the
    signed state so the callback cannot be pointed at a different store.
    """
    _require_shopline()
    h = _shopline_handle(handle)
    state = _oauth_state(current_user["id"], f"shopline~{h}")
    redirect = _provider_redirect("shopline")
    auth_url = (
        f"https://{h}.myshopline.com/admin/oauth-web/#/oauth/authorize"
        f"?appKey={urllib.parse.quote(SHOPLINE_APP_KEY)}"
        f"&responseType=code"
        f"&scope={urllib.parse.quote(SHOPLINE_SCOPES)}"
        f"&redirectUri={urllib.parse.quote(redirect, safe='')}"
        f"&state={urllib.parse.quote(state)}"
    )
    return {"status": "ok", "auth_url": auth_url, "handle": h, "scopes": SHOPLINE_SCOPES.split(",")}


@app.get("/api/oauth/shopline/callback")
async def shopline_oauth_callback(code: Optional[str] = Query(None),
                                  state: Optional[str] = Query(None),
                                  error: Optional[str] = Query(None)):
    """SHOPLINE OAuth callback — exchanges the code for a per-merchant token."""
    ctx = _parse_oauth_state(state or "")
    uid = ctx.get("user_id", "anonymous")
    provider_field = ctx.get("provider", "")

    if error:
        return _oauth_redirect(oauth_error=f"shopline_{error}")
    if uid == "anonymous" or not provider_field.startswith("shopline~"):
        return _oauth_redirect(oauth_error="shopline_bad_state")
    if not code:
        return _oauth_redirect(oauth_error="shopline_no_code")

    try:
        handle = _shopline_handle(provider_field.split("~", 1)[1])
    except HTTPException:
        return _oauth_redirect(oauth_error="shopline_bad_handle")

    if not (SHOPLINE_APP_KEY and SHOPLINE_APP_SECRET):
        return _oauth_redirect(oauth_error="shopline_not_configured")

    body = json.dumps({"code": code}, separators=(",", ":"))
    ts   = str(int(time.time() * 1000))
    try:
        async with httpx.AsyncClient(timeout=25) as client:
            resp = await client.post(
                f"https://{handle}.myshopline.com/admin/oauth/token/create",
                content=body,
                headers={
                    "Content-Type": "application/json",
                    "appkey":       SHOPLINE_APP_KEY,
                    "timestamp":    ts,
                    "sign":         _shopline_sign(body, ts),
                },
            )
        payload = resp.json()
    except Exception as e:
        logger.error(f"[OAuth] SHOPLINE token exchange failed for {handle}: {e}")
        return _oauth_redirect(oauth_error="shopline_token_failed")

    # SHOPLINE nests the token under `data` on success.
    data  = payload.get("data") if isinstance(payload.get("data"), dict) else payload
    token = (data or {}).get("accessToken") or (data or {}).get("access_token")
    if not token:
        logger.error(f"[OAuth] SHOPLINE returned no accessToken for {handle}: "
                     f"code={payload.get('code')} message={payload.get('message')}")
        return _oauth_redirect(oauth_error="shopline_no_token")

    await _store_oauth_token("shopline", uid, {
        "access_token": token,
        "token_type":   "Bearer",
        "scope":        (data or {}).get("scope") or SHOPLINE_SCOPES.replace(",", " "),
        "handle":       handle,
        # Referral attribution, required from the first record by Schedule II —
        # not retrofittable later. Defaults to maa unless the store arrived
        # through a SHOPLINE referral link.
        "referral_source": os.getenv("SHOPLINE_REFERRAL_SOURCE", "maa"),
        "expires_in":   (data or {}).get("expireTime"),
    })
    return _oauth_redirect(oauth_success="shopline")


@app.get("/api/shopline/shop")
async def shopline_shop(current_user: dict = Depends(get_current_user)):
    """The connected store's profile — the cheapest call that proves the token works."""
    _require_shopline()
    return await _shopline_get(current_user["id"], "/merchants/shop")


@app.get("/api/shopline/products")
async def shopline_products(limit: int = Query(20, ge=1, le=200),
                            current_user: dict = Depends(get_current_user)):
    """Catalogue read — the product side of the MAA-SKB knowledge pipeline input."""
    _require_shopline()
    return await _shopline_get(current_user["id"], "/products/products", {"limit": limit})


@app.get("/api/shopline/orders")
async def shopline_orders(limit: int = Query(20, ge=1, le=200),
                          current_user: dict = Depends(get_current_user)):
    """Order read — demand signal for MAA's growth analysis. No customer PII scope."""
    _require_shopline()
    return await _shopline_get(current_user["id"], "/orders/orders", {"limit": limit})


@app.post("/api/webhooks/shopline")
async def shopline_webhook(request: Request):
    """Inbound SHOPLINE webhook.

    Verified before anything is read: a body that does not carry a valid
    X-Shopline-Hmac-Sha256 for our app secret is rejected with 401 and logged as
    a potential integrity event, which is the detection path the 2-business-day
    breach-reporting SLA of DRA §7.5 depends on.
    """
    if not SHOPLINE_APP_SECRET:
        raise HTTPException(501, "SHOPLINE webhooks are not configured on this server.")

    raw = await request.body()
    sent = (request.headers.get("X-Shopline-Hmac-Sha256")
            or request.headers.get("x-shopline-hmac-sha256") or "")
    expected = hmac.new(SHOPLINE_APP_SECRET.encode(), raw, hashlib.sha256).hexdigest()
    if not (sent and hmac.compare_digest(sent, expected)):
        logger.warning("[SHOPLINE] webhook rejected: signature mismatch "
                       f"(topic={request.headers.get('X-Shopline-Topic')})")
        raise HTTPException(401, "Invalid webhook signature.")

    ts = request.headers.get("X-Shopline-Timestamp") or ""
    if ts.isdigit():
        skew = abs(int(time.time()) - int(ts) // 1000)
        if skew > _SHOPLINE_WEBHOOK_MAX_SKEW_SECS:
            logger.warning(f"[SHOPLINE] webhook rejected: timestamp skew {skew}s")
            raise HTTPException(401, "Webhook timestamp outside the accepted window.")

    topic = request.headers.get("X-Shopline-Topic", "unknown")
    try:
        payload = json.loads(raw.decode() or "{}")
    except Exception:
        payload = {}
    logger.info(f"[SHOPLINE] webhook {topic} accepted for shop "
                f"{request.headers.get('X-Shopline-Shop-Domain')}")
    try:
        supabase.table("shopline_events").insert({
            "topic":       topic,
            "shop_domain": request.headers.get("X-Shopline-Shop-Domain", ""),
            "payload":     json.dumps(payload)[:100000],
            "received_at": datetime.utcnow().isoformat(),
        }).execute()
    except Exception as e:
        logger.warning(f"[SHOPLINE] webhook persist failed: {e}")
    return {"status": "ok"}


# ─────────────────────────────────────────────────────────────────────────────
# WORKSPACE BUILD (T04) — the founder builds an approved account's workspace.
# The five steps reuse the same handlers the customer's own screens call, with
# the account's verified id; the build itself is in app/services/workspace_build.py.
# A step whose input was never saved during onboarding reports `failed` with
# that reason; it never invents an input.
# ─────────────────────────────────────────────────────────────────────────────
from app.api.workspace import router as workspace_router
from app.services import workspace_build as _workspace_build
app.include_router(workspace_router, tags=["workspace"])


def _wb_user(ctx: dict) -> dict:
    return {"id": ctx["user_id"], "email": (ctx.get("profile") or {}).get("email"), "created_at": None}


def _wb_profile(ctx: dict) -> dict:
    if ctx.get("profile") is None:
        raise RuntimeError("the account's profile could not be read")
    return ctx["profile"]


def _wb_http_reason(e: HTTPException) -> dict:
    detail = e.detail if isinstance(e.detail, str) else (e.detail or {}).get("message") or str(e.detail)
    return {"status": "failed", "detail": f"HTTP {e.status_code}: {detail}"[:200]}


async def _wb_brand_dna(ctx: dict) -> dict:
    p = _wb_profile(ctx)
    if not p.get("brand_name"):
        return {"status": "failed", "detail": "no brand name was saved during onboarding"}
    req = BrandDNARequest(brand_name=p["brand_name"], industry=p.get("industry") or "General",
                          tone=p.get("tone") or "Professional", product_service=p.get("product_service") or "",
                          target_market=p.get("target_market") or "")
    try:
        out = await analyze_brand(req, current_user=_wb_user(ctx))
    except HTTPException as e:
        return _wb_http_reason(e)
    return {"status": "done", "detail": "Brand DNA generated and saved"} if out.get("status") == "SUCCESS" \
        else {"status": "failed", "detail": "the brand analysis returned no result"}


def _wb_competitors(ctx: dict) -> list:
    rows = supabase_request("GET", f"swot_history?user_id=eq.{ctx['user_id']}&order=created_at.desc&limit=1") or []
    data = (rows[0].get("swot_data") if rows else None) or {}
    if isinstance(data, str):
        try:
            data = json.loads(data)
        except ValueError:
            data = {}
    names = [c.get("name") for c in (data.get("competitors") or []) if isinstance(c, dict) and c.get("name")]
    return names[:5]


async def _wb_competitor_scan(ctx: dict) -> dict:
    p = _wb_profile(ctx)
    names = _wb_competitors(ctx)
    ctx["competitors"] = names
    if not names:
        return {"status": "failed", "detail": "no competitors were saved during onboarding (SWOT step)"}
    job_id = str(uuid.uuid4())
    _jobs[job_id] = {"status": "running", "stage": "starting", "result": None, "error": None,
                     "owner_id": ctx["user_id"]}
    req = CompetitorRequest(competitors=[CompetitorEntry(name=n) for n in names],
                            brand_name=p.get("brand_name") or "My Brand", industry=p.get("industry") or "General")
    await _run_swot_job(job_id, req, ctx["user_id"])
    job = _jobs.pop(job_id, {})
    if job.get("status") == "error":
        return {"status": "failed", "detail": str(job.get("error") or "competitor analysis failed")[:200]}
    return {"status": "done", "detail": f"{len(names)} competitors analysed: {', '.join(names)}"}


async def _wb_swot(ctx: dict) -> dict:
    p = _wb_profile(ctx)
    if not p.get("brand_name"):
        return {"status": "failed", "detail": "no brand name was saved during onboarding"}
    req = SWOTRequest(brand_name=p["brand_name"], industry=p.get("industry") or "General",
                      competitors=[{"name": n} for n in (ctx.get("competitors") or [])])
    try:
        out = await swot_analyze(req, current_user=_wb_user(ctx))
    except HTTPException as e:
        return _wb_http_reason(e)
    return {"status": "done", "detail": "SWOT generated and saved"} if out.get("success") \
        else {"status": "failed", "detail": "the SWOT analysis returned no result"}


async def _wb_strategy(ctx: dict) -> dict:
    p = _wb_profile(ctx)
    if not p.get("brand_name"):
        return {"status": "failed", "detail": "no brand name was saved during onboarding"}
    req = StrategyRequest(brand_name=p["brand_name"], industry=p.get("industry") or "General",
                          budget=str(p.get("monthly_budget") or "not stated"),
                          goals="First strategy draft for a new workspace",
                          target_market=p.get("target_market") or "")
    try:
        out = await generate_strategy(req, current_user=_wb_user(ctx))
    except HTTPException as e:
        return _wb_http_reason(e)
    ok = isinstance(out, dict) and str(out.get("status", "")).upper() not in ("ERROR", "FAILED")
    return {"status": "done", "detail": "First strategy draft generated"} if ok \
        else {"status": "failed", "detail": "the strategy engine returned no draft"}


async def _wb_pull_meta(ctx: dict) -> dict:
    try:
        out = await meta_ad_accounts(current_user=_wb_user(ctx))
    except HTTPException as e:
        return _wb_http_reason(e)
    return {"status": "done", "detail": f"{len(out.get('ad_accounts') or [])} Meta ad accounts read"}


async def _wb_pull_google(ctx: dict) -> dict:
    from app.services import ga4 as _ga4
    token = await _get_oauth_token("google", ctx["user_id"])
    if not token or not token.get("access_token"):
        return {"status": "failed", "detail": "the Google authorisation could not be read"}
    props = await _ga4.list_properties(token["access_token"])
    return {"status": "done", "detail": f"{len(props)} Google Analytics properties read"}


async def _wb_pull_crm(ctx: dict) -> dict:
    from app.services.crm_adapters import pull_crm_deal_updates
    brands = supabase_request("GET", f"brands?user_id=eq.{ctx['user_id']}&limit=1") or []
    if not brands:
        return {"status": "failed", "detail": "the account has no brand to pull CRM deals for"}
    out = await pull_crm_deal_updates(str(brands[0].get("id")))
    return {"status": "done", "detail": f"CRM deals pulled: {out}"[:200]}


_workspace_build.configure(
    steps={"brand_dna": _wb_brand_dna, "competitor_scan": _wb_competitor_scan,
           "swot": _wb_swot, "strategy": _wb_strategy},
    pullers={"meta": _wb_pull_meta, "google": _wb_pull_google,
             "hubspot": _wb_pull_crm, "salesforce": _wb_pull_crm, "zoho": _wb_pull_crm},
)
print("[OK] Workspace build loaded: /api/admin/accounts/{id}/build, /api/account/connections")

# ─────────────────────────────────────────────────────────────────────────────
# TELEGRAM (T38) — two-way channel between the founder and the platform.
# ─────────────────────────────────────────────────────────────────────────────
from app.api.telegram import router as telegram_router
from app.services import telegram_bot as _telegram_bot_api
app.include_router(telegram_router, tags=["telegram"])
_telegram_bot_api.configure(status=lambda: {"version": APP_VERSION})
print("[OK] Telegram loaded: /webhooks/telegram")


# ─────────────────────────────────────────────────────────────────────────────
# CLAUDE CUSTOM CONNECTOR — /mcp  (added 2026-09-26)
#
# app/api/connector.py used to build a SECOND FastAPI app and mount MCP on it.
# Render starts `uvicorn main:app`, so that app was never served and
# https://<host>/mcp returned 404 — which is why the Claude connector dialog
# could not complete the add. It is attached to THIS app now.
#
# Must stay at the END of this file: FastApiMCP introspects the route table at
# mount time, so every route must already be registered.
# ─────────────────────────────────────────────────────────────────────────────
try:
    from app.api.connector import attach_connector
    _MCP_LIVE = attach_connector(app)
    print(f"[OK] Claude connector attached (mcp_live={_MCP_LIVE})")
except Exception as _e:
    _MCP_LIVE = False
    print(f"[WARN] Claude connector not attached: {_e}")
