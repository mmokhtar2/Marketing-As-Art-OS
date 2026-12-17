"""Status reads run off the event loop, so parallel page calls do not queue.

Found live: /settings/integrations fired 20 status calls together and they
answered in a staircase from 2s to 10s, because each handler ran a blocking
Supabase call inside ``async def``.
"""
import asyncio
import time
from unittest.mock import MagicMock

import main

DELAY = 0.2


def _slow_supabase():
    query = MagicMock()
    for name in ("select", "eq", "limit", "order"):
        getattr(query, name).return_value = query

    def _execute():
        time.sleep(DELAY)
        return MagicMock(data=[])

    query.execute.side_effect = _execute
    client = MagicMock()
    client.table.return_value = query
    return client


def _elapsed(make_calls):
    async def _run():
        start = time.monotonic()
        await asyncio.gather(*make_calls())
        return time.monotonic() - start

    return asyncio.run(_run())


def test_integration_and_oauth_status_reads_run_in_parallel(monkeypatch):
    monkeypatch.setattr(main, "supabase", _slow_supabase())
    main._oauth_tokens.clear()
    user = {"id": "u-speed"}

    took = _elapsed(lambda: [
        main.get_integration_status("shopify", current_user=user),
        main.get_integration_status("hotjar", current_user=user),
        main.oauth_provider_status("meta", current_user=user),
        main.oauth_provider_status("google", current_user=user),
    ])

    assert took < DELAY * 3, f"4 reads took {took:.2f}s; they are queuing"
