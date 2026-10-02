"""Scheduled posts: validation, publishing, partial failure, no double-posting."""
import asyncio
import sys
import types
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api import posts
from app.core.auth import get_current_user
from app.services import publisher


def run(coro):
    return asyncio.get_event_loop().run_until_complete(coro)


def platform_api(fail=()):
    """A fake of the five platform APIs. Records every write."""
    writes = []

    def handler(req: httpx.Request) -> httpx.Response:
        url = str(req.url)
        host = req.url.host
        name = {"graph.facebook.com": "meta", "api.linkedin.com": "linkedin",
                "api.twitter.com": "twitter", "api.pinterest.com": "pinterest"}[host]
        if req.method == "GET":
            if "userinfo" in url:
                return httpx.Response(200, json={"sub": "member1"})
            return httpx.Response(200, json={"access_token": "page-token"})
        key = "instagram" if "/media" in url else ("facebook" if name == "meta" else name)
        if key in fail:
            return httpx.Response(400, json={"error": {"message": "duplicate content"}})
        writes.append(key + (":publish" if "media_publish" in url else ""))
        if name == "twitter":
            return httpx.Response(201, json={"data": {"id": "tw1"}})
        return httpx.Response(200, json={"id": f"{key}1"})

    return httpx.AsyncClient(transport=httpx.MockTransport(handler)), writes


async def tokens(provider, user_id):
    return {"access_token": f"{provider}-token"}


def post(**kw):
    base = {"id": "p1", "user_id": "u1", "content": "Launch day", "platforms": ["twitter"],
            "metadata": {}, "media_url": None}
    base.update(kw)
    return base


def test_publishes_to_every_platform():
    client, writes = platform_api()
    out = run(publisher.publish_post(post(
        platforms=["facebook", "instagram", "linkedin", "twitter", "pinterest"],
        media_url="https://cdn.example.com/a.jpg",
        metadata={"page_id": "1", "ig_user_id": "2", "board_id": "3"}), tokens, client=client))
    assert out["status"] == "published"
    assert {p: r["status"] for p, r in out["results"].items()} == {
        p: "published" for p in ["facebook", "instagram", "linkedin", "twitter", "pinterest"]}
    assert out["results"]["twitter"]["id"] == "tw1"


def test_one_platform_failing_does_not_stop_the_others():
    client, writes = platform_api(fail=("linkedin",))
    out = run(publisher.publish_post(post(platforms=["linkedin", "twitter"]), tokens, client=client))
    assert out["status"] == "partial"
    assert out["results"]["twitter"]["status"] == "published"
    assert "duplicate content" in out["results"]["linkedin"]["error"]


def test_retry_never_reposts_what_already_went_out():
    client, writes = platform_api()
    already = {"twitter": {"status": "published", "id": "tw1"},
               "linkedin": {"status": "failed", "error": "x"}}
    out = run(publisher.publish_post(post(platforms=["linkedin", "twitter"], results=already),
                                     tokens, client=client))
    assert writes == ["linkedin"]
    assert out["status"] == "published"


def test_unconnected_platform_fails_with_a_clear_reason():
    async def no_tokens(provider, user_id):
        return None

    client, _ = platform_api()
    out = run(publisher.publish_post(post(), no_tokens, client=client))
    assert out["status"] == "failed" and "not connected" in out["results"]["twitter"]["error"]


def test_expired_connection_asks_for_reconnect():
    async def expired(provider, user_id):
        return {"access_token": "x", "needs_reconnect": True}

    client, _ = platform_api()
    out = run(publisher.publish_post(post(), expired, client=client))
    assert "Reconnect" in out["results"]["twitter"]["error"]


@pytest.mark.parametrize("kw,expect", [
    ({"platforms": ["tiktok"]}, "video upload"),
    ({"platforms": ["youtube"]}, "video upload"),
    ({"platforms": ["myspace"]}, "Unknown platform"),
    ({"platforms": ["facebook"]}, "Facebook Page"),
    ({"platforms": ["instagram"], "metadata": {"ig_user_id": "1"}}, "need an image"),
    ({"platforms": ["pinterest"], "metadata": {"board_id": "1"}}, "need an image"),
    ({"platforms": ["twitter"], "content": "x" * 281}, "280"),
    ({"platforms": ["twitter"], "media_url": "http://insecure/a.jpg"}, "https"),
])
def test_requirements_are_reported_before_anything_is_sent(kw, expect):
    p = post(**kw)
    assert expect in publisher.requirements(p["platforms"][0], p)


def test_tweet_at_exactly_280_characters_is_allowed():
    assert publisher.requirements("twitter", post(content="x" * 280)) is None


# ── HTTP layer ──────────────────────────────────────────────────────────────
class Table:
    def __init__(self):
        self.rows = {}
        self.n = 0

    async def sb_rest(self, method, path, json=None, params=None, prefer=None, timeout=10.0):
        assert path == "scheduled_posts"
        params = params or {}

        def match(r):
            for k, v in params.items():
                if k in ("select", "order", "limit", "and"):
                    continue
                if v.startswith("eq.") and str(r.get(k)) != v[3:]:
                    return False
                if v.startswith("in.") and r.get(k) not in v[4:-1].split(","):
                    return False
                if v.startswith("lte.") and not (r.get(k) <= v[4:]):
                    return False
            return True

        if method == "POST":
            self.n += 1
            row = {"id": str(self.n), "results": {}, "attempts": 0, **json}
            self.rows[row["id"]] = row
            return [row]
        hits = [r for r in self.rows.values() if match(r)]
        if method == "PATCH":
            for r in hits:
                r.update(json)
        return hits


@pytest.fixture
def api(monkeypatch):
    table = Table()
    mod = types.ModuleType("app.services.supabase_rest")
    mod.sb_rest = table.sb_rest
    monkeypatch.setitem(sys.modules, "app.services.supabase_rest", mod)
    posts.configure(tokens)
    client, writes = platform_api()

    async def fake_publish(p, get_token, client_=None, only=None):
        return await publisher.__dict__["_real_publish"](p, get_token, client=client, only=only)

    monkeypatch.setitem(publisher.__dict__, "_real_publish", publisher.publish_post)
    monkeypatch.setattr(publisher, "publish_post", fake_publish)
    app = FastAPI()
    app.include_router(posts.router)
    who = {"id": "u1"}
    app.dependency_overrides[get_current_user] = lambda: dict(who)
    c = TestClient(app)
    c.table, c.writes, c.who = table, writes, who
    return c


def future(minutes=60):
    return (datetime.now(timezone.utc) + timedelta(minutes=minutes)).isoformat()


def test_schedule_then_list(api):
    r = api.post("/api/posts/schedule", json={"content": "Hello", "platforms": ["twitter"],
                                             "scheduled_at": future()})
    assert r.status_code == 200 and r.json()["post"]["status"] == "pending"
    assert len(api.get("/api/posts").json()["posts"]) == 1


def test_scheduling_in_the_past_is_refused(api):
    r = api.post("/api/posts/schedule", json={"content": "Hello", "platforms": ["twitter"],
                                             "scheduled_at": future(-30)})
    assert r.status_code == 422 and r.json()["detail"]["error"] == "scheduled_in_the_past"


def test_unpublishable_post_is_refused_at_scheduling_time(api):
    r = api.post("/api/posts/schedule", json={"content": "Hello", "platforms": ["tiktok", "twitter"],
                                             "scheduled_at": future()})
    assert r.status_code == 422 and "tiktok" in r.json()["detail"]["platforms"]


def test_scheduling_for_an_unconnected_platform_is_refused(api):
    async def none(provider, user_id):
        return None

    posts.configure(none)
    r = api.post("/api/posts/schedule", json={"content": "Hello", "platforms": ["twitter"],
                                             "scheduled_at": future()})
    assert r.status_code == 422 and r.json()["detail"]["error"] == "platform_not_connected"


def test_a_user_cannot_touch_another_users_post(api):
    pid = api.post("/api/posts/schedule", json={"content": "Hello", "platforms": ["twitter"],
                                               "scheduled_at": future()}).json()["post"]["id"]
    api.who["id"] = "intruder"
    assert api.delete(f"/api/posts/{pid}").status_code == 409
    assert api.post(f"/api/posts/{pid}/publish").status_code == 404
    assert api.get("/api/posts").json()["posts"] == []
    assert api.table.rows[pid]["status"] == "pending"


def test_due_posts_are_published_once(api):
    pid = api.post("/api/posts/schedule", json={"content": "Hello", "platforms": ["twitter"],
                                               "scheduled_at": future(1)}).json()["post"]["id"]
    api.table.rows[pid]["scheduled_at"] = "2020-01-01T00:00:00+00:00"
    assert run(posts.run_due_posts())["published"] == 1
    assert api.table.rows[pid]["status"] == "published" and api.table.rows[pid]["attempts"] == 1
    assert run(posts.run_due_posts())["due"] == 0          # nothing left to send
    assert api.writes == ["twitter"]


def test_future_posts_are_not_published_early(api):
    api.post("/api/posts/schedule", json={"content": "Hello", "platforms": ["twitter"],
                                         "scheduled_at": future(120)})
    assert run(posts.run_due_posts())["due"] == 0 and api.writes == []


def test_cancelled_post_is_never_published(api):
    pid = api.post("/api/posts/schedule", json={"content": "Hello", "platforms": ["twitter"],
                                               "scheduled_at": future(1)}).json()["post"]["id"]
    assert api.delete(f"/api/posts/{pid}").status_code == 200
    api.table.rows[pid]["scheduled_at"] = "2020-01-01T00:00:00+00:00"
    assert run(posts.run_due_posts())["due"] == 0 and api.writes == []


def test_published_post_cannot_be_edited(api):
    pid = api.post("/api/posts/schedule", json={"content": "Hello", "platforms": ["twitter"],
                                               "scheduled_at": future()}).json()["post"]["id"]
    assert api.post(f"/api/posts/{pid}/publish").json()["status"] == "published"
    assert api.patch(f"/api/posts/{pid}", json={"content": "Changed"}).status_code == 409
