import asyncio
import sys
import types
from datetime import datetime, timedelta, timezone

# crm_adapters imports the database client at module load, and that client
# refuses to load without credentials. Tests supply their own fake, so a stub
# stands in when no credentials are configured (as in CI).
if "app.services.supabase_client" not in sys.modules:
    try:
        import app.services.supabase_client  # noqa: F401
    except RuntimeError:
        _stub = types.ModuleType("app.services.supabase_client")
        _stub.db = None
        sys.modules["app.services.supabase_client"] = _stub

from app.services import crm_adapters, oauth_refresh  # noqa: E402


class _Tbl:
    def __init__(self, log): self.log = log
    def update(self, row): self.log.append(row); return self
    def eq(self, *a): return self
    def execute(self): return type("R", (), {"data": []})()


class _DB:
    def __init__(self): self.log = []
    def table(self, name): return _Tbl(self.log)


def test_expired_hubspot_token_is_refreshed_and_saved(monkeypatch):
    db = _DB()
    monkeypatch.setattr(crm_adapters, "db", db)

    async def fake_refresh(provider, refresh_token, client=None, token_url=None):
        assert provider == "hubspot" and refresh_token == "r1"
        return {"access_token": "new", "refresh_token": "r1", "expires_at": "2999-01-01T00:00:00+00:00"}
    monkeypatch.setattr(oauth_refresh, "refresh", fake_refresh)

    old = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()
    row = {"id": "i1", "platform": "hubspot", "created_at": old,
           "oauth_tokens": {"access_token": "old", "refresh_token": "r1", "expires_in": 1800}}
    tokens = asyncio.get_event_loop().run_until_complete(crm_adapters.fresh_tokens(row))
    assert tokens["access_token"] == "new"
    assert db.log and db.log[0]["oauth_tokens"]["access_token"] == "new"


def test_zoho_refresh_uses_the_accounts_data_centre(monkeypatch):
    monkeypatch.setattr(crm_adapters, "db", _DB())
    seen = {}

    async def fake_refresh(provider, refresh_token, client=None, token_url=None):
        seen["url"] = token_url
        return {"access_token": "n", "refresh_token": refresh_token}
    monkeypatch.setattr(oauth_refresh, "refresh", fake_refresh)
    row = {"id": "i", "platform": "zoho", "created_at": "2020-01-01T00:00:00+00:00",
           "oauth_tokens": {"access_token": "o", "refresh_token": "r", "expires_in": 3600, "data_center": "eu"}}
    tokens = asyncio.get_event_loop().run_until_complete(crm_adapters.fresh_tokens(row))
    assert seen["url"] == "https://accounts.zoho.eu/oauth/v2/token"
    assert tokens["data_center"] == "eu"


def test_private_app_token_is_left_alone(monkeypatch):
    monkeypatch.setattr(crm_adapters, "db", _DB())
    row = {"id": "i", "platform": "hubspot", "oauth_tokens": {"access_token": "pat-x"}}
    assert asyncio.get_event_loop().run_until_complete(crm_adapters.fresh_tokens(row))["access_token"] == "pat-x"
