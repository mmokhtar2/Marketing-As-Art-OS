"""Per-key, per-minute output-token budget for providers that cap output tokens per minute.

Groq's free tier caps qwen/qwen3.8-27b at 1000 output tokens per minute per key. A request that asks for more than is
left is rejected with a 429, and a request that takes the whole minute puts the key into cooldown. This tracker records
the tokens each key has used in the last 60 seconds so a call can be sized to what is left (`grant`) and a key with
too little left is skipped instead of called (`MIN_USEFUL`).

State is per process and in memory. Nothing here calls a provider.
"""
from __future__ import annotations

import os
import threading
import time
from collections import deque
from typing import Callable, Deque, Dict, Optional, Tuple

WINDOW_SECS = 60.0
MIN_USEFUL = 300          # a key with fewer output tokens than this left is not worth calling


def limit_for(account: str, model: str) -> Optional[int]:
    """Output tokens per minute for this key and model, None when it is not capped here."""
    if not str(account).startswith("groq"):
        return None
    if "qwen" in str(model).lower():
        return int(os.getenv("GROQ_QWEN_OTPM", "1000"))
    return int(os.getenv("GROQ_OTPM", "8000"))


class TokenBudget:
    def __init__(self, clock: Callable[[], float] = time.monotonic):
        self._clock = clock
        self._lock = threading.Lock()
        self._log: Dict[Tuple[str, str], Deque[list]] = {}     # (account, model) -> [[time, tokens], ...]

    def _used(self, key: Tuple[str, str], now: float) -> int:
        q = self._log.get(key)
        if not q:
            return 0
        while q and now - q[0][0] >= WINDOW_SECS:
            q.popleft()
        return sum(t for _, t in q)

    def remaining(self, account: str, model: str) -> Optional[int]:
        """Output tokens still available in this minute (None when the key is not capped)."""
        cap = limit_for(account, model)
        if cap is None:
            return None
        with self._lock:
            return max(0, cap - self._used((account, model), self._clock()))

    def grant(self, account: str, model: str, wanted: int) -> Optional[int]:
        """Reserve up to `wanted` tokens and return how many may be requested: min(wanted, what is left). None when
        the key is not capped (use `wanted` as is); 0 when fewer than MIN_USEFUL are left (do not call)."""
        cap = limit_for(account, model)
        if cap is None:
            return None
        with self._lock:
            now = self._clock()
            left = max(0, cap - self._used((account, model), now))
            if left < MIN_USEFUL:
                return 0
            n = min(int(wanted), left)
            self._log.setdefault((account, model), deque()).append([now, n])
            return n

    def settle(self, account: str, model: str, reserved: int, actual: Optional[int]) -> None:
        """Replace the reservation of `reserved` tokens by what the call really produced."""
        if actual is None or limit_for(account, model) is None:
            return
        with self._lock:
            q = self._log.get((account, model))
            if not q:
                return
            for entry in reversed(q):
                if entry[1] == reserved:
                    entry[1] = max(0, min(reserved, int(actual)))
                    break

    def charge(self, account: str, model: str, tokens: int) -> None:
        """Count tokens spent outside grant() (e.g. a call that was rejected as too large)."""
        if limit_for(account, model) is None:
            return
        with self._lock:
            self._log.setdefault((account, model), deque()).append([self._clock(), int(tokens)])

    def exhaust(self, account: str, model: str) -> None:
        """The provider said this key is out of tokens for the minute: stop calling it until the window passes."""
        cap = limit_for(account, model)
        if cap is not None:
            self.charge(account, model, cap)

    def reset(self) -> None:
        with self._lock:
            self._log.clear()


BUDGET = TokenBudget()


class BudgetExhausted(Exception):
    """Raised instead of calling a provider whose per-minute token budget is spent."""
