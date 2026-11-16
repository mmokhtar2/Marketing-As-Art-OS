"""Supabase HTTP guard: bounded timeouts, a short retry with backoff, and an eval-only
call/row meter plus eval-only skipping of the writes a fault probe would make.

Why a transport-level guard and not per call site: the backend reaches Supabase through
several clients (supabase-py for REST/auth/storage, plus a few direct httpx calls). All of
them end in `httpx.Client.send` / `httpx.AsyncClient.send`, so one patch covers every
caller, including ones added later.

Behaviour, for requests to a Supabase host only (every other host is left untouched):

* Timeouts. supabase-py gives PostgREST a 120 s read timeout, so one stalled database call
  holds a worker thread for two minutes. Each request is capped to connect 5 s, read 20 s,
  write 60 s, pool 5 s (env: SUPABASE_HTTP_CONNECT/READ/WRITE/POOL_TIMEOUT). A shorter
  timeout set by the caller is kept.
* Retry with backoff (SUPABASE_HTTP_RETRIES, default 2 retries; 0.4 s then 0.9 s plus up to
  0.2 s jitter; stops when SUPABASE_HTTP_BUDGET_SECS, default 25, is spent):
    - connect failures and pool timeouts: any method, because the request never reached the
      server;
    - read timeouts, dropped connections and HTTP 429/502/503/504/52x: GET/HEAD/OPTIONS only,
      because repeating a write after an unanswered request could write it twice.
  After the last attempt the original exception (or response) is returned, so callers keep
  their existing error handling. A timeout is never turned into a success.
* Meter (always counts; read via snapshot()): reads, write calls, rows written, auth calls,
  retries, timeouts, per-table writes.
* Eval-only write skipping. Only when MAA_EVAL_MODE=1 AND the request is inside probe_scope()
  (the middleware opens it for requests that carry a valid X-Eval-Fault header, which the
  server honours only with EVAL_FAULT_INJECTION=1): REST writes (POST/PATCH/PUT/DELETE on a
  table, except creating a brands row) are answered locally with the row echoed back and are
  not sent. Fault probes exercise the generation path, not persistence, so the one real
  generation per engine and brand (the recovery call, sent without a fault) is the only one
  saved. In production neither variable is set and this code path is never taken.
"""
from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import os
import random
import threading
import time
from collections import Counter
from typing import Any, Dict, Optional, Tuple
from urllib.parse import urlparse

import httpx

logger = logging.getLogger("maa.db_guard")

WRITE_METHODS = ("POST", "PATCH", "PUT", "DELETE")
IDEMPOTENT = ("GET", "HEAD", "OPTIONS")
RETRY_STATUS = (429, 502, 503, 504, 520, 521, 522, 523, 524)
NEVER_SENT = (httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout)
MAYBE_SENT = (httpx.ReadTimeout, httpx.WriteTimeout, httpx.ReadError, httpx.WriteError,
              httpx.RemoteProtocolError)
BACKOFF = (0.4, 0.9)

_installed = False
_lock = threading.Lock()
_probe_depth = 0
_counts: Counter = Counter()
_tables: Counter = Counter()


def _num(name: str, default: float) -> float:
    try:
        return float(os.getenv(name, default))
    except ValueError:
        return float(default)


def eval_mode() -> bool:
    return os.getenv("MAA_EVAL_MODE", "").strip().lower() in ("1", "true", "yes")


def config() -> Dict[str, Any]:
    return {"connect": _num("SUPABASE_HTTP_CONNECT_TIMEOUT", 5), "read": _num("SUPABASE_HTTP_READ_TIMEOUT", 20),
            "write": _num("SUPABASE_HTTP_WRITE_TIMEOUT", 60), "pool": _num("SUPABASE_HTTP_POOL_TIMEOUT", 5),
            "retries": int(_num("SUPABASE_HTTP_RETRIES", 2)), "budget_secs": _num("SUPABASE_HTTP_BUDGET_SECS", 25),
            "eval_mode": eval_mode()}


# ── meter ────────────────────────────────────────────────────────────────────
def _add(key: str, n: int = 1, table: Optional[str] = None) -> None:
    with _lock:
        _counts[key] += n
        if table:
            _tables[f"{key} {table}"] += n


def snapshot() -> Dict[str, Any]:
    with _lock:
        out = {k: _counts.get(k, 0) for k in ("reads", "write_calls", "rows_written", "auth_calls", "other_calls",
                                              "skipped_writes", "retries", "timeouts", "failures")}
        out["by_table"] = dict(_tables)
    return out


def reset() -> None:
    with _lock:
        _counts.clear()
        _tables.clear()


# ── eval-only probe scope ────────────────────────────────────────────────────
@contextlib.contextmanager
def probe_scope():
    """Marks the requests inside it as fault probes (see module docstring)."""
    global _probe_depth
    with _lock:
        _probe_depth += 1
    try:
        yield
    finally:
        with _lock:
            _probe_depth -= 1


def _in_probe() -> bool:
    with _lock:
        return _probe_depth > 0


# ── request helpers ──────────────────────────────────────────────────────────
def _is_supabase(request: httpx.Request) -> bool:
    host = (request.url.host or "").lower()
    if host.endswith(".supabase.co") or host.endswith(".supabase.in"):
        return True
    cfg = urlparse(os.getenv("NEXT_PUBLIC_SUPABASE_URL") or os.getenv("SUPABASE_URL") or "").hostname
    return bool(cfg) and host == cfg.lower()


def _classify(request: httpx.Request) -> Tuple[str, str]:
    path = request.url.path
    if path.startswith("/auth/v1/"):
        return "auth", ""
    if path.startswith("/rest/v1/"):
        rest = path[len("/rest/v1/"):].strip("/")
        if rest.startswith("rpc/"):
            return "other", rest
        return ("write" if request.method in WRITE_METHODS else "read"), rest.split("/")[0]
    return "other", path


def _cap_timeouts(request: httpx.Request) -> None:
    cfg = config()
    cur = dict(request.extensions.get("timeout") or {})
    for k in ("connect", "read", "write", "pool"):
        v = cur.get(k)
        cur[k] = cfg[k] if v is None else min(v, cfg[k])
    request.extensions["timeout"] = cur


def _body_rows(request: httpx.Request) -> int:
    try:
        body = json.loads(request.content) if request.content else None
    except Exception:  # noqa: BLE001
        return 1
    return len(body) if isinstance(body, list) else 1


def _skip_write(request: httpx.Request, kind: str, table: str) -> bool:
    if kind != "write" or not eval_mode() or not _in_probe():
        return False
    return not (request.method == "POST" and table == "brands")   # a missing brands row is still created


def _synthetic(request: httpx.Request) -> httpx.Response:
    """What PostgREST would answer, without sending: the written row(s) echoed back."""
    status = 201 if request.method == "POST" else 200
    if "return=minimal" in request.headers.get("prefer", ""):
        return httpx.Response(204 if request.method != "POST" else 201, request=request)
    try:
        body = json.loads(request.content) if request.content else None
    except Exception:  # noqa: BLE001
        body = None
    rows = body if isinstance(body, list) else ([body] if isinstance(body, dict) else [])
    return httpx.Response(status, json=rows, request=request)


def _record(request: httpx.Request, kind: str, table: str, resp: httpx.Response) -> None:
    if kind == "read":
        _add("reads")
    elif kind == "auth":
        _add("auth_calls")
    elif kind == "write":
        rows = _body_rows(request) if request.method == "POST" else 1
        if resp.status_code < 300:
            try:
                data = resp.json()
                if isinstance(data, list) and data:
                    rows = len(data)
            except Exception:  # noqa: BLE001
                pass
        _add("write_calls", 1, f"{request.method} {table}")
        _add("rows_written", rows if resp.status_code < 300 else 0)
    else:
        _add("other_calls")


def _delay(i: int) -> float:
    return BACKOFF[min(i, len(BACKOFF) - 1)] + random.uniform(0, 0.2)


def _sleep(seconds: float) -> None:           # a seam for the unit tests
    time.sleep(seconds)


async def _asleep(seconds: float) -> None:
    await asyncio.sleep(seconds)


class _Plan:
    """Per-request retry decisions shared by the sync and async paths."""

    def __init__(self, request: httpx.Request):
        self.request = request
        self.kind, self.table = _classify(request)
        self.cfg = config()
        self.attempts = 1 + max(0, self.cfg["retries"])
        self.t0 = time.monotonic()
        self.idempotent = request.method in IDEMPOTENT
        self.replayable = isinstance(request.stream, httpx.ByteStream)   # a body we can send again

    def may_retry(self, i: int, exc: Optional[BaseException], resp: Optional[httpx.Response]) -> Optional[float]:
        """Seconds to wait before the next attempt, or None to stop."""
        if i >= self.attempts - 1 or not self.replayable:
            return None
        if exc is not None:
            ok = isinstance(exc, NEVER_SENT) or (self.idempotent and isinstance(exc, MAYBE_SENT))
        else:
            ok = self.idempotent and resp is not None and resp.status_code in RETRY_STATUS
        d = _delay(i)
        if not ok or (time.monotonic() - self.t0) + d > self.cfg["budget_secs"]:
            return None
        return d

    def failed(self, exc: BaseException) -> None:
        _add("timeouts" if isinstance(exc, httpx.TimeoutException) else "failures")


def _install_sync(orig):
    def send(self, request, **kw):
        if not _is_supabase(request):
            return orig(self, request, **kw)
        plan = _Plan(request)
        if _skip_write(request, plan.kind, plan.table):
            _add("skipped_writes", 1, f"{request.method} {plan.table}")
            return _synthetic(request)
        _cap_timeouts(request)
        for i in range(plan.attempts):
            try:
                resp = orig(self, request, **kw)
            except (httpx.TransportError,) as exc:
                wait = plan.may_retry(i, exc, None)
                if wait is None:
                    plan.failed(exc)
                    raise
                _add("retries")
                _sleep(wait)
                continue
            wait = plan.may_retry(i, None, resp)
            if wait is None:
                _record(request, plan.kind, plan.table, resp)
                return resp
            _add("retries")
            with contextlib.suppress(Exception):
                resp.close()
            _sleep(wait)
        raise RuntimeError("unreachable")  # pragma: no cover
    return send


def _install_async(orig):
    async def send(self, request, **kw):
        if not _is_supabase(request):
            return await orig(self, request, **kw)
        plan = _Plan(request)
        if _skip_write(request, plan.kind, plan.table):
            _add("skipped_writes", 1, f"{request.method} {plan.table}")
            return _synthetic(request)
        _cap_timeouts(request)
        for i in range(plan.attempts):
            try:
                resp = await orig(self, request, **kw)
            except (httpx.TransportError,) as exc:
                wait = plan.may_retry(i, exc, None)
                if wait is None:
                    plan.failed(exc)
                    raise
                _add("retries")
                await _asleep(wait)
                continue
            wait = plan.may_retry(i, None, resp)
            if wait is None:
                _record(request, plan.kind, plan.table, resp)
                return resp
            _add("retries")
            with contextlib.suppress(Exception):
                await resp.aclose()
            await _asleep(wait)
        raise RuntimeError("unreachable")  # pragma: no cover
    return send


def install() -> None:
    """Idempotent. Call once, before the first Supabase client is used."""
    global _installed
    if _installed:
        return
    httpx.Client.send = _install_sync(httpx.Client.send)             # type: ignore[method-assign]
    httpx.AsyncClient.send = _install_async(httpx.AsyncClient.send)  # type: ignore[method-assign]
    _installed = True
    logger.info("[db_guard] Supabase timeouts/retry installed: %s", config())
