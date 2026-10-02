"""The HTTP adapter around the access gate: what the browser actually receives."""
import sys
import types
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.testclient import TestClient

from app.api.access_middleware import AccessControlMiddleware
from app.core import auth
from app.services import access

ORIGIN = "https://www.marketingasart.art"


@pytest.fixture
def client(monkeypatch):
    usage, profiles, n = [], {}, {"i": 0}

    async def sb_rest(method, path, json=None, params=None, prefer=None, timeout=10.0):
        params = params or {}
        if path == "user_profiles":
            uid = (params.get("user_id") or "").replace("eq.", "")
            if method == "GET":
                return [profiles[uid]] if uid in profiles else []
            profiles.setdefault(json["user_id"], dict(json))
            return [profiles[json["user_id"]]]
        if method == "POST":
            n["i"] += 1
            row = {"id": str(n["i"]), "created_at": datetime.now(timezone.utc).isoformat(), **json}
            usage.append(row)
            return [row]
        if method == "GET":
            return list(usage)
        usage[:] = [r for r in usage if r["id"] != params["id"].replace("eq.", "")]
        return []

    mod = types.ModuleType("app.services.supabase_rest")
    mod.sb_rest = sb_rest
    monkeypatch.setitem(sys.modules, "app.services.supabase_rest", mod)
    access._profile_cache.clear()
    access._rate_reset()

    def verify(token):
        if token != "good":
            raise HTTPException(401, "Invalid or expired session token.")
        return {"id": "u1", "email": "a@example.com",
                "created_at": (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()}

    monkeypatch.setattr(auth, "_verify_token", verify)

    app = FastAPI()
    app.add_middleware(AccessControlMiddleware)
    app.add_middleware(CORSMiddleware, allow_origins=[ORIGIN], allow_credentials=True,
                       allow_methods=["*"], allow_headers=["*"])
    state = {"fail": False}

    @app.post("/api/strategy/generate")
    async def strategy():
        if state["fail"]:
            raise HTTPException(502, "model provider unavailable")
        return {"status": "SUCCESS"}

    @app.get("/api/campaigns")
    async def campaigns():
        return {"campaigns": []}

    c = TestClient(app)
    c.usage, c.state = usage, state
    return c


H = {"Authorization": "Bearer good", "Origin": ORIGIN}


def test_first_generation_passes_and_is_recorded(client):
    r = client.post("/api/strategy/generate", headers=H)
    assert r.status_code == 200
    assert r.headers["x-maa-plan"] == "early_access"
    assert len(client.usage) == 1


def test_second_generation_gets_a_readable_402(client):
    client.post("/api/strategy/generate", headers=H)
    r = client.post("/api/strategy/generate", headers=H)
    assert r.status_code == 402
    assert r.json()["detail"]["error"] == "early_access_limit"
    # the browser can only read this body if CORS headers are present:
    assert r.headers["access-control-allow-origin"] == ORIGIN


def test_failed_generation_does_not_consume_the_allowance(client):
    client.state["fail"] = True
    assert client.post("/api/strategy/generate", headers=H).status_code == 502
    assert client.usage == []
    client.state["fail"] = False
    assert client.post("/api/strategy/generate", headers=H).status_code == 200


def test_unauthenticated_request_is_left_to_the_endpoint(client):
    assert client.post("/api/strategy/generate").status_code == 200   # this stub has no auth
    assert client.usage == []


def test_ungated_routes_pass_through(client):
    assert client.get("/api/campaigns", headers=H).status_code == 200
    assert client.usage == []


def test_per_ip_flood_limit(client, monkeypatch):
    from app.api import access_middleware as mw
    monkeypatch.setattr(mw, "IP_LIMIT_PER_MINUTE", 3)
    codes = [client.get("/api/campaigns").status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]


def test_gate_can_be_switched_off_for_emergencies(client, monkeypatch):
    monkeypatch.setenv("MAA_ACCESS_CONTROL", "0")
    for _ in range(3):
        assert client.post("/api/strategy/generate", headers=H).status_code == 200
