"""Launch blockers for checkout (Dec 2026): the key env name used on the host, the webhook path
Stripe actually calls, and a typed reason when Stripe refuses."""
import json

import httpx
import pytest
from fastapi.testclient import TestClient

import main
from app.services import payment_provider, stripe_provider
from tests.test_stripe import _sign, calls, env  # noqa: F401  (fixtures)


def test_stripe_api_key_is_accepted_as_the_secret_key(monkeypatch):
    monkeypatch.delenv("STRIPE_MODE", raising=False)
    monkeypatch.delenv("STRIPE_SECRET_KEY", raising=False)
    monkeypatch.setenv("STRIPE_API_KEY", "sk_test_alias")
    assert stripe_provider.configured()
    assert stripe_provider._key() == "sk_test_alias"


def test_a_publishable_key_does_not_count_as_configured(monkeypatch):
    monkeypatch.delenv("STRIPE_MODE", raising=False)
    monkeypatch.delenv("STRIPE_SECRET_KEY", raising=False)
    monkeypatch.setenv("STRIPE_API_KEY", "pk_live_wrong_kind")
    assert not stripe_provider.configured()


def test_the_registered_webhook_path_is_served(env, calls):  # noqa: F811
    raw = json.dumps({"id": "evt_alias", "type": "ping", "data": {"object": {}}}).encode()
    r = TestClient(main.app, raise_server_exceptions=False).post(
        "/api/payments/webhook", content=raw, headers={"stripe-signature": _sign(raw)})
    assert r.status_code == 200, r.text


def test_a_stripe_refusal_is_typed_not_reported_as_unconfigured(env, monkeypatch):  # noqa: F811
    def refused(*a, **k):
        return httpx.Response(400, json={"error": {"code": "resource_missing", "param": "line_items[0][price]"}})

    monkeypatch.setattr(stripe_provider.httpx, "post", refused)
    with pytest.raises(payment_provider.PaymentRefused) as e:
        stripe_provider.StripeProvider().create_checkout_url(
            plan="growth", trial=False, user_id="u1", email="a@b.co")
    assert e.value.code == "resource_missing"
