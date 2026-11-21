"""Stripe provider + signed webhook. Fake keys only; no network."""
import asyncio
import hashlib
import hmac
import json
import time

import pytest
from fastapi.testclient import TestClient

import main
from app.services import billing, payment_provider, stripe_provider

SECRET = "whsec_test_fake"


def _sign(body: bytes, ts=None, secret=SECRET) -> str:
    ts = int(ts or time.time())
    sig = hmac.new(secret.encode(), f"{ts}.".encode() + body, hashlib.sha256).hexdigest()
    return f"t={ts},v1={sig}"


@pytest.fixture
def env(monkeypatch):
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", SECRET)
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_fake")
    monkeypatch.setenv("STRIPE_PRICE_GROWTH", "price_g")
    monkeypatch.setenv("STRIPE_PRICE_PRO", "price_p")


@pytest.fixture
def calls(monkeypatch):
    log = {"activate": [], "end": [], "orphan": [], "sb": []}

    async def activate(uid, plan, data, *, status="active"):
        log["activate"].append((uid, plan, status, data))

    async def end(uid, *, reason):
        log["end"].append((uid, reason))

    async def orphan(eid, et, data, why):
        log["orphan"].append(why)

    async def sb(method, path, **kw):
        log["sb"].append((method, path))
        return []

    monkeypatch.setattr(billing, "activate_plan", activate)
    monkeypatch.setattr(billing, "end_paid_access", end)
    monkeypatch.setattr(billing, "record_orphan_payment", orphan)
    monkeypatch.setattr("app.api.stripe_webhook._sb", sb)
    return log


def _post(body: dict, header=None):
    raw = json.dumps(body).encode()
    c = TestClient(main.app, raise_server_exceptions=False)
    return c.post("/webhooks/stripe", content=raw,
                  headers={"stripe-signature": header or _sign(raw)})


def _checkout(no_payment=False, user="u1", plan="growth"):
    return {"id": "evt_1", "type": "checkout.session.completed", "data": {"object": {
        "mode": "subscription", "client_reference_id": user, "metadata": {"user_id": user, "plan": plan},
        "subscription": "sub_1", "customer": "cus_1", "customer_email": "x@example.invalid",
        "payment_status": "no_payment_required" if no_payment else "paid"}}}


def test_signature_roundtrip_and_tamper():
    body = b'{"a":1}'
    assert stripe_provider.verify_signature(body, _sign(body), SECRET)
    assert not stripe_provider.verify_signature(b'{"a":2}', _sign(body), SECRET)
    assert not stripe_provider.verify_signature(body, _sign(body, ts=time.time() - 3600), SECRET)
    assert not stripe_provider.verify_signature(body, None, SECRET)


def test_bad_signature_is_400_and_changes_nothing(env, calls):
    r = _post(_checkout(), header="t=1,v1=deadbeef")
    assert r.status_code == 400 and not calls["activate"]


def test_missing_webhook_secret_is_503(monkeypatch, calls):
    monkeypatch.delenv("STRIPE_WEBHOOK_SECRET", raising=False)
    assert _post(_checkout()).status_code == 503


def test_paid_checkout_activates(env, calls):
    assert _post(_checkout()).status_code == 200
    assert calls["activate"][0][:3] == ("u1", "growth", "active")


def test_trial_checkout_is_trialing(env, calls):
    _post(_checkout(no_payment=True))
    assert calls["activate"][0][2] == "trialing"


def test_checkout_without_user_is_orphaned(env, calls):
    ev = _checkout(user="")
    ev["data"]["object"]["metadata"] = {"plan": "growth"}
    ev["data"]["object"]["client_reference_id"] = None
    _post(ev)
    assert calls["orphan"] and not calls["activate"]


def test_subscription_deleted_ends_access(env, calls):
    _post({"id": "evt_2", "type": "customer.subscription.deleted",
           "data": {"object": {"id": "sub_1", "metadata": {"user_id": "u1"}}}})
    assert calls["end"] == [("u1", "cancelled")]


def test_webhook_never_writes_account_status(env, calls):
    _post(_checkout())
    assert all("account_status" not in p for _, p in calls["sb"])


def test_billing_activate_plan_does_not_touch_account_status(monkeypatch):
    seen = []

    async def sb(method, path, **kw):
        seen.append((method, path, json.dumps(kw.get("json") or {})))
        return []

    monkeypatch.setattr(billing, "_sb", sb)
    asyncio.run(billing.activate_plan("u1", "growth", {"subscription_id": "sub_1"}, status="trialing"))
    assert seen and all("account_status" not in blob for _, _, blob in seen)


def test_duplicate_event_is_skipped(env, calls, monkeypatch):
    async def sb(method, path, **kw):
        return [{"event_id": "evt_1"}] if method == "GET" else []
    monkeypatch.setattr("app.api.stripe_webhook._sb", sb)
    r = _post(_checkout())
    assert r.json().get("duplicate") and not calls["activate"]


def test_register_only_with_key(env, monkeypatch):
    before = payment_provider.get_provider()
    try:
        assert stripe_provider.register_if_configured()
        assert payment_provider.get_provider().name == "stripe"
        monkeypatch.delenv("STRIPE_SECRET_KEY")
        assert not stripe_provider.register_if_configured()
    finally:
        payment_provider.register(before)


def test_checkout_url_builds_session(env, monkeypatch):
    sent = {}

    class R:
        status_code = 200
        def json(self): return {"url": "https://checkout.stripe.test/s"}

    def post(url, data=None, headers=None, timeout=None):
        sent.update(data); return R()

    monkeypatch.setattr("httpx.post", post)
    url = stripe_provider.StripeProvider().create_checkout_url(
        plan="growth", trial=True, user_id="u1", email="x@example.invalid")
    assert url.startswith("https://checkout.stripe.test")
    assert sent["line_items[0][price]"] == "price_g" and sent["client_reference_id"] == "u1"
    assert sent["subscription_data[trial_period_days]"] == "3"
    assert sent["payment_method_collection"] == "always"
