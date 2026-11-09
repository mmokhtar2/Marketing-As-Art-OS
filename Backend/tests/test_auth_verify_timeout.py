"""
Live-testing incident (2026-11-09): 504 on POST /api/audience/personas
while the user was pilot-testing Gymshark (brand_id
b84f3c7a-91d2-4e89-b210-6c9a3f5a1101) during Round 2 remediation.

THE GAP: /api/audience/personas's own generation call
(`chat_with_fallback`, main.py) was already fixed earlier the same day to
race every provider/model in one asyncio.gather bounded by
per_call_timeout -- so it cannot itself hang past ~25s. But EVERY
authenticated route, including this one, first runs through
`Depends(get_current_user)` (app/core/auth.py), which called the
module-level `_verify_token()` directly from an `async def` dependency.
`_verify_token()` makes a real, synchronous network call to Supabase's
/auth/v1/user endpoint (or a sync DB lookup on the API-key path) -- never
wrapped in `run_in_executor`, never bounded by a timeout.

This app runs as a single uvicorn worker on one asyncio event loop
(Backend/render.yaml: `uvicorn main:app --host 0.0.0.0 --port $PORT`, no
--workers). A synchronous call made directly inside a coroutine freezes
that ONE process -- every other in-flight request, on every route,
including a concurrent request's own already-bounded generation call --
for as long as the blocking call takes. get_current_user alone gates 140+
routes in main.py plus dozens more under app/api, so a slow or
momentarily-hanging Supabase Auth response under concurrent load (exactly
what live pilot testing produces) could stall or time out a completely
unrelated request, such as the audience-personas generation itself, even
though that endpoint's own LLM-call path was never the thing that hung.

THIS FILE proves the fix: _verify_token_async() moves the blocking call
onto a dedicated thread pool with an explicit timeout
(_AUTH_VERIFY_TIMEOUT), so (1) a slow/hanging Supabase Auth call degrades
to an honest 503 within that bound instead of hanging indefinitely, and
(2) -- the actually load-bearing assertion -- the event loop stays free to
run other coroutines WHILE that blocking call is in flight, proving this
can no longer freeze the one process every concurrent request shares.
"""
import asyncio
import time

import pytest

from fastapi import HTTPException

from app.core import auth as auth_module


def _unique_token(tag: str) -> str:
    # A fresh token string per test so no run can hit another run's
    # _TOKEN_CACHE entry.
    return f"test-token-{tag}-{time.monotonic_ns()}"


def test_verify_token_async_times_out_honestly_instead_of_hanging(monkeypatch):
    """A Supabase auth call that never returns must still produce a bounded,
    honest failure -- not a hang that freezes the shared event loop."""

    def _hanging_verify(token: str):
        # Simulate a genuinely slow/hung Supabase /auth/v1/user call. Real
        # synchronous time.sleep(), same failure mode a slow upstream
        # network call produces -- not an asyncio-level mock that would
        # hide a missing run_in_executor.
        time.sleep(2.0)
        return {"id": "should-never-be-reached"}

    monkeypatch.setattr(auth_module, "_verify_token", _hanging_verify)
    monkeypatch.setattr(auth_module, "_AUTH_VERIFY_TIMEOUT", 0.3)

    async def _run():
        start = time.monotonic()
        with pytest.raises(HTTPException) as exc_info:
            await auth_module._verify_token_async(_unique_token("hang"))
        elapsed = time.monotonic() - start
        return exc_info.value, elapsed

    exc, elapsed = asyncio.run(_run())
    assert exc.status_code == 503
    # Bounded by _AUTH_VERIFY_TIMEOUT (0.3s), not by the hung call's 2s sleep.
    assert elapsed < 1.0, f"took {elapsed:.2f}s -- timeout did not bound the call"


def test_verify_token_async_does_not_block_the_event_loop(monkeypatch):
    """The load-bearing regression check: while one request's auth check is
    blocked on a slow Supabase call, a concurrent request on the same
    process must still make progress. Before the fix, _verify_token() ran
    synchronously inline in the coroutine and froze the whole loop, so the
    'other' coroutine below could not even start until the slow call
    finished."""

    def _slow_verify(token: str):
        time.sleep(1.0)
        return {"id": "u-slow"}

    monkeypatch.setattr(auth_module, "_verify_token", _slow_verify)
    monkeypatch.setattr(auth_module, "_AUTH_VERIFY_TIMEOUT", 5.0)

    async def _run():
        other_finished_at = {}

        async def _unrelated_request():
            # Stands in for a concurrent, otherwise-unrelated request (e.g.
            # the audience-personas generation call) that should be free
            # to make progress on the shared event loop.
            await asyncio.sleep(0.05)
            other_finished_at["t"] = time.monotonic()

        start = time.monotonic()
        slow_auth_task = asyncio.create_task(
            auth_module._verify_token_async(_unique_token("slow"))
        )
        other_task = asyncio.create_task(_unrelated_request())

        await other_task
        other_elapsed = other_finished_at["t"] - start

        result = await slow_auth_task
        return other_elapsed, result

    other_elapsed, result = asyncio.run(_run())
    # The unrelated coroutine (sleep 0.05s) must finish fast, proving the
    # event loop was never frozen by the concurrent 1s blocking auth call.
    assert other_elapsed < 0.5, (
        f"unrelated coroutine took {other_elapsed:.2f}s -- the event loop "
        "was blocked by the auth verification call"
    )
    assert result["id"] == "u-slow"


def test_verify_token_async_cache_hit_is_synchronous(monkeypatch):
    """A cached token must resolve without touching the thread pool at all
    (no behavior change for the common, already-fast path)."""
    token = _unique_token("cached")
    auth_module._TOKEN_CACHE[token] = (time.time() + 60.0, {"id": "u-cached"})

    def _should_not_be_called(_token: str):
        raise AssertionError("_verify_token should not run on a cache hit")

    monkeypatch.setattr(auth_module, "_verify_token", _should_not_be_called)

    result = asyncio.run(auth_module._verify_token_async(token))
    assert result["id"] == "u-cached"
