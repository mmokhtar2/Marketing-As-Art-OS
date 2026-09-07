"""
MAA OS — Entitlements Service (Day 1, step 1.5 | Pricing Guide 13.1-13.2).
Config-table reader + FastAPI dependency. Configuration, not hard-coded logic:
the (tier, feature_key) matrix lives in public.entitlements (Migration Pack 1).

Backend contract (Guide 13.2):
  403 {"error":"feature_not_in_plan","feature":k,"required_tier":t,"current_tier":c}
  402 {"error":"quota_exceeded","feature":k,"limit":n,"used":u,"current_tier":c}

Usage on any endpoint (one-touch, R2):
    from app.services.entitlements import require_feature
    @app.post("/api/deep-research", dependencies=[Depends(require_feature("deep_research"))])
"""
from __future__ import annotations

import logging
import time
from typing import Optional

from fastapi import HTTPException, Request

logger = logging.getLogger("maa.entitlements")

TIER_ORDER = ["free_trial", "creator", "growth", "pro", "enterprise"]

_config_cache: dict = {"rows": None, "ts": 0.0}
_tier_cache: dict = {}          # user_id -> (tier, ts)
CONFIG_TTL = 60.0               # entitlement matrix cache (s)
TIER_TTL = 30.0                 # user tier cache (s)


async def _fetch_config() -> list[dict]:
    from app.services.supabase_rest import sb_rest
    return await sb_rest("GET", "entitlements", params={"select": "*"})


async def get_entitlements_config(force: bool = False) -> dict:
    """Return {(tier, feature_key): row} — cached CONFIG_TTL seconds."""
    now = time.time()
    if force or _config_cache["rows"] is None or now - _config_cache["ts"] > CONFIG_TTL:
        try:
            rows = await _fetch_config()
            _config_cache["rows"] = {(r["tier"], r["feature_key"]): r for r in rows}
            _config_cache["ts"] = now
        except Exception as e:
            if _config_cache["rows"] is None:
                # RESILIENCE FIX (2026-09-07): this used to `raise`, which turned
                # a missing config table into a 500 from GET /api/entitlements/me
                # and took the whole page down with it — /vision-lab surfaced it
                # as {"message":"Internal server error"} on a link currently in
                # front of external reviewers.
                #
                # The `entitlements` table this reads is not created by
                # supabase_migration.sql, so any environment where it was never
                # provisioned by hand hits this path on every cold cache.
                #
                # Fail CLOSED rather than loudly: an empty config enables no
                # feature for anyone, which is the safe direction to be wrong in
                # for a gating system. Deliberately not written to the cache, so
                # the next call retries instead of pinning the outage for the
                # whole CONFIG_TTL once the table does exist.
                logger.error(
                    "[entitlements] config unavailable and no cache — failing "
                    "closed with an empty entitlement set: %s", e
                )
                return {}
            logger.warning("[entitlements] config refresh failed, serving cached: %s", e)
    return _config_cache["rows"]


async def get_user_tier(user_id: str) -> str:
    """Read plan tier from user_profiles (service-role; cached TIER_TTL)."""
    now = time.time()
    cached = _tier_cache.get(user_id)
    if cached and now - cached[1] < TIER_TTL:
        return cached[0]
    tier = "free_trial"
    try:
        from app.services.supabase_rest import sb_rest
        rows = await sb_rest("GET", "user_profiles",
                             params={"user_id": f"eq.{user_id}", "select": "plan_tier"})
        if rows:
            tier = rows[0].get("plan_tier") or "free_trial"
    except Exception as e:
        logger.warning("[entitlements] tier lookup failed for %s: %s", user_id, e)
    _tier_cache[user_id] = (tier, now)
    return tier


def invalidate_user_tier(user_id: str) -> None:
    """Call after webhook tier writes so upgrades unlock without re-login."""
    _tier_cache.pop(user_id, None)


async def required_tier_for(feature_key: str) -> Optional[str]:
    """Lowest tier (TIER_ORDER) where the feature is enabled — for upgrade prompts."""
    cfg = await get_entitlements_config()
    for tier in TIER_ORDER:
        row = cfg.get((tier, feature_key))
        if row and row.get("enabled"):
            return tier
    return None


async def check_entitlement(user_id: str, feature_key: str) -> dict:
    """
    Resolve entitlement for user+feature. Returns
    {"allowed": bool, "tier": str, "row": dict|None, "required_tier": str|None}.
    Unknown feature keys default to DENY (fail closed) — add rows via config.
    """
    tier = await get_user_tier(user_id)
    cfg = await get_entitlements_config()
    row = cfg.get((tier, feature_key))
    allowed = bool(row and row.get("enabled"))
    required = None if allowed else await required_tier_for(feature_key)
    return {"allowed": allowed, "tier": tier, "row": row, "required_tier": required}


async def get_month_atu_used(user_id: str) -> float:
    """Sum of atu_weight this calendar month (UTC) — quota telemetry."""
    from datetime import datetime, timezone
    from app.services.supabase_rest import sb_rest
    start = datetime.now(timezone.utc).replace(day=1, hour=0, minute=0, second=0,
                                               microsecond=0).isoformat()
    try:
        rows = await sb_rest("GET", "atu_ledger",
                             params={"user_id": f"eq.{user_id}",
                                     "created_at": f"gte.{start}",
                                     "select": "atu_weight"})
        return float(sum(float(r.get("atu_weight") or 0) for r in rows))
    except Exception as e:
        logger.warning("[entitlements] ATU usage read failed: %s", e)
        return 0.0


def _extract_user_id(request: Request) -> Optional[str]:
    """User identity: request.state (auth middleware) > X-User-Id header > query param."""
    uid = getattr(request.state, "user_id", None)
    if uid:
        return str(uid)
    uid = request.headers.get("x-user-id")
    if uid:
        return uid
    return request.query_params.get("user_id")


def require_feature(feature_key: str, enforce_quota: bool = False):
    """
    FastAPI dependency factory (plan 1.5). 401 when no user identity;
    403 feature_not_in_plan; 402 quota_exceeded (metered + enforce_quota).
    """
    async def dependency(request: Request) -> dict:
        user_id = _extract_user_id(request)
        if not user_id:
            raise HTTPException(status_code=401, detail={
                "error": "unauthenticated",
                "feature": feature_key,
                "hint": "Provide X-User-Id header or user_id query param",
            })
        result = await check_entitlement(user_id, feature_key)
        if not result["allowed"]:
            raise HTTPException(status_code=403, detail={
                "error": "feature_not_in_plan",
                "feature": feature_key,
                "required_tier": result["required_tier"],
                "current_tier": result["tier"],
            })
        row = result["row"] or {}
        if enforce_quota and row.get("mode") == "metered" and row.get("limit_value") is not None:
            used = await get_month_atu_used(user_id)
            if used >= float(row["limit_value"]):
                raise HTTPException(status_code=402, detail={
                    "error": "quota_exceeded",
                    "feature": feature_key,
                    "limit": row["limit_value"],
                    "used": used,
                    "current_tier": result["tier"],
                })
        return {"user_id": user_id, **result}
    return dependency
