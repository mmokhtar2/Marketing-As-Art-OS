"""T39: the review gate must refuse when it cannot check.

Before this task a held account (onboarding / pending_review) reached product
routes in two cases: when the profile read failed, and when general access
control was switched off (MAA_ACCESS_CONTROL=0).
"""
import sys
import types

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.api.access_middleware import AccessControlMiddleware
from app.core import auth
from app.services import access

ADMIN = "founder@example.com"
USERS = {
    "tok-pending": {"id": "u-pending", "email": "pending@example.com"},
    "tok-active": {"id": "u-active", "email": "active@example.com"},
    "tok-new": {"id": "u-new", "email": "new@example.com"},
    "tok-admin": {"id": "u-admin", "email": ADMIN},
}


class Store:
    def __init__(self):
        self.profiles = {
            "u-pending": {"user_id": "u-pending", "email": "pending@example.com",
                          "plan_tier": "free_trial", "account_status": "pending_review"},
            "u-active": {"user_id": "u-active", "email": "active@example.com",
                         "plan_tier": "growth", "account_status": "active"},
            "u-admin": {"user_id": "u-admin", "email": ADMIN,
                        "plan_tier": "free_trial", "account_status": "onboarding"},
        }
        self.read_fails = False
        self.insert_fails = False

    async def sb_rest(self, method, path, json=None, params=None, prefer=None, timeout=10.0):
        params = params or {}
        if path == "user_profiles":
            if method == "GET":
                if self.read_fails:
                    raise RuntimeError("database unavailable")
                uid = (params.get("user_id") or "")[3:]
                return [dict(p) for p in self.profiles.values() if p["user_id"] == uid]
            if method == "POST":
                if self.insert_fails:
                    raise RuntimeError("database unavailable")
                row = self.profiles.setdefault(json["user_id"], {"account_status": "onboarding", **json})
                return [dict(row)]
            return []
        return []


@pytest.fixture
def env(monkeypatch):
    store = Store()
    mod = types.ModuleType("app.services.supabase_rest")
    mod.sb_rest = store.sb_rest
    monkeypatch.setitem(sys.modules, "app.services.supabase_rest", mod)
    access._profile_cache.clear()
    access._rate_reset()
    monkeypatch.setenv("MAA_ADMIN_EMAILS", ADMIN)
    monkeypatch.delenv("MAA_ACCESS_CONTROL", raising=False)

    def verify(token):
        if token not in USERS:
            raise HTTPException(401, "Invalid or expired session token.")
        return dict(USERS[token])

    monkeypatch.setattr(auth, "_verify_token", verify)

    app = FastAPI()
    app.add_middleware(AccessControlMiddleware)

    @app.get("/api/campaigns")                 # a product route
    async def campaigns():
        return {"campaigns": []}

    @app.get("/api/posts/platforms")           # on the onboarding allow-list
    async def platforms():
        return {"platforms": []}

    c = TestClient(app)
    c.store = store
    return c


def H(token):
    return {"Authorization": f"Bearer {token}"}


# ── 1. the profile cannot be read ───────────────────────────────────────────
def test_profile_read_failure_answers_503_on_a_product_route(env):
    env.store.read_fails = True
    r = env.get("/api/campaigns", headers=H("tok-pending"))
    assert r.status_code == 503
    detail = r.json()["detail"]
    assert detail["error"] == "account_status_unavailable"
    assert detail["retry_after"] > 0
    assert r.headers["Retry-After"] == str(detail["retry_after"])


def test_profile_read_failure_leaves_the_onboarding_allow_list_working(env):
    env.store.read_fails = True
    assert env.get("/api/posts/platforms", headers=H("tok-pending")).status_code == 200


def test_a_profile_that_could_not_be_created_answers_503_not_allow(env):
    # No row yet and the insert fails: the status was never read from the database.
    env.store.insert_fails = True
    r = env.get("/api/campaigns", headers=H("tok-new"))
    assert r.status_code == 503
    assert r.json()["detail"]["error"] == "account_status_unavailable"


def test_admin_is_not_blocked_when_the_profile_cannot_be_read(env):
    env.store.read_fails = True
    assert env.get("/api/campaigns", headers=H("tok-admin")).status_code == 200


# ── 2. general access control is switched off ───────────────────────────────
def test_review_hold_applies_with_access_control_off(env, monkeypatch):
    monkeypatch.setenv("MAA_ACCESS_CONTROL", "0")
    r = env.get("/api/campaigns", headers=H("tok-pending"))
    assert r.status_code == 403
    assert r.json()["detail"]["error"] == "account_in_review"
    assert r.json()["detail"]["account_status"] == "pending_review"
    assert env.get("/api/posts/platforms", headers=H("tok-pending")).status_code == 200


def test_profile_read_failure_answers_503_with_access_control_off(env, monkeypatch):
    monkeypatch.setenv("MAA_ACCESS_CONTROL", "0")
    env.store.read_fails = True
    assert env.get("/api/campaigns", headers=H("tok-pending")).status_code == 503


# ── 3. active and admin accounts: unchanged ─────────────────────────────────
@pytest.mark.parametrize("switch", [None, "0"])
def test_active_account_is_unchanged(env, monkeypatch, switch):
    if switch is not None:
        monkeypatch.setenv("MAA_ACCESS_CONTROL", switch)
    assert env.get("/api/campaigns", headers=H("tok-active")).status_code == 200
    assert env.get("/api/posts/platforms", headers=H("tok-active")).status_code == 200


@pytest.mark.parametrize("switch", [None, "0"])
def test_admin_account_is_never_held(env, monkeypatch, switch):
    if switch is not None:
        monkeypatch.setenv("MAA_ACCESS_CONTROL", switch)
    assert env.get("/api/campaigns", headers=H("tok-admin")).status_code == 200


def test_a_request_without_a_session_is_left_to_the_endpoint(env, monkeypatch):
    monkeypatch.setenv("MAA_ACCESS_CONTROL", "0")
    assert env.get("/api/campaigns").status_code == 200          # test route has no auth of its own
    assert env.get("/api/campaigns", headers=H("bad-token")).status_code == 200
