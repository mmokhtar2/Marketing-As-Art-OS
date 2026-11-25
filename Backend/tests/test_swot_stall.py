"""swot-stall: /api/swot/analyze must always answer within its budget.

Production evidence: the request logged auth and usage_events, then nothing (no provider call, no response). The
steps before the first provider call (brand lookup, profile load/save, previous-result read, competitor pages) all ran
on the shared 16-thread executor with no timeout, and the database client's own timeout was 120 s.

Every test here makes ONE of those steps hang and asserts the route still returns the previous valid result, or a
friendly retryable 503, inside the shortened budget. Never a raw 504, never a hang.
"""
import asyncio
import json
import threading
import time

import pytest
from fastapi import HTTPException

from tests._route_harness import BRAND_IDS, Fakes, USERS, HARBOUR_CTX, main, run
from tests.test_sony_pilot import BRANDS, ChatStub, reply
from tests._swot_fixture import complete as _complete_swot

BUDGET, FALLBACK = 3.0, 1.0           # route cut-off = 2.0 s
HANG = 30.0


@pytest.fixture(autouse=True)
def _short_budget(monkeypatch):
    monkeypatch.setattr(main, "SWOT_REQUEST_BUDGET", BUDGET)
    monkeypatch.setattr(main, "_SWOT_PREV_FALLBACK_SECS", FALLBACK)


def _request(key="legal"):
    b = BRANDS[key]
    return main.SWOTRequest(brand_name=b["brand"], industry=b["industry"], competitors=b["competitors"]), b


def _hang(*a, **k):
    async def _h():
        await asyncio.sleep(HANG)
    return _h()


def _call(monkeypatch, key="legal", prev=None, chat=None):
    fakes = Fakes(monkeypatch, contexts={BRAND_IDS[BRANDS[key]["user"]["id"]]: dict(BRANDS[key]["ctx"])})
    monkeypatch.setattr(main, "chat_with_fallback", chat or ChatStub(reply(key, "a")))
    req, b = _request(key)

    async def _prev(*a, **k):
        return json.loads(json.dumps(prev)) if prev else None
    monkeypatch.setattr(main, "_swot_previous_valid", _prev)
    return req, b, fakes


def _timed(coro):
    t0 = time.monotonic()
    try:
        return run(coro), time.monotonic() - t0
    except HTTPException as e:
        return e, time.monotonic() - t0


# ── the bounded database helper ───────────────────────────────────────────────
def test_db_call_gives_up_and_returns_the_default():
    ev = threading.Event()
    t0 = time.monotonic()
    out = run(main._db_call(lambda: ev.wait(5), timeout=0.2, default="DEFAULT", what="test"))
    ev.set()
    assert out == "DEFAULT" and time.monotonic() - t0 < 1.5


def test_db_call_swallows_an_error_into_the_default():
    def boom():
        raise RuntimeError("secret-looking detail")
    assert run(main._db_call(boom, default=[], what="test")) == []


def test_database_calls_do_not_queue_behind_provider_calls():
    # Saturate the LLM pool with blocked threads, as slow provider calls do; a database call must still complete.
    gate = threading.Event()
    blockers = [main._executor.submit(gate.wait, 10) for _ in range(40)]
    try:
        t0 = time.monotonic()
        assert run(main._db_call(lambda: "ok", timeout=2.0, default="stuck", what="test")) == "ok"
        assert time.monotonic() - t0 < 1.5
    finally:
        gate.set()
        for b in blockers:
            b.result(timeout=15)


def test_supabase_client_timeout_is_not_the_120s_library_default():
    assert main.DB_CALL_TIMEOUT_SECS <= 15
    assert main.DB_STEP_TIMEOUT_SECS <= 10
    t = main.supabase.postgrest.session.timeout
    assert getattr(t, "read", t) is not None and float(getattr(t, "read", t)) <= 15


# ── every pre-generation step, hung in turn ───────────────────────────────────
@pytest.mark.parametrize("step", ["_get_or_create_brand_id", "_load_brand_profile", "_save_brand_profile",
                                  "_swot_previous_valid", "_fetch_public_page_text"])
def test_a_hung_step_with_no_previous_result_gives_a_friendly_retry_not_a_504(monkeypatch, step):
    req, b, _ = _call(monkeypatch)
    monkeypatch.setattr(main, step, _hang)
    monkeypatch.setattr(main, "_swot_previous_valid", lambda *a, **k: _hang() if step == "_swot_previous_valid" else _none())
    out, took = _timed(main.swot_analyze(req, current_user=b["user"]))
    if isinstance(out, HTTPException):
        assert out.status_code == 503, out.status_code          # never 504
        assert out.detail["retry"] is True and out.detail["message"]
        assert "Traceback" not in json.dumps(out.detail)
    assert took < BUDGET + 1.0, f"{step}: took {took:.1f}s"


async def _none():
    return None


@pytest.mark.parametrize("step", ["_get_or_create_brand_id", "_load_brand_profile", "_save_brand_profile"])
def test_a_hung_step_returns_the_previous_valid_result_with_the_calm_note(monkeypatch, step):
    prev = _complete_swot(reply("legal", "a"), "Harbour & Finch Legal")
    req, b, _ = _call(monkeypatch, prev=prev)
    monkeypatch.setattr(main, step, _hang)
    out, took = _timed(main.swot_analyze(req, current_user=b["user"]))
    assert not isinstance(out, HTTPException), getattr(out, "detail", None)
    assert out["success"] is True and out["kept_previous"] is True and out["notice"]
    assert out["data"]["kept_previous"] is True
    assert took < BUDGET + 1.0


def test_hang_while_reading_the_previous_result_still_answers_in_budget(monkeypatch):
    req, b, _ = _call(monkeypatch)
    calls = {"n": 0}

    async def _prev(*a, **k):
        calls["n"] += 1
        if calls["n"] == 1:
            await asyncio.sleep(HANG)              # the first read stalls; the last-chance read (short) succeeds
        return _complete_swot(reply("legal", "a"), "Harbour & Finch Legal")
    monkeypatch.setattr(main, "_swot_previous_valid", _prev)
    out, took = _timed(main.swot_analyze(req, current_user=b["user"]))
    assert not isinstance(out, HTTPException) and out["kept_previous"] is True
    assert took < BUDGET + 1.0


def test_competitor_pages_that_never_answer_are_cut_off(monkeypatch):
    monkeypatch.setattr(main, "_COMPETITOR_FETCH_SECS", 0.3)
    fakes_req, b, fakes = _call(monkeypatch)
    monkeypatch.setattr(main, "_fetch_public_page_text", _hang)
    monkeypatch.setattr(main, "SWOT_REQUEST_BUDGET", 75.0)
    monkeypatch.setattr(main, "_SWOT_PREV_FALLBACK_SECS", 4.0)
    out, took = _timed(main.swot_analyze(fakes_req, current_user=b["user"]))
    assert not isinstance(out, HTTPException), getattr(out, "detail", None)
    assert out["success"] is True and took < 20
    prov = out["data"]["research_provenance"]
    assert prov and not any(p["fetched"] for p in prov)


def test_a_slow_save_does_not_hold_up_a_finished_analysis(monkeypatch):
    req, b, _ = _call(monkeypatch)
    monkeypatch.setattr(main, "SWOT_REQUEST_BUDGET", 75.0)
    monkeypatch.setattr(main, "_SWOT_PREV_FALLBACK_SECS", 4.0)
    monkeypatch.setattr(main, "DB_STEP_TIMEOUT_SECS", 0.4)
    gate = threading.Event()
    monkeypatch.setattr(main, "supabase_request", lambda *a, **k: gate.wait(10))
    out, took = _timed(main.swot_analyze(req, current_user=b["user"]))
    gate.set()
    assert not isinstance(out, HTTPException), getattr(out, "detail", None)
    assert out["success"] is True and took < 15


def test_ownership_check_that_cannot_complete_refuses_instead_of_allowing(monkeypatch):
    class _Slow:
        def table(self, *a):
            return self

        def select(self, *a):
            return self

        def eq(self, *a):
            return self

        def limit(self, *a):
            return self

        def execute(self):
            time.sleep(3)

    monkeypatch.setattr(main, "supabase", _Slow())
    monkeypatch.setattr(main, "DB_STEP_TIMEOUT_SECS", 0.3)
    with pytest.raises(HTTPException) as e:
        run(main._verify_brand_owner("brand-x", {"id": "owner-x"}))
    assert e.value.status_code == 503 and e.value.detail["retry"] is True


def test_previous_result_lookup_without_a_brand_id_is_still_scoped_to_the_caller(monkeypatch):
    seen = {}

    def _req(method, q, payload=None):
        seen["q"] = q
        return []
    monkeypatch.setattr(main, "supabase_request", _req)
    run(main._swot_previous_valid(None, "owner-law", [], None))
    assert "user_id=eq.owner-law" in seen["q"] and "swot_history" in seen["q"]
