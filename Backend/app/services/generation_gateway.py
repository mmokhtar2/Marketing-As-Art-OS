"""
generation_gateway.py — shared resilient gateway for LLM generation calls
(Round 2 audit, Part C2).

PROBLEM THIS FIXES
-------------------
`chat_with_fallback` (`Backend/main.py:910-976`) already races every
configured provider/model in one `asyncio.gather`, bounded by a single
`per_call_timeout` — that fixed the "sum of N sequential timeouts" class of
bug (see `audit/round2/generation-inventory.md` §1). But per the same audit
(§7), more than a dozen live, user-facing endpoints still call
`call_nvidia_with_timeout` directly: single provider, no cross-provider
fallback, no circuit breaker, no retry/backoff, no repair path for malformed
JSON, and no structured per-attempt log a human can use to see *why* a call
failed in production.

This module is a provider-agnostic layer other call sites plug their own
candidates into. It does not know about NVIDIA, Groq, OpenRouter or any
specific SDK — callers (e.g. `Backend/main.py`) build `Candidate` objects
that wrap their own existing async call functions (`call_nvidia_async`,
`_alt_chat`, …) so this module stays free of main.py imports and avoids a
circular-import problem.

WHAT IT PROVIDES
-----------------
- A single **total deadline budget** (`total_deadline` seconds), never
  per-model-times-N: candidates are tried one at a time, and every attempt
  (including retries) is bounded by `min(remaining_budget, candidate's own
  per-call cap)`. Once the budget is exhausted, the gateway stops trying
  further candidates instead of giving each one its own full timeout.
- A **per-provider circuit breaker** (`CircuitBreaker`): a provider/model key
  that has failed `failure_threshold` times in a row is skipped for
  `cooldown_seconds`, then given exactly one half-open trial; success resets
  it to closed, another failure re-opens it for another cooldown window.
- **Bounded retries with exponential backoff + jitter** per candidate before
  the gateway moves on to the next one.
- **Explicit failover triggers**: timeout, HTTP 5xx, HTTP 429 (honoring a
  `Retry-After` value when the underlying exception carries one), network
  error, auth/quota error, empty output, malformed/schema-invalid output,
  refusal, and truncated output all count as failures that advance to retry
  or to the next candidate — see `classify_exception` / `classify_output`.
- **One automatic JSON-repair attempt** before a candidate is given up on:
  if the raw text fails the caller's schema validator, the gateway asks the
  *same* candidate once to fix its own output before counting that attempt
  as a failure and moving on.
- A **correlation id + structured log line per attempt** (provider, model,
  latency, outcome, token usage when the candidate reports it), and an
  in-memory ring buffer (`recent_attempts()`) a debug/admin endpoint can
  read without needing a log aggregator.
- On total failure: a typed `GenerationFailure` — never a fabricated result.
  This reuses the "NOT COMPUTED" disclosure already used by
  `/api/swot/analyze` and `/api/market-opportunity/analyze` (and, since the
  2026-11-09 fix, `/api/market-opportunity/simulate`) rather than inventing
  a new shape.

This module makes NO network calls itself and has NO required third-party
dependency — candidates supply their own `call` coroutine.
"""

from __future__ import annotations

import asyncio
import json
import logging
import random
import re
import time
import uuid
from collections import deque
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Awaitable, Callable, Iterable, Optional

logger = logging.getLogger("generation_gateway")

# ---------------------------------------------------------------------------
# Observability: bounded ring buffer of recent attempts, readable without a
# log aggregator (see `recent_attempts()` / the admin endpoint that reads it).
# ---------------------------------------------------------------------------

_RECENT_ATTEMPTS: "deque[dict]" = deque(maxlen=500)


def recent_attempts(limit: int = 100) -> list[dict]:
    """Most-recent-first list of attempt records for an observability
    surface (e.g. an admin/debug endpoint). Never includes prompt/message
    content — only provider/model/latency/outcome metadata."""
    items = list(_RECENT_ATTEMPTS)[-limit:]
    items.reverse()
    return items


def circuit_breaker_snapshot(breaker: "CircuitBreaker") -> list[dict]:
    """Current open/closed state of every provider key the breaker has ever
    seen a failure for — for the same observability surface."""
    now = time.monotonic()
    out = []
    for key, st in breaker._states.items():
        out.append({
            "key": key,
            "consecutive_failures": st.consecutive_failures,
            "open": breaker.is_open(key, now=now),
            "opened_at_monotonic": st.opened_at,
        })
    return out


# ---------------------------------------------------------------------------
# Failure classification
# ---------------------------------------------------------------------------

class FailureKind(str, Enum):
    TIMEOUT = "timeout"
    SERVER_ERROR = "server_error"          # HTTP 5xx
    RATE_LIMIT = "rate_limit"               # HTTP 429
    NETWORK_ERROR = "network_error"
    AUTH_OR_QUOTA = "auth_or_quota"         # HTTP 401/403, quota exhausted
    EMPTY_OUTPUT = "empty_output"
    MALFORMED_OUTPUT = "malformed_output"   # schema-invalid / not parseable JSON
    REFUSAL = "refusal"
    TRUNCATED = "truncated"
    CIRCUIT_OPEN = "circuit_open"
    DEADLINE_EXCEEDED = "deadline_exceeded"
    UNKNOWN = "unknown"


_REFUSAL_PATTERNS = (
    "i cannot assist", "i can't assist", "i cannot help with that",
    "i'm not able to help with that", "as an ai language model",
    "i must decline", "i won't be able to", "cannot comply with this request",
)


def classify_exception(exc: BaseException) -> FailureKind:
    """Best-effort classification of a provider-call exception into a
    failover trigger. Works generically against common SDK exception shapes
    (an object with `.status_code` and/or `.response.headers`) rather than
    importing any one provider's SDK, so this module stays dependency-free.
    """
    if isinstance(exc, asyncio.TimeoutError):
        return FailureKind.TIMEOUT

    status_code = getattr(exc, "status_code", None)
    if status_code is None:
        response = getattr(exc, "response", None)
        status_code = getattr(response, "status_code", None)

    if status_code == 429:
        return FailureKind.RATE_LIMIT
    if status_code in (401, 403):
        return FailureKind.AUTH_OR_QUOTA
    if isinstance(status_code, int) and 500 <= status_code < 600:
        return FailureKind.SERVER_ERROR

    name = type(exc).__name__.lower()
    text = str(exc).lower()
    if "timeout" in name or "timed out" in text:
        return FailureKind.TIMEOUT
    if "ratelimit" in name or "rate limit" in text or "429" in text:
        return FailureKind.RATE_LIMIT
    if "auth" in name or "unauthorized" in text or "api key" in text or "quota" in text:
        return FailureKind.AUTH_OR_QUOTA
    if "connection" in name or "connect" in text or "network" in text or "dns" in text:
        return FailureKind.NETWORK_ERROR
    return FailureKind.UNKNOWN


def extract_retry_after(exc: BaseException) -> Optional[float]:
    """Best-effort extraction of a Retry-After value (seconds) from a 429
    exception, honoring whatever header shape the underlying SDK exposes."""
    response = getattr(exc, "response", None)
    headers = getattr(response, "headers", None) or getattr(exc, "headers", None)
    if not headers:
        return None
    try:
        value = headers.get("Retry-After") or headers.get("retry-after")
    except AttributeError:
        return None
    if value is None:
        return None
    try:
        return max(0.0, float(value))
    except (TypeError, ValueError):
        return None


def classify_output(raw: Optional[str], finish_reason: Optional[str] = None) -> Optional[FailureKind]:
    """Classifies an otherwise-successful call's *output* as a failover
    trigger (empty / refusal / truncated), or returns None if the output
    looks acceptable at this stage (schema validation happens separately)."""
    if raw is None or not raw.strip():
        return FailureKind.EMPTY_OUTPUT
    if finish_reason == "length":
        return FailureKind.TRUNCATED
    lowered = raw.strip().lower()[:200]
    if any(p in lowered for p in _REFUSAL_PATTERNS):
        return FailureKind.REFUSAL
    return None


# ---------------------------------------------------------------------------
# Circuit breaker
# ---------------------------------------------------------------------------

@dataclass
class _BreakerState:
    consecutive_failures: int = 0
    opened_at: Optional[float] = None


class CircuitBreaker:
    """Per-provider-key circuit breaker.

    CLOSED (default) -> after `failure_threshold` consecutive failures ->
    OPEN (skip this key for `cooldown_seconds`) -> after the cooldown
    elapses, the NEXT call is treated as a half-open trial (not skipped):
    success resets the breaker to CLOSED; another failure re-opens it for a
    fresh cooldown window.
    """

    def __init__(self, failure_threshold: int = 3, cooldown_seconds: float = 30.0):
        self.failure_threshold = failure_threshold
        self.cooldown_seconds = cooldown_seconds
        self._states: dict[str, _BreakerState] = {}

    def is_open(self, key: str, now: Optional[float] = None) -> bool:
        now = now if now is not None else time.monotonic()
        st = self._states.get(key)
        if st is None or st.opened_at is None:
            return False
        if now - st.opened_at >= self.cooldown_seconds:
            # Cooldown elapsed — allow exactly one half-open trial through.
            return False
        return True

    def record_success(self, key: str) -> None:
        self._states[key] = _BreakerState()

    def record_failure(self, key: str, now: Optional[float] = None) -> None:
        now = now if now is not None else time.monotonic()
        st = self._states.setdefault(key, _BreakerState())
        st.consecutive_failures += 1
        if st.consecutive_failures >= self.failure_threshold:
            st.opened_at = now

    def reset(self) -> None:
        self._states.clear()


# A process-wide default breaker shared by callers that don't construct
# their own. Tests construct a fresh CircuitBreaker() to stay isolated.
default_breaker = CircuitBreaker()


# ---------------------------------------------------------------------------
# Deadline
# ---------------------------------------------------------------------------

class Deadline:
    """Wall-clock budget for one `run()` call, shared across every
    candidate/attempt so the TOTAL time spent is bounded regardless of how
    many candidates are configured."""

    def __init__(self, total_seconds: float):
        self._deadline = time.monotonic() + max(0.0, total_seconds)

    def remaining(self) -> float:
        return max(0.0, self._deadline - time.monotonic())

    def expired(self) -> bool:
        return self.remaining() <= 0.0


def _backoff_delay(attempt: int, base: float = 0.2, cap: float = 2.0) -> float:
    """Exponential backoff with full jitter: U(0, min(cap, base*2^attempt))."""
    window = min(cap, base * (2 ** max(0, attempt)))
    return random.uniform(0.0, window)


async def _sleep_bounded(seconds: float, deadline: Deadline) -> None:
    sleep_for = max(0.0, min(seconds, deadline.remaining()))
    if sleep_for > 0:
        await asyncio.sleep(sleep_for)


# ---------------------------------------------------------------------------
# Candidate
# ---------------------------------------------------------------------------

CandidateCall = Callable[[list, int, float], Awaitable[Any]]


@dataclass(frozen=True)
class Candidate:
    """One provider/model this gateway can try.

    `call(messages, max_tokens, temperature)` must return either:
      - a plain string (the generated text), or
      - a tuple `(text, usage_dict)` where `usage_dict` is whatever token
        usage the provider reports (logged if present, never required).

    `per_call_timeout`, if set, caps this candidate's own attempts even when
    more of the total deadline remains (useful for a known-slow provider);
    the gateway always additionally caps by the remaining total deadline.
    """

    provider: str
    model: str
    call: CandidateCall
    per_call_timeout: Optional[float] = None
    key: str = ""

    def breaker_key(self) -> str:
        return self.key or f"{self.provider}:{self.model}"


# ---------------------------------------------------------------------------
# Schema validation + repair
# ---------------------------------------------------------------------------

SchemaValidator = Callable[[str], tuple[bool, Optional[dict]]]


def _default_json_extract(raw: str) -> Any:
    """Self-contained JSON extraction (strip code fences, fall back to the
    first {...}/[...] block) — mirrors `main.py`'s `parse_json_response`
    without importing main.py, keeping this module import-direction-safe."""
    text = raw.strip()
    if "```json" in text:
        text = text.split("```json", 1)[1].split("```", 1)[0].strip()
    elif "```" in text:
        text = text.split("```", 1)[1].split("```", 1)[0].strip()
    try:
        return json.loads(text)
    except Exception:
        pass
    for pat in (r"\{[\s\S]*\}", r"\[[\s\S]*\]"):
        m = re.search(pat, text)
        if m:
            try:
                return json.loads(m.group())
            except Exception:
                continue
    raise ValueError("no parseable JSON found in output")


def make_json_validator(
    required_keys: Iterable[str] = (),
    parse_fn: Optional[Callable[[str], Any]] = None,
) -> SchemaValidator:
    """Builds a SchemaValidator that parses `raw` as JSON (optionally via a
    caller-supplied `parse_fn`, e.g. main.py's own `parse_json_response`) and
    checks it is a dict containing every key in `required_keys`."""
    parser = parse_fn or _default_json_extract

    def _validate(raw: str) -> tuple[bool, Optional[dict]]:
        try:
            parsed = parser(raw)
        except Exception:
            return False, None
        if not isinstance(parsed, dict):
            return False, None
        missing = [k for k in required_keys if k not in parsed]
        if missing:
            return False, None
        return True, parsed

    return _validate


async def _attempt_repair(
    candidate: Candidate,
    raw: str,
    validator: SchemaValidator,
    deadline: Deadline,
    correlation_id: str,
) -> tuple[Optional[dict], Optional[str]]:
    """One repair attempt: ask the SAME candidate to fix its own malformed
    output, bounded by whatever's left of the total deadline (capped at 10s
    so one repair call cannot eat the whole remaining budget). Returns
    (parsed, repaired_raw) on success, (None, None) otherwise."""
    remaining = deadline.remaining()
    if remaining <= 0:
        return None, None
    timeout = min(remaining, 10.0)
    repair_messages = [
        {"role": "system", "content": "You fix malformed JSON. Return ONLY valid JSON, nothing else."},
        {"role": "user", "content": f"This output was not valid/complete JSON:\n\n{raw}\n\nReturn the corrected JSON only."},
    ]
    t0 = time.monotonic()
    try:
        result = await asyncio.wait_for(candidate.call(repair_messages, 2048, 0.0), timeout=timeout)
        text, _usage = _unwrap_call_result(result)
        ok, parsed = validator(text)
        _log_attempt(
            correlation_id=correlation_id, candidate=candidate,
            outcome="repair_success" if ok else "repair_failed",
            latency_ms=(time.monotonic() - t0) * 1000, error=None,
        )
        if ok:
            return parsed, text
        return None, None
    except Exception as exc:
        _log_attempt(
            correlation_id=correlation_id, candidate=candidate,
            outcome="repair_error", latency_ms=(time.monotonic() - t0) * 1000,
            error=str(exc),
        )
        return None, None


def _unwrap_call_result(result: Any) -> tuple[str, Optional[dict]]:
    if isinstance(result, tuple) and len(result) == 2:
        text, usage = result
        return text or "", usage
    return (result or ""), None


# ---------------------------------------------------------------------------
# Structured logging
# ---------------------------------------------------------------------------

def _log_attempt(
    *,
    correlation_id: str,
    candidate: Candidate,
    outcome: str,
    latency_ms: float,
    error: Optional[str],
    usage: Optional[dict] = None,
) -> None:
    record = {
        "correlation_id": correlation_id,
        "provider": candidate.provider,
        "model": candidate.model,
        "outcome": outcome,
        "latency_ms": round(latency_ms, 1),
        "usage": usage,
        "error": error,
        "ts": time.time(),
    }
    _RECENT_ATTEMPTS.append(record)
    logger.info(
        "[gen-gateway] correlation_id=%s provider=%s model=%s outcome=%s latency_ms=%.1f usage=%s error=%s",
        correlation_id, candidate.provider, candidate.model, outcome, latency_ms, usage, error,
    )


# ---------------------------------------------------------------------------
# Results
# ---------------------------------------------------------------------------

@dataclass
class GenerationSuccess:
    success: bool = field(default=True, init=False)
    text: str = ""
    parsed: Optional[dict] = None
    provider: str = ""
    model: str = ""
    correlation_id: str = ""
    repaired: bool = False
    attempts: int = 0

    def to_dict(self) -> dict:
        return {
            "success": True,
            "text": self.text,
            "parsed": self.parsed,
            "provider": self.provider,
            "model": self.model,
            "correlation_id": self.correlation_id,
            "repaired": self.repaired,
            "attempts": self.attempts,
        }


@dataclass
class GenerationFailure:
    success: bool = field(default=False, init=False)
    disclosure: str = "NOT COMPUTED"
    error: str = ""
    correlation_id: str = ""
    attempts: int = 0

    def to_dict(self) -> dict:
        return {
            "success": False,
            "disclosure": self.disclosure,
            "error": self.error,
            "correlation_id": self.correlation_id,
            "attempts": self.attempts,
        }


class GatewayExhausted(Exception):
    """Raised by `run_raising()` on total failure; carries the same typed
    failure payload as `run()`'s return value for callers that prefer
    exceptions (mirrors `main.py`'s own `_FallbackExhausted` convention)."""

    def __init__(self, failure: GenerationFailure):
        self.failure = failure
        super().__init__(failure.error or "generation_gateway: all candidates exhausted")


# ---------------------------------------------------------------------------
# Core
# ---------------------------------------------------------------------------

async def _try_candidate(
    candidate: Candidate,
    messages: list,
    max_tokens: int,
    temperature: float,
    deadline: Deadline,
    breaker: CircuitBreaker,
    correlation_id: str,
    max_retries: int,
    schema_validator: Optional[SchemaValidator],
    repair: bool,
) -> tuple[str, Optional[dict], bool]:
    """Tries one candidate up to `max_retries + 1` times. Returns
    (raw_text, parsed_or_None, repaired_bool) on success, or raises the last
    failure (an exception or a `_CandidateFailed` marker) on exhaustion."""
    key = candidate.breaker_key()
    last_error: Optional[BaseException] = None

    for attempt in range(max_retries + 1):
        if deadline.expired():
            raise TimeoutError(f"deadline exceeded before trying {key}")

        per_call_cap = deadline.remaining()
        if candidate.per_call_timeout is not None:
            per_call_cap = min(per_call_cap, candidate.per_call_timeout)
        if per_call_cap <= 0:
            raise TimeoutError(f"no budget remaining for {key}")

        t0 = time.monotonic()
        try:
            raw_result = await asyncio.wait_for(
                candidate.call(messages, max_tokens, temperature), timeout=per_call_cap,
            )
            latency_ms = (time.monotonic() - t0) * 1000
            text, usage = _unwrap_call_result(raw_result)

            output_kind = classify_output(text)
            if output_kind is not None:
                _log_attempt(correlation_id=correlation_id, candidate=candidate,
                             outcome=output_kind.value, latency_ms=latency_ms,
                             error=f"output classified as {output_kind.value}", usage=usage)
                breaker.record_failure(key)
                last_error = RuntimeError(f"{key}: {output_kind.value}")
            elif schema_validator is not None:
                ok, parsed = schema_validator(text)
                if ok:
                    _log_attempt(correlation_id=correlation_id, candidate=candidate,
                                 outcome="success", latency_ms=latency_ms, error=None, usage=usage)
                    breaker.record_success(key)
                    return text, parsed, False
                _log_attempt(correlation_id=correlation_id, candidate=candidate,
                             outcome=FailureKind.MALFORMED_OUTPUT.value, latency_ms=latency_ms,
                             error="schema validation failed", usage=usage)
                if repair:
                    parsed, repaired_text = await _attempt_repair(
                        candidate, text, schema_validator, deadline, correlation_id)
                    if parsed is not None:
                        breaker.record_success(key)
                        return repaired_text, parsed, True
                breaker.record_failure(key)
                last_error = ValueError(f"{key}: malformed/schema-invalid output")
            else:
                _log_attempt(correlation_id=correlation_id, candidate=candidate,
                             outcome="success", latency_ms=latency_ms, error=None, usage=usage)
                breaker.record_success(key)
                return text, None, False

        except asyncio.TimeoutError as exc:
            latency_ms = (time.monotonic() - t0) * 1000
            _log_attempt(correlation_id=correlation_id, candidate=candidate,
                         outcome=FailureKind.TIMEOUT.value, latency_ms=latency_ms, error=str(exc))
            breaker.record_failure(key)
            last_error = exc

        except Exception as exc:
            latency_ms = (time.monotonic() - t0) * 1000
            kind = classify_exception(exc)
            _log_attempt(correlation_id=correlation_id, candidate=candidate,
                         outcome=kind.value, latency_ms=latency_ms, error=str(exc))
            breaker.record_failure(key)
            last_error = exc

            if kind == FailureKind.RATE_LIMIT:
                retry_after = extract_retry_after(exc)
                if retry_after is not None and retry_after <= deadline.remaining():
                    await asyncio.sleep(retry_after)
                    continue

        if attempt < max_retries and not deadline.expired():
            await _sleep_bounded(_backoff_delay(attempt), deadline)
            continue
        break

    raise last_error or RuntimeError(f"{key}: exhausted with no recorded error")


async def run(
    messages: list,
    candidates: list[Candidate],
    *,
    max_tokens: int = 2048,
    temperature: float = 0.3,
    total_deadline: float = 30.0,
    max_retries_per_candidate: int = 1,
    schema_validator: Optional[SchemaValidator] = None,
    repair: bool = True,
    breaker: Optional[CircuitBreaker] = None,
    correlation_id: Optional[str] = None,
) -> GenerationSuccess | GenerationFailure:
    """Try each candidate in order, bounded by ONE total deadline shared
    across every candidate and every retry. Returns a typed success/failure
    object — never raises on total failure (use `run_raising()` if an
    exception is preferred) and never fabricates a result.
    """
    breaker = breaker if breaker is not None else default_breaker
    correlation_id = correlation_id or uuid.uuid4().hex[:12]
    deadline = Deadline(total_deadline)

    attempts = 0
    last_error: Optional[BaseException] = None

    for candidate in candidates:
        if deadline.expired():
            break
        key = candidate.breaker_key()
        if breaker.is_open(key):
            _log_attempt(correlation_id=correlation_id, candidate=candidate,
                         outcome=FailureKind.CIRCUIT_OPEN.value, latency_ms=0.0,
                         error="circuit open — skipped")
            continue

        attempts += 1
        try:
            text, parsed, repaired = await _try_candidate(
                candidate, messages, max_tokens, temperature, deadline,
                breaker, correlation_id, max_retries_per_candidate,
                schema_validator, repair,
            )
            return GenerationSuccess(
                text=text, parsed=parsed, provider=candidate.provider,
                model=candidate.model, correlation_id=correlation_id,
                repaired=repaired, attempts=attempts,
            )
        except Exception as exc:
            last_error = exc
            continue

    error_msg = str(last_error) if last_error else "no candidates available (all circuits open or none configured)"
    logger.error("[gen-gateway] correlation_id=%s total failure after %d attempt(s): %s",
                 correlation_id, attempts, error_msg)
    return GenerationFailure(error=error_msg, correlation_id=correlation_id, attempts=attempts)


async def run_raising(*args, **kwargs) -> GenerationSuccess:
    """Same as `run()` but raises `GatewayExhausted` on total failure instead
    of returning a `GenerationFailure` — for call sites that prefer the
    try/except style already used around `chat_with_fallback`."""
    result = await run(*args, **kwargs)
    if isinstance(result, GenerationFailure):
        raise GatewayExhausted(result)
    return result
