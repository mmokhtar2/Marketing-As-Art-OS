"""Token refresh for connected platforms (launch review P1)."""
import asyncio
from datetime import datetime, timedelta, timezone

import httpx
import pytest

from app.services import oauth_refresh as o

NOW = datetime(2026, 10, 2, 12, 0, tzinfo=timezone.utc)


def run(coro):
    return asyncio.get_event_loop().run_until_complete(coro)


def token(expires_in_seconds, refresh="r1", **extra):
    return {"access_token": "old", "refresh_token": refresh,
            "expires_at": (NOW + timedelta(seconds=expires_in_seconds)).isoformat(), **extra}


def client_returning(status, body, seen):
    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(status, json=body)
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


@pytest.fixture(autouse=True)
def creds(monkeypatch):
    for p in o.PROVIDERS.values():
        monkeypatch.setenv(p["id_env"], "cid")
        monkeypatch.setenv(p["secret_env"], "csecret")


def test_token_with_time_left_is_not_refreshed():
    saved, seen = [], []

    async def save(t):
        saved.append(t)

    out = run(o.ensure_fresh("hubspot", token(3600), save, now=NOW,
                             client=client_returning(200, {}, seen)))
    assert out["access_token"] == "old" and seen == [] and saved == []


def test_token_inside_the_skew_window_is_refreshed_and_saved():
    saved, seen = [], []

    async def save(t):
        saved.append(t)

    c = client_returning(200, {"access_token": "new", "expires_in": 1800}, seen)
    out = run(o.ensure_fresh("hubspot", token(240), save, now=NOW, client=c))
    assert out["access_token"] == "new" and out["needs_reconnect"] is False
    assert saved and saved[0]["access_token"] == "new"
    assert saved[0]["refresh_token"] == "r1", "the old refresh token is kept when not rotated"
    assert "expires_at" in saved[0]


def test_boundary_exactly_at_the_skew_is_refreshed():
    seen = []

    async def save(t):
        pass

    c = client_returning(200, {"access_token": "new", "expires_in": 60}, seen)
    run(o.ensure_fresh("zoho", token(int(o.REFRESH_SKEW.total_seconds())), save, now=NOW, client=c))
    assert len(seen) == 1


def test_rotated_refresh_token_is_stored():
    saved = []

    async def save(t):
        saved.append(t)

    c = client_returning(200, {"access_token": "new", "refresh_token": "r2", "expires_in": 60}, [])
    run(o.ensure_fresh("twitter", token(-10), save, now=NOW, client=c))
    assert saved[0]["refresh_token"] == "r2"


def test_expired_token_without_refresh_token_needs_reconnect():
    async def save(t):
        raise AssertionError("nothing to save")

    out = run(o.ensure_fresh("meta", token(-10, refresh=""), save, now=NOW))
    assert out["needs_reconnect"] is True


def test_failed_refresh_of_an_expired_token_needs_reconnect():
    async def save(t):
        raise AssertionError("nothing to save")

    c = client_returning(400, {"error": "invalid_grant"}, [])
    out = run(o.ensure_fresh("hubspot", token(-10), save, now=NOW, client=c))
    assert out["needs_reconnect"] is True and out["access_token"] == "old"


def test_failed_refresh_of_a_still_valid_token_keeps_working():
    async def save(t):
        pass

    c = client_returning(500, {}, [])
    out = run(o.ensure_fresh("hubspot", token(120), save, now=NOW, client=c))
    assert not out.get("needs_reconnect")


def test_token_with_unknown_expiry_is_left_alone():
    async def save(t):
        raise AssertionError

    assert run(o.ensure_fresh("hubspot", {"access_token": "x", "refresh_token": "r"}, save, now=NOW))


@pytest.mark.parametrize("provider,basic,id_field", [
    ("tiktok", False, "client_key"), ("hubspot", False, "client_id"),
    ("zoho", False, "client_id"), ("salesforce", False, "client_id"),
    ("linkedin", False, "client_id"), ("pinterest", True, None), ("twitter", True, None),
])
def test_each_provider_authenticates_the_way_it_requires(provider, basic, id_field):
    seen = []
    c = client_returning(200, {"access_token": "new", "expires_in": 60}, seen)
    run(o.refresh(provider, "r1", client=c))
    req = seen[0]
    body = req.content.decode()
    assert str(req.url) == o.PROVIDERS[provider]["token_url"]
    assert "grant_type=refresh_token" in body and "refresh_token=r1" in body
    if basic:
        assert req.headers["authorization"].startswith("Basic ")
        assert "client_secret" not in body
    else:
        assert f"{id_field}=cid" in body and "client_secret=csecret" in body


def test_expiry_is_derived_from_connected_at_for_rows_stored_before_this_change():
    row = {"connected_at": NOW.isoformat(), "extra": '{"expires_in": 3600}'}
    assert o.expires_at(row) == NOW + timedelta(hours=1)


def test_status_reports_reconnect_only_when_it_cannot_self_heal():
    assert o.status("hubspot", token(-10), now=NOW)["connected"] is True       # will refresh
    s = o.status("meta", token(-10, refresh=""), now=NOW)
    assert s["connected"] is False and s["needs_reconnect"] is True
    assert o.status("meta", None, now=NOW) == {"connected": False, "needs_reconnect": False, "expires_at": None}
