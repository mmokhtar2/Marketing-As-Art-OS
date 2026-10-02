"""
Scheduled posts — the content calendar's backend.

  POST   /api/posts/schedule        create a scheduled post
  GET    /api/posts                 list the caller's posts (calendar feed)
  PATCH  /api/posts/{id}            edit / reschedule a pending post
  DELETE /api/posts/{id}            cancel a pending post
  POST   /api/posts/{id}/publish    publish now (also retries failed platforms)
  GET    /api/posts/platforms       which platforms can be published to, and why not

`run_due_posts()` is the scheduler job that publishes posts whose time has come.
"""
from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.core.auth import get_current_user
from app.services import publisher

logger = logging.getLogger("maa.posts")
router = APIRouter()

_get_token: Optional[publisher.TokenGetter] = None


def configure(get_token: publisher.TokenGetter) -> None:
    """main.py hands over its OAuth token reader (which also refreshes tokens)."""
    global _get_token
    _get_token = get_token


async def _token(provider: str, user_id: str):
    if _get_token is None:
        return None
    return await _get_token(provider, user_id)


async def _sb(method: str, path: str, **kw):
    from app.services.supabase_rest import sb_rest  # late import: test seam
    return await sb_rest(method, path, **kw)


class SchedulePost(BaseModel):
    content: str = Field(min_length=1, max_length=5000)
    platforms: list[str] = Field(min_length=1, max_length=8)
    scheduled_at: datetime
    media_url: Optional[str] = None
    campaign_id: Optional[str] = None
    metadata: dict = Field(default_factory=dict)


class UpdatePost(BaseModel):
    content: Optional[str] = Field(default=None, min_length=1, max_length=5000)
    scheduled_at: Optional[datetime] = None
    media_url: Optional[str] = None
    metadata: Optional[dict] = None


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _validate(post: dict) -> None:
    """Reject at scheduling time what could never publish, per platform."""
    problems = {p: why for p in post["platforms"] if (why := publisher.requirements(p, post))}
    if problems:
        raise HTTPException(422, detail={"error": "cannot_publish", "platforms": problems})


@router.get("/api/posts/platforms")
async def post_platforms(user: dict = Depends(get_current_user)):
    out = {}
    for platform, (provider, label) in publisher.PLATFORMS.items():
        row = await _token(provider, str(user["id"]))
        connected = bool(row and row.get("access_token") and not row.get("needs_reconnect"))
        out[platform] = {"label": label, "supported": True, "connected": connected,
                         "needs_reconnect": bool(row and row.get("needs_reconnect"))}
    for platform, reason in publisher.UNSUPPORTED.items():
        out[platform] = {"label": platform.title(), "supported": False, "connected": False,
                         "reason": reason}
    return {"platforms": out}


@router.post("/api/posts/schedule")
async def schedule_post(body: SchedulePost, user: dict = Depends(get_current_user)):
    when = _aware(body.scheduled_at)
    now = datetime.now(timezone.utc)
    if when < now - timedelta(minutes=1):
        raise HTTPException(422, detail={"error": "scheduled_in_the_past"})
    if when > now + timedelta(days=366):
        raise HTTPException(422, detail={"error": "scheduled_too_far_ahead"})
    platforms = list(dict.fromkeys(p.strip().lower() for p in body.platforms))
    post = {"user_id": str(user["id"]), "content": body.content.strip(), "platforms": platforms,
            "scheduled_at": when.isoformat(), "media_url": body.media_url,
            "campaign_id": body.campaign_id, "metadata": body.metadata, "status": "pending"}
    _validate(post)
    disconnected = []
    for p in platforms:
        row = await _token(publisher.PLATFORMS[p][0], post["user_id"])
        if not row or not row.get("access_token") or row.get("needs_reconnect"):
            disconnected.append(p)
    if disconnected:
        raise HTTPException(422, detail={"error": "platform_not_connected", "platforms": disconnected})
    rows = await _sb("POST", "scheduled_posts", json=post, prefer="return=representation")
    return {"status": "scheduled", "post": rows[0] if rows else post}


@router.get("/api/posts")
async def list_posts(status: Optional[str] = None, start: Optional[str] = None,
                     end: Optional[str] = None, user: dict = Depends(get_current_user)):
    params = {"user_id": f"eq.{user['id']}", "select": "*",
              "order": "scheduled_at.asc", "limit": "500"}
    if status:
        params["status"] = f"eq.{status}"
    if start and end:
        params["and"] = f"(scheduled_at.gte.{start},scheduled_at.lte.{end})"
    elif start:
        params["scheduled_at"] = f"gte.{start}"
    elif end:
        params["scheduled_at"] = f"lte.{end}"
    try:
        rows = await _sb("GET", "scheduled_posts", params=params)
    except Exception as e:  # noqa: BLE001
        logger.error("[posts] list failed: %s", e)
        raise HTTPException(503, detail={"error": "calendar_unavailable"})
    return {"posts": rows}


async def _own_post(post_id: str, user_id: str) -> dict:
    rows = await _sb("GET", "scheduled_posts",
                     params={"id": f"eq.{post_id}", "user_id": f"eq.{user_id}", "select": "*"})
    if not rows:
        raise HTTPException(404, detail={"error": "post_not_found"})
    return rows[0]


@router.patch("/api/posts/{post_id}")
async def update_post(post_id: str, body: UpdatePost, user: dict = Depends(get_current_user)):
    post = await _own_post(post_id, str(user["id"]))
    if post.get("status") != "pending":
        raise HTTPException(409, detail={"error": "not_editable", "status": post.get("status")})
    changes = {k: v for k, v in body.dict(exclude_unset=True).items() if v is not None}
    if "scheduled_at" in changes:
        when = _aware(changes["scheduled_at"])
        if when < datetime.now(timezone.utc) - timedelta(minutes=1):
            raise HTTPException(422, detail={"error": "scheduled_in_the_past"})
        changes["scheduled_at"] = when.isoformat()
    if not changes:
        return {"status": "unchanged", "post": post}
    _validate({**post, **changes})
    rows = await _sb("PATCH", "scheduled_posts",
                     params={"id": f"eq.{post_id}", "user_id": f"eq.{user['id']}",
                             "status": "eq.pending"},
                     json=changes, prefer="return=representation")
    if not rows:
        raise HTTPException(409, detail={"error": "not_editable"})
    return {"status": "updated", "post": rows[0]}


@router.delete("/api/posts/{post_id}")
async def cancel_post(post_id: str, user: dict = Depends(get_current_user)):
    rows = await _sb("PATCH", "scheduled_posts",
                     params={"id": f"eq.{post_id}", "user_id": f"eq.{user['id']}",
                             "status": "eq.pending"},
                     json={"status": "cancelled"}, prefer="return=representation")
    if not rows:
        raise HTTPException(409, detail={"error": "not_cancellable"})
    return {"status": "cancelled"}


async def _claim(post_id: str, from_statuses: tuple[str, ...]) -> Optional[dict]:
    """Move a post to `publishing` atomically. None if another worker has it."""
    rows = await _sb("PATCH", "scheduled_posts",
                     params={"id": f"eq.{post_id}", "status": f"in.({','.join(from_statuses)})"},
                     json={"status": "publishing"}, prefer="return=representation")
    return rows[0] if rows else None


async def _publish_claimed(post: dict) -> dict:
    retry_only = None
    if post.get("results"):
        retry_only = [p for p in post.get("platforms") or []
                      if (post["results"].get(p) or {}).get("status") != "published"]
    try:
        outcome = await publisher.publish_post(post, _token, only=retry_only)
    except Exception as e:  # noqa: BLE001
        logger.exception("[posts] publish crashed for %s", post.get("id"))
        outcome = {"status": "failed", "results": {**(post.get("results") or {}),
                                                   "_error": {"status": "failed", "error": type(e).__name__}}}
    update = {"status": outcome["status"], "results": outcome["results"],
              "attempts": int(post.get("attempts") or 0) + 1}
    if outcome["status"] in ("published", "partial"):
        update["published_at"] = datetime.now(timezone.utc).isoformat()
    await _sb("PATCH", "scheduled_posts", params={"id": f"eq.{post['id']}"},
              json=update, prefer="return=minimal")
    return {**post, **update}


@router.post("/api/posts/{post_id}/publish")
async def publish_now(post_id: str, user: dict = Depends(get_current_user)):
    await _own_post(post_id, str(user["id"]))
    claimed = await _claim(post_id, ("pending", "failed", "partial"))
    if not claimed:
        raise HTTPException(409, detail={"error": "not_publishable"})
    done = await _publish_claimed(claimed)
    return {"status": done["status"], "results": done["results"]}


async def run_due_posts(limit: int = 25, user_id: Optional[str] = None) -> dict:
    """Publish every pending post whose time has come.

    Scheduler job when `user_id` is None; one owner's posts when it is given
    (used by a content-distribution automation rule).
    """
    now = datetime.now(timezone.utc).isoformat()
    params = {"status": "eq.pending", "scheduled_at": f"lte.{now}",
              "select": "id", "order": "scheduled_at.asc", "limit": str(limit)}
    if user_id:
        params["user_id"] = f"eq.{user_id}"
    try:
        due = await _sb("GET", "scheduled_posts", params=params)
    except Exception as e:  # noqa: BLE001
        logger.error("[posts] could not read due posts: %s", e)
        return {"due": 0, "published": 0, "failed": 0}
    counts = {"due": len(due), "published": 0, "partial": 0, "failed": 0}
    for row in due:
        claimed = await _claim(row["id"], ("pending",))
        if not claimed:
            continue                      # another worker took it
        done = await _publish_claimed(claimed)
        counts[done["status"]] = counts.get(done["status"], 0) + 1
    if due:
        logger.info("[posts] due run: %s", counts)
    return counts
