"""A run that reports failure in a 200 body must not consume usage."""
import pytest

from app.api.access_middleware import _reports_failure


@pytest.mark.parametrize("body,failed", [
    (b'{"status": "error", "error": "x"}', True),
    (b'{"status": "FAILED"}', True),
    (b'{"status": "success"}', False),
    (b'[1, 2]', False),
    (b'not json', False),
])
def test_reports_failure(body, failed):
    assert _reports_failure(body) is failed
