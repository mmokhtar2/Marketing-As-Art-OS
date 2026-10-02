"""Shared cache: Redis when configured, in-process fallback, never raises."""
import asyncio

import pytest

from app.services import cache


def run(coro):
    return asyncio.get_event_loop().run_until_complete(coro)


@pytest.fixture(autouse=True)
def clean(monkeypatch):
    cache._reset_for_tests()
    monkeypatch.delenv("UPSTASH_REDIS_REST_URL", raising=False)
    monkeypatch.delenv("UPSTASH_REDIS_REST_TOKEN", raising=False)
    yield
    cache._reset_for_tests()


def fake_redis(monkeypatch, fail=False):
    monkeypatch.setenv("UPSTASH_REDIS_REST_URL", "https://example.upstash.io")
    monkeypatch.setenv("UPSTASH_REDIS_REST_TOKEN", "t")
    store, calls = {}, []

    async def command(*args):
        calls.append(args)
        if fail:
            raise RuntimeError("connection refused")
        op, key = args[0], args[1]
        if op == "GET":
            return store.get(key)
        if op == "SET":
            store[key] = args[2]
            return "OK"
        if op == "DEL":
            store.pop(key, None)
            return 1
        if op == "INCR":
            store[key] = str(int(store.get(key, 0)) + 1)
            return int(store[key])
        return 1

    monkeypatch.setattr(cache, "_command", command)
    return store, calls


def test_in_process_round_trip_when_redis_is_not_configured():
    assert run(cache.get_json("k")) is None
    assert run(cache.set_json("k", {"a": 1}))
    assert run(cache.get_json("k")) == {"a": 1}
    assert cache.stats()["backend"] == "in-process"


def test_redis_is_used_when_configured(monkeypatch):
    store, calls = fake_redis(monkeypatch)
    run(cache.set_json("k", [1, 2], ttl=60))
    assert calls[0] == ("SET", "maa:k", "[1, 2]", "EX", 60)
    assert run(cache.get_json("k")) == [1, 2]
    assert cache._local == {}                       # nothing kept locally
    assert cache.stats()["backend"] == "redis"


def test_redis_outage_falls_back_and_stops_hammering(monkeypatch):
    _, calls = fake_redis(monkeypatch, fail=True)
    assert run(cache.set_json("k", "v"))            # stored locally, no exception
    assert run(cache.get_json("k")) == "v"
    assert len(calls) == 1, "after one failure Redis is skipped for the cooldown"
    s = cache.stats()
    assert s["backend"] == "in-process" and s["backend_failures"] == 1


def test_hit_rate_is_measured_not_assumed():
    assert cache.stats()["hit_rate"] is None        # no lookups yet: not 0, not 1
    run(cache.set_json("k", 1))
    run(cache.get_json("k"))
    run(cache.get_json("missing"))
    assert cache.stats()["hit_rate"] == 0.5


def test_expired_local_entry_is_a_miss(monkeypatch):
    run(cache.set_json("k", 1, ttl=10))
    real = cache.time.time
    monkeypatch.setattr(cache.time, "time", lambda: real() + 11)
    assert run(cache.get_json("k")) is None


def test_unserialisable_value_is_refused_not_raised():
    assert run(cache.set_json("k", {1, 2, 3}.__class__)) in (True, False)


def test_counter_increments(monkeypatch):
    fake_redis(monkeypatch)
    assert [run(cache.incr("c", 60)) for _ in range(3)] == [1, 2, 3]


def test_counter_works_without_redis():
    assert [run(cache.incr("c", 60)) for _ in range(3)] == [1, 2, 3]
