"""
Live-found bug (Round 3): Vision Lab's "Generate creative" action calls
/api/image/generate, which proxies to NVIDIA's build.nvidia.com NIM "genai"
endpoint for black-forest-labs/flux.1-dev. That request body hardcoded
`"mode": ""`. NVIDIA validates `mode` as a Pydantic literal restricted to
'base' | 'canny' | 'depth' -- an empty string is not one of them, so EVERY
call 422'd on NVIDIA's side:

    {"detail":[{"type":"literal_error","loc":["body","mode"],
                 "msg":"Input should be 'base', 'canny' or 'depth'",
                 "input":"","ctx":{"expected":"'base', 'canny' or 'depth'"}}]}

and generate_image's `if response.status_code != 200: raise HTTPException(
status_code=response.status_code, detail=response.text)` branch passed that
raw NVIDIA error straight through as our own response -- exactly what the
user saw live: "Creative generation failed: {...literal_error...}". This
was a 100% failure rate (every call sent the same hardcoded "", regardless
of request contents), reported live right after Vision Lab's analysis step
(already fixed) succeeded, as "Visual Lab generates [an analysis] result
but then no follow-up creative" -- the follow-up creative
generation step was the one silently failing every time.

We never send a control image (`"image": ""` is also hardcoded), so this is
plain text-to-image with no ControlNet guidance -- "base" is the only mode
that matches what the request actually asks for.
"""
import asyncio
import json as _json
import os

import httpx
import pytest

os.environ.setdefault("SUPABASE_URL", "https://stub.supabase.co")
os.environ.setdefault("SUPABASE_SECRET_KEY", "stub")
os.environ.setdefault("NVIDIA_API_KEY", "stub")
os.environ.setdefault("NEXT_PUBLIC_SUPABASE_URL", "https://stub.supabase.co")
os.environ.setdefault("NEXT_PUBLIC_SUPABASE_ANON_KEY", "stub")
os.environ.setdefault("DODO_PAYMENTS_API_KEY", "stub")
os.environ.setdefault("DODO_PAYMENTS_WEBHOOK_SECRET", "stub")

main = pytest.importorskip(
    "main", reason="main.py runtime deps (fastapi/openai/supabase) not installed here")


_RealAsyncClient = httpx.AsyncClient  # captured before any test patches it

import base64  # noqa: E402

# A real 8x8 PNG: the route verifies that the provider returned an image.
_PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFElEQVR4nGM0TpvJgA0wYRUdtBIA804BQrUl5/kAAAAASUVORK5CYII="


@pytest.fixture(autouse=True)
def _image_generation_on(monkeypatch):
    """These tests exercise the /api/image/generate route itself. The route answers 503 while IMAGE_GENERATION_ENABLED
    is off (its default, see tests/test_image_generation_flag.py), so they run with it on."""
    monkeypatch.setenv("IMAGE_GENERATION_ENABLED", "1")


def _mock_async_client_factory(handler):
    """generate_image constructs `httpx.AsyncClient(timeout=65.0)` itself
    (no injectable client param) -- patch the class so that construction
    returns a MockTransport-backed client instead, ignoring whatever
    args/kwargs (e.g. timeout=) the real call passes. Uses the ORIGINAL
    class captured above, not `httpx.AsyncClient` -- main.py's `httpx` is
    the same module object as this file's, so patching `main.httpx.AsyncClient`
    patches it globally, and calling `httpx.AsyncClient(...)` from inside
    this factory would recurse into itself."""
    def _factory(*args, **kwargs):
        return _RealAsyncClient(transport=httpx.MockTransport(handler))
    return _factory


def test_image_generate_sends_mode_base_not_empty_string(monkeypatch):
    seen = {}

    def handler(request):
        seen["body"] = _json.loads(request.content)
        return httpx.Response(200, json={"artifacts": [{"base64": _PNG_B64}]})

    monkeypatch.setattr(main.httpx, "AsyncClient", _mock_async_client_factory(handler))

    req = main.ImageGenerationRequest(prompt="a red running sneaker", brand_name="Acme")
    result = asyncio.run(main.generate_image(req, current_user={"id": "user-1"}))

    assert seen["body"]["mode"] == "base", (
        f"mode={seen['body'].get('mode')!r} -- NVIDIA's genai endpoint rejects "
        f"anything other than 'base'/'canny'/'depth' and we never send a "
        f"control image, so this must be 'base'"
    )
    assert result["status"] == "SUCCESS"
    # W6: the route now decodes the provider's bytes (to prove an image came
    # back) and re-encodes them as PNG, so the payload is an image, not an echo.
    assert base64.b64decode(result["image_base64"])[1:4] == b"PNG"


def test_image_generate_never_sends_an_empty_mode_string(monkeypatch):
    """Direct regression guard for the exact reported live failure: this
    must never again regress to the literal empty string that NVIDIA's API
    rejects outright on every call."""
    seen = {}

    def handler(request):
        seen["body"] = _json.loads(request.content)
        return httpx.Response(200, json={"artifacts": [{"base64": _PNG_B64}]})

    monkeypatch.setattr(main.httpx, "AsyncClient", _mock_async_client_factory(handler))

    req = main.ImageGenerationRequest(prompt="a blue yoga mat")
    asyncio.run(main.generate_image(req, current_user={"id": "user-1"}))

    assert seen["body"]["mode"] != "", "mode must never be sent as an empty string"
    assert seen["body"]["mode"] in ("base", "canny", "depth")


def test_image_generate_never_sends_an_image_field_in_base_mode(monkeypatch):
    """Second live bug, found by re-testing after the `mode` fix shipped:
    NVIDIA's schema types `image` as `["string", "null"]`, never
    documenting "" as valid, and rejects it outright when `mode` is "base"
    -- {"detail":"Image input is not supported in the base mode"}. Since
    we never have a control image to send, `image` must be OMITTED from
    the request body entirely (NVIDIA's schema also sets
    additionalProperties: false, so stray keys are a real risk, not just a
    stylistic one)."""
    seen = {}

    def handler(request):
        seen["body"] = _json.loads(request.content)
        return httpx.Response(200, json={"artifacts": [{"base64": _PNG_B64}]})

    monkeypatch.setattr(main.httpx, "AsyncClient", _mock_async_client_factory(handler))

    req = main.ImageGenerationRequest(prompt="a blue yoga mat")
    asyncio.run(main.generate_image(req, current_user={"id": "user-1"}))

    assert "image" not in seen["body"], (
        f"body={seen['body']!r} -- 'image' must be omitted entirely in base "
        f"mode, not sent as '' or null"
    )


def test_image_generate_other_httpx_transport_errors_are_a_friendly_502_not_a_raw_500(monkeypatch):
    """Any httpx transport failure OTHER than a timeout (connection reset,
    protocol error, DNS, pool exhaustion) must also get an honest,
    retry-able message instead of falling through to the generic
    except-Exception branch's raw "Internal server error". httpx.HTTPError
    is the base class for every httpx request/transport exception."""
    import unittest.mock as mock

    def handler(request):
        raise httpx.ConnectError("connection reset by peer", request=request)

    req = main.ImageGenerationRequest(prompt="a tennis racket")

    async def _run():
        with mock.patch.object(
            main.httpx, "AsyncClient", _mock_async_client_factory(handler)
        ):
            with pytest.raises(Exception) as exc_info:
                await main.generate_image(req, current_user={"id": "user-1"})
            return exc_info.value

    exc = asyncio.run(_run())
    assert getattr(exc, "status_code", None) == 502, (
        f"got {exc!r} -- a non-timeout httpx transport error must surface as "
        f"a friendly 502, not a raw 500"
    )
    assert "internal server error" not in str(getattr(exc, "detail", "")).lower()


def test_image_generate_slow_nvidia_response_is_a_friendly_504_not_a_raw_500(monkeypatch):
    """Third live bug, found by re-testing after the mode/image fixes
    shipped: "Creative generation failed: Internal Server Error" with none
    of the earlier diagnostic detail. Flux at 30 steps routinely took long
    enough to hit the client's own `timeout=` budget, which makes httpx
    raise `httpx.TimeoutException` (e.g. ReadTimeout) -- NOT a subclass of
    `asyncio.TimeoutError` (httpx deliberately does not inherit from it).
    The `except asyncio.TimeoutError` handler therefore never caught a slow
    NVIDIA response and it fell through to the generic except-Exception
    branch, producing a useless raw 500 instead of the intended, honest
    "Image generation timed out." 504."""
    import unittest.mock as mock

    def handler(request):
        raise httpx.ReadTimeout("timed out waiting for NVIDIA", request=request)

    req = main.ImageGenerationRequest(prompt="a tennis racket")

    async def _run():
        with mock.patch.object(
            main.httpx, "AsyncClient", _mock_async_client_factory(handler)
        ):
            with pytest.raises(Exception) as exc_info:
                await main.generate_image(req, current_user={"id": "user-1"})
            return exc_info.value

    exc = asyncio.run(_run())
    assert getattr(exc, "status_code", None) == 504, (
        f"got {exc!r} -- a slow NVIDIA response must surface as the friendly "
        f"504 'Image generation timed out.', not a raw 500"
    )
    assert "timed out" in str(getattr(exc, "detail", "")).lower()


def test_image_generate_surfaces_a_genuine_upstream_failure_with_its_status_code():
    """Sanity check this fix didn't touch the (already-correct) handling of
    a real upstream failure -- a non-200 from NVIDIA still propagates with
    its own status code, not flattened to a generic 500."""
    import unittest.mock as mock

    def handler(request):
        return httpx.Response(503, text="service unavailable")

    req = main.ImageGenerationRequest(prompt="a tennis racket")

    async def _run():
        with mock.patch.object(
            main.httpx, "AsyncClient", _mock_async_client_factory(handler)
        ):
            with pytest.raises(Exception) as exc_info:
                await main.generate_image(req, current_user={"id": "user-1"})
            return exc_info.value

    exc = asyncio.run(_run())
    # W6: forwarding the upstream status code (and raw body) was the root
    # cause of the unexplained 500s in production. A genuine upstream failure
    # is now one friendly, retryable 502 with a correlation id.
    assert getattr(exc, "status_code", None) == 502
    assert exc.detail["retry"] is True and "service unavailable" not in str(exc.detail)
