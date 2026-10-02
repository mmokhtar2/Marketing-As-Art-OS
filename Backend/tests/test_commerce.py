import asyncio
from datetime import datetime, timezone

import httpx
import pytest
from cryptography.fernet import Fernet

from app.services import commerce

NOW = datetime(2026, 10, 2, tzinfo=timezone.utc)


def run(coro):
    return asyncio.get_event_loop().run_until_complete(coro)


def _client(handler):
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def test_credentials_round_trip_and_are_not_stored_in_plain_text(monkeypatch):
    monkeypatch.setenv("MAA_CREDENTIAL_KEY", Fernet.generate_key().decode())
    blob = commerce.encrypt({"access_token": "shpat_secret"})
    assert "shpat_secret" not in blob
    assert commerce.decrypt(blob) == {"access_token": "shpat_secret"}


def test_without_an_encryption_key_nothing_is_stored(monkeypatch):
    monkeypatch.delenv("MAA_CREDENTIAL_KEY", raising=False)
    with pytest.raises(commerce.CommerceError) as e:
        commerce.encrypt({"access_token": "x"})
    assert e.value.status == 503


def test_shop_domain_must_be_a_myshopify_host():
    assert commerce.normalise_shop_domain("https://My-Store.myshopify.com/admin") == "my-store.myshopify.com"
    for bad in ("169.254.169.254", "evil.com", "a.myshopify.com.evil.com", "localhost"):
        with pytest.raises(commerce.CommerceError):
            commerce.normalise_shop_domain(bad)


def test_woocommerce_address_must_be_https():
    with pytest.raises(commerce.CommerceError):
        commerce.normalise_site_url("http://shop.example.com")
    assert commerce.normalise_site_url("https://shop.example.com/") == "https://shop.example.com"


def test_private_addresses_are_refused():
    with pytest.raises(commerce.CommerceError):
        commerce.assert_public_host("localhost")


def test_shopify_summary_follows_pages_and_skips_refunds():
    def handler(request):
        if "page_info" in str(request.url):
            return httpx.Response(200, json={"orders": [
                {"total_price": "50.00", "currency": "USD", "financial_status": "paid"}]})
        return httpx.Response(200, headers={
            "link": '<https://s.myshopify.com/admin/api/2024-01/orders.json?page_info=abc>; rel="next"'},
            json={"orders": [
                {"total_price": "100.00", "currency": "USD", "financial_status": "paid"},
                {"total_price": "999.00", "currency": "USD", "financial_status": "refunded"}]})
    s = run(commerce.shopify_summary("s.myshopify.com", "tok", 30, client=_client(handler), now=NOW))
    assert (s["orders"], s["revenue"], s["average_order_value"], s["currency"]) == (2, 150.0, 75.0, "USD")
    assert s["truncated"] is False


def test_shopify_pagination_never_leaves_the_shop():
    def handler(request):
        return httpx.Response(200, headers={"link": '<https://evil.example/steal>; rel="next"'},
                              json={"orders": []})
    s = run(commerce.shopify_summary("s.myshopify.com", "tok", 30, client=_client(handler), now=NOW))
    assert s["orders"] == 0 and s["truncated"] is False


def test_empty_store_reports_no_average_rather_than_zero():
    s = run(commerce.shopify_summary("s.myshopify.com", "tok", 30,
                                     client=_client(lambda r: httpx.Response(200, json={"orders": []})), now=NOW))
    assert s["orders"] == 0 and s["average_order_value"] is None


def test_rejected_token_asks_for_reconnect():
    with pytest.raises(commerce.CommerceError) as e:
        run(commerce.shopify_summary("s.myshopify.com", "tok", 30,
                                     client=_client(lambda r: httpx.Response(401, json={})), now=NOW))
    assert e.value.status == 409


def test_woocommerce_summary_totals_orders():
    def handler(request):
        assert request.url.params["status"] == "completed,processing"
        return httpx.Response(200, json=[{"total": "20.50", "currency": "EUR"},
                                         {"total": "9.50", "currency": "EUR"}])
    s = run(commerce.woocommerce_summary("https://shop.example.com", "ck", "cs", 30,
                                         client=_client(handler), now=NOW))
    assert (s["orders"], s["revenue"], s["currency"], s["truncated"]) == (2, 30.0, "EUR", False)
