"""Provider diagnostics (attempts, errors, correlation ids) must never be served to an anonymous caller."""
from fastapi.testclient import TestClient

import main


def test_generation_health_refuses_an_anonymous_caller():
    response = TestClient(main.app).get("/api/system/generation-health")
    assert response.status_code in (401, 403)
    assert "recent_attempts" not in response.text
