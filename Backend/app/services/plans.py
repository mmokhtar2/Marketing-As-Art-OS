"""
MAA OS — plan catalogue. THE single source of truth for tiers, prices and limits.

Everything that needs to know what a plan costs or allows reads this module:
the access gate (app/services/access.py), the payment-provider webhook, checkout creation,
and GET /api/entitlements/me, which the frontend renders from. Nothing else may
hard-code a price or a limit — three surfaces disagreeing on pricing is exactly
the defect this file replaces (launch review, 2026-10-02).

PLANS (decided 2026-10-02)
    early_access   free, no card, 3 days from signup, ONE generation per output
                   type. A limited-time offer: set MAA_EARLY_ACCESS_ENABLED=0 to
                   close it, after which a new account must subscribe.
    growth         $799 / month
    pro            $1,899 / month
    enterprise     $5,000 – $15,000+ / month, quoted by sales

A 3-day free trial exists on Growth and Pro and REQUIRES card details: it is a
provider trial product, so the tier is only ever granted by the payment webhook.

DB VALUES. `user_profiles.plan_tier` stores `free_trial` for early access (the
value the existing CHECK constraint already allows) and `growth` / `pro` /
`enterprise` for paid plans. The retired `creator` value maps to `growth`.
"""
from __future__ import annotations

import os
from typing import Optional

EARLY_ACCESS_DAYS = 3
TRIAL_DAYS = 3

PLAN_ORDER = ["early_access", "growth", "pro", "enterprise"]
PAID_PLANS = ("growth", "pro", "enterprise")

PLAN_LABELS = {
    "early_access": "Early Access",
    "growth": "Growth",
    "pro": "Pro",
    "enterprise": "Enterprise",
}

# Monthly list price, USD. Enterprise is the FLOOR of a quoted range.
PRICES_USD = {"growth": 799, "pro": 1899, "enterprise": 5000}
ENTERPRISE_PRICE_RANGE_USD = (5000, 15000)

# plan_tier values found in the database -> plan key used in code.
DB_TIER_TO_PLAN = {
    "free_trial": "early_access",
    "early_access": "early_access",
    "creator": "growth",       # retired tier; nobody was ever billed on it
    "growth": "growth",
    "pro": "pro",
    "enterprise": "enterprise",
}
PLAN_TO_DB_TIER = {"early_access": "free_trial", "growth": "growth",
                   "pro": "pro", "enterprise": "enterprise"}

UNLIMITED = None   # a limit of None means "bounded only by the monthly ATU budget"


def early_access_enabled() -> bool:
    return (os.getenv("MAA_EARLY_ACCESS_ENABLED", "1") or "1").strip().lower() not in {"0", "false", "no", "off"}


# ── Monthly ATU budget (AI Transaction Units) ───────────────────────────────
# Early access gets a small hard ceiling as a second line of defence behind the
# one-per-output-type rule.
ATU_BUDGET = {"early_access": 250, "growth": 3500, "pro": 9000, "enterprise": 30000}

# Requests per minute on metered (model-calling) routes.
RATE_PER_MINUTE = {"early_access": 10, "growth": 30, "pro": 60, "enterprise": 300}

# ── Output types ────────────────────────────────────────────────────────────
# `atu`    cost of one call, charged against the monthly ATU budget.
# `window` the period a PAID plan's limit is counted over. Early access limits
#          are always counted over the whole early-access period.
# `limits` plan -> max calls in the window. None = unlimited, 0 = not in plan.
#
# Early access: exactly one of every output type (chat gets a short allowance —
# a conversation cannot be "one output"; scoring gets a few because it is a
# follow-up action on an output, not an output of its own).
def _f(label: str, atu: float, early: int, growth: Optional[int], pro: Optional[int],
       enterprise: Optional[int] = UNLIMITED, window: str = "month") -> dict:
    return {"label": label, "atu": atu, "window": window,
            "limits": {"early_access": early, "growth": growth, "pro": pro,
                       "enterprise": enterprise}}


FEATURES: dict[str, dict] = {
    "brand_dna":          _f("Brand DNA analysis",            6, 1, UNLIMITED, UNLIMITED),
    "brand_vision":       _f("Brand vision / logo analysis",  4, 3, UNLIMITED, UNLIMITED),
    "brand_brain":        _f("Brand brain build",            12, 1, UNLIMITED, UNLIMITED),
    "personas":           _f("Audience personas",             6, 1, UNLIMITED, UNLIMITED),
    "swot":               _f("SWOT / competitor analysis",   25, 1, UNLIMITED, UNLIMITED),
    "strategy":           _f("Strategy generation",          40, 1, 2, 5),
    "content":            _f("Content generation",            3, 1, UNLIMITED, UNLIMITED),
    "campaign":           _f("Campaign launch",              18, 1, UNLIMITED, UNLIMITED),
    "intelligence":       _f("Market intelligence",          25, 1, UNLIMITED, UNLIMITED),
    "market_opportunity": _f("Market opportunity analysis",  30, 1, UNLIMITED, UNLIMITED),
    "revenue_simulation": _f("Revenue impact simulation",    30, 1, 0, UNLIMITED),
    "landing_page":       _f("Landing page build",           15, 1, 15, UNLIMITED),
    "image":              _f("Image generation",              8, 1, 150, 500, 2000),
    "vision":             _f("Creative analysis",             4, 1, UNLIMITED, UNLIMITED),
    "deep_research":      _f("Deep research",                35, 1, 0, 20),
    "forecast":           _f("Forecast / scenario",          30, 1, 0, 10),
    "voice":              _f("Voice (speech in/out)",         6, 1, 0, 120, 600),
    "chat":               _f("ARIA chat message",             1, 10, 500, UNLIMITED, window="day"),
    "automation":         _f("Automation build / run",        2, 1, UNLIMITED, UNLIMITED),
    "lead_scoring":       _f("Lead scoring",                  4, 1, UNLIMITED, UNLIMITED),
    # insights and scoring are requested by dashboards on load rather than by a
    # "generate" click, so early access gets a small allowance instead of one.
    "insights":           _f("Insights / briefing",           4, 3, UNLIMITED, UNLIMITED),
    "scoring":            _f("Output scoring",                1, 10, UNLIMITED, UNLIMITED),
    "google_ai":          _f("Google AI utilities",           3, 1, UNLIMITED, UNLIMITED),
    "neural_api":         _f("Neural OS API",                 3, 0, 0, UNLIMITED),
}

# ── Resource limits (counts, not calls) ─────────────────────────────────────
# Reported by /api/entitlements/me; enforced where a creation route exists.
RESOURCE_LIMITS: dict[str, dict] = {
    # No "seats" entry: team membership is not built, so no plan sells seats.
    "brands":             {"early_access": 1, "growth": 1,    "pro": 5,     "enterprise": UNLIMITED},
    "active_automations": {"early_access": 1, "growth": 5,    "pro": 25,    "enterprise": UNLIMITED},
    "integrations":       {"early_access": 2, "growth": 13,   "pro": 17,    "enterprise": UNLIMITED},
    "crm_records":        {"early_access": 25, "growth": 2500, "pro": 25000, "enterprise": UNLIMITED},
    "storage_gb":         {"early_access": 1, "growth": 25,   "pro": 100,   "enterprise": UNLIMITED},
    "api_keys":           {"early_access": 0, "growth": 0,    "pro": 3,     "enterprise": UNLIMITED},
}

# Capabilities that are simply on or off for a plan (no counting).
CAPABILITIES: dict[str, dict] = {
    "whatsapp":             {"early_access": False, "growth": True,  "pro": True, "enterprise": True},
    "crm_sync":             {"early_access": False, "growth": False, "pro": True, "enterprise": True},
    "autonomous_execution": {"early_access": False, "growth": False, "pro": True, "enterprise": True},
    "evolution":            {"early_access": False, "growth": False, "pro": True, "enterprise": True},
    "live_stream":          {"early_access": True,  "growth": True,  "pro": True, "enterprise": True},
    "forecast_scenario":    {"early_access": True,  "growth": False, "pro": True, "enterprise": True},
    "white_label":          {"early_access": False, "growth": False, "pro": False, "enterprise": True},
    "sso":                  {"early_access": False, "growth": False, "pro": False, "enterprise": True},
}

# Legacy feature keys the frontend already gates on -> key in this catalogue.
FEATURE_ALIASES = {"landing_pages": "landing_page", "atu_quota": None}


def plan_for_db_tier(db_tier: Optional[str]) -> str:
    return DB_TIER_TO_PLAN.get((db_tier or "").strip().lower(), "early_access")


def plan_rank(plan: str) -> int:
    return PLAN_ORDER.index(plan) if plan in PLAN_ORDER else 0


def feature_limit(plan: str, feature_key: str) -> Optional[int]:
    """Max calls for this plan. None = unlimited, 0 = not in plan.
    An unknown feature key is denied (0) — fail closed."""
    f = FEATURES.get(feature_key)
    if not f:
        return 0
    return f["limits"].get(plan, 0)


def required_plan_for(feature_key: str) -> Optional[str]:
    """Lowest PAID plan that includes the feature — for upgrade prompts."""
    for plan in PAID_PLANS:
        if feature_limit(plan, feature_key) != 0:
            return plan
    return None


def tier_from_amount_usd(usd: float) -> Optional[str]:
    """Amount heuristic for the webhook's last-resort tier resolution."""
    for plan in ("enterprise", "pro", "growth"):
        if usd >= PRICES_USD[plan] * 0.9:
            return plan
    return None


def public_catalogue() -> dict:
    """What the pricing surfaces render. No secrets, safe to serve unauthenticated."""
    return {
        "plans": [
            {"id": "growth", "name": "Growth", "price_usd": PRICES_USD["growth"],
             "price_label": "$799", "period": "month", "trial_days": TRIAL_DAYS,
             "card_required_for_trial": True},
            {"id": "pro", "name": "Pro", "price_usd": PRICES_USD["pro"],
             "price_label": "$1,899", "period": "month", "trial_days": TRIAL_DAYS,
             "card_required_for_trial": True},
            {"id": "enterprise", "name": "Enterprise",
             "price_usd": ENTERPRISE_PRICE_RANGE_USD[0],
             "price_label": "$5,000 – $15,000+", "period": "month",
             "trial_days": 0, "contact_sales": True},
        ],
        "early_access": {"enabled": early_access_enabled(), "days": EARLY_ACCESS_DAYS,
                         "card_required": False,
                         "rule": "one generation per output type"},
        "atu_budget": ATU_BUDGET,
        "features": {k: {"label": v["label"], "atu": v["atu"], "window": v["window"],
                         "limits": v["limits"]} for k, v in FEATURES.items()},
        "resources": RESOURCE_LIMITS,
        "capabilities": CAPABILITIES,
    }
