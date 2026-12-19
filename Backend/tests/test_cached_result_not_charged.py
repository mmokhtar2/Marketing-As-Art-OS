"""Live 2026-12-19: a failed SWOT returned the cached result and charged 25 ATU."""
from app.api.access_middleware import _reports_failure


def test_a_kept_previous_reply_is_not_charged():
    assert _reports_failure(b'{"success": true, "kept_previous": true, "data": {}}')
    assert not _reports_failure(b'{"success": true, "data": {}}')
