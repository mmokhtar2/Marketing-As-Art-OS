"""Per-key cooldowns for the text providers (ordered fallback, see main.chat_with_fallback).

An *account* is one API key at one provider: nvidia, nvidia-2, groq, groq-2, openrouter, openrouter-2 (a provider's
backup model shares its key's account). The fallback tries the accounts in order and moves on only when one fails;
this module remembers which accounts must not be called for a while, so a key that has run out of quota is skipped
instead of being hit again by every request.

* A 429 puts the key on cooldown until the provider says it may be used again. The wait is read from what the provider
  actually sends: a Retry-After / x-ratelimit-reset header, OpenRouter's X-RateLimit-Reset epoch, or Groq's "Please try
  again in 5m29s". With no hint it is 60 s, or until 00:00 UTC for a per-day limit. A per-day limit (free-models-per-day,
  tokens per day) cools the whole key; any other 429 (a per-minute limit) cools only the model that was called.
* Three timeouts or connection errors within 60 s put the key on a 30 s cooldown.
* An empty or malformed reply is a quality problem, not a capacity one: the next candidate is tried, no cooldown.

State is per process and in memory. Nothing here calls a provider.
"""
from __future__ import annotations

import datetime as dt
import re
import threading
import time
from typing import Callable, Dict, List, Optional, Tuple

DEFAULT_RATE_LIMIT_SECS = 60.0
TIMEOUT_THRESHOLD = 3                 # timeouts within TIMEOUT_WINDOW_SECS that trigger a cooldown
TIMEOUT_WINDOW_SECS = 60.0
TIMEOUT_COOLDOWN_SECS = 30.0
MODEL_TIMEOUT_THRESHOLD = 2           # a single model that timed out this many times within the window is cooled down
MODEL_TIMEOUT_WINDOW_SECS = 180.0
MODEL_TIMEOUT_COOLDOWN_SECS = 180.0
MIN_COOLDOWN_SECS = 5.0
MAX_COOLDOWN_SECS = 86400.0

_DAILY = re.compile(r"per[- ]day|tokens per day|requests per day|\(TPD\)|\(RPD\)|free-models-per-day", re.I)
_PART = re.compile(r"(\d+(?:\.\d+)?)\s*(ms|h|m|s)(?![A-Za-z])", re.I)
_TRY_AGAIN = re.compile(r"try again in\s+((?:\d+(?:\.\d+)?\s*(?:ms|h|m|s)\s*)+)", re.I)
_RESET_EPOCH = re.compile(r"X-RateLimit-Reset['\"]?\s*[:=]\s*['\"]?(\d{9,13})", re.I)
_UNITS = {"h": 3600.0, "m": 60.0, "s": 1.0, "ms": 0.001}


def parse_duration(text: object) -> Optional[float]:
    """'5m29.616s' -> 329.616, '1h2m' -> 3720, '7.66s' -> 7.66, '30' -> 30.0; None when it is not a duration."""
    s = str(text or "").strip()
    if not s:
        return None
    parts = _PART.findall(s)
    if parts:
        return sum(float(n) * _UNITS[u.lower()] for n, u in parts)
    try:
        return float(s)
    except ValueError:
        return None


def is_rate_limit(exc: BaseException) -> bool:
    return (getattr(exc, "status_code", None) == 429 or type(exc).__name__ == "RateLimitError"
            or "Error code: 429" in str(exc)[:120])


_SLOW_NAMES = {"APITimeoutError", "APIConnectionError", "ConnectTimeout", "ReadTimeout", "TimeoutException",
               "ConnectError", "PoolTimeout", "RemoteProtocolError"}


def is_slow(exc: BaseException) -> bool:
    """A timeout or a failed connection: the provider is slow or unreachable, not out of quota."""
    return isinstance(exc, (TimeoutError, ConnectionError)) or type(exc).__name__ in _SLOW_NAMES


def _until_utc_midnight(now: float) -> float:
    d = dt.datetime.fromtimestamp(now, dt.timezone.utc)
    nxt = (d + dt.timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return nxt.timestamp() - now


def retry_after(exc: BaseException, now: Optional[float] = None) -> Tuple[float, bool]:
    """(seconds to wait, is it a per-day limit) for a rate-limit error, from what the provider sent."""
    now = time.time() if now is None else now
    text = str(exc)
    daily = bool(_DAILY.search(text))
    seconds: Optional[float] = None
    headers = getattr(getattr(exc, "response", None), "headers", None)
    if headers is not None:
        for name in ("retry-after", "x-ratelimit-reset-requests", "x-ratelimit-reset-tokens"):
            try:
                v = parse_duration(headers.get(name))
            except Exception:  # noqa: BLE001
                v = None
            if v:
                seconds = v
                break
    if seconds is None:
        m = _RESET_EPOCH.search(text)                         # OpenRouter: X-RateLimit-Reset, epoch ms
        if m:
            epoch = float(m.group(1))
            epoch = epoch / 1000.0 if epoch > 1e11 else epoch
            seconds = epoch - now
    if seconds is None:
        m = _TRY_AGAIN.search(text)                           # Groq: "Please try again in 5m29.616s"
        if m:
            seconds = parse_duration(m.group(1))
    if seconds is None:
        seconds = _until_utc_midnight(now) if daily else DEFAULT_RATE_LIMIT_SECS
    return max(MIN_COOLDOWN_SECS, min(MAX_COOLDOWN_SECS, seconds)), daily


CAPACITY_WINDOW_SECS = 900.0
CAPACITY_MIN_CALLS = 5


class ProviderState:
    """Which accounts (and, for per-minute limits, which models of an account) are cooling down."""

    def __init__(self, clock: Callable[[], float] = time.time):
        self._clock = clock
        self._lock = threading.Lock()
        self._until: Dict[Tuple[str, str], Tuple[float, str]] = {}      # (account, scope) -> (epoch, reason)
        self._slow: Dict[str, List[float]] = {}
        self._outcomes: List[Tuple[float, bool]] = []       # recent calls, for the capacity indicator

    def cooling(self, account: str, model: str = "") -> float:
        """Seconds left on the account's cooldown (whole key, or this model), 0 when it may be called."""
        now = self._clock()
        with self._lock:
            left = max((self._until.get((account, scope), (0.0, ""))[0] - now for scope in ("*", model)), default=0.0)
        return max(0.0, left)

    def _note(self, ok: bool) -> None:
        now = self._clock()
        with self._lock:
            self._outcomes = [o for o in self._outcomes[-199:] if now - o[0] < CAPACITY_WINDOW_SECS] + [(now, ok)]

    def failed(self) -> None:
        """A call that failed for a reason with no cooldown of its own."""
        self._note(False)

    def capacity(self) -> dict:
        """Success rate of recent model calls; "unknown" until there are enough to judge."""
        now = self._clock()
        with self._lock:
            recent = [ok for t, ok in self._outcomes if now - t < CAPACITY_WINDOW_SECS]
        if len(recent) < CAPACITY_MIN_CALLS:
            return {"level": "unknown", "calls": len(recent), "success_rate": None}
        rate = sum(recent) / len(recent)
        level = "good" if rate >= 0.8 else "limited" if rate >= 0.4 else "low"
        return {"level": level, "calls": len(recent), "success_rate": round(rate, 2)}

    def rate_limited(self, account: str, model: str, exc: BaseException) -> float:
        self._note(False)
        seconds, daily = retry_after(exc, self._clock())
        scope = "*" if daily or not model else model
        with self._lock:
            self._until[(account, scope)] = (self._clock() + seconds, "per-day limit" if daily else "rate limit")
        return seconds

    def timed_out(self, account: str) -> float:
        """Record a timeout; returns the cooldown it triggered (0 when below the threshold)."""
        now = self._clock()
        with self._lock:
            recent = [t for t in self._slow.get(account, []) if now - t < TIMEOUT_WINDOW_SECS] + [now]
            self._slow[account] = recent
            if len(recent) >= TIMEOUT_THRESHOLD:
                self._until[(account, "*")] = (now + TIMEOUT_COOLDOWN_SECS, "timeouts")
                self._slow[account] = []
                return TIMEOUT_COOLDOWN_SECS
        return 0.0

    def timed_out_model(self, account: str, model: str, threshold: int = MODEL_TIMEOUT_THRESHOLD,
                        cooldown: float = MODEL_TIMEOUT_COOLDOWN_SECS) -> float:
        """A timeout of ONE model (OpenRouter's free models time out far more often than the key itself fails): after
        `threshold` timeouts within MODEL_TIMEOUT_WINDOW_SECS that model alone is skipped for `cooldown` seconds.
        Returns the cooldown it triggered (0 below the threshold)."""
        self._note(False)
        now = self._clock()
        slot = f"{account}|{model}"
        with self._lock:
            recent = [t for t in self._slow.get(slot, []) if now - t < MODEL_TIMEOUT_WINDOW_SECS] + [now]
            self._slow[slot] = recent
            if len(recent) >= threshold:
                self._until[(account, model)] = (now + cooldown, "timeouts")
                self._slow[slot] = []
                return cooldown
        return 0.0

    def succeeded(self, account: str, model: str = "") -> None:
        self._note(True)
        with self._lock:
            self._slow.pop(account, None)
            if model:
                self._slow.pop(f"{account}|{model}", None)

    def reset(self) -> None:
        with self._lock:
            self._until.clear()
            self._slow.clear()
            self._outcomes.clear()

    def snapshot(self) -> List[dict]:
        now = self._clock()
        with self._lock:
            return sorted(({"account": a, "scope": s, "seconds_left": round(u - now, 1), "reason": r}
                           for (a, s), (u, r) in self._until.items() if u > now),
                          key=lambda d: (d["account"], d["scope"]))


STATE = ProviderState()


def fmt_wait(seconds: float) -> str:
    s = int(round(seconds))
    return f"{s // 3600}h{(s % 3600) // 60}m" if s >= 3600 else f"{s // 60}m{s % 60}s" if s >= 60 else f"{s}s"
