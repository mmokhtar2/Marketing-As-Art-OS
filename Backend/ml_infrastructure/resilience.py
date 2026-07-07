"""
Resilience Infrastructure - Day 2 (Sprint 2.1)
Model-call fallback chains, per-model rate limiting, and a prompt-hash response cache.

Built FIRST (before the endpoint pass) so every generation endpoint can wrap its
model call in one line: `await call_with_fallback(primary, chain, call_fn)`.
"""

import asyncio
import hashlib
import json
import logging
import random
import time
from typing import Any, Callable, Dict, List, Optional

logger = logging.getLogger(__name__)


# ─────────────────────────────────────────────
# Per-model token bucket (40 req/min guard per model)
# ─────────────────────────────────────────────
class TokenBucket:
    """Simple in-memory token bucket: `capacity` tokens refilled over `period` seconds."""

    def __init__(self, capacity: int = 40, period_seconds: float = 60.0):
        self.capacity = capacity
        self.period = period_seconds
        self.tokens = float(capacity)
        self.last_refill = time.monotonic()
        self._lock = asyncio.Lock()

    async def acquire(self) -> bool:
        async with self._lock:
            now = time.monotonic()
            elapsed = now - self.last_refill
            refill = elapsed * (self.capacity / self.period)
            self.tokens = min(self.capacity, self.tokens + refill)
            self.last_refill = now
            if self.tokens >= 1:
                self.tokens -= 1
                return True
            return False

    async def wait_for_slot(self, max_wait_seconds: float = 5.0):
        """Block (briefly) until a slot frees up, or give up after max_wait_seconds."""
        start = time.monotonic()
        while time.monotonic() - start < max_wait_seconds:
            if await self.acquire():
                return True
            await asyncio.sleep(0.25)
        return False


class ModelRateLimiter:
    """Registry of one TokenBucket per model_id."""

    def __init__(self, capacity: int = 40, period_seconds: float = 60.0):
        self._buckets: Dict[str, TokenBucket] = {}
        self.capacity = capacity
        self.period = period_seconds

    def _bucket_for(self, model_id: str) -> TokenBucket:
        if model_id not in self._buckets:
            self._buckets[model_id] = TokenBucket(self.capacity, self.period)
        return self._buckets[model_id]

    async def acquire(self, model_id: str, max_wait_seconds: float = 5.0) -> bool:
        return await self._bucket_for(model_id).wait_for_slot(max_wait_seconds)


rate_limiter = ModelRateLimiter(capacity=40, period_seconds=60.0)


# ─────────────────────────────────────────────
# Prompt-hash cache (Upstash-backed if configured, in-memory fallback otherwise)
# ─────────────────────────────────────────────
class PromptCache:
    """
    Caches model outputs keyed by a hash of (model, messages, temperature).
    Uses Upstash Redis REST API if UPSTASH_REDIS_REST_URL/TOKEN are set,
    otherwise falls back to a bounded in-memory dict so behavior is identical
    locally and in tests.
    """

    def __init__(self, ttl_seconds: int = 900, max_local_entries: int = 500):
        import os
        self.ttl_seconds = ttl_seconds
        self.upstash_url = os.getenv("UPSTASH_REDIS_REST_URL")
        self.upstash_token = os.getenv("UPSTASH_REDIS_REST_TOKEN")
        self._local: Dict[str, tuple] = {}
        self._max_local = max_local_entries

    @staticmethod
    def make_key(model: str, messages: list, temperature: float) -> str:
        payload = json.dumps({"model": model, "messages": messages, "temperature": temperature},
                              sort_keys=True, default=str)
        return "promptcache:" + hashlib.sha256(payload.encode()).hexdigest()

    async def get(self, key: str) -> Optional[Any]:
        if self.upstash_url and self.upstash_token:
            try:
                import httpx
                async with httpx.AsyncClient(timeout=3.0) as client:
                    resp = await client.get(
                        f"{self.upstash_url}/get/{key}",
                        headers={"Authorization": f"Bearer {self.upstash_token}"},
                    )
                    if resp.status_code == 200:
                        data = resp.json().get("result")
                        return json.loads(data) if data else None
            except Exception as e:
                logger.warning(f"Upstash cache GET skip: {e}")
                return None
        # In-memory fallback
        entry = self._local.get(key)
        if not entry:
            return None
        value, expires_at = entry
        if time.time() > expires_at:
            self._local.pop(key, None)
            return None
        return value

    async def set(self, key: str, value: Any):
        if self.upstash_url and self.upstash_token:
            try:
                import httpx
                async with httpx.AsyncClient(timeout=3.0) as client:
                    await client.post(
                        f"{self.upstash_url}/set/{key}",
                        headers={"Authorization": f"Bearer {self.upstash_token}"},
                        json={"value": json.dumps(value, default=str), "EX": self.ttl_seconds},
                    )
                    return
            except Exception as e:
                logger.warning(f"Upstash cache SET skip: {e}")
        # In-memory fallback (bounded, evict oldest on overflow)
        if len(self._local) >= self._max_local:
            oldest_key = next(iter(self._local))
            self._local.pop(oldest_key, None)
        self._local[key] = (value, time.time() + self.ttl_seconds)


prompt_cache = PromptCache(ttl_seconds=900)


# ─────────────────────────────────────────────
# call_with_fallback: primary -> chain[], with retries + jitter + rate limiting + cache
# ─────────────────────────────────────────────
class AllModelsFailedError(Exception):
    """Raised when primary and every fallback in the chain fail."""
    def __init__(self, attempts: List[Dict]):
        self.attempts = attempts
        super().__init__(f"All models failed: {[a['model'] for a in attempts]}")


async def call_with_fallback(
    primary: str,
    chain: List[str],
    call_fn: Callable[..., Any],
    messages: list,
    temperature: float = 0.3,
    max_tokens: int = 1024,
    timeout_secs: float = 45.0,
    retries: int = 2,
    use_cache: bool = True,
    extra_body: Optional[dict] = None,
) -> Dict:
    """
    Calls `call_fn(model, messages, temperature, max_tokens, timeout_secs, extra_body)`
    against `primary` first, then each model in `chain` in order, on failure/timeout.
    Each model gets up to `retries` attempts with jittered backoff before moving on.

    Returns:
        {
            "result": <call_fn return value>,
            "model_used": str,
            "attempts": [{"model": ..., "error": ... | None, "latency_ms": float}],
            "cache_hit": bool,
        }
    Raises:
        AllModelsFailedError if every model in [primary] + chain is exhausted.
    """
    models_to_try = [primary] + [m for m in chain if m != primary]
    attempts: List[Dict] = []

    cache_key = None
    if use_cache:
        cache_key = prompt_cache.make_key(primary, messages, temperature)
        cached = await prompt_cache.get(cache_key)
        if cached is not None:
            return {"result": cached, "model_used": primary, "attempts": [], "cache_hit": True}

    for model in models_to_try:
        for attempt_num in range(retries + 1):
            start = time.monotonic()
            try:
                allowed = await rate_limiter.acquire(model, max_wait_seconds=5.0)
                if not allowed:
                    raise TimeoutError(f"Rate limit: no free slot for {model}")

                result = await asyncio.wait_for(
                    call_fn(model, messages, temperature, max_tokens, extra_body),
                    timeout=timeout_secs,
                )
                latency_ms = (time.monotonic() - start) * 1000
                attempts.append({"model": model, "error": None, "latency_ms": latency_ms})

                if use_cache and cache_key:
                    await prompt_cache.set(cache_key, result)

                return {
                    "result": result,
                    "model_used": model,
                    "attempts": attempts,
                    "cache_hit": False,
                }
            except Exception as e:
                latency_ms = (time.monotonic() - start) * 1000
                attempts.append({"model": model, "error": str(e), "latency_ms": latency_ms})
                logger.warning(
                    f"[fallback] {model} attempt {attempt_num + 1}/{retries + 1} failed: {e}"
                )
                if attempt_num < retries:
                    backoff = (2 ** attempt_num) + random.uniform(0, 0.5)
                    await asyncio.sleep(backoff)
                # else: fall through to next model in chain

    raise AllModelsFailedError(attempts)
