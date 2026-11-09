"""
/api/strategy/latest — read-back for an already-generated Strategy.

THE BUG (reported live during the Gymshark pilot test): generate_strategy
has always persisted every generated strategy to the `strategies` table
(main.py: db_insert_async("strategies", {..., "strategy_data": parsed, ...})),
but nothing ever exposed a way to read it back. Frontend's Strategy Engine
page kept the generated strategy ONLY in React component state with no
fetch on mount, so a page refresh or a later visit to /strategy-engine made
an already-generated strategy impossible to find even though it was sitting
in the database the whole time -- "cannot find/access a generated Strategy".

These tests exercise the new main.get_strategy_latest handler directly
(same pattern as test_resilience_fallback.py's `import main as m`), mocking
`main.supabase` so no network access is required, and assert:
  - a brand with a previously-generated strategy gets that exact strategy
    back, scoped to the caller's own user_id/brand_name.
  - a brand with nothing generated yet gets `{"strategy": None}`, never an
    error -- an honest empty state, not a crash.
  - a lookup failure (e.g. the DB call raising) degrades to the same honest
    `{"strategy": None}` rather than a 500.
"""
import asyncio

import main as m
from main import StrategyLatestRequest


class _FakeResult:
    def __init__(self, data):
        self.data = data


class _FakeQuery:
    def __init__(self, rows):
        self._rows = rows
        self._filters = {}

    def select(self, *_a, **_k):
        return self

    def eq(self, key, value):
        self._filters[key] = value
        return self

    def order(self, key, desc=False):
        self._order_key = key
        self._order_desc = desc
        return self

    def limit(self, n):
        self._limit = n
        return self

    def execute(self):
        matches = [
            r for r in self._rows
            if all(r.get(k) == v for k, v in self._filters.items())
        ]
        order_key = getattr(self, "_order_key", None)
        if order_key:
            matches.sort(key=lambda r: r.get(order_key), reverse=getattr(self, "_order_desc", False))
        limit = getattr(self, "_limit", None)
        if limit is not None:
            matches = matches[:limit]
        return _FakeResult(matches)


class _FakeTable:
    def __init__(self, rows):
        self._rows = rows

    def table(self, name):
        assert name == "strategies"
        return _FakeQuery(self._rows)


class _RaisingTable:
    def table(self, name):
        raise RuntimeError("db unavailable")


def _run(coro):
    return asyncio.run(coro)


def test_returns_the_most_recently_generated_strategy_for_this_brand(monkeypatch):
    rows = [
        {
            "user_id": "u1", "brand_name": "Gymshark",
            "strategy_data": {"strategy_title": "Older plan"},
            "created_at": "2026-11-01T00:00:00",
        },
        {
            "user_id": "u1", "brand_name": "Gymshark",
            "strategy_data": {"strategy_title": "Newest plan"},
            "created_at": "2026-11-09T00:00:00",
        },
        {
            # Different owner — must never leak across users.
            "user_id": "u2", "brand_name": "Gymshark",
            "strategy_data": {"strategy_title": "Someone else's plan"},
            "created_at": "2026-11-09T00:00:00",
        },
    ]
    monkeypatch.setattr(m, "supabase", _FakeTable(rows))

    result = _run(m.get_strategy_latest(
        StrategyLatestRequest(brand_name="Gymshark"),
        current_user={"id": "u1"},
    ))

    assert result["status"] == "SUCCESS"
    assert result["strategy"] == {"strategy_title": "Newest plan"}


def test_brand_with_no_generated_strategy_yet_returns_none_not_an_error(monkeypatch):
    monkeypatch.setattr(m, "supabase", _FakeTable([]))

    result = _run(m.get_strategy_latest(
        StrategyLatestRequest(brand_name="Brand New Co"),
        current_user={"id": "u1"},
    ))

    assert result == {"status": "SUCCESS", "strategy": None}


def test_lookup_failure_degrades_to_honest_none_instead_of_raising(monkeypatch):
    monkeypatch.setattr(m, "supabase", _RaisingTable())

    result = _run(m.get_strategy_latest(
        StrategyLatestRequest(brand_name="Gymshark"),
        current_user={"id": "u1"},
    ))

    assert result == {"status": "SUCCESS", "strategy": None}
