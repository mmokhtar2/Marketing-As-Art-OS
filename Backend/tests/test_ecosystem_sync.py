"""Ecosystem Connect page <-> backend OAuth routes stay in sync."""
import pathlib
import re

import pytest
from fastapi.testclient import TestClient

import main

FRONTEND = pathlib.Path(__file__).resolve().parents[2] / "Frontend"


def _page_and_catalogue() -> str:
    """The page, followed by the shared connector catalogue it renders."""
    return "\n".join((FRONTEND / f).read_text(encoding="utf-8")
                     for f in ("app/ecosystem-connect/page.tsx", "lib/platforms.ts"))


@pytest.fixture
def client():
    main.app.dependency_overrides[main.get_current_user] = lambda: {"id": "u-test", "email": "probe@example.invalid"}
    yield TestClient(main.app, raise_server_exceptions=False)
    main.app.dependency_overrides.pop(main.get_current_user, None)


def test_every_provider_on_the_page_has_an_auth_route():
    text = _page_and_catalogue()
    providers = set(re.findall(r"backendProvider: '([a-z_]+)'", text))
    assert providers, "no OAuth tiles found"
    assert providers - {"shopline"} <= main._AUTH_PROVIDERS, providers - main._AUTH_PROVIDERS


def test_no_coming_soon_tiles_on_the_page():
    text = _page_and_catalogue()
    assert not re.search(r"authType: 'coming_soon'", text)


def test_tiktok_ads_is_not_offered_without_credentials():
    assert "tiktok_ads" not in main._AUTH_PROVIDERS
    assert "backendProvider: 'tiktok_ads'" not in _page_and_catalogue()


def test_every_tile_that_asks_for_access_states_read_and_write():
    text = _page_and_catalogue()
    ids = set(re.findall(r"id: '([a-z0-9_]+)'[^\n]*\n?[^\n]*authType: 'oauth'", text))
    block = text.split("const ACCESS", 1)[1].split("const PLATFORMS", 1)[0]
    for tile in ids - {"shopline"}:
        assert re.search(rf"\b{tile}:\s*\{{ read: '[^']+', write: '[^']+' \}}", block), tile


def test_legacy_redirect_env_values_are_ignored(monkeypatch):
    monkeypatch.setenv("ZOHO_REDIRECT_URI", "https://host.example/api/oauth/zoho/callback")
    assert main._provider_redirect("zoho").endswith("/api/auth/zoho/callback")
    monkeypatch.setenv("ZOHO_REDIRECT_URI", "https://host.example/api/auth/zoho/callback")
    assert main._provider_redirect("zoho") == "https://host.example/api/auth/zoho/callback"


def test_snapchat_auth_url_uses_the_canonical_callback(client, monkeypatch):
    monkeypatch.setattr(main, "SNAP_CLIENT_ID", "cid-test")
    monkeypatch.setattr(main, "SNAP_CLIENT_SECRET", "secret-test")
    monkeypatch.delenv("SNAP_REDIRECT_URL", raising=False)
    r = client.get("/api/auth/snapchat/auth-url")
    assert r.status_code == 200
    url = r.json()["auth_url"]
    assert url.startswith("https://accounts.snapchat.com/login/oauth2/authorize?")
    assert "/api/auth/snapchat/callback" in url and "snapchat-marketing-api" in url
    assert "/api/oauth/" not in url


def test_snapchat_is_501_without_credentials(client, monkeypatch):
    monkeypatch.setattr(main, "SNAP_CLIENT_ID", "")
    assert client.get("/api/auth/snapchat/auth-url").status_code == 501


def test_snapchat_callback_without_code_redirects_with_an_error(client):
    r = client.get("/api/auth/snapchat/callback?state=x", follow_redirects=False)
    assert r.status_code in (302, 307) and "snapchat_no_code" in r.headers["location"]
    assert "/api/oauth/" not in r.headers["location"]
