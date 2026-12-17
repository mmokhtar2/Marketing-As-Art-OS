import asyncio
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException

import main


def _client(rows_by_table=None, fail=False):
    def _table(name):
        query = MagicMock()
        query.select.return_value = query
        query.eq.return_value = query
        if fail:
            query.execute.side_effect = RuntimeError("down")
        else:
            query.execute.return_value = MagicMock(data=rows_by_table.get(name, []))
        return query

    client = MagicMock()
    client.table.side_effect = _table
    return client


def test_lists_oauth_and_api_key_connections(monkeypatch):
    monkeypatch.setattr(main, "supabase", _client({
        "oauth_tokens": [{"provider": "google"}], "integration_keys": [{"provider": "shopify"}]}))
    out = asyncio.run(main.get_all_integration_status(current_user={"id": "u"}))
    assert out == {"connected": ["google", "shopify"]}


def test_unreadable_is_an_error_not_an_empty_list(monkeypatch):
    monkeypatch.setattr(main, "supabase", _client(fail=True))
    with pytest.raises(HTTPException) as err:
        asyncio.run(main.get_all_integration_status(current_user={"id": "u"}))
    assert err.value.status_code == 502
