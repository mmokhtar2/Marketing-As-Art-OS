"""
Workspace build and navigation routes (T04).

  POST /api/admin/accounts/{user_id}/build   start the five-step build for an account
  GET  /api/admin/builds/{job_id}            the build's per-step report
  GET  /api/account/connections              the caller's connected sources (drives
                                             which navigation entries are shown)

Admin routes answer 404 to anyone else (app/api/ops.py).
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from app.api.ops import require_admin
from app.core.auth import get_current_user
from app.services import access, workspace_build

router = APIRouter()


@router.post("/api/admin/accounts/{user_id}/build")
async def build_workspace(user_id: str, admin: dict = Depends(require_admin)):
    return workspace_build.start(user_id, (admin.get("email") or "").lower())


@router.get("/api/admin/builds/{job_id}")
async def build_status(job_id: str, _: dict = Depends(require_admin)):
    job = workspace_build.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail={"error": "build_not_found",
                                                     "message": "No such build on this server."})
    return job


@router.get("/api/account/connections")
async def my_connections(user: dict = Depends(get_current_user)):
    """Connected sources, or null when they cannot be read (the navigation
    then shows every entry rather than guessing)."""
    connected = await access.connected_providers(str(user.get("id")))
    return {"connected": sorted(connected) if connected is not None else None,
            "is_admin": access.is_admin_email(user.get("email"))}
