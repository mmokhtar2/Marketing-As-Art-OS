"""API keys: shown once, stored hashed, plan-limited, scoped to the Neural API."""
import sys
import types

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api import api_keys as keys_api
from app.api.access_middleware import AccessControlMiddleware
from app.core import auth
from app.core.auth import get_current_user
from app.services import access, api_keys


@pytest.fixture
def client(monkeypatch):
    keys, profiles, n = [], {"u1": {"user_id": "u1", "plan_tier": "pro"}}, {"i": 0}

    async def sb_rest(method, path, json=None, params=None, prefer=None, timeout=10.0):
        params = params or {}
        if path == "user_profiles":
            uid = params.get("user_id", "").replace("eq.", "")
            return [profiles[uid]] if uid in profiles else []
        assert path == "api_keys"
        uid = params.get("user_id", "").replace("eq.", "")
        live = [k for k in keys if k["revoked_at"] is None and (not uid or k["user_id"] == uid)]
        if method == "GET":
            return live
        if method == "POST":
            n["i"] += 1
            row = {"id": str(n["i"]), "revoked_at": None, **json}
            keys.append(row)
            return [row]
        if method == "PATCH":
            hit = [k for k in live if k["id"] == params["id"].replace("eq.", "")]
            for k in hit:
                k.update(json)
            return hit
        return []

    mod = types.ModuleType("app.services.supabase_rest")
    mod.sb_rest = sb_rest
    monkeypatch.setitem(sys.modules, "app.services.supabase_rest", mod)
    access._profile_cache.clear()
    app = FastAPI()
    app.include_router(keys_api.router)
    who = {"id": "u1", "email": "a@example.com"}
    app.dependency_overrides[get_current_user] = lambda: dict(who)
    c = TestClient(app)
    c.keys, c.profiles, c.who = keys, profiles, who
    return c


def test_key_is_returned_once_and_only_its_hash_is_stored(client):
    r = client.post("/api/api-keys", json={"name": "CI"}).json()
    key = r["key"]
    assert key.startswith(api_keys.KEY_PREFIX) and len(key) > 40
    stored = client.keys[0]
    assert key not in str(stored), "the plaintext key must never be stored"
    assert stored["key_hash"] == api_keys.hash_key(key)
    listed = client.get("/api/api-keys").json()["keys"][0]
    assert "key" not in listed and "key_hash" not in listed or listed.get("key") is None


def test_two_keys_are_never_equal():
    assert api_keys.generate()[0] != api_keys.generate()[0]


def test_pro_limit_is_three_keys(client):
    for i in range(3):
        assert client.post("/api/api-keys", json={"name": f"k{i}"}).status_code == 200
    r = client.post("/api/api-keys", json={"name": "k4"})
    assert r.status_code == 402 and r.json()["detail"]["limit"] == 3


def test_revoking_frees_a_slot(client):
    ids = [client.post("/api/api-keys", json={"name": f"k{i}"}).json()["id"] for i in range(3)]
    assert client.delete(f"/api/api-keys/{ids[0]}").status_code == 200
    assert client.post("/api/api-keys", json={"name": "k4"}).status_code == 200


def test_growth_plan_has_no_api_keys(client):
    client.profiles["u1"]["plan_tier"] = "growth"
    r = client.post("/api/api-keys", json={"name": "x"})
    assert r.status_code == 403 and r.json()["detail"]["required_plan"] == "pro"


def test_cannot_revoke_someone_elses_key(client):
    kid = client.post("/api/api-keys", json={"name": "mine"}).json()["id"]
    client.who["id"] = "intruder"
    assert client.delete(f"/api/api-keys/{kid}").status_code == 404
    assert client.keys[0]["revoked_at"] is None


def test_a_key_cannot_manage_keys(client):
    client.who["api_key_id"] = "k1"
    assert client.get("/api/api-keys").status_code == 403
    assert client.post("/api/api-keys", json={"name": "x"}).status_code == 403


def test_api_key_is_refused_outside_the_neural_api():
    app = FastAPI()
    app.add_middleware(AccessControlMiddleware)

    @app.get("/api/campaigns")
    async def campaigns():
        return {"ok": True}

    r = TestClient(app).get("/api/campaigns", headers={"Authorization": "Bearer maa_sk_abc"})
    assert r.status_code == 403 and r.json()["detail"]["error"] == "api_key_scope"


def test_unknown_api_key_is_401(monkeypatch):
    monkeypatch.setattr(api_keys, "lookup_sync", lambda key: None)
    auth._TOKEN_CACHE.clear()
    with pytest.raises(Exception) as e:
        auth._verify_token("maa_sk_unknown")
    assert e.value.status_code == 401


def test_valid_api_key_resolves_to_its_owner(monkeypatch):
    monkeypatch.setattr(api_keys, "lookup_sync",
                        lambda key: {"id": "u1", "email": "a@example.com", "api_key_id": "k1"})
    auth._TOKEN_CACHE.clear()
    user = auth._verify_token("maa_sk_valid")
    assert user["id"] == "u1" and user["api_key_id"] == "k1"
    auth._TOKEN_CACHE.clear()


# ── two-factor enforcement on the API ───────────────────────────────────────
class _Factor:
    def __init__(self, status):
        self.status = status


class _User:
    id, email, role, app_metadata, user_metadata, created_at = "u1", "a@b.co", "authenticated", {}, {}, "2026-01-01"

    def __init__(self, factors):
        self.factors = factors


def _jwt(aal):
    import base64, json
    body = base64.urlsafe_b64encode(json.dumps({"aal": aal}).encode()).decode().rstrip("=")
    return f"h.{body}.s"


def _client_returning(user):
    class Auth:
        def get_user(self, token):
            return types.SimpleNamespace(user=user)
    return types.SimpleNamespace(auth=Auth())


def test_password_only_session_is_refused_once_2fa_is_enrolled(monkeypatch):
    auth._TOKEN_CACHE.clear()
    monkeypatch.setattr(auth, "_auth_client", _client_returning(_User([_Factor("verified")])))
    with pytest.raises(Exception) as e:
        auth._verify_token(_jwt("aal1"))
    assert e.value.status_code == 401 and e.value.detail["error"] == "mfa_required"


def test_session_that_passed_2fa_is_accepted(monkeypatch):
    auth._TOKEN_CACHE.clear()
    monkeypatch.setattr(auth, "_auth_client", _client_returning(_User([_Factor("verified")])))
    assert auth._verify_token(_jwt("aal2"))["id"] == "u1"
    auth._TOKEN_CACHE.clear()


def test_accounts_without_2fa_are_unaffected(monkeypatch):
    auth._TOKEN_CACHE.clear()
    monkeypatch.setattr(auth, "_auth_client", _client_returning(_User([])))
    assert auth._verify_token(_jwt("aal1"))["id"] == "u1"
    auth._TOKEN_CACHE.clear()


def test_an_unfinished_enrolment_does_not_lock_the_account_out(monkeypatch):
    auth._TOKEN_CACHE.clear()
    monkeypatch.setattr(auth, "_auth_client", _client_returning(_User([_Factor("unverified")])))
    assert auth._verify_token(_jwt("aal1"))["id"] == "u1"
    auth._TOKEN_CACHE.clear()
