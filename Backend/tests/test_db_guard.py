"""Supabase HTTP guard (app/core/db_guard.py): timeouts, retry with backoff, metering and
eval-only write skipping. In-memory transports only: no network, no Supabase."""
import asyncio

import httpx
import pytest

from app.core import db_guard

URL = "https://stub.supabase.co"


@pytest.fixture(autouse=True)
def _guard(monkeypatch):
    db_guard.install()
    db_guard.reset()
    monkeypatch.setattr(db_guard, "_sleep", lambda s: None)
    monkeypatch.setenv("MAA_EVAL_MODE", "")
    for k in ("SUPABASE_HTTP_RETRIES", "SUPABASE_HTTP_READ_TIMEOUT"):
        monkeypatch.delenv(k, raising=False)
    yield
    db_guard.reset()


def _client(handler):
    return httpx.Client(transport=httpx.MockTransport(handler), timeout=120)


def test_get_read_timeout_is_retried_then_succeeds():
    calls = []

    def h(req):
        calls.append(req)
        if len(calls) < 3:
            raise httpx.ReadTimeout("slow", request=req)
        return httpx.Response(200, json=[{"id": 1}], request=req)

    r = _client(h).get(f"{URL}/rest/v1/brands?select=id")
    assert r.status_code == 200 and len(calls) == 3
    snap = db_guard.snapshot()
    assert snap["retries"] == 2 and snap["reads"] == 1


def test_get_gives_up_after_the_retries_and_the_timeout_is_raised_not_hidden():
    n = []

    def h(req):
        n.append(1)
        raise httpx.ReadTimeout("slow", request=req)

    with pytest.raises(httpx.ReadTimeout):
        _client(h).get(f"{URL}/rest/v1/brands")
    assert len(n) == 3                      # 1 + 2 retries
    assert db_guard.snapshot()["timeouts"] == 1


def test_a_write_is_never_repeated_after_an_unanswered_request():
    n = []

    def h(req):
        n.append(1)
        raise httpx.ReadTimeout("slow", request=req)

    with pytest.raises(httpx.ReadTimeout):
        _client(h).post(f"{URL}/rest/v1/logs", json={"a": 1})
    assert len(n) == 1                      # could have been written: sent once


def test_a_write_is_retried_when_the_connection_never_opened():
    n = []

    def h(req):
        n.append(1)
        if len(n) == 1:
            raise httpx.ConnectTimeout("no route", request=req)
        return httpx.Response(201, json=[{"a": 1}], request=req)

    assert _client(h).post(f"{URL}/rest/v1/logs", json={"a": 1}).status_code == 201
    assert len(n) == 2


def test_gateway_errors_are_retried_for_reads_only():
    codes = iter([522, 522, 200])
    r = _client(lambda req: httpx.Response(next(codes), json=[], request=req)).get(f"{URL}/rest/v1/brands")
    assert r.status_code == 200
    w = _client(lambda req: httpx.Response(522, request=req)).post(f"{URL}/rest/v1/logs", json={})
    assert w.status_code == 522              # returned as the error it is, once


def test_timeouts_are_capped_but_a_shorter_caller_timeout_is_kept(monkeypatch):
    seen = []

    def h(req):
        seen.append(req.extensions["timeout"])
        return httpx.Response(200, json=[], request=req)

    c = _client(h)
    c.get(f"{URL}/rest/v1/brands")
    assert seen[0]["read"] == 20 and seen[0]["connect"] == 5
    httpx.Client(transport=httpx.MockTransport(h), timeout=3).get(f"{URL}/rest/v1/brands")
    assert seen[1]["read"] == 3
    monkeypatch.setenv("SUPABASE_HTTP_READ_TIMEOUT", "7")
    c.get(f"{URL}/rest/v1/brands")
    assert seen[2]["read"] == 7


def test_other_hosts_are_left_alone():
    n = []

    def h(req):
        n.append(req.extensions["timeout"]["read"])
        raise httpx.ReadTimeout("slow", request=req)

    with pytest.raises(httpx.ReadTimeout):
        _client(h).get("https://integrate.api.nvidia.com/v1/models")
    assert n == [120]                        # one attempt, timeout untouched
    assert db_guard.snapshot()["reads"] == 0


def test_meter_counts_reads_writes_rows_and_auth():
    def h(req):
        if req.method == "POST":
            return httpx.Response(201, json=[{"i": 1}, {"i": 2}], request=req)
        return httpx.Response(200, json=[], request=req)

    c = _client(h)
    c.get(f"{URL}/rest/v1/brands")
    c.get(f"{URL}/auth/v1/user")
    c.post(f"{URL}/rest/v1/logs", json=[{"i": 1}, {"i": 2}])
    s = db_guard.snapshot()
    assert (s["reads"], s["auth_calls"], s["write_calls"], s["rows_written"]) == (1, 1, 1, 2)
    assert s["by_table"]["write_calls POST logs"] == 1


def _writes_sent(monkeypatch, eval_mode, in_probe, method="POST", table="logs"):
    monkeypatch.setenv("MAA_EVAL_MODE", "1" if eval_mode else "")
    sent = []

    def h(req):
        sent.append(req)
        return httpx.Response(201, json=[{"real": True}], request=req)

    def go():
        return _client(h).request(method, f"{URL}/rest/v1/{table}", json={"a": 1})

    if in_probe:
        with db_guard.probe_scope():
            r = go()
    else:
        r = go()
    return r, sent


def test_writes_are_sent_normally_in_production_even_inside_a_probe_scope(monkeypatch):
    r, sent = _writes_sent(monkeypatch, eval_mode=False, in_probe=True)
    assert len(sent) == 1 and r.json() == [{"real": True}]


def test_writes_are_sent_in_eval_mode_when_the_request_is_not_a_fault_probe(monkeypatch):
    r, sent = _writes_sent(monkeypatch, eval_mode=True, in_probe=False)
    assert len(sent) == 1 and r.json() == [{"real": True}]


def test_fault_probe_writes_are_answered_locally_in_eval_mode(monkeypatch):
    r, sent = _writes_sent(monkeypatch, eval_mode=True, in_probe=True)
    assert sent == [] and r.status_code == 201 and r.json() == [{"a": 1}]
    s = db_guard.snapshot()
    assert s["skipped_writes"] == 1 and s["write_calls"] == 0 and s["rows_written"] == 0


def test_fault_probe_reads_are_still_sent(monkeypatch):
    monkeypatch.setenv("MAA_EVAL_MODE", "1")
    sent = []

    def h(req):
        sent.append(req)
        return httpx.Response(200, json=[], request=req)

    with db_guard.probe_scope():
        _client(h).get(f"{URL}/rest/v1/brands")
    assert len(sent) == 1


def test_creating_a_missing_brand_row_is_never_skipped(monkeypatch):
    _, sent = _writes_sent(monkeypatch, eval_mode=True, in_probe=True, table="brands")
    assert len(sent) == 1
    _, sent = _writes_sent(monkeypatch, eval_mode=True, in_probe=True, method="PATCH", table="brands")
    assert sent == []                        # the profile save is skipped


def test_async_client_gets_the_same_retry(monkeypatch):
    n = []

    async def _no_sleep(_):
        return None

    monkeypatch.setattr(db_guard, "_asleep", _no_sleep)

    def h(req):
        n.append(1)
        if len(n) == 1:
            raise httpx.ReadTimeout("slow", request=req)
        return httpx.Response(200, json=[], request=req)

    async def go():
        async with httpx.AsyncClient(transport=httpx.MockTransport(h)) as c:
            return await c.get(f"{URL}/rest/v1/brands")

    assert asyncio.run(go()).status_code == 200 and len(n) == 2
