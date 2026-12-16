"""A mangled line in lead promotion and an unloaded variable in revenue attribution both raised NameError live."""
import asyncio
from unittest.mock import MagicMock

import main


class _Req:
    async def json(self):
        return {}


def test_promoting_a_lead_creates_the_deal(monkeypatch):
    async def row(*_a, **_k):
        return {"id": "l1", "name": "A", "company": "B"}

    db = MagicMock()
    db.table.return_value.insert.return_value.execute.return_value.data = [{"id": "d1"}]
    monkeypatch.setattr(main, "_require_row_brand_owner", row)
    monkeypatch.setattr(main, "supabase", db)
    monkeypatch.setattr(main, "log_event", lambda *a, **k: None)
    out = asyncio.run(main.promote_lead("l1", _Req(), {"id": "u1"}))
    assert out["deal"] == {"id": "d1"}


def test_revenue_attribution_refuses_another_tenants_brand(monkeypatch):
    async def owned(_user):
        return ["mine"]

    monkeypatch.setattr(main, "_owned_brand_ids", owned)
    monkeypatch.setattr(main, "supabase", MagicMock())
    try:
        out = asyncio.run(main.zone_revenue_attribution(brand_id="theirs", user_email=None, current_user={"id": "u1"}))
    except main.HTTPException as e:
        assert e.status_code == 403
    else:
        raise AssertionError(out)
