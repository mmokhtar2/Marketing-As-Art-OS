"""
API key management.

  GET    /api/api-keys        list the caller's keys (never the key itself)
  POST   /api/api-keys        create a key — the plaintext is returned ONCE
  DELETE /api/api-keys/{id}   revoke a key
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.core.auth import get_current_user
from app.services import access, api_keys, plans

logger = logging.getLogger("maa.api_keys.http")
router = APIRouter()


async def _sb(method: str, path: str, **kw):
    from app.services.supabase_rest import sb_rest  # late import: test seam
    return await sb_rest(method, path, **kw)


async def _plan(user: dict) -> str:
    profile = await access.ensure_profile(str(user["id"]), user.get("email") or "")
    return access.resolve_state(user, profile).plan


def _session_only(user: dict) -> None:
    # Managing keys with a key would let a leaked key mint replacements.
    if user.get("api_key_id"):
        raise HTTPException(403, detail={"error": "session_required"})


class CreateKey(BaseModel):
    name: str = Field(min_length=1, max_length=60)


@router.get("/api/api-keys")
async def list_keys(user: dict = Depends(get_current_user)):
    _session_only(user)
    plan = await _plan(user)
    rows = await _sb("GET", "api_keys", params={
        "user_id": f"eq.{user['id']}", "revoked_at": "is.null",
        "select": "id,name,key_prefix,created_at,last_used_at", "order": "created_at.desc"})
    return {"keys": rows, "limit": plans.RESOURCE_LIMITS["api_keys"].get(plan), "plan": plan}


@router.post("/api/api-keys")
async def create_key(body: CreateKey, user: dict = Depends(get_current_user)):
    _session_only(user)
    plan = await _plan(user)
    limit = plans.RESOURCE_LIMITS["api_keys"].get(plan)
    if limit == 0:
        raise HTTPException(403, detail={"error": "feature_not_in_plan", "feature": "neural_api",
                                         "required_plan": "pro", "current_plan": plan,
                                         "message": "API keys are available on Pro and Enterprise."})
    existing = await _sb("GET", "api_keys", params={
        "user_id": f"eq.{user['id']}", "revoked_at": "is.null", "select": "id"})
    if limit is not None and len(existing) >= limit:
        raise HTTPException(402, detail={"error": "quota_exceeded", "feature": "api_keys",
                                         "limit": limit, "used": len(existing),
                                         "message": f"Your plan allows {limit} API keys. Revoke one first."})
    key, digest, prefix = api_keys.generate()
    rows = await _sb("POST", "api_keys", json={
        "user_id": str(user["id"]), "name": body.name.strip(),
        "key_hash": digest, "key_prefix": prefix}, prefer="return=representation")
    row = rows[0] if rows else {}
    logger.info("[api_keys] created key %s for user=%s", prefix, user["id"])
    return {"id": row.get("id"), "name": body.name.strip(), "key_prefix": prefix,
            "key": key, "note": "Copy this key now. It cannot be shown again."}


@router.delete("/api/api-keys/{key_id}")
async def revoke_key(key_id: str, user: dict = Depends(get_current_user)):
    _session_only(user)
    rows = await _sb("PATCH", "api_keys",
                     params={"id": f"eq.{key_id}", "user_id": f"eq.{user['id']}",
                             "revoked_at": "is.null"},
                     json={"revoked_at": datetime.now(timezone.utc).isoformat()},
                     prefer="return=representation")
    if not rows:
        raise HTTPException(404, detail={"error": "key_not_found"})
    return {"status": "revoked"}
