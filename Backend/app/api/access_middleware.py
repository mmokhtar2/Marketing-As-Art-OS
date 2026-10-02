"""
HTTP middleware: per-IP rate limit on every route, plan/quota gate on every
model-calling route. The decision logic lives in app/services/access.py; this
file only adapts it to the request/response cycle.

REGISTRATION ORDER. This must be added BEFORE CORSMiddleware in main.py so that
CORS wraps it: a 402/403/429 produced here has to carry CORS headers or the
browser cannot read the body that tells the user why they were stopped.
"""
from __future__ import annotations

import logging
import os

from fastapi import HTTPException
from starlette.concurrency import run_in_threadpool
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

from app.services import access, api_keys

logger = logging.getLogger("maa.access.http")

# Requests per minute from one IP across ALL routes. Generous: it exists to
# stop floods and credential stuffing, not to shape normal use.
IP_LIMIT_PER_MINUTE = int(os.getenv("MAA_IP_RATE_LIMIT", "300"))
# Provider callbacks arrive from a handful of provider IPs at their own pace.
_IP_LIMIT_EXEMPT_PREFIXES = ("/health", "/webhooks/", "/api/webhooks/", "/api/payments/webhook")


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _enabled() -> bool:
    return (os.getenv("MAA_ACCESS_CONTROL", "1") or "1").strip().lower() not in {"0", "false", "off"}


class AccessControlMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        if request.method == "OPTIONS" or not _enabled():
            return await call_next(request)

        path = request.url.path
        if not path.startswith(_IP_LIMIT_EXEMPT_PREFIXES):
            ok, retry_after = access.rate_check(f"ip:{client_ip(request)}", IP_LIMIT_PER_MINUTE)
            if not ok:
                return JSONResponse(
                    status_code=429,
                    content={"detail": {"error": "rate_limited", "retry_after": retry_after,
                                        "message": "Too many requests. Please retry shortly."}},
                    headers={"Retry-After": str(retry_after)})

        # An API key is a Neural OS API credential, not a login. Anywhere else
        # it is refused, so a leaked key cannot read campaigns, leads or billing.
        bearer = (request.headers.get("authorization") or "")[7:].strip()
        if api_keys.is_api_key(bearer) and path.rstrip("/") not in api_keys.NEURAL_API_PATHS:
            return JSONResponse(status_code=403, content={"detail": {
                "error": "api_key_scope",
                "message": "API keys are valid for the Neural OS API only."}})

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

        decision = await access.authorize(user, feature)
        if not decision.allowed:
            headers = {}
            retry_after = (decision.body.get("detail") or {}).get("retry_after")
            if retry_after:
                headers["Retry-After"] = str(retry_after)
            return JSONResponse(status_code=decision.status, content=decision.body, headers=headers)

        try:
            response = await call_next(request)
        except Exception:
            await access.release_usage(decision.reservation_id)
            raise
        if response.status_code >= 400:
            # The user got nothing: give the reservation back so a failed call
            # never consumes a one-per-output-type allowance or quota.
            await access.release_usage(decision.reservation_id)
        response.headers["X-MAA-Plan"] = decision.plan
        response.headers["X-MAA-Feature"] = feature
        return response
