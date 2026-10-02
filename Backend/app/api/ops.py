"""
Operator and archive routes.

  GET  /api/admin/metrics                     24h platform numbers (admins only)
  GET  /api/admin/errors                      recent application errors
  GET  /api/admin/users                       accounts, plan and 30-day usage
  GET  /api/admin/orphans                     payments that could not be attributed
  POST /api/admin/orphans/{event_id}/resolve  grant the plan to the right account
  POST /api/archive/search                    keyword search over the caller's archive

Every number here is read from a table. Where a source is missing the field is
null and `sources` says why — the admin screen must never show an invented
figure (data-truthfulness contract).

Admin = an email listed in MAA_ADMIN_EMAILS. There is no role stored in the
database to tamper with.
"""
from __future__ import annotations

import logging
import statistics
from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from app.core.auth import get_current_user
from app.services import access, billing, plans

logger = logging.getLogger("maa.ops")
router = APIRouter()


async def require_admin(user: dict = Depends(get_current_user)) -> dict:
    if not access.is_admin_email(user.get("email")):
        # 404, not 403: an ordinary user should not learn that an admin API exists.
        raise HTTPException(status_code=404, detail="Not Found")
    return user


async def _read(path: str, params: dict) -> Optional[list]:
    """Rows, or None when the source is unavailable (so the caller can say so)."""
    try:
        from app.services.supabase_rest import sb_rest
        return await sb_rest("GET", path, params=params)
    except Exception as e:  # noqa: BLE001
        logger.warning("[ops] %s unavailable: %s", path, e)
        return None


@router.get("/api/admin/metrics")
async def admin_metrics(_: dict = Depends(require_admin)):
    since = (datetime.now(timezone.utc) - timedelta(hours=24)).isoformat()
    usage = await _read("usage_events", {"created_at": f"gte.{since}",
                                         "select": "feature_key,units,plan,user_id", "limit": "20000"})
    traces = await _read("maa_pipeline_traces", {
        "created_at": f"gte.{since}", "limit": "20000",
        "select": "selected_model,latency_ms,blocked,validation_result,governance_mode"})
    errors = await _read("app_errors", {"created_at": f"gte.{since}",
                                        "select": "severity,kind", "limit": "5000"})
    orphans = await _read("payment_orphans", {"resolved_at": "is.null", "select": "event_id"})
    profiles = await _read("user_profiles", {"select": "plan_tier", "limit": "50000"})

    latencies = [t["latency_ms"] for t in (traces or []) if isinstance(t.get("latency_ms"), (int, float))]
    by_plan = Counter(plans.plan_for_db_tier(p.get("plan_tier")) for p in (profiles or []))
    return {
        "window_hours": 24,
        "model_calls": len(usage) if usage is not None else None,
        "atu_used": round(sum(float(u.get("units") or 0) for u in usage), 2) if usage is not None else None,
        "active_users": len({u.get("user_id") for u in usage}) if usage is not None else None,
        "calls_by_feature": dict(Counter(u.get("feature_key") for u in usage)) if usage is not None else None,
        "median_latency_ms": int(statistics.median(latencies)) if latencies else None,
        "governed_calls": len(traces) if traces is not None else None,
        "gate_blocks": sum(1 for t in traces if t.get("blocked")) if traces is not None else None,
        "validation_results": dict(Counter(t.get("validation_result") for t in traces)) if traces is not None else None,
        "calls_by_model": dict(Counter(t.get("selected_model") for t in traces if t.get("selected_model"))) if traces is not None else None,
        "errors": len(errors) if errors is not None else None,
        "critical_errors": sum(1 for e in errors if e.get("severity") == "critical") if errors is not None else None,
        "unresolved_payments": len(orphans) if orphans is not None else None,
        "accounts": sum(by_plan.values()) if profiles is not None else None,
        "accounts_by_plan": dict(by_plan) if profiles is not None else None,
        "governance_mode": _governance_mode(),
        "cache": _cache_stats(),
        "sources": {
            "usage_events": usage is not None, "maa_pipeline_traces": traces is not None,
            "app_errors": errors is not None, "payment_orphans": orphans is not None,
            "user_profiles": profiles is not None,
        },
    }


def _cache_stats() -> dict:
    from app.services import cache
    return cache.stats()


def _governance_mode() -> str:
    try:
        from app import pipeline
        return pipeline.governance_mode()
    except Exception:  # noqa: BLE001
        return "unavailable"


@router.get("/api/admin/errors")
async def admin_errors(limit: int = 50, _: dict = Depends(require_admin)):
    rows = await _read("app_errors", {
        "select": "created_at,correlation_id,kind,severity,message,path,user_id",
        "order": "created_at.desc", "limit": str(max(1, min(limit, 200)))})
    return {"available": rows is not None, "errors": rows or []}


@router.get("/api/admin/users")
async def admin_users(limit: int = 100, _: dict = Depends(require_admin)):
    since = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()
    profiles = await _read("user_profiles", {
        "select": "user_id,email,plan_tier,created_at,tier_updated_at",
        "order": "created_at.desc", "limit": str(max(1, min(limit, 500)))})
    usage = await _read("usage_events", {"created_at": f"gte.{since}",
                                         "select": "user_id,units", "limit": "50000"})
    atu: Counter = Counter()
    for u in usage or []:
        atu[u.get("user_id")] += float(u.get("units") or 0)
    users = [{
        "user_id": p.get("user_id"), "email": p.get("email"),
        "plan": plans.plan_for_db_tier(p.get("plan_tier")),
        "joined_at": p.get("created_at"), "plan_changed_at": p.get("tier_updated_at"),
        "atu_30d": round(atu.get(p.get("user_id"), 0.0), 2) if usage is not None else None,
    } for p in (profiles or [])]
    return {"available": profiles is not None, "users": users}


@router.get("/api/admin/orphans")
async def admin_orphans(_: dict = Depends(require_admin)):
    rows = await _read("payment_orphans", {
        "resolved_at": "is.null", "order": "created_at.desc",
        "select": "event_id,event_type,reason,customer_email,product_id,created_at"})
    return {"available": rows is not None, "orphans": rows or []}


class ResolveOrphan(BaseModel):
    user_id: str
    plan: str


@router.post("/api/admin/orphans/{event_id}/resolve")
async def resolve_orphan(event_id: str, body: ResolveOrphan, admin: dict = Depends(require_admin)):
    """Grant the paid plan to the account a human has identified as the payer."""
    if body.plan not in plans.PAID_PLANS:
        raise HTTPException(400, detail={"error": "unknown_plan", "valid": list(plans.PAID_PLANS)})
    from app.services.supabase_rest import sb_rest
    rows = await sb_rest("GET", "payment_orphans",
                         params={"event_id": f"eq.{event_id}", "select": "payload,resolved_at"})
    if not rows:
        raise HTTPException(404, detail={"error": "orphan_not_found"})
    if rows[0].get("resolved_at"):
        raise HTTPException(409, detail={"error": "already_resolved"})
    await billing.activate_plan(body.user_id, body.plan, rows[0].get("payload") or {})
    await sb_rest("PATCH", "payment_orphans", params={"event_id": f"eq.{event_id}"},
                  json={"resolved_at": datetime.now(timezone.utc).isoformat()},
                  prefer="return=minimal")
    logger.info("[ops] orphan %s resolved by %s -> user=%s plan=%s",
                event_id, admin.get("email"), body.user_id, body.plan)
    return {"status": "resolved", "user_id": body.user_id, "plan": body.plan}


# ── Archive search ──────────────────────────────────────────────────────────
class ArchiveSearch(BaseModel):
    query: str
    top_n: int = 10


def _snippet(text: str, terms: list[str], width: int = 220) -> str:
    low = text.lower()
    pos = min((low.find(t) for t in terms if t in low), default=0)
    start = max(pos - 60, 0)
    return ("…" if start else "") + text[start:start + width].strip()


@router.post("/api/archive/search")
async def archive_search(body: ArchiveSearch, user: dict = Depends(get_current_user)):
    """Keyword search over the caller's own strategies and campaigns.

    This is a KEYWORD match, and the response says so (`method`). Vector search
    is not deployed; presenting keyword hits as "semantic" results would
    misdescribe what was searched.
    """
    import json as _json
    terms = [t for t in body.query.lower().split() if len(t) >= 2][:8]
    if not terms:
        raise HTTPException(400, detail={"error": "empty_query"})
    uid = user["id"]
    results = []
    sources = (
        ("strategies", "id,strategy_title,brand_name,strategy_data,created_at"),
        ("campaigns", "id,name,platform,campaign_data,created_at"),
    )
    searched = []
    for table, select in sources:
        rows = await _read(table, {"user_id": f"eq.{uid}", "select": select,
                                   "order": "created_at.desc", "limit": "200"})
        if rows is None:
            # A column in `select` may not exist on this deployment; retry wide.
            rows = await _read(table, {"user_id": f"eq.{uid}", "select": "*",
                                       "order": "created_at.desc", "limit": "200"})
        if rows is None:
            continue
        searched.append(table)
        for r in rows:
            text = _json.dumps({k: v for k, v in r.items() if k not in ("id", "user_id")},
                               ensure_ascii=False, default=str)
            low = text.lower()
            hits = sum(low.count(t) for t in terms)
            matched = sum(1 for t in terms if t in low)
            if not matched:
                continue
            title = r.get("strategy_title") or r.get("name") or r.get("brand_name") or table[:-1]
            results.append({
                "id": str(r.get("id")), "source_table": table, "title": title,
                "content": _snippet(text, terms), "created_at": r.get("created_at"),
                "score": round(matched / len(terms) + min(hits, 20) / 100, 3),
            })
    results.sort(key=lambda x: x["score"], reverse=True)
    return {"method": "keyword", "searched": searched, "query": body.query,
            "results": results[:max(1, min(body.top_n, 50))]}
