"""
HTTP middleware: per-IP rate limit on every route, plan/quota gate on every
model-calling route. The decision logic lives in app/services/access.py; this
file only adapts it to the request/response cycle.

REGISTRATION ORDER. This must be added BEFORE CORSMiddleware in main.py so that
CORS wraps it: a 402/403/429 produced here has to carry CORS headers or the
browser cannot read the body that tells the user why they were stopped.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import time

from fastapi import HTTPException

from starlette.concurrency import run_in_threadpool
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

from app.services import access, api_keys
from app.services import engine_timing
from app.services.input_caps import MAX_BODY_BYTES, UNCAPPED_FEATURES, check_input_lengths

logger = logging.getLogger("maa.access.http")

# Requests per minute from one IP across ALL routes. Generous: it exists to
# stop floods and credential stuffing, not to shape normal use.
IP_LIMIT_PER_MINUTE = int(os.getenv("MAA_IP_RATE_LIMIT", "300"))
# Provider callbacks arrive from a handful of provider IPs at their own pace.
_IP_LIMIT_EXEMPT_PREFIXES = ("/health", "/webhooks/", "/api/webhooks/", "/api/payments/webhook",
                             "/internal/")


def client_ip(request: Request) -> str:
    """The address the platform's proxy saw, not one the client wrote.

    A caller can put anything at the START of X-Forwarded-For; each trusted
    proxy appends the address it received the request from. So the entry
    counted from the END is the real one. MAA_TRUSTED_PROXY_HOPS is how many
    proxies sit in front of the app (1 on Render).
    """
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        parts = [p.strip() for p in fwd.split(",") if p.strip()]
        hops = max(int(os.getenv("MAA_TRUSTED_PROXY_HOPS", "1") or "1"), 1)
        if parts:
            return parts[-hops] if len(parts) >= hops else parts[0]
    return request.client.host if request.client else "unknown"


def _enabled() -> bool:
    return (os.getenv("MAA_ACCESS_CONTROL", "1") or "1").strip().lower() not in {"0", "false", "off"}


def _reports_failure(body: bytes) -> bool:
    try:
        data = json.loads(body)
    except ValueError:
        return False
    if not isinstance(data, dict):
        return False
    # kept_previous: the old result was handed back, nothing new was produced.
    return data.get("kept_previous") is True or str(data.get("status", "")).lower() in ("error", "failed", "no_data")


async def _input_refusal(request: Request):
    """A typed 422 when a JSON body has over-long free text, else None. An unreadable
    or non-JSON body is left for the route to report in its own words."""
    if "json" not in (request.headers.get("content-type") or "").lower():
        return None
    try:
        declared = int(request.headers.get("content-length") or 0)
    except ValueError:
        declared = 0
    if declared > MAX_BODY_BYTES:
        return JSONResponse(status_code=422, content={"detail": {
            "error": "input_too_long", "message": "That request is too large. Please shorten your entries.",
            "field": None, "max_length": MAX_BODY_BYTES, "retry": False}})
    try:
        data = json.loads(await request.body())
    except Exception:  # noqa: BLE001  (no body channel, bad JSON: the route reports it)
        return None
    try:
        check_input_lengths(data)
    except HTTPException as exc:
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})
    return None


class AccessControlMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        if request.method == "OPTIONS":
            return await call_next(request)

        path = request.url.path
        # An API key is a Neural OS API credential, not a login. Anywhere else
        # it is refused, so a leaked key cannot read campaigns, leads or
        # billing. Checked before the kill switch: turning plan gating off
        # must not turn every API key into a full session.
        bearer = (request.headers.get("authorization") or "")[7:].strip()
        if api_keys.is_api_key(bearer) and path.rstrip("/") not in api_keys.NEURAL_API_PATHS:
            return JSONResponse(status_code=403, content={"detail": {
                "error": "api_key_scope",
                "message": "API keys are valid for the Neural OS API only."}})

        if not _enabled():
            return await call_next(request)

        if not path.startswith(_IP_LIMIT_EXEMPT_PREFIXES):
            ok, retry_after = access.rate_check(f"ip:{client_ip(request)}", IP_LIMIT_PER_MINUTE)
            if not ok:
                return JSONResponse(
                    status_code=429,
                    content={"detail": {"error": "rate_limited", "retry_after": retry_after,
                                        "message": "Too many requests. Please retry shortly."}},
                    headers={"Retry-After": str(retry_after)})

        # Review mode (T03): an account that is still onboarding or waiting for
        # approval may call only its account, onboarding and connection routes.
        if request.headers.get("authorization") and not access.review_route_allowed(path):
            try:
                from app.core.auth import _extract_bearer_token, _verify_token
                who = await run_in_threadpool(
                    _verify_token, _extract_bearer_token(request.headers["authorization"]))
            except HTTPException:
                who = None                 # the endpoint reports auth failures itself
            if who:
                refusal = await access.review_refusal(who, path)
                if refusal is not None:
                    return JSONResponse(status_code=refusal.status, content=refusal.body)

        # Connecting a new integration counts against the plan's limit.
        provider = access.connect_provider_for_route(request.method, path)
        if provider is not None and request.headers.get("authorization"):
            try:
                from app.core.auth import _extract_bearer_token, _verify_token
                who = await run_in_threadpool(
                    _verify_token, _extract_bearer_token(request.headers["authorization"]))
                await access.integration_gate(who, provider)
            except HTTPException as exc:
                if exc.status_code == 403:
                    return JSONResponse(status_code=403, content={"detail": exc.detail})
                # 401 and friends: the endpoint reports those itself.

        capability, need_active = access.route_requirements(request.method, path)
        if (capability or need_active) and request.headers.get("authorization"):
            try:
                from app.core.auth import _extract_bearer_token, _verify_token
                who = await run_in_threadpool(
                    _verify_token, _extract_bearer_token(request.headers["authorization"]))
            except HTTPException:
                who = None                 # the endpoint reports auth failures itself
            if who:
                refusal = await access.check_requirements(who, capability, need_active)
                if refusal is not None:
                    return JSONResponse(status_code=refusal.status, content=refusal.body)

        feature = access.feature_for_route(request.method, path)
        if not feature:
            return await call_next(request)

        # No / bad token: let the endpoint produce its own 401 — the gate must
        # not become a second, differently-worded authentication layer.
        authorization = request.headers.get("authorization")
        if not authorization:
            return await call_next(request)
        try:
            from app.core.auth import _extract_bearer_token, _verify_token
            user = await run_in_threadpool(_verify_token, _extract_bearer_token(authorization))
        except HTTPException:
            return await call_next(request)

        # Over-long free text is refused BEFORE anything is reserved, so it is never charged.
        # (/api/jobs applies the same check; this covers every direct call to a metered route.)
        if feature not in UNCAPPED_FEATURES and request.method == "POST":
            refusal = await _input_refusal(request)
            if refusal is not None:
                return refusal

        decision = await access.authorize(user, feature)
        if not decision.allowed:
            headers = {}
            retry_after = (decision.body.get("detail") or {}).get("retry_after")
            if retry_after:
                headers["Retry-After"] = str(retry_after)
            return JSONResponse(status_code=decision.status, content=decision.body, headers=headers)

        started = time.monotonic()
        try:
            response = await call_next(request)
        except BaseException:     # a cancelled run is not charged either
            # Shielded: in a cancelled request a plain await is cancelled before the refund is written.
            await asyncio.shield(access.release_usage(decision.reservation_id))
            raise
        failed = response.status_code >= 400
        if not failed and response.headers.get("content-type", "").startswith("application/json"):
            # Some engines report failure in a 200 body. Read it, then rebuild
            # the response with the same bytes, status and headers.
            body = b"".join([chunk async for chunk in response.body_iterator])
            failed = _reports_failure(body)
            rebuilt = Response(content=body, status_code=response.status_code, background=response.background)
            rebuilt.raw_headers = response.raw_headers
            response = rebuilt
        if failed:
            # The user got nothing: give the reservation back so a failed call
            # never consumes a one-per-output-type allowance or quota.
            await access.release_usage(decision.reservation_id)
        elif response.status_code == 200:
            engine_timing.record(feature, time.monotonic() - started)
        response.headers["X-MAA-Plan"] = decision.plan
        response.headers["X-MAA-Feature"] = feature
        return response
