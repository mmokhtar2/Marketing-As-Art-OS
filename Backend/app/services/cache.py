"""
Shared cache (Upstash Redis over REST) with an in-process fallback.

The Upstash credentials have been configured for months and nothing used them:
every cache in the backend was a Python dict, lost on each restart and not
shared between instances. This module is the one cache the backend should use.

  * UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN set -> Redis is the store.
  * otherwise, or whenever Redis errors -> the in-process dict is used, and
    `stats()` says so. A cache outage must never fail a request.

Values are JSON. Keys are namespaced with `maa:` so the database can be shared.
"""
from __future__ import annotations

import json
import logging
import os
import time
from typing import Any, Optional

import httpx

logger = logging.getLogger("maa.cache")

PREFIX = "maa:"
_local: dict[str, tuple[float, str]] = {}
_LOCAL_MAX = 1000
_stats = {"hits": 0, "misses": 0, "sets": 0, "errors": 0, "backend_failures": 0}
_client: Optional[httpx.AsyncClient] = None
# After a failure, skip Redis for a short time instead of paying a timeout on
# every request while it is down.
_COOLDOWN_SECS = 30.0
_down_until = 0.0


def _url() -> str:
    return (os.getenv("UPSTASH_REDIS_REST_URL") or "").rstrip("/")


def _token() -> str:
    return os.getenv("UPSTASH_REDIS_REST_TOKEN") or ""


def enabled() -> bool:
    return bool(_url() and _token())


async def _command(*args: Any) -> Any:
    """Run one Redis command through the Upstash REST API."""
    global _client
    if _client is None:
        _client = httpx.AsyncClient(timeout=2.5)
    resp = await _client.post(_url(), json=[str(a) for a in args],
                              headers={"Authorization": f"Bearer {_token()}"})
    resp.raise_for_status()
    body = resp.json()
    if isinstance(body, dict) and body.get("error"):
        raise RuntimeError(body["error"])
    return body.get("result") if isinstance(body, dict) else None


async def _redis(*args: Any) -> tuple[bool, Any]:
    """(ok, result). ok=False means 'use the local store for this call'."""
    global _down_until
    if not enabled() or time.monotonic() < _down_until:
        return False, None
    try:
        return True, await _command(*args)
    except Exception as e:  # noqa: BLE001
        _stats["backend_failures"] += 1
        _down_until = time.monotonic() + _COOLDOWN_SECS
        logger.warning("[cache] Redis unavailable, using in-process cache for %ss: %s",
                       int(_COOLDOWN_SECS), e)
        return False, None


def _local_get(key: str) -> Optional[str]:
    entry = _local.get(key)
    if not entry:
        return None
    if entry[0] < time.time():
        _local.pop(key, None)
        return None
    return entry[1]


def _local_set(key: str, raw: str, ttl: int) -> None:
    if len(_local) >= _LOCAL_MAX:
        for k in sorted(_local, key=lambda k: _local[k][0])[: _LOCAL_MAX // 10]:
            _local.pop(k, None)
    _local[key] = (time.time() + ttl, raw)


async def get_json(key: str) -> Any:
    """Cached value, or None on a miss. Never raises."""
    k = PREFIX + key
    ok, raw = await _redis("GET", k)
    if not ok:
        raw = _local_get(k)
    if raw is None:
        _stats["misses"] += 1
        return None
    try:
        value = json.loads(raw)
    except (TypeError, ValueError):
        _stats["errors"] += 1
        return None
    _stats["hits"] += 1
    return value


async def set_json(key: str, value: Any, ttl: int = 3600) -> bool:
    """Store a JSON-serialisable value. Returns False if it could not be stored."""
    try:
        raw = json.dumps(value, default=str)
    except (TypeError, ValueError):
        _stats["errors"] += 1
        return False
    k = PREFIX + key
    ok, _ = await _redis("SET", k, raw, "EX", int(ttl))
    if not ok:
        _local_set(k, raw, int(ttl))
    _stats["sets"] += 1
    return True


async def delete(key: str) -> None:
    k = PREFIX + key
    await _redis("DEL", k)
    _local.pop(k, None)


async def incr(key: str, ttl: int) -> int:
    """Atomic counter with expiry — a shared rate-limit primitive."""
    k = PREFIX + key
    ok, n = await _redis("INCR", k)
    if ok:
        if int(n) == 1:
            await _redis("EXPIRE", k, int(ttl))
        return int(n)
    current = int(_local_get(k) or 0) + 1
    remaining = int(_local[k][0] - time.time()) if k in _local else int(ttl)
    _local_set(k, str(current), max(remaining, 1))
    return current


def stats() -> dict:
    lookups = _stats["hits"] + _stats["misses"]
    return {
        "backend": "redis" if enabled() and time.monotonic() >= _down_until else "in-process",
        "redis_configured": enabled(),
        "hit_rate": round(_stats["hits"] / lookups, 4) if lookups else None,
        "local_entries": len(_local),
        **_stats,
    }


def _reset_for_tests() -> None:
    global _down_until
    _local.clear()
    _down_until = 0.0
    for k in _stats:
        _stats[k] = 0
