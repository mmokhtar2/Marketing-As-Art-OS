"""
Post publishing — the part of the content calendar that acts.

Before this module the calendar could show a post and nothing could send one
(apart from a single Instagram route). This publishes a scheduled post to each
selected platform using the account's own connected OAuth token.

SUPPORTED (text / image posts):
    facebook   Page feed post          needs metadata.page_id
    instagram  feed image              needs metadata.ig_user_id + media_url
    linkedin   member share
    twitter    tweet (X)
    pinterest  pin                     needs metadata.board_id + media_url

NOT SUPPORTED, and reported as such rather than faked:
    tiktok, youtube — both require a video upload flow, which is not built.

A platform that fails does not stop the others: the result records each
platform separately, and the post ends `published`, `partial` or `failed`.
"""
from __future__ import annotations

import logging
import os
from datetime import datetime, timezone
from typing import Awaitable, Callable, Optional

import httpx

logger = logging.getLogger("maa.publisher")

GRAPH = f"https://graph.facebook.com/{os.getenv('META_GRAPH_VERSION', 'v19.0')}"
TokenGetter = Callable[[str, str], Awaitable[Optional[dict]]]

# platform -> (oauth provider that holds its token, human name)
PLATFORMS = {
    "facebook":  ("meta", "Facebook"),
    "instagram": ("meta", "Instagram"),
    "linkedin":  ("linkedin", "LinkedIn"),
    "twitter":   ("twitter", "X"),
    "pinterest": ("pinterest", "Pinterest"),
}
UNSUPPORTED = {
    "tiktok": "TikTok publishing needs a video upload, which is not built yet.",
    "youtube": "YouTube publishing needs a video upload, which is not built yet.",
}
MAX_LENGTH = {"twitter": 280, "linkedin": 3000, "instagram": 2200, "pinterest": 500, "facebook": 5000}


class PublishError(Exception):
    """A platform refused the post. The message is safe to show the user."""


def requirements(platform: str, post: dict) -> Optional[str]:
    """What this post is missing for this platform, or None if it can be sent."""
    meta = post.get("metadata") or {}
    media = post.get("media_url")
    if platform in UNSUPPORTED:
        return UNSUPPORTED[platform]
    if platform not in PLATFORMS:
        return f"Unknown platform '{platform}'."
    if platform == "facebook" and not meta.get("page_id"):
        return "Choose the Facebook Page to post to."
    if platform == "instagram":
        if not meta.get("ig_user_id"):
            return "Choose the Instagram account to post to."
        if not media:
            return "Instagram posts need an image."
    if platform == "pinterest":
        if not meta.get("board_id"):
            return "Choose the Pinterest board to pin to."
        if not media:
            return "Pinterest pins need an image."
    if media and not str(media).lower().startswith("https://"):
        return "The image must be a public https URL."
    limit = MAX_LENGTH.get(platform)
    if limit and len(post.get("content") or "") > limit:
        return f"{PLATFORMS[platform][1]} posts are limited to {limit} characters."
    return None


def _check(resp: httpx.Response, platform: str) -> dict:
    try:
        body = resp.json()
    except ValueError:
        body = {}
    if resp.status_code >= 400 or (isinstance(body, dict) and body.get("error")):
        err = body.get("error") if isinstance(body, dict) else None
        detail = (err.get("message") if isinstance(err, dict) else err) or body.get("detail") \
            or body.get("message") or f"HTTP {resp.status_code}"
        raise PublishError(f"{PLATFORMS[platform][1]} rejected the post: {str(detail)[:300]}")
    return body if isinstance(body, dict) else {}


async def _facebook(client, token, post) -> str:
    page_id = str(post["metadata"]["page_id"])
    page = _check(await client.get(f"{GRAPH}/{page_id}",
                                   params={"fields": "access_token", "access_token": token}), "facebook")
    page_token = page.get("access_token")
    if not page_token:
        raise PublishError("Facebook did not return a Page token. Reconnect Meta with Page access.")
    data = {"message": post["content"], "access_token": page_token}
    if post.get("media_url"):
        data["link"] = post["media_url"]
    return str(_check(await client.post(f"{GRAPH}/{page_id}/feed", data=data), "facebook").get("id"))


async def _instagram(client, token, post) -> str:
    ig = str(post["metadata"]["ig_user_id"])
    container = _check(await client.post(f"{GRAPH}/{ig}/media", data={
        "image_url": post["media_url"], "caption": post["content"][:2200],
        "access_token": token}), "instagram")
    published = _check(await client.post(f"{GRAPH}/{ig}/media_publish", data={
        "creation_id": container.get("id"), "access_token": token}), "instagram")
    return str(published.get("id"))


async def _linkedin(client, token, post) -> str:
    headers = {"Authorization": f"Bearer {token}", "X-Restli-Protocol-Version": "2.0.0"}
    author = (post.get("metadata") or {}).get("author_urn")
    if not author:
        me = _check(await client.get("https://api.linkedin.com/v2/userinfo", headers=headers), "linkedin")
        if not me.get("sub"):
            raise PublishError("LinkedIn did not return the member id. Reconnect LinkedIn.")
        author = f"urn:li:person:{me['sub']}"
    body = {
        "author": author, "lifecycleState": "PUBLISHED",
        "specificContent": {"com.linkedin.ugc.ShareContent": {
            "shareCommentary": {"text": post["content"]}, "shareMediaCategory": "NONE"}},
        "visibility": {"com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC"},
    }
    resp = await client.post("https://api.linkedin.com/v2/ugcPosts", json=body, headers=headers)
    return str(_check(resp, "linkedin").get("id") or resp.headers.get("x-restli-id"))


async def _twitter(client, token, post) -> str:
    resp = await client.post("https://api.twitter.com/2/tweets", json={"text": post["content"]},
                             headers={"Authorization": f"Bearer {token}"})
    return str((_check(resp, "twitter").get("data") or {}).get("id"))


async def _pinterest(client, token, post) -> str:
    resp = await client.post("https://api.pinterest.com/v5/pins", json={
        "board_id": str(post["metadata"]["board_id"]),
        "title": (post["content"] or "")[:100],
        "description": (post["content"] or "")[:500],
        "media_source": {"source_type": "image_url", "url": post["media_url"]},
    }, headers={"Authorization": f"Bearer {token}"})
    return str(_check(resp, "pinterest").get("id"))


_SENDERS = {"facebook": _facebook, "instagram": _instagram, "linkedin": _linkedin,
            "twitter": _twitter, "pinterest": _pinterest}


async def publish_post(post: dict, get_token: TokenGetter,
                       client: Optional[httpx.AsyncClient] = None,
                       only: Optional[list[str]] = None) -> dict:
    """Send one post to its platforms. Returns
    {"status": published|partial|failed, "results": {platform: {...}}}.
    `only` limits the attempt to those platforms (used to retry failures)."""
    post = {**post, "metadata": post.get("metadata") or {}}
    previous = dict(post.get("results") or {})
    results: dict = dict(previous)
    own = client is None
    client = client or httpx.AsyncClient(timeout=30)
    try:
        for platform in post.get("platforms") or []:
            if only is not None and platform not in only:
                continue
            if (previous.get(platform) or {}).get("status") == "published":
                continue      # never post the same thing twice
            missing = requirements(platform, post)
            if missing:
                results[platform] = {"status": "failed", "error": missing}
                continue
            provider = PLATFORMS[platform][0]
            try:
                row = await get_token(provider, str(post["user_id"]))
                if not row or not row.get("access_token"):
                    raise PublishError(f"{PLATFORMS[platform][1]} is not connected.")
                if row.get("needs_reconnect"):
                    raise PublishError(f"The {PLATFORMS[platform][1]} connection has expired. Reconnect it.")
                external_id = await _SENDERS[platform](client, row["access_token"], post)
                results[platform] = {"status": "published", "id": external_id,
                                     "at": datetime.now(timezone.utc).isoformat()}
            except PublishError as e:
                results[platform] = {"status": "failed", "error": str(e)}
            except Exception as e:  # noqa: BLE001
                logger.warning("[publisher] %s failed for post %s: %s", platform, post.get("id"), e)
                results[platform] = {"status": "failed",
                                     "error": f"Could not reach {PLATFORMS.get(platform, (0, platform))[1]}."}
    finally:
        if own:
            await client.aclose()

    wanted = post.get("platforms") or []
    done = [p for p in wanted if (results.get(p) or {}).get("status") == "published"]
    status = "published" if wanted and len(done) == len(wanted) else ("partial" if done else "failed")
    return {"status": status, "results": results}
