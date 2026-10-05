"""
MAA OS — Central environment loader + fail-fast startup check.
Day 1 / WS2 (plan step 1.3): single settings module; every credential comes
from the environment — ZERO hardcoded fallbacks anywhere in the codebase.

Usage:
    from app.core.config import settings, check_environment
    check_environment()          # at startup: logs + raises if required vars missing
    settings.NVIDIA_API_KEY      # anywhere else

Emergency bypass (never in normal ops): set MAA_ENV_STRICT=0 to log-only.
"""
from __future__ import annotations

import os
import logging

try:  # load .env for local runs; Render injects real env vars
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:  # pragma: no cover
    pass

logger = logging.getLogger("maa.settings")

# ── Canonical-name normalization ──────────────────────────────────────────────
# Backend code reads SUPABASE_SECRET_KEY; some environments only define the
# (badly named) NEXT_PUBLIC_ variant. Normalize once, here — nowhere else.
#
# AUDIT FLAG (2026-08-17, Phase 16 env reconciliation) — this is the single
# most important finding of the env var audit. NEXT_PUBLIC_SUPABASE_SECRET_KEY
# carries the NEXT_PUBLIC_ prefix, which Next.js inlines into the CLIENT-SIDE
# JS BUNDLE at build time — but its value is a Supabase service-role key that
# bypasses Row Level Security. This backend-only alias itself does not leak
# anything (Python never ships to the browser), but the naming is a live
# landmine: if this exact variable name is EVER set in the Frontend/Next.js
# build environment (Vercel dashboard, Frontend/.env.local, or referenced from
# any Frontend TypeScript file), Next.js will silently bundle the raw
# service-role key into publicly downloadable client JavaScript, giving any
# visitor full database read/write access bypassing RLS. Confirmed via
# repo-wide search: NOT currently read anywhere in Frontend/ source, so this
# repo snapshot is not actively leaking — but this cannot be verified from
# the repo alone for the LIVE Vercel/Render dashboard env var configuration.
# ACTION REQUIRED (documented in .env.example and FINAL-AUDIT-REPORT.md):
#   1. Confirm NEXT_PUBLIC_SUPABASE_SECRET_KEY is NOT set as a Vercel/Frontend
#      environment variable in the live deployment (only SUPABASE_SECRET_KEY,
#      unprefixed, should ever be set on the Backend/Render side).
#   2. Once confirmed, stop setting the NEXT_PUBLIC_ variant anywhere and this
#      alias block can eventually be deleted.
_ALIASES = {
    "SUPABASE_SECRET_KEY": ("NEXT_PUBLIC_SUPABASE_SECRET_KEY",),
}
for _canonical, _alts in _ALIASES.items():
    if not os.getenv(_canonical):
        for _alt in _alts:
            _v = os.getenv(_alt)
            if _v:
                os.environ[_canonical] = _v
                logger.warning("[settings] %s missing — using alias %s", _canonical, _alt)
                break

# ── Variable registry ─────────────────────────────────────────────────────────
# REQUIRED: the platform cannot boot meaningfully without these.
REQUIRED_VARS = [
    "NVIDIA_API_KEY",
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "SUPABASE_SECRET_KEY",
    "DODO_PAYMENTS_API_KEY",
    "DODO_PAYMENTS_WEBHOOK_SECRET",
]

# RECOMMENDED: features degrade without them; startup lists any that are missing.
RECOMMENDED_VARS = [
    # social / OAuth apps (rotated Jul 2026)
    "TWITTER_BEARER_TOKEN", "TWITTER_API_KEY", "TWITTER_API_SECRET",
    "TWITTER_CLIENT_ID", "TWITTER_CLIENT_SECRET",
    "PINTEREST_APP_ID", "PINTEREST_APP_SECRET",
    "LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET",
    "ZOHO_CLIENT_ID", "ZOHO_CLIENT_SECRET",
    "HUBSPOT_CLIENT_ID", "HUBSPOT_CLIENT_SECRET",
    "SALESFORCE_CLIENT_ID", "SALESFORCE_CLIENT_SECRET",
    # meta / whatsapp
    "FACEBOOK_ACCESS_TOKEN", "WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID",
    "WHATSAPP_BUSINESS_ACCOUNT_ID", "META_APP_ID", "META_APP_SECRET",
    # Release-readiness closure (2026-08-17): WHATSAPP_VERIFY_TOKEN has an
    # insecure, guessable hardcoded fallback in main.py ("maa_whatsapp_verify_2026")
    # for local-dev convenience. Listed here so a missing production value
    # is surfaced loudly at startup instead of silently falling back to
    # that public default.
    "WHATSAPP_VERIFY_TOKEN",
    # google
    "GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET",
    "GOOGLE_ADS_DEVELOPER_TOKEN", "GOOGLE_ANALYTICS_PROPERTY_ID",
    # signals / infra
    "APIFY_API_TOKEN", "SERPAPI_KEY", "RESEND_API_KEY",
    "REDIS_URL", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN",
    "OPENROUTER_API_KEY", "GEMINI_API_KEY",
    "FRONTEND_URL",
    # BACKEND_URL is reported on its own line (T09): see BACKEND_URL_NOTICE.
]

DEFAULT_BACKEND_URL = "https://marketing-as-art-backend.onrender.com"
# T09: one clear start-up line when BACKEND_URL is missing, saying what it affects.
BACKEND_URL_NOTICE = (
    "BACKEND_URL is not set: OAuth callback URLs (Google, Meta, LinkedIn, TikTok, X, Pinterest, "
    "HubSpot, Zoho, Salesforce, Shopline; any without its own <PROVIDER>_REDIRECT_URI) and the "
    "CRM connect redirect will use "
    f"{DEFAULT_BACKEND_URL}; set BACKEND_URL if this service runs at another address."
)

# Either/or groups: at least one member must be present (warn otherwise).
EITHER_OR_GROUPS = {
    "GA4 service account": ("GOOGLE_SERVICE_ACCOUNT_JSON", "GOOGLE_ANALYTICS_KEY_FILE_PATH"),
}


class Settings:
    """Attribute access to environment configuration (read at import)."""

    # NVIDIA NIM
    NVIDIA_API_KEY: str = os.getenv("NVIDIA_API_KEY", "")
    NVIDIA_URL: str = os.getenv("NVIDIA_URL", "https://integrate.api.nvidia.com/v1")
    NVIDIA_CHAT_URL: str = "https://integrate.api.nvidia.com/v1/chat/completions"

    # Supabase
    SUPABASE_URL: str = os.getenv("NEXT_PUBLIC_SUPABASE_URL", "")
    SUPABASE_ANON_KEY: str = os.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "")
    SUPABASE_SECRET_KEY: str = os.getenv("SUPABASE_SECRET_KEY", "")

    # Payments
    DODO_PAYMENTS_API_KEY: str = os.getenv("DODO_PAYMENTS_API_KEY", "")
    DODO_PAYMENTS_WEBHOOK_SECRET: str = os.getenv("DODO_PAYMENTS_WEBHOOK_SECRET", "")
    DODO_PAYMENTS_ENVIRONMENT: str = os.getenv("DODO_PAYMENTS_ENVIRONMENT", "test_mode")

    # URLs
    BACKEND_URL: str = os.getenv("BACKEND_URL", DEFAULT_BACKEND_URL)
    FRONTEND_URL: str = os.getenv("FRONTEND_URL", "https://www.marketingasart.art")

    # Legacy compatibility (app/api/endpoints.py, app/api/v1/strategy.py)
    MAA_BRAND_ID: str = os.getenv("BRAND_ID", "")
    BRAND_ID: str = os.getenv("BRAND_ID", "")

    def __getattr__(self, name: str) -> str:
        """Fallback: any other UPPER_SNAKE name resolves to the env var ('' if unset)."""
        if name.isupper():
            return os.getenv(name, "")
        raise AttributeError(name)


settings = Settings()


def check_environment(fail_fast: bool | None = None) -> dict:
    """
    Fail-fast startup check (plan 1.3). Lists EVERY missing variable in one shot,
    then raises RuntimeError on missing REQUIRED vars (unless MAA_ENV_STRICT=0).
    Returns {"ok", "missing_required", "missing_recommended", "missing_groups"}.
    """
    if fail_fast is None:
        fail_fast = os.getenv("MAA_ENV_STRICT", "1") != "0"

    missing_required = [v for v in REQUIRED_VARS if not os.getenv(v)]
    missing_recommended = [v for v in RECOMMENDED_VARS if not os.getenv(v)]
    missing_groups = [
        f"{label} (one of: {', '.join(members)})"
        for label, members in EITHER_OR_GROUPS.items()
        if not any(os.getenv(m) for m in members)
    ]

    if missing_recommended:
        logger.warning(
            "[settings] %d recommended env vars missing (features degrade): %s",
            len(missing_recommended), ", ".join(missing_recommended),
        )
    for g in missing_groups:
        logger.warning("[settings] missing either/or group: %s", g)
    backend_url_default = not (os.getenv("BACKEND_URL") or "").strip()
    if backend_url_default:
        logger.warning("[settings] %s", BACKEND_URL_NOTICE)

    if missing_required:
        msg = (
            "FATAL — required environment variables missing: "
            + ", ".join(missing_required)
            + " | Fix in Render env vars (template: MAA_Render_Env_Template.env) "
              "or local Backend/.env."
        )
        logger.error("[settings] %s", msg)
        if fail_fast:
            raise RuntimeError(msg)
    else:
        logger.info(
            "[settings] env check OK — %d required present, %d recommended missing",
            len(REQUIRED_VARS), len(missing_recommended),
        )

    return {
        "ok": not missing_required,
        "missing_required": missing_required,
        "missing_recommended": missing_recommended,
        "missing_groups": missing_groups,
        "backend_url_default": backend_url_default,
    }
