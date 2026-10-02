"""
Claude Custom Connector surface.

WHY THIS IS NOT ITS OWN FastAPI APP (fixed 2026-09-26)
------------------------------------------------------
This module previously built `app = FastAPI(...)` of its own and called
`mcp.mount()` on it. Render starts the service with

    uvicorn main:app

so that second app was never served: nothing in main.py imported this file,
and https://<host>/mcp returned 404. The connector "worked from the VS Code
terminal" because running this file directly does serve it locally — which is
exactly the failure mode where local success hides a production 404.

The module now EXPOSES A FUNCTION that attaches to the app main.py already
serves. One app, one process, one /mcp.

SCOPE
-----
FastApiMCP introspects every route on the app it is given. main.py has several
hundred, most of them behind Supabase auth, and publishing them as MCP tools
would expose the whole product surface to any connector client. `include_operations`
restricts the tool list to the single operation below.
"""

import os
import logging

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)

router = APIRouter()

# Why a status dict: when /mcp 404s in production there is no way to tell a
# missing dependency from a failed mount from an old library version without
# reading Render logs. This makes the reason fetchable.
_STATUS = {"ok": False, "transport": None, "version": None, "error": None}

_CONNECTOR_MODEL = os.getenv("CONNECTOR_MODEL", "openai/gpt-oss-20b")


class PromptRequest(BaseModel):
    # Bounded: this route is public (the Claude connector calls it without a
    # login), so the size of what it will send to the model is capped.
    prompt: str = Field(min_length=1, max_length=8000)


class PromptResponse(BaseModel):
    result: str


def _groq_client():
    """Built per call, not at import.

    A module-level client raises at import time when the key is absent, which
    on Render takes the WHOLE app down rather than this one endpoint.
    """
    key = os.getenv("GROQ_CONNECTOR_API_KEY")
    if not key:
        raise HTTPException(
            status_code=503,
            detail="GROQ_CONNECTOR_API_KEY is not set on this service.",
        )
    from groq import AsyncGroq
    return AsyncGroq(api_key=key)


@router.post(
    "/api/v1/process-prompt",
    response_model=PromptResponse,
    operation_id="process_prompt",
    summary="Send a prompt to the Marketing As Art connector model",
    tags=["connector"],
)
async def process_prompt(data: PromptRequest, request: Request) -> PromptResponse:
    """Run one prompt through the dedicated connector model and return the text."""
    # PUBLIC ROUTE: no login, by design of the connector. Without a limit it is
    # a free model proxy on this service's key for anyone who finds the URL.
    from app.api.access_middleware import client_ip
    from app.services.access import rate_check
    ok, retry_after = rate_check(f"connector:{client_ip(request)}",
                                 int(os.getenv("MAA_CONNECTOR_RATE_LIMIT", "20")))
    if not ok:
        raise HTTPException(status_code=429, detail="Too many requests. Please retry shortly.",
                            headers={"Retry-After": str(retry_after)})
    secret = (os.getenv("MAA_CONNECTOR_SECRET") or "").strip()
    if secret and request.headers.get("x-connector-secret") != secret:
        raise HTTPException(status_code=401, detail="Connector secret required.")
    client = _groq_client()
    try:
        response = await client.chat.completions.create(
            model=_CONNECTOR_MODEL,
            messages=[{"role": "user", "content": data.prompt}],
        )
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"connector model error: {e}")

    content = (response.choices[0].message.content or "").strip()
    if not content:
        raise HTTPException(status_code=502, detail="connector model returned empty content")
    return PromptResponse(result=content)


def attach_connector(app) -> bool:
    """Register the connector route and mount MCP at /mcp on the SERVED app.

    Returns True when /mcp is live. Never raises: a connector failure must not
    stop the product from booting.
    """
    try:
        app.include_router(router)
    except Exception as e:
        logger.warning("[CONNECTOR] route registration failed: %s", e)
        return False

    try:
        import fastapi_mcp as _fm
        from fastapi_mcp import FastApiMCP
    except ImportError as e:
        _STATUS["error"] = f"fastapi-mcp not importable: {e}"
        logger.warning(
            "[CONNECTOR] fastapi-mcp not installed - /api/v1/process-prompt is live "
            "but /mcp is NOT. Add fastapi-mcp to requirements.txt."
        )
        return False

    try:
        mcp = FastApiMCP(
            app,
            name="Marketing As Art",
            description="Marketing As Art OS connector.",
            include_operations=["process_prompt"],
        )
        # TRANSPORT (fixed 2026-09-26).
        #
        # mcp.mount() is an alias for mount_sse(): it registers GET /mcp only.
        # Claude's connector check uses Streamable HTTP, which POSTs to /mcp,
        # and a POST to an SSE-only route answers 404. That is the
        # "server asked for sign-in when checked (status 404)" message --
        # Claude reads the 404 as an auth challenge, not as a wrong transport.
        #
        # Both transports are now mounted on distinct paths:
        #   /mcp      Streamable HTTP  (what Claude connectors use)
        #   /mcp-sse  SSE              (legacy clients)
        if hasattr(mcp, "mount_http"):
            mcp.mount_http(mount_path="/mcp")
            try:
                mcp.mount_sse(mount_path="/mcp-sse")
            except Exception as e:
                logger.warning("[CONNECTOR] SSE mount skipped: %s", e)
            _STATUS["transport"] = "streamable-http"
        else:
            # fastapi-mcp < 0.4 has no mount_http. Falling back to SSE at /mcp
            # keeps the endpoint alive; Claude must then be configured with the
            # SSE transport rather than Streamable HTTP.
            mcp.mount(mount_path="/mcp")
            _STATUS["transport"] = "sse-only (fastapi-mcp < 0.4)"
        _STATUS["ok"] = True
        _STATUS["version"] = getattr(_fm, "__version__", "unknown")
        logger.info("[CONNECTOR] MCP mounted (%s)", _STATUS["transport"])
        return True
    except Exception as e:
        _STATUS["error"] = f"{type(e).__name__}: {e}"
        logger.warning("[CONNECTOR] MCP mount failed: %s", e)
        return False


@router.get(
    "/api/v1/connector-status",
    operation_id="connector_status",
    include_in_schema=False,
    tags=["connector"],
)
async def connector_status() -> dict:
    """Why /mcp is or is not mounted. Diagnostic only; publishes no secrets."""
    import os as _os
    return {
        **_STATUS,
        "groq_key_set": bool(_os.getenv("GROQ_CONNECTOR_API_KEY")),
        "model": _CONNECTOR_MODEL,
    }
