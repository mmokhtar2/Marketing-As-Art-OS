"""Live 2026-12-19: every Nemotron candidate returned HTTP 400 and the reason was never logged."""
from types import SimpleNamespace

import main


class _Err(Exception):
    def __init__(self, status, body=None, text=""):
        super().__init__(f"Error code: {status}")
        self.status_code, self.body, self.response = status, body, SimpleNamespace(text=text)


def test_reports_the_status_and_body():
    out = main._provider_error_detail(_Err(400, {"metadata": {"raw": "max_tokens is too large"}}))
    assert "400" in out and "max_tokens is too large" in out


def test_falls_back_to_the_response_text():
    assert "model not found" in main._provider_error_detail(_Err(400, None, "model not found"))


def test_removes_keys_and_emails_and_truncates():
    text = "Bearer abc.def nvapi-SECRET1234567 sk-or-v1-SECRET1234567 gsk_SECRET1234567 a.b@example.com " + "x" * 2000
    out = main._provider_error_detail(_Err(400, text))
    assert "SECRET" not in out and "abc.def" not in out and "example.com" not in out
    assert len(out) < 700


def test_nothing_for_an_error_without_a_status():
    assert main._provider_error_detail(TimeoutError()) == ""
