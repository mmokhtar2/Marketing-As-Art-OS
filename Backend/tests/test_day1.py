"""
MAA OS — Day 1 test suite (plan step 1.7): env-check + entitlements + ATU +
DODO webhook + plan changes. No network, no main.py import — services are
exercised through their seams (sb_rest is monkeypatched).
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import importlib
import json
import os
import time

import pytest
from fastapi import FastAPI, Depends
from fastapi.testclient import TestClient

# ══════════════════════════════════════════════════════════════════════════════
# Fake PostgREST seam
# ══════════════════════════════════════════════════════════════════════════════

ENTITLEMENT_ROWS = [
    # tier, feature, enabled, limit, mode
    ("creator", "deep_research", False, 0, "standard"),
    ("growth", "deep_research", True, 20, "metered"),
    ("pro", "deep_research", True, None, "standard"),
    ("enterprise", "deep_research", True, None, "unlimited"),
    ("creator", "chat", True, None, "standard"),
    ("growth", "chat", True, None, "standard"),
    ("creator", "atu_quota", True, 400, "metered"),
    ("growth", "atu_quota", True, 1200, "metered"),
]


class FakeRest:
    """Minimal in-memory PostgREST double capturing every call."""

    def __init__(self):
        self.calls: list[tuple] = []
        self.profiles: dict[str, dict] = {}      # user_id -> profile row
        self.inserted: dict[str, list] = {}      # table -> rows
        self.webhook_event_ids: set[str] = set()
        self.atu_rows: list[dict] = []
        self.subscriptions: dict[str, dict] = {}

    async def __call__(self, method, path, json=None, params=None, prefer=None, timeout=10.0):
        params = params or {}
        self.calls.append((method, path, json, params))
        table = path.split("?")[0]

        if method == "GET" and table == "entitlements":
            return [
                {"tier": t, "feature_key": f, "enabled": e, "limit_value": l, "mode": m}
                for (t, f, e, l, m) in ENTITLEMENT_ROWS
            ]
        if method == "GET" and table == "user_profiles":
            for key in ("user_id", "email"):
                if key in params:
                    val = params[key].removeprefix("eq.")
                    rows = [p for p in self.profiles.values() if str(p.get(key)) == val]
                    return rows
            return list(self.profiles.values())
        if method == "PATCH" and table == "user_profiles":
            uid = params.get("user_id", "").removeprefix("eq.")
            self.profiles.setdefault(uid, {"user_id": uid}).update(json or {})
            return []
        if method == "GET" and table == "atu_ledger":
            uid = params.get("user_id", "").removeprefix("eq.")
            return [r for r in self.atu_rows if r.get("user_id") == uid]
        if method == "GET" and table == "subscriptions":
            uid = params.get("user_id", "").removeprefix("eq.")
            row = self.subscriptions.get(uid)
            return [row] if row else []
        if method == "POST" and table == "webhook_events":
            eid = (json or {}).get("event_id")
            if eid in self.webhook_event_ids:
                raise RuntimeError("409 duplicate key value violates unique constraint")
            self.webhook_event_ids.add(eid)
            self.inserted.setdefault(table, []).append(json)
            return []
        if method == "POST":
            self.inserted.setdefault(table, []).append(json)
            if table == "subscriptions":
                self.subscriptions[(json or {}).get("user_id")] = json
            if table == "atu_ledger":
                self.atu_rows.append(json or {})
            return []
        return []


@pytest.fixture()
def fake_rest(monkeypatch):
    fake = FakeRest()
    import app.services.supabase_rest as sr
    monkeypatch.setattr(sr, "sb_rest", fake)
    # reset entitlements caches between tests
    import app.services.entitlements as ent
    ent._config_cache["rows"] = None
    ent._config_cache["ts"] = 0.0
    ent._tier_cache.clear()
    return fake


REQUIRED = [
    "NVIDIA_API_KEY", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "SUPABASE_SECRET_KEY", "DODO_PAYMENTS_API_KEY", "DODO_PAYMENTS_WEBHOOK_SECRET",
]


def _set_required(monkeypatch, **overrides):
    for var in REQUIRED:
        monkeypatch.setenv(var, overrides.get(var, "test-value"))


# ══════════════════════════════════════════════════════════════════════════════
# A. Environment check (step 1.3)
# ══════════════════════════════════════════════════════════════════════════════

class TestEnvCheck:
    def test_all_required_present_ok(self, monkeypatch):
        _set_required(monkeypatch)
        from app.core.config import check_environment
        result = check_environment(fail_fast=True)
        assert result["ok"] is True
        assert result["missing_required"] == []

    def test_missing_required_raises_and_lists(self, monkeypatch):
        _set_required(monkeypatch)
        monkeypatch.delenv("NVIDIA_API_KEY")
        from app.core.config import check_environment
        with pytest.raises(RuntimeError) as exc:
            check_environment(fail_fast=True)
        assert "NVIDIA_API_KEY" in str(exc.value)

    def test_multiple_missing_all_listed(self, monkeypatch):
        _set_required(monkeypatch)
        monkeypatch.delenv("DODO_PAYMENTS_API_KEY")
        monkeypatch.delenv("DODO_PAYMENTS_WEBHOOK_SECRET")
        from app.core.config import check_environment
        with pytest.raises(RuntimeError) as exc:
            check_environment(fail_fast=True)
        msg = str(exc.value)
        assert "DODO_PAYMENTS_API_KEY" in msg and "DODO_PAYMENTS_WEBHOOK_SECRET" in msg

    def test_strict_bypass_no_raise(self, monkeypatch):
        _set_required(monkeypatch)
        monkeypatch.delenv("NVIDIA_API_KEY")
        monkeypatch.setenv("MAA_ENV_STRICT", "0")
        from app.core.config import check_environment
        result = check_environment()  # fail_fast resolves from MAA_ENV_STRICT
        assert result["ok"] is False
        assert "NVIDIA_API_KEY" in result["missing_required"]

    def test_recommended_missing_does_not_block(self, monkeypatch):
        _set_required(monkeypatch)
        monkeypatch.delenv("TWITTER_CLIENT_SECRET", raising=False)
        from app.core.config import check_environment
        result = check_environment(fail_fast=True)
        assert result["ok"] is True
        assert "TWITTER_CLIENT_SECRET" in result["missing_recommended"]

    def test_supabase_secret_alias_normalization(self, monkeypatch, tmp_path):
        # chdir so config's load_dotenv() cannot re-read Backend/.env
        monkeypatch.chdir(tmp_path)
        monkeypatch.delenv("SUPABASE_SECRET_KEY", raising=False)
        monkeypatch.setenv("NEXT_PUBLIC_SUPABASE_SECRET_KEY", "alias-value")
        import app.core.config as cfg
        importlib.reload(cfg)
        assert os.getenv("SUPABASE_SECRET_KEY") == "alias-value"


# ══════════════════════════════════════════════════════════════════════════════
# B. ATU ledger (step 1.4)
# ══════════════════════════════════════════════════════════════════════════════

class TestATULedger:
    def test_weights_by_model_class(self):
        from app.services.atu_ledger import atu_weight_for
        assert atu_weight_for("meta/llama3-8b-instruct") == 0.25
        assert atu_weight_for("meta/llama-3.3-70b-instruct") == 1.0
        assert atu_weight_for("openai/gpt-oss-120b") == 3.0
        assert atu_weight_for("nvidia/llama-3.2-nv-embedqa-1b-v2") == 0.1
        assert atu_weight_for("weird/unknown-model") == 1.0

    @pytest.mark.anyio
    async def test_log_model_call_writes_row_with_context(self, fake_rest):
        from app.services.atu_ledger import atu_context, log_model_call
        with atu_context(user_id="u1", workspace="brand-1", feature_key="strategy_engine"):
            ok = await log_model_call("meta/llama-3.3-70b-instruct")
        assert ok is True
        row = fake_rest.inserted["atu_ledger"][0]
        assert row["user_id"] == "u1"
        assert row["workspace"] == "brand-1"
        assert row["feature_key"] == "strategy_engine"
        assert row["model"] == "meta/llama-3.3-70b-instruct"
        assert row["atu_weight"] == 1.0

    @pytest.mark.anyio
    async def test_log_never_raises_on_backend_failure(self, monkeypatch):
        import app.services.supabase_rest as sr

        async def boom(*a, **k):
            raise RuntimeError("db down")

        monkeypatch.setattr(sr, "sb_rest", boom)
        from app.services.atu_ledger import log_model_call
        ok = await log_model_call("meta/llama3-8b-instruct")
        assert ok is False  # swallowed, no exception

    @pytest.mark.anyio
    async def test_decorator_sets_context_from_kwargs(self, fake_rest):
        from app.services.atu_ledger import atu_logged, log_model_call

        @atu_logged("chat")
        async def endpoint(user_id=None, workspace=None):
            await log_model_call("meta/llama3-8b-instruct")
            return "ok"

        assert await endpoint(user_id="u9", workspace="w9") == "ok"
        row = fake_rest.inserted["atu_ledger"][0]
        assert (row["user_id"], row["workspace"], row["feature_key"]) == ("u9", "w9", "chat")


# ══════════════════════════════════════════════════════════════════════════════
# C. Entitlements service (step 1.5)
# ══════════════════════════════════════════════════════════════════════════════

def _entitlements_app():
    from app.services.entitlements import require_feature
    app = FastAPI()

    @app.get("/gated", dependencies=[Depends(require_feature("deep_research"))])
    async def gated():
        return {"ok": True}

    @app.get("/metered",
             dependencies=[Depends(require_feature("deep_research", enforce_quota=True))])
    async def metered():
        return {"ok": True}

    return TestClient(app, raise_server_exceptions=False)


class TestEntitlements:
    @pytest.mark.anyio
    async def test_growth_user_allowed(self, fake_rest):
        fake_rest.profiles["u-growth"] = {"user_id": "u-growth", "plan_tier": "growth"}
        from app.services.entitlements import check_entitlement
        res = await check_entitlement("u-growth", "deep_research")
        assert res["allowed"] is True and res["tier"] == "growth"

    @pytest.mark.anyio
    async def test_creator_denied_with_required_tier(self, fake_rest):
        fake_rest.profiles["u-creator"] = {"user_id": "u-creator", "plan_tier": "creator"}
        from app.services.entitlements import check_entitlement
        res = await check_entitlement("u-creator", "deep_research")
        assert res["allowed"] is False
        assert res["required_tier"] == "growth"  # lowest enabled tier

    @pytest.mark.anyio
    async def test_unknown_feature_fails_closed(self, fake_rest):
        fake_rest.profiles["u1"] = {"user_id": "u1", "plan_tier": "growth"}
        from app.services.entitlements import check_entitlement
        res = await check_entitlement("u1", "nonexistent_feature")
        assert res["allowed"] is False and res["required_tier"] is None

    def test_dependency_403_structured(self, fake_rest):
        fake_rest.profiles["u-creator"] = {"user_id": "u-creator", "plan_tier": "creator"}
        client = _entitlements_app()
        r = client.get("/gated", headers={"X-User-Id": "u-creator"})
        assert r.status_code == 403
        detail = r.json()["detail"]
        assert detail == {
            "error": "feature_not_in_plan",
            "feature": "deep_research",
            "required_tier": "growth",
            "current_tier": "creator",
        }

    def test_dependency_401_without_identity(self, fake_rest):
        client = _entitlements_app()
        r = client.get("/gated")
        assert r.status_code == 401
        assert r.json()["detail"]["error"] == "unauthenticated"

    def test_dependency_402_quota_exceeded(self, fake_rest):
        fake_rest.profiles["u-growth"] = {"user_id": "u-growth", "plan_tier": "growth"}
        fake_rest.atu_rows = [{"user_id": "u-growth", "atu_weight": 25}] # >= limit 20
        client = _entitlements_app()
        r = client.get("/metered", headers={"X-User-Id": "u-growth"})
        assert r.status_code == 402
        detail = r.json()["detail"]
        assert detail["error"] == "quota_exceeded" and detail["limit"] == 20

    @pytest.mark.anyio
    async def test_tier_cache_invalidation_unlocks_without_relogin(self, fake_rest):
        fake_rest.profiles["u5"] = {"user_id": "u5", "plan_tier": "creator"}
        from app.services.entitlements import (check_entitlement,
                                               invalidate_user_tier)
        assert (await check_entitlement("u5", "deep_research"))["allowed"] is False
        fake_rest.profiles["u5"]["plan_tier"] = "growth"  # webhook upgraded
        invalidate_user_tier("u5")
        assert (await check_entitlement("u5", "deep_research"))["allowed"] is True


# ══════════════════════════════════════════════════════════════════════════════
# D. DODO webhook (step 1.6)
# ══════════════════════════════════════════════════════════════════════════════

SECRET_RAW = b"whsec-test-secret-0123456789abcd"
SECRET = "whsec_" + base64.b64encode(SECRET_RAW).decode()


def _sign(body: bytes, ts: str = "1751800000", secret: bytes = SECRET_RAW) -> str:
    mac = hmac.new(secret, f"{ts}.".encode() + body, hashlib.sha256).hexdigest()
    return f"t={ts},v1={mac}"


def _webhook_client(monkeypatch, secret=SECRET, environment="live_mode"):
    import app.api.webhooks.dodo as dodo
    monkeypatch.setattr(dodo, "DODO_WEBHOOK_SECRET", secret)
    monkeypatch.setattr(dodo, "DODO_ENVIRONMENT", environment)
    app = FastAPI()
    app.include_router(dodo.router, prefix="/api/webhooks")
    return TestClient(app, raise_server_exceptions=False), dodo


class TestDodoWebhook:
    def test_valid_signature_accepted(self, monkeypatch, fake_rest):
        client, _ = _webhook_client(monkeypatch)
        body = json.dumps({"id": "evt_1", "type": "payment.failed",
                           "data": {"payment_id": "p1"}}).encode()
        r = client.post("/api/webhooks/dodo", content=body,
                        headers={"webhook-signature": _sign(body)})
        assert r.status_code == 200 and r.json()["status"] == "received"

    def test_invalid_signature_rejected(self, monkeypatch, fake_rest):
        client, _ = _webhook_client(monkeypatch)
        body = b'{"id":"evt_2","type":"payment.succeeded"}'
        r = client.post("/api/webhooks/dodo", content=body,
                        headers={"webhook-signature": "t=1,v1=deadbeef"})
        assert r.status_code == 401

    def test_missing_signature_rejected_when_secret_set(self, monkeypatch, fake_rest):
        client, _ = _webhook_client(monkeypatch)
        r = client.post("/api/webhooks/dodo", content=b"{}")
        assert r.status_code == 401

    def test_no_secret_test_mode_accepts(self, monkeypatch, fake_rest):
        client, _ = _webhook_client(monkeypatch, secret="", environment="test_mode")
        body = json.dumps({"id": "evt_3", "type": "payment.failed", "data": {}}).encode()
        r = client.post("/api/webhooks/dodo", content=body)
        assert r.status_code == 200

    def test_no_secret_live_mode_503(self, monkeypatch, fake_rest):
        client, _ = _webhook_client(monkeypatch, secret="", environment="live_mode")
        r = client.post("/api/webhooks/dodo", content=b"{}")
        assert r.status_code == 503

    def test_subscription_activates_tier_via_product_map(self, monkeypatch, fake_rest):
        monkeypatch.setenv("DODO_PRODUCT_TIER_MAP", json.dumps({"prod_growth": "growth"}))
        fake_rest.profiles["u-pay"] = {"user_id": "u-pay", "plan_tier": "free_trial",
                                       "email": "m@x.com"}
        client, _ = _webhook_client(monkeypatch)
        body = json.dumps({
            "id": "evt_sub1", "type": "subscription.created",
            "data": {"subscription_id": "sub_1", "product_id": "prod_growth",
                     "metadata": {"user_id": "u-pay"},
                     "customer": {"email": "m@x.com"}},
        }).encode()
        r = client.post("/api/webhooks/dodo", content=body,
                        headers={"webhook-signature": _sign(body)})
        assert r.status_code == 200
        assert fake_rest.profiles["u-pay"]["plan_tier"] == "growth"
        assert fake_rest.subscriptions["u-pay"]["plan_tier"] == "growth"

    def test_amount_heuristic_cents_growth(self, monkeypatch, fake_rest):
        fake_rest.profiles["u-amt"] = {"user_id": "u-amt", "plan_tier": "free_trial",
                                       "email": "amt@x.com"}
        client, _ = _webhook_client(monkeypatch)
        body = json.dumps({
            "id": "evt_amt", "type": "payment.succeeded",
            "data": {"payment_id": "p9", "total_amount": 79900,
                     "customer": {"email": "amt@x.com"}},
        }).encode()
        r = client.post("/api/webhooks/dodo", content=body,
                        headers={"webhook-signature": _sign(body)})
        assert r.status_code == 200
        assert fake_rest.profiles["u-amt"]["plan_tier"] == "growth"

    def test_duplicate_event_is_noop(self, monkeypatch, fake_rest):
        fake_rest.profiles["u-dup"] = {"user_id": "u-dup", "plan_tier": "free_trial"}
        client, _ = _webhook_client(monkeypatch)
        body = json.dumps({
            "id": "evt_dup", "type": "payment.succeeded",
            "data": {"payment_id": "pd", "total_amount": 399,
                     "metadata": {"user_id": "u-dup"}},
        }).encode()
        h = {"webhook-signature": _sign(body)}
        assert client.post("/api/webhooks/dodo", content=body, headers=h).json()["status"] == "received"
        assert client.post("/api/webhooks/dodo", content=body, headers=h).json()["status"] == "duplicate"
        # tier written exactly once
        patches = [c for c in fake_rest.calls if c[0] == "PATCH" and c[1] == "user_profiles"]
        assert len(patches) == 1

    def test_cancellation_schedules_downgrade(self, monkeypatch, fake_rest):
        fake_rest.profiles["u-cxl"] = {"user_id": "u-cxl", "plan_tier": "growth"}
        client, _ = _webhook_client(monkeypatch)
        body = json.dumps({
            "id": "evt_cxl", "type": "subscription.cancelled",
            "data": {"subscription_id": "sub_c", "metadata": {"user_id": "u-cxl"},
                     "current_period_end": "2026-08-01T00:00:00Z"},
        }).encode()
        r = client.post("/api/webhooks/dodo", content=body,
                        headers={"webhook-signature": _sign(body)})
        assert r.status_code == 200
        change = fake_rest.inserted["scheduled_plan_changes"][0]
        assert change["from_tier"] == "growth" and change["to_tier"] == "free_trial"


# ══════════════════════════════════════════════════════════════════════════════
# E. Payments router: alias + change-plan (steps 1.5/1.6)
# ══════════════════════════════════════════════════════════════════════════════

def _payments_client(monkeypatch, secret=SECRET, environment="live_mode"):
    import app.api.webhooks.dodo as dodo
    monkeypatch.setattr(dodo, "DODO_WEBHOOK_SECRET", secret)
    monkeypatch.setattr(dodo, "DODO_ENVIRONMENT", environment)
    from app.api.payments import router
    app = FastAPI()
    app.include_router(router)
    return TestClient(app, raise_server_exceptions=False)


class TestPaymentsRouter:
    def test_webhook_alias_path_works(self, monkeypatch, fake_rest):
        client = _payments_client(monkeypatch)
        body = json.dumps({"id": "evt_alias", "type": "payment.failed",
                           "data": {"payment_id": "pa"}}).encode()
        r = client.post("/api/payments/webhook", content=body,
                        headers={"webhook-signature": _sign(body)})
        assert r.status_code == 200 and r.json()["status"] == "received"

    def test_entitlements_me_endpoint(self, monkeypatch, fake_rest):
        fake_rest.profiles["u-me"] = {"user_id": "u-me", "plan_tier": "growth"}
        client = _payments_client(monkeypatch)
        r = client.get("/api/entitlements/me", params={"user_id": "u-me"})
        assert r.status_code == 200
        data = r.json()
        assert data["tier"] == "growth"
        assert data["features"]["deep_research"]["enabled"] is True

    def test_upgrade_immediate_with_proration(self, monkeypatch, fake_rest):
        from datetime import datetime, timedelta, timezone
        fake_rest.profiles["u-up"] = {"user_id": "u-up", "plan_tier": "creator"}
        period_end = (datetime.now(timezone.utc) + timedelta(days=15)).isoformat()
        fake_rest.subscriptions["u-up"] = {"user_id": "u-up",
                                           "current_period_end": period_end}
        client = _payments_client(monkeypatch)
        r = client.post("/api/payments/change-plan",
                        json={"user_id": "u-up", "target_tier": "growth"})
        assert r.status_code == 200
        data = r.json()
        assert data["status"] == "upgraded" and data["effective"] == "immediate"
        # (799-399) * ~15/30 days ≈ 200 (loose bounds for clock skew)
        assert 180 <= data["prorated_charge_usd"] <= 220
        assert fake_rest.profiles["u-up"]["plan_tier"] == "growth"

    def test_downgrade_requires_resource_selection(self, monkeypatch, fake_rest):
        fake_rest.profiles["u-dn"] = {"user_id": "u-dn", "plan_tier": "growth"}
        client = _payments_client(monkeypatch)
        r = client.post("/api/payments/change-plan",
                        json={"user_id": "u-dn", "target_tier": "creator"})
        assert r.status_code == 200
        data = r.json()
        assert data["status"] == "resource_selection_required"
        assert "deep_research" in data["features_lost"]

    def test_downgrade_with_selection_schedules(self, monkeypatch, fake_rest):
        fake_rest.profiles["u-dn2"] = {"user_id": "u-dn2", "plan_tier": "growth"}
        fake_rest.subscriptions["u-dn2"] = {"user_id": "u-dn2",
                                            "current_period_end": "2026-08-01T00:00:00+00:00"}
        client = _payments_client(monkeypatch)
        r = client.post("/api/payments/change-plan",
                        json={"user_id": "u-dn2", "target_tier": "creator",
                              "resource_selection": {"keep_landing_page": "lp-1"}})
        assert r.status_code == 200
        assert r.json()["status"] == "downgrade_scheduled"
        change = fake_rest.inserted["scheduled_plan_changes"][0]
        assert change["effective_at"] == "2026-08-01T00:00:00+00:00"


@pytest.fixture
def anyio_backend():
    return "asyncio"
