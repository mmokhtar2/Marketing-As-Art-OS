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
