import asyncio

import httpx
import pytest

from app.services import ga4


def run(coro):
    return asyncio.get_event_loop().run_until_complete(coro)


def _client(handler):
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def test_properties_are_parsed_from_account_summaries():
    props = ga4.parse_properties({"accountSummaries": [
        {"displayName": "Acme", "propertySummaries": [
            {"property": "properties/123456", "displayName": "Acme Web"},
            {"property": "properties/not-a-number", "displayName": "bad"}]}]})
    assert props == [{"property_id": "123456", "name": "Acme Web", "account": "Acme"}]


def test_report_rows_are_flattened():
    rows = ga4.parse_report({
        "dimensionHeaders": [{"name": "date"}], "metricHeaders": [{"name": "sessions"}],
        "rows": [{"dimensionValues": [{"value": "20261001"}], "metricValues": [{"value": "42"}]}]})
    assert rows == [{"date": "20261001", "sessions": "42"}]


def test_report_uses_the_callers_token_and_property():
    seen = {}

    def handler(request):
        seen["url"], seen["auth"] = str(request.url), request.headers["authorization"]
        return httpx.Response(200, json={"rowCount": 0})
    out = run(ga4.run_report("tok", "123456", "30daysAgo", "today", ["sessions"], ["date"],
                             client=_client(handler)))
    assert "properties/123456:runReport" in seen["url"] and seen["auth"] == "Bearer tok"
    assert out == {"row_count": 0, "rows": []}


def test_non_numeric_property_is_rejected_before_any_request():
    with pytest.raises(ga4.GA4Error) as e:
        run(ga4.run_report("tok", "123/../456", "a", "b", [], []))
    assert e.value.status == 400


def test_revoked_google_access_asks_for_reconnect():
    with pytest.raises(ga4.GA4Error) as e:
        run(ga4.list_properties("tok", client=_client(lambda r: httpx.Response(401, json={}))))
    assert e.value.status == 409
