"""A run cancelled mid-engine gives its usage back (found live: 40 units stayed charged)."""
import asyncio
from types import SimpleNamespace

from starlette.requests import Request

from app.api import access_middleware as mw


def test_cancelled_run_releases_its_reservation(monkeypatch):
    released = []

    async def authorize(user, feature):
        return SimpleNamespace(allowed=True, reservation_id="r1", plan="pro")

    async def release(reservation_id):
        await asyncio.sleep(0.05)        # a real network write, which cancellation must not cut off
        released.append(reservation_id)

    monkeypatch.setattr(mw, "_enabled", lambda: True)
    monkeypatch.setattr(mw.access, "authorize", authorize)
    monkeypatch.setattr(mw.access, "release_usage", release)
    monkeypatch.setattr(mw.access, "feature_for_route", lambda m, p: "strategy")
    monkeypatch.setattr(mw.access, "route_requirements", lambda m, p: (None, False))
    monkeypatch.setattr(mw.access, "review_route_allowed", lambda p: True)
    monkeypatch.setattr("app.core.auth._verify_token", lambda t: {"id": "u"})

    async def engine(request):
        await asyncio.sleep(5)

    request = Request({"type": "http", "method": "POST", "path": "/api/strategy/generate", "query_string": b"",
                       "headers": [(b"authorization", b"Bearer t")], "client": ("1.1.1.1", 1)})

    async def go():
        task = asyncio.create_task(mw.AccessControlMiddleware(app=None).dispatch(request, engine))
        await asyncio.sleep(0.2)
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass
        await asyncio.sleep(0.2)

    asyncio.run(go())
    assert released == ["r1"]
