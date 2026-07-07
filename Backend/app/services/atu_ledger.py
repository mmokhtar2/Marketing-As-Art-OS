"""
MAA OS — ATU Ledger wrapper (Day 1, step 1.4 | Pricing Guide 13.3-13.6).
One decorator + context so EVERY model call logs (workspace, feature_key,
model, ATU weight) to public.atu_ledger. Built now so each Day-2 endpoint
edit is one-touch (conflict rule R2): either

    @atu_logged("strategy_engine")            # on the endpoint (sets context)
    async def strategy_endpoint(...): ...

or

    with atu_context(user_id=uid, workspace=ws, feature_key="chat"): ...

The shared NVIDIA client then logs automatically on every successful call.
Telemetry NEVER breaks a request: all failures are swallowed + logged.
"""
from __future__ import annotations

import asyncio
import contextvars
import functools
import logging
from contextlib import contextmanager
from typing import Any, Optional

logger = logging.getLogger("maa.atu")

_atu_ctx: contextvars.ContextVar[Optional[dict]] = contextvars.ContextVar("maa_atu_ctx", default=None)

# ── ATU weights by model class (transaction economy; config-tunable later) ────
ATU_WEIGHTS = (
    ("embed",    0.1),
    ("rerank",   0.1),
    ("safety",   0.25),
    ("nano",     0.25),
    ("mini",     0.25),
    ("8b",       0.25),
    ("reward",   0.5),
    ("vision",   2.0),
    ("90b",      2.0),
    ("flux",     3.0),
    ("120b",     3.0),
    ("gpt-oss",  3.0),
    ("deepseek", 3.0),
    ("glm",      3.0),
    ("70b",      1.0),
)
DEFAULT_ATU_WEIGHT = 1.0


def atu_weight_for(model: str) -> float:
    m = (model or "").lower()
    for needle, weight in ATU_WEIGHTS:
        if needle in m:
            return weight
    return DEFAULT_ATU_WEIGHT


# ── Context management ─────────────────────────────────────────────────────────
def set_atu_context(user_id: Optional[str] = None, workspace: Optional[str] = None,
                    feature_key: Optional[str] = None) -> None:
    _atu_ctx.set({"user_id": user_id, "workspace": workspace, "feature_key": feature_key})


def get_atu_context() -> Optional[dict]:
    return _atu_ctx.get()


@contextmanager
def atu_context(user_id: Optional[str] = None, workspace: Optional[str] = None,
                feature_key: Optional[str] = None):
    token = _atu_ctx.set({"user_id": user_id, "workspace": workspace, "feature_key": feature_key})
    try:
        yield
    finally:
        _atu_ctx.reset(token)


# ── Ledger write ───────────────────────────────────────────────────────────────
async def log_model_call(model: str, atu_weight: Optional[float] = None,
                         feature_key: Optional[str] = None, user_id: Optional[str] = None,
                         workspace: Optional[str] = None, metadata: Optional[dict] = None) -> bool:
    """Insert one atu_ledger row. Context fills gaps. Never raises."""
    try:
        ctx = _atu_ctx.get() or {}
        row = {
            "user_id":     user_id or ctx.get("user_id"),
            "workspace":   workspace or ctx.get("workspace"),
            "feature_key": feature_key or ctx.get("feature_key") or "unattributed",
            "model":       model or "unknown",
            "atu_weight":  atu_weight if atu_weight is not None else atu_weight_for(model),
            "metadata":    metadata or {},
        }
        from app.services.supabase_rest import sb_rest  # late import (test seam)
        await sb_rest("POST", "atu_ledger", json=row, prefer="return=minimal")
        return True
    except Exception as e:  # telemetry must never break the request path
        logger.warning("[atu] ledger write skipped: %s", e)
        return False


def log_model_call_bg(model: str, **kw) -> None:
    """Fire-and-forget variant for sync/latency-critical paths."""
    try:
        loop = asyncio.get_running_loop()
        loop.create_task(log_model_call(model, **kw))
    except RuntimeError:  # no running loop
        try:
            asyncio.run(log_model_call(model, **kw))
        except Exception as e:
            logger.warning("[atu] bg write failed: %s", e)


# ── THE decorator (plan 1.4) ───────────────────────────────────────────────────
def atu_logged(feature_key: str, workspace_param: str = "workspace",
               user_param: str = "user_id"):
    """
    Endpoint decorator: sets ATU context for the request so every model call
    inside logs itself with the right attribution. One-touch per endpoint (R2).
    Reads user/workspace from kwargs, or from a `request`-like object with
    .state/.headers/.query_params when present.
    """
    def deco(fn):
        @functools.wraps(fn)
        async def wrapper(*args: Any, **kwargs: Any):
            user_id = kwargs.get(user_param)
            workspace = kwargs.get(workspace_param)
            if user_id is None or workspace is None:
                for a in list(args) + list(kwargs.values()):
                    headers = getattr(a, "headers", None)
                    qp = getattr(a, "query_params", None)
                    if headers is not None or qp is not None:
                        user_id = user_id or (headers.get("x-user-id") if headers else None) \
                                          or (qp.get("user_id") if qp else None)
                        workspace = workspace or (qp.get("brand_id") if qp else None)
                        break
            with atu_context(user_id=user_id, workspace=workspace, feature_key=feature_key):
                return await fn(*args, **kwargs)
        return wrapper
    return deco
