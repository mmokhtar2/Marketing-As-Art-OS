import asyncio

import pytest
from fastapi import HTTPException

from app.services import access, plans


def run(coro):
    return asyncio.get_event_loop().run_until_complete(coro)


def _as(monkeypatch, tier):
    async def profile(uid, email=""):
        return {"id": uid, "plan_tier": tier, "subscription_status": "active"}
    monkeypatch.setattr(access, "ensure_profile", profile)


USER = {"id": "u1", "email": "a@b.c", "created_at": "2026-10-01T00:00:00+00:00"}


def test_growth_cannot_add_a_second_brand(monkeypatch):
    _as(monkeypatch, "growth")
    with pytest.raises(HTTPException) as e:
        run(access.require_resource(USER, "brands", 1))
    assert e.value.status_code == 403
    assert e.value.detail["error"] == "resource_limit" and e.value.detail["required_plan"] == "pro"


def test_pro_can_add_up_to_five_brands(monkeypatch):
    _as(monkeypatch, "pro")
    run(access.require_resource(USER, "brands", 4))
    with pytest.raises(HTTPException):
        run(access.require_resource(USER, "brands", 5))


def test_enterprise_is_unlimited(monkeypatch):
    _as(monkeypatch, "enterprise")
    run(access.require_resource(USER, "active_automations", 10_000))


def test_no_plan_sells_seats():
    assert "seats" not in plans.RESOURCE_LIMITS


def test_connect_routes_are_recognised():
    assert access.connect_provider_for_route("GET", "/api/oauth/hubspot/auth-url") == "hubspot"
    assert access.connect_provider_for_route("POST", "/api/integrations/api-key") == ""
    assert access.connect_provider_for_route("GET", "/api/oauth/hubspot/callback") is None


def test_reconnecting_an_existing_provider_is_always_allowed(monkeypatch):
    _as(monkeypatch, "free_trial")
    async def have(uid): return {"meta", "google"}
    monkeypatch.setattr(access, "connected_providers", have)
    run(access.integration_gate(USER, "meta"))
    with pytest.raises(HTTPException):
        run(access.integration_gate(USER, "hubspot"))


def test_unreadable_connection_list_does_not_block(monkeypatch):
    _as(monkeypatch, "free_trial")
    async def have(uid): return None
    monkeypatch.setattr(access, "connected_providers", have)
    run(access.integration_gate(USER, "hubspot"))


# ── fixes from the security review ──────────────────────────────────────────
def test_admin_is_never_taken_from_the_profile_row_or_an_api_key(monkeypatch):
    monkeypatch.setenv("MAA_ADMIN_EMAILS", "boss@maa.co")
    forged = {"plan_tier": "free_trial", "email": "boss@maa.co"}
    assert not access.resolve_state({"id": "u", "email": "me@x.co"}, forged).is_admin
    assert not access.resolve_state({"id": "u", "email": None, "api_key_id": "k"}, forged).is_admin
    assert not access.resolve_state({"id": "u", "email": "boss@maa.co", "api_key_id": "k"}, forged).is_admin
    assert access.resolve_state({"id": "u", "email": "boss@maa.co"}, {}).is_admin


def test_usage_is_read_past_the_first_page(monkeypatch):
    from datetime import datetime, timezone
    calls = []

    async def fake(method, path, params=None, **kw):
        calls.append(int(params["offset"]))
        n = access.USAGE_PAGE if int(params["offset"]) < 2 * access.USAGE_PAGE else 7
        return [{"id": i, "feature_key": "content", "units": 3} for i in range(n)]
    monkeypatch.setattr(access, "_sb", fake)
    rows = run(access.usage_since("u", datetime(2026, 10, 1, tzinfo=timezone.utc)))
    assert len(rows) == 2 * access.USAGE_PAGE + 7 and calls == [0, 1000, 2000]


def test_forecast_is_metered_on_get_as_well_as_post():
    assert access.feature_for_route("GET", "/api/forecast/predict") == "forecast"
    assert access.feature_for_route("POST", "/api/forecast/predict") == "forecast"


def test_crm_sync_and_whatsapp_are_plan_capabilities(monkeypatch):
    assert access.route_requirements("POST", "/api/zone/crm/connect/initiate") == ("crm_sync", True)
    assert access.route_requirements("POST", "/api/whatsapp/send") == ("whatsapp", True)
    assert access.route_requirements("GET", "/api/zone/crm/integrations") == (None, False)
    assert access.route_requirements("POST", "/api/zone/leads/submit") == (None, False)
    _as(monkeypatch, "growth")
    refusal = run(access.check_requirements(USER, "crm_sync", True))
    assert refusal.status == 403 and refusal.body["detail"]["required_plan"] == "pro"
    assert run(access.check_requirements(USER, "whatsapp", True)) is None


def test_expired_early_access_cannot_publish_or_sync(monkeypatch):
    _as(monkeypatch, "free_trial")
    old = {"id": "u1", "email": "a@b.c", "created_at": "2020-01-01T00:00:00+00:00"}
    assert access.route_requirements("POST", "/api/posts/schedule") == (None, True)
    refusal = run(access.check_requirements(old, None, True))
    assert refusal.status == 402


def test_forwarded_for_cannot_be_spoofed_from_the_client():
    from types import SimpleNamespace
    from app.api.access_middleware import client_ip
    req = SimpleNamespace(headers={"x-forwarded-for": "1.1.1.1, 203.0.113.9"}, client=None)
    assert client_ip(req) == "203.0.113.9"
