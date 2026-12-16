"""Pages must not call routes that do not exist (commit ef87e2c removed several and each page 404'd)."""
import pytest

import main

REQUIRED = [
    ("get", "/api/changes"), ("post", "/api/changes/snapshot"), ("get", "/api/chat/history"),
    ("get", "/api/analytics/roi-cards"), ("get", "/api/analytics/funnel"),
    ("get", "/api/forecast/accuracy-trend"), ("get", "/api/api-keys"), ("post", "/api/api-keys"),
    ("delete", "/api/api-keys/{key_id}"), ("post", "/api/integrations/commerce/connect"),
    ("get", "/api/integrations/commerce/summary"), ("delete", "/api/integrations/commerce/{provider}"),
]


@pytest.mark.parametrize("method, path", REQUIRED)
def test_route_is_served(method, path):
    assert method in main.app.openapi()["paths"].get(path, {})
