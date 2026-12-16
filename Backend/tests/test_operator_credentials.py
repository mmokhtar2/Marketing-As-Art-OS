"""Routes that act with the operator's own Google, WhatsApp or email credentials are for administrators only.
Any signed-up account could read the operator's contacts, calendar and sheets and send from its number."""
import asyncio
import inspect

import pytest

from app.api.ops import require_admin
from app.api.v1.google_apis import router


def _deps(node):
    for d in node.dependencies:
        yield d.call
        yield from _deps(d)


def _operator_routes():
    import main
    routes = [r for r in router.routes if "_refresh_token()" in inspect.getsource(r.endpoint)]
    routes += [r for r in router.routes if r.path == "/api/google/status"]
    routes += [r for r in main.app.routes if getattr(r, "path", "") in (
        "/api/whatsapp/send", "/api/email/send", "/api/email/domain/records")]
    return routes


def test_every_operator_credential_route_requires_an_admin():
    routes = _operator_routes()
    assert len(routes) >= 20
    assert [r.path for r in routes if require_admin not in set(_deps(r.dependant))] == []


def test_status_names_no_project_key_or_quota():
    from app.api.v1 import google_apis
    out = asyncio.run(google_apis.google_apis_status())
    assert set(out) == {"status", "timestamp"} and out["status"] in ("OK", "degraded")


@pytest.mark.parametrize("admin, sent", [(False, 0), (True, 1)])
def test_nurture_uses_the_operator_number_only_for_operator_brands(monkeypatch, admin, sent):
    from app.services import nurture_service

    async def owner_is_operator(_brand_id):
        return admin

    calls = []

    async def send(to, text, **_k):
        calls.append(to)
        return {"success": True}

    monkeypatch.setattr(nurture_service, "_owner_is_operator", owner_is_operator)
    asyncio.run(nurture_service._send_nurture_whatsapp("b1", "+9710000000", "hi", send))
    assert len(calls) == sent
