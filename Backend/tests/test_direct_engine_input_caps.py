"""Direct calls to metered engine routes get the same length cap as /api/jobs,
and a rejected input is refused BEFORE any usage is reserved (so never charged)."""
import asyncio
from types import SimpleNamespace

import httpx
from fastapi import FastAPI, Request

from app.api import access_middleware as mw
from app.services import access
from app.services.input_caps import MAX_BODY_BYTES, UNCAPPED_FEATURES

RESERVED, RAN = [], []


def _app(monkeypatch):
    RESERVED.clear()
    RAN.clear()

    async def authorize(user, feature):
        RESERVED.append(feature)                       # the reservation is made here
        return SimpleNamespace(allowed=True, reservation_id="r1", plan="pro")

    async def release(reservation_id):
        pass

    monkeypatch.setattr(mw, "_enabled", lambda: True)
    monkeypatch.setattr(mw.access, "authorize", authorize)
    monkeypatch.setattr(mw.access, "release_usage", release)
    monkeypatch.setattr(mw.access, "route_requirements", lambda m, p: (None, False))
    monkeypatch.setattr(mw.access, "review_route_allowed", lambda p: True)
    monkeypatch.setattr("app.core.auth._verify_token", lambda t: {"id": "u"})

    app = FastAPI()
    app.add_middleware(mw.AccessControlMiddleware)

    async def echo(request: Request):
        RAN.append(await request.json())               # the route must still receive the full body
        return {"status": "SUCCESS"}

    # one route per metered feature we exercise
    for path in ("/api/strategy/generate", "/api/intelligence/analyze", "/api/market-opportunity/analyze",
                 "/api/swot/analyze", "/api/content/generate", "/api/image/generate", "/api/chat/message"):
        app.post(path)(echo)
    return app


def _post(app, path, body=None, **kw):
    async def go():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://t",
                                     headers={"authorization": "Bearer t"}) as c:
            return await c.post(path, json=body, **kw)
    return asyncio.run(go())


def test_over_long_name_on_a_direct_route_is_422_and_never_reserved(monkeypatch):
    app = _app(monkeypatch)
    for path, body in [
        ("/api/strategy/generate", {"brand_name": "X" * 3000}),
        ("/api/intelligence/analyze", {"market_segment": "I" * 201}),
        ("/api/market-opportunity/analyze", {"inputs": {"market": "M" * 5000}}),
        ("/api/swot/analyze", {"goal": "G" * 2001}),
        ("/api/content/generate", {"topics": ["ok", "T" * 2001]}),
    ]:
        r = _post(app, path, body)
        assert r.status_code == 422, path
        d = r.json()["detail"]
        assert d["error"] == "input_too_long" and d["retry"] is False and "characters" in d["message"], path
    assert RESERVED == [] and RAN == []                # nothing reserved, nothing run, nothing charged


def test_inputs_at_the_cap_pass_reserve_once_and_reach_the_route_intact(monkeypatch):
    app = _app(monkeypatch)
    body = {"brand_name": "X" * 200, "goal": "Y" * 2000, "n": 3}
    r = _post(app, "/api/strategy/generate", body)
    assert r.status_code == 200
    assert RESERVED == ["strategy"] and RAN == [body]  # body survived the middleware read


def test_oversized_body_is_refused_before_reserving(monkeypatch):
    app = _app(monkeypatch)
    r = _post(app, "/api/strategy/generate", {"notes": ["a" * 1000] * 600})   # > MAX_BODY_BYTES
    assert r.status_code == 422 and r.json()["detail"]["error"] == "input_too_long"
    assert RESERVED == []


def test_free_form_features_are_not_capped(monkeypatch):
    app = _app(monkeypatch)
    big = {"prompt": "z" * 10_000}
    assert _post(app, "/api/image/generate", big).status_code == 200
    assert _post(app, "/api/chat/message", big).status_code == 200
    assert RESERVED == ["image", "chat"]


def test_the_uncapped_set_is_a_deliberate_list():
    """A feature added to the route table is capped unless someone adds it here on purpose."""
    features = {f for _, _, f in access.ROUTE_FEATURES}
    assert UNCAPPED_FEATURES <= features
    assert UNCAPPED_FEATURES == {"image", "vision", "brand_vision", "voice", "chat", "neural_api", "google_ai"}
    assert MAX_BODY_BYTES >= 400_000                   # 200 items x 2000 chars must still fit
