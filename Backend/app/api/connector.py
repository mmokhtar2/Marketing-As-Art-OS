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

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

logger = logging.getLogger(__name__)

router = APIRouter()

_CONNECTOR_MODEL = os.getenv("CONNECTOR_MODEL", "openai/gpt-oss-20b")


class PromptRequest(BaseModel):
    prompt: str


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
async def process_prompt(data: PromptRequest) -> PromptResponse:
    """Run one prompt through the dedicated connector model and return the text."""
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
        from fastapi_mcp import FastApiMCP
    except ImportError:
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
        mcp.mount_http(mount_path="/mcp")
        mcp.mount_sse(mount_path="/mcp-sse")
        logger.info("[CONNECTOR] MCP mounted: /mcp (streamable-http), /mcp-sse (sse)")
        return True
    except Exception as e:
        logger.warning("[CONNECTOR] MCP mount failed: %s", e)
        return False
