"""T09: one source for the version label, and a clean start-up."""
import logging
import pathlib
import warnings

from fastapi.testclient import TestClient

import main
from app.core import config

MAIN = pathlib.Path(main.__file__)


def test_health_and_root_report_the_constant():
    assert main.APP_VERSION == "8.2.0"
    assert main.app.version == main.APP_VERSION
    client = TestClient(main.app)
    assert client.get("/").json()["version"] == main.APP_VERSION
    assert client.get("/health").json()["version"] == main.APP_VERSION


def test_main_has_no_other_version_literal():
    text = MAIN.read_text(encoding="utf-8")
    assert '"8.1.0"' not in text
    assert text.count('"8.2.0"') == 1          # the constant itself


def test_main_compiles_without_an_invalid_escape_warning():
    with warnings.catch_warnings():
        warnings.simplefilter("error")
        compile(MAIN.read_text(encoding="utf-8"), str(MAIN), "exec")


def test_missing_backend_url_is_one_clear_startup_line(monkeypatch, caplog):
    monkeypatch.delenv("BACKEND_URL", raising=False)
    caplog.set_level(logging.WARNING, logger="maa.settings")
    out = config.check_environment(fail_fast=False)
    lines = [r.getMessage() for r in caplog.records if "BACKEND_URL" in r.getMessage()]
    assert out["backend_url_default"] is True
    assert len(lines) == 1
    assert "OAuth callback URLs" in lines[0] and config.DEFAULT_BACKEND_URL in lines[0]


def test_no_backend_url_line_when_it_is_set(monkeypatch, caplog):
    monkeypatch.setenv("BACKEND_URL", "https://api.example.com")
    caplog.set_level(logging.WARNING, logger="maa.settings")
    out = config.check_environment(fail_fast=False)
    assert out["backend_url_default"] is False
    assert not [r for r in caplog.records if "BACKEND_URL" in r.getMessage()]
