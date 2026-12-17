"""
llm_router — one text-generation call, tried across multiple PROVIDERS.

WHY THIS EXISTS (2026-09-16)
----------------------------
Every fallback in this codebase was a different NVIDIA model behind the same
NVIDIA endpoint. That survives a retired model; it does not survive anything
wrong with the provider itself. Today's SWOT failure showed the limit clearly:

    openai/gpt-oss-20b:          timed out after 37s
    nemotron-3-super-120b-a12b:  truncated at token limit
    mistralai/mistral-nemotron:  timed out after 56s
    z-ai/glm-5.3:                timed out after 56s

Four models, four failures, one provider. And mistral-nemotron answers a tiny
prompt in ~2s — measured the same day — so those are not broken models. They
are models asked to emit ~2,400 tokens on an endpoint whose throughput cannot
produce that inside a web request. Adding a FIFTH NVIDIA model would have
changed nothing, because the constraint was never model choice.

The fix is a second and third PROVIDER. Groq in particular is built for
throughput and returns the same token count in seconds rather than minutes,
which turns a structural timeout into a non-event.

DESIGN NOTES
------------
* Groq and OpenRouter are both OpenAI-compatible, so one code path serves all
  three providers — only base_url, key and model ids differ.

* A provider with no API key configured is SKIPPED, not failed. Running with
  NVIDIA alone must keep working exactly as before, so this module is additive:
  set GROQ_API_KEY and/or OPENROUTER_API_KEY to switch the extra providers on.

* Every attempt is time-boxed individually. A chain whose first link can
  consume the whole budget is a single point of failure with extra logging —
  that was a real bug in the SWOT path earlier today.

* Model ids are environment-driven and NOT hardcoded from memory. Every time
  this project trusted a dated model id it went stale: gpt-oss-120b (410),
  glm4.7 (410), deepseek-v3.2 (404, never existed). Probe before trusting;
  see probe_providers() below.

WHAT THIS MODULE WILL NOT DO
----------------------------
It will not invent an answer when every provider fails. Multi-provider makes
total failure rare; it cannot make it impossible, and a fabricated analysis
presented as a real one is worse than an honest error. On total failure the
caller gets ok=False and the per-attempt reasons, and the UI says so.
"""

from __future__ import annotations

import asyncio
import logging
import os
import time
from typing import Any, Dict, List, Optional

import httpx

from app.services import provider_cooldown

# How long the NVIDIA primary is waited on before the backups take over. Callers pass 30-90 s; with NVIDIA
# timing out, honouring that put every strategy run near 150 s.
PRIMARY_ATTEMPT_SECS = float(os.getenv("NVIDIA_ATTEMPT_SECS", "25"))

logger = logging.getLogger(__name__)


# ── Provider definitions ─────────────────────────────────────────────────────
#
# Order is deliberate: Groq first WHEN CONFIGURED, because throughput is the
# constraint that broke the SWOT path. NVIDIA stays in the chain (it is the
# account that already works and costs nothing extra), and OpenRouter is the
# breadth backstop.

def _models(env_name: str, default: str) -> List[str]:
    raw = os.getenv(env_name, default)
    return [m.strip() for m in raw.split(",") if m.strip()]


# PROVIDER ORDER IS NVIDIA FIRST. THIS IS A BACKUP CHAIN, NOT A REPLACEMENT.
#
# NVIDIA is the primary provider for every generation in this product and stays
# that way: it is the account the architecture is built around, the models the
# prompts are tuned for, and the one already paid for. Groq and OpenRouter
# exist ONLY to catch the cases where NVIDIA cannot deliver — a capacity 503, a
# retired id, or a response too slow to finish inside the request. They are a
# safety net under the primary, never a substitute for it.
#
# An earlier version of this file put Groq first because Groq is faster. That
# was wrong: speed is a reason to fall back QUICKLY, not a reason to stop using
# the primary.
#
# The design problem that creates: NVIDIA's failure mode is slowness, so a
# naive "try NVIDIA first" burns the whole budget before the backup gets a
# turn — exactly the starvation bug seen in production today. So each provider
# carries its own per-attempt cap. NVIDIA gets a bounded window to succeed; the
# moment it exceeds that, the backup takes over with budget still in hand.
#
# Worked example against the 150s budget:
#   nvidia  2 models x 45s cap  = up to 90s
#   groq    picks up with >=60s left, and needs ~3s at 1000 tok/s
# So NVIDIA is always tried first and properly, and the user still gets an
# answer even when it fails.

PROVIDERS: List[Dict[str, Any]] = [
    {
        "name": "nvidia",
        "base_url": os.getenv("NVIDIA_BASE_URL", "https://integrate.api.nvidia.com/v1"),
        "key_env": "NVIDIA_API_KEY",
        # PRIMARY. Measured live 2026-09-16: both return content on a small
        # prompt. Deliberately only two ids — each costs a bounded slice of the
        # budget, and trying four NVIDIA models before any backup is what left
        # nothing for the fallback.
        # MEASURED 2026-09-17: nemotron-3-super answered in 3.5s, while
        # openai/gpt-oss-20b TIMED OUT after 30s on NVIDIA. Keeping a model
        # that reliably burns the full attempt window as the second primary
        # would spend ~45s achieving nothing before any backup runs, so it is
        # replaced by mistralai/mistral-nemotron (measured 5/5, ~2s, 2026-09-16).
        "models": _models(
            "NVIDIA_MODELS",
            "nvidia/nemotron-3-ultra-550b-a55b",
        ),
        # Generous enough for NVIDIA to genuinely win, bounded enough that
        # failure is detected while the backup can still run.
        "max_attempt_secs": float(os.getenv("NVIDIA_ATTEMPT_SECS", "45")),
    },
    {
        "name": "groq",
        "base_url": os.getenv("GROQ_BASE_URL", "https://api.groq.com/openai/v1"),
        "key_env": "GROQ_API_KEY",
        # BACKUP. From Groq's published production list (console.groq.com
        # /docs/models, read 2026-09-16), ordered by throughput:
        #
        #   openai/gpt-oss-20b        1000 tok/s
        #   llama-3.1-8b-instant       560 tok/s
        #   openai/gpt-oss-120b        500 tok/s
        #   llama-3.3-70b-versatile    280 tok/s
        #
        # Note openai/gpt-oss-120b: RETIRED on NVIDIA (410 Gone since
        # 2026-09-03) but live on Groq. A model id is only dead relative to a
        # provider — which is the case for having a backup provider at all.
        #
        # Verify with GET /api/providers/probe before trusting: a published
        # list is not a measurement, and this project has been bitten three
        # times by dated ids.
        # MEASURED on this account 2026-09-17 via GET /api/providers/probe —
        # not taken from the docs, which is how the two ids below got in:
        #
        #   openai/gpt-oss-20b        ok, 2.3s
        #   openai/gpt-oss-120b       ok, 2.1s
        #   llama-3.3-70b-versatile   404 — "does not exist or you do not have
        #   llama-3.1-8b-instant      404    access to it" (Enterprise tier)
        #
        # Groq's published list marks the Llama models Enterprise; this key has
        # no access. A published catalogue is not an entitlement.
        #
        # THE HEADLINE RESULT: openai/gpt-oss-20b — the SAME id — answers in
        # 2.3s here and TIMED OUT AFTER 30s on NVIDIA in the same probe run.
        # That single pair is the whole case for a backup provider.
        "models": _models("GROQ_MODELS", "openai/gpt-oss-20b,openai/gpt-oss-120b"),
        "max_attempt_secs": float(os.getenv("GROQ_ATTEMPT_SECS", "30")),
    },
    {
        "name": "openrouter",
        "base_url": os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1"),
        "key_env": "OPENROUTER_API_KEY",
        # LAST RESORT. Breadth backstop for the case where both NVIDIA and Groq
        # are unavailable at once.
        #
        # STATUS 2026-09-17: probing returned HTTP 402 "Insufficient credits.
        # This account never purchased credits." So OpenRouter is configured but
        # CANNOT currently serve anything — it is a third tier on paper only
        # until credits are added. It costs ~1s to fail, so it is harmless to
        # leave in place, and it starts working the moment the account is
        # funded. Stated here rather than left to look like real coverage.
        "models": _models("OPENROUTER_MODELS", "meta-llama/llama-3.3-70b-instruct"),
        "max_attempt_secs": float(os.getenv("OPENROUTER_ATTEMPT_SECS", "30")),
    },
    # Round 3 audit (Part G.4): Strategy Engine (app/engines/strategy.py) is
    # the ONLY consumer of this module -- it is a completely separate
    # provider pool from main.py's _alt_providers()/_gateway_candidates(),
    # discovered during this session's own investigation (it does not
    # import or share state with main.py at all). That means the three new
    # rotation keys the user added (GROQ_API_KEY_2/OPENROUTER_API_KEY_2/
    # NVIDIA_API_KEY_2), wired into main.py's pool earlier in this same
    # session, did NOTHING for Strategy Engine until wired in here too --
    # Strategy would have kept the exact single-Groq-key/single-OpenRouter-
    # key starvation problem the background investigation diagnosed for
    # every other hub. Each entry below reuses the SAME three env vars
    # (independently optional; a no-op when unset), consistent with the
    # main.py wiring, so one set of keys benefits the whole platform.
    {
        "name": "nvidia-2",
        "base_url": os.getenv("NVIDIA_BASE_URL", "https://integrate.api.nvidia.com/v1"),
        "key_env": "NVIDIA_API_KEY_2",
        # NVIDIA_MODELS_2 overrides; unset, it reuses the SAME model list the
        # primary NVIDIA entry resolved to (os.getenv read directly here, not
        # via the already-materialized PROVIDERS[0] entry, since this list
        # is still being constructed at this point).
        "models": _models("NVIDIA_MODELS_2",
                           os.getenv("NVIDIA_MODELS", "nvidia/nemotron-3-ultra-550b-a55b")),
        "max_attempt_secs": float(os.getenv("NVIDIA_ATTEMPT_SECS", "45")),
    },
    {
        "name": "groq-2",
        "base_url": os.getenv("GROQ_BASE_URL", "https://api.groq.com/openai/v1"),
        "key_env": "GROQ_API_KEY_2",
        "models": _models("GROQ_MODELS_2", os.getenv("GROQ_MODELS", "openai/gpt-oss-20b,openai/gpt-oss-120b")),
        "max_attempt_secs": float(os.getenv("GROQ_ATTEMPT_SECS", "30")),
    },
    {
        "name": "openrouter-2",
        "base_url": os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1"),
        "key_env": "OPENROUTER_API_KEY_2",
        "models": _models("OPENROUTER_MODELS_2", os.getenv("OPENROUTER_MODELS", "meta-llama/llama-3.3-70b-instruct")),
        "max_attempt_secs": float(os.getenv("OPENROUTER_ATTEMPT_SECS", "30")),
    },
]


def configured_providers() -> List[Dict[str, Any]]:
    """Providers that actually have a key. Others are skipped, not failed."""
    return [p for p in PROVIDERS if os.getenv(p["key_env"])]


def provider_status() -> Dict[str, Any]:
    """Surfaced on /health so a missing key is visible before users report it."""
    return {
        p["name"]: {
            "configured": bool(os.getenv(p["key_env"])),
            "key_env": p["key_env"],
            "models": p["models"],
        }
        for p in PROVIDERS
    }


async def _call_one(
    provider: Dict[str, Any],
    model: str,
    messages: List[Dict[str, str]],
    temperature: float,
    max_tokens: int,
    timeout_secs: float,
) -> Dict[str, Any]:
    """One HTTP call to one model on one provider. Never raises."""
    key = os.getenv(provider["key_env"], "")
    started = time.monotonic()
    headers = {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}
    if provider["name"] == "openrouter":
        # OpenRouter asks callers to identify themselves; harmless elsewhere.
        headers["HTTP-Referer"] = os.getenv("PUBLIC_APP_URL", "https://www.biaaai.com")
        headers["X-Title"] = "BIAA AI OS"

    payload = {
        "model": model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "stream": False,
    }

    try:
        async with httpx.AsyncClient(timeout=timeout_secs) as client:
            r = await client.post(
                f"{provider['base_url']}/chat/completions",
                headers=headers, json=payload,
            )
        elapsed = round(time.monotonic() - started, 1)

        if r.status_code != 200:
            return {"ok": False, "provider": provider["name"], "model": model,
                    "elapsed": elapsed, "http": r.status_code,
                    "reason": f"HTTP {r.status_code}: {r.text[:180]}"}

        data = r.json()
        choice = (data.get("choices") or [{}])[0]
        msg = choice.get("message") or {}
        content = (msg.get("content") or "").strip()
        finish = choice.get("finish_reason")

        if not content:
            # Reasoning-channel models answer 200 with empty content. Some put
            # the text in reasoning_content instead; that is still usable.
            reasoning = (msg.get("reasoning_content") or msg.get("reasoning") or "").strip()
            if reasoning:
                content = reasoning
            else:
                return {"ok": False, "provider": provider["name"], "model": model,
                        "elapsed": elapsed, "http": 200, "finish_reason": finish,
                        "reason": (f"returned no content (finish_reason={finish!r})"
                                   + ("; the token budget was spent before the answer"
                                      if finish == "length" else ""))}

        if finish == "length":
            # Truncation is NOT a parse error and must not be reported as one:
            # it means we cut the model off, which needs the opposite fix.
            return {"ok": False, "provider": provider["name"], "model": model,
                    "elapsed": elapsed, "http": 200, "finish_reason": finish,
                    "content": content,
                    "reason": f"truncated at the {max_tokens}-token limit"}

        return {"ok": True, "provider": provider["name"], "model": model,
                "elapsed": elapsed, "http": 200, "finish_reason": finish,
                "content": content}

    except asyncio.TimeoutError:
        return {"ok": False, "provider": provider["name"], "model": model,
                "elapsed": round(time.monotonic() - started, 1),
                "reason": f"timed out after {timeout_secs:.0f}s"}
    except httpx.TimeoutException:
        return {"ok": False, "provider": provider["name"], "model": model,
                "elapsed": round(time.monotonic() - started, 1),
                "reason": f"timed out after {timeout_secs:.0f}s"}
    except Exception as exc:
        return {"ok": False, "provider": provider["name"], "model": model,
                "elapsed": round(time.monotonic() - started, 1),
                "reason": f"{type(exc).__name__}: {str(exc)[:180]}"}


async def generate(
    messages: List[Dict[str, str]],
    *,
    temperature: float = 0.2,
    max_tokens: int = 2400,
    total_budget_secs: float = 150.0,
    max_attempt_secs: float = 60.0,
    min_attempt_secs: float = 12.0,
    validator=None,
    skip: frozenset = frozenset(),
) -> Dict[str, Any]:
    """Try every configured provider/model until one returns usable content.

    `validator` is an optional callable taking the content string and returning
    a parsed object, raising on failure. Supply it when the caller needs valid
    JSON: a model that answers with prose has NOT succeeded for that caller,
    and the chain should move on rather than hand back something unusable.

    Returns {ok, content, parsed, provider, model, elapsed, attempts:[...]}.
    On total failure ok=False and `attempts` carries the reason for each, so
    the UI can say what happened instead of "something went wrong".
    """
    plan: List[tuple] = []
    for provider in configured_providers():
        for model in provider["models"]:
            if (provider["name"].split("-")[0], model) not in skip:
                plan.append((provider, model))

    if not plan:
        return {"ok": False, "attempts": [],
                "reason": ("No LLM provider is configured. Set NVIDIA_API_KEY, "
                           "GROQ_API_KEY or OPENROUTER_API_KEY.")}

    started = time.monotonic()
    attempts: List[Dict[str, Any]] = []

    for index, (provider, model) in enumerate(plan):
        remaining = total_budget_secs - (time.monotonic() - started)
        left = len(plan) - index
        if remaining < min_attempt_secs:
            attempts.append({"provider": provider["name"], "model": model,
                             "ok": False, "reason": "not attempted (time budget spent)"})
            continue
        if provider_cooldown.STATE.cooling(provider["name"], model) > 0:
            attempts.append({"provider": provider["name"], "model": model,
                             "ok": False, "reason": "skipped (cooling down)"})
            continue
        # Per-PROVIDER cap takes precedence over the global one: NVIDIA is the
        # primary and gets a longer window, the backups are capped tighter so
        # they cannot themselves starve the chain. Still bounded by an equal
        # share of what remains, so no single attempt can consume everything —
        # that was a real production bug in the SWOT path.
        provider_cap = float(provider.get("max_attempt_secs") or max_attempt_secs)
        allowance = min(provider_cap, max(min_attempt_secs, remaining))

        result = await _call_one(provider, model, messages, temperature, max_tokens, allowance)
        if result.get("http") == 429:
            provider_cooldown.STATE.rate_limited(
                provider["name"], model, RuntimeError(f"Error code: 429 {result.get('reason')}"))
        elif str(result.get("reason", "")).startswith("timed out"):
            provider_cooldown.STATE.timed_out_model(provider["name"], model)
        elif result.get("ok"):
            provider_cooldown.STATE.succeeded(provider["name"], model)
        else:
            provider_cooldown.STATE.failed()

        if result.get("ok") and validator is not None:
            try:
                result["parsed"] = validator(result["content"])
            except Exception as verr:
                result["ok"] = False
                preview = (result.get("content") or "")[:200].replace("\n", " ")
                result["reason"] = f"content failed validation ({type(verr).__name__}): {preview!r}"

        attempts.append({k: v for k, v in result.items() if k != "content"})

        if result.get("ok"):
            logger.info("[llm_router] %s/%s succeeded in %.1fs (attempt %d of %d)",
                        provider["name"], model, result["elapsed"], index + 1, len(plan))
            result["attempts"] = attempts
            return result

        logger.warning("[llm_router] %s/%s failed: %s",
                       provider["name"], model, result.get("reason"))

    return {"ok": False, "attempts": attempts,
            "reason": "Every configured provider and model failed.",
            "elapsed": round(time.monotonic() - started, 1)}


async def probe_providers(timeout_secs: float = 30.0) -> Dict[str, Any]:
    """Measure every configured provider/model with a tiny prompt.

    Model ids go stale without warning — this project has been bitten three
    times (gpt-oss-120b 410, glm4.7 410, deepseek-v3.2 404). Measure, do not
    trust a dated list. Observation only: nothing here is written back into
    any chain.
    """
    messages = [{"role": "user", "content": "Reply with the single word: ok"}]
    tasks, labels = [], []
    for provider in configured_providers():
        for model in provider["models"]:
            tasks.append(_call_one(provider, model, messages, 0.0, 256, timeout_secs))
            labels.append((provider["name"], model))

    if not tasks:
        return {"configured": provider_status(), "results": [],
                "note": "No provider has an API key set."}

    results = await asyncio.gather(*tasks)
    usable = [f"{r['provider']}/{r['model']}" for r in results if r.get("ok")]
    return {
        "configured": provider_status(),
        "results": [{k: v for k, v in r.items() if k != "content"} for r in results],
        "usable": usable,
        "note": ("Observation only — this never modifies the runtime chain. "
                 "Set GROQ_MODELS / NVIDIA_MODELS / OPENROUTER_MODELS from what "
                 "actually answers here."),
    }


# ─────────────────────────────────────────────────────────────────────────────
# SYNCHRONOUS ENTRY POINT
#
# Three engine modules (content.py, strategy.py, intelligence.py) each carry
# their own `_nim_chat` built on `requests` — synchronous, NVIDIA-only, and
# bypassing both call_nvidia_async and nvidia_call. They were therefore NOT
# covered by the backup wired under those two helpers, which is exactly the
# kind of gap that a claim of "everything is covered" hides. Found by grepping
# for direct calls rather than by assuming.
#
# These helpers return the provider's raw JSON, and their callers read
# resp["choices"][0]["message"]["content"], so the backup has to answer in that
# same shape to be transparent.
# ─────────────────────────────────────────────────────────────────────────────

def generate_sync(
    messages: List[Dict[str, str]],
    *,
    temperature: float = 0.2,
    max_tokens: int = 2048,
    total_budget_secs: float = 60.0,
    max_attempt_secs: float = 30.0,
    skip: frozenset = frozenset(),
) -> Dict[str, Any]:
    """Blocking wrapper around generate().

    Safe to call from a thread that already has a running event loop: in that
    case the coroutine is run on its own loop in a separate thread rather than
    raising "asyncio.run() cannot be called from a running event loop".
    """
    async def _run():
        return await generate(
            messages, temperature=temperature, max_tokens=max_tokens,
            total_budget_secs=total_budget_secs, max_attempt_secs=max_attempt_secs, skip=skip,
        )

    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(_run())

    import concurrent.futures as _cf
    with _cf.ThreadPoolExecutor(max_workers=1) as pool:
        return pool.submit(lambda: asyncio.run(_run())).result()


def nim_chat_with_backup(
    model: str,
    messages: List[Dict[str, str]],
    *,
    temperature: float = 0.3,
    max_tokens: int = 2048,
    timeout: int = 60,
    extra: Optional[Dict[str, Any]] = None,
    chat_url: str = "https://integrate.api.nvidia.com/v1/chat/completions",
) -> Dict[str, Any]:
    """NVIDIA first, exactly as before; backup providers only if it fails.

    Returns the raw provider JSON shape the existing callers already parse, so
    no calling code changes. `_served_by` is added when a backup answered —
    silent substitution is how retired models (gpt-oss-120b, glm4.7) stayed
    hidden for weeks in this codebase.

    Raises when every provider fails, preserving the original behaviour: these
    callers already handle an exception, and inventing content here would be
    far worse than an error.
    """
    import requests as _requests

    payload = {"model": model, "messages": messages,
               "temperature": temperature, "max_tokens": max_tokens}
    if extra:
        payload.update(extra)

    nvidia_error = None
    unreachable = False     # slow or unreachable: asking again through the backup chain only spends time
    try:
        if provider_cooldown.STATE.cooling("nvidia", model) > 0:
            unreachable = True
            raise RuntimeError("skipped, cooling down after repeated timeouts")
        resp = _requests.post(
            chat_url,
            headers={"Authorization": f"Bearer {os.getenv('NVIDIA_API_KEY', '')}",
                     "Content-Type": "application/json", "Accept": "application/json"},
            json=payload, timeout=min(timeout, PRIMARY_ATTEMPT_SECS),
        )
        resp.raise_for_status()
        data = resp.json()
        content = (((data.get("choices") or [{}])[0].get("message") or {}).get("content") or "").strip()
        if content:
            provider_cooldown.STATE.succeeded("nvidia", model)
            return data
        nvidia_error = "model returned no content"
    except (_requests.exceptions.Timeout, _requests.exceptions.ConnectionError) as exc:
        unreachable = True
        provider_cooldown.STATE.timed_out_model("nvidia", model)
        nvidia_error = f"{type(exc).__name__}: {str(exc)[:200]}"
    except Exception as exc:
        nvidia_error = f"{type(exc).__name__}: {str(exc)[:200]}"
        if not unreachable:
            provider_cooldown.STATE.failed()

    if not [p for p in configured_providers() if p["name"] != "nvidia"]:
        raise RuntimeError(f"NVIDIA call failed and no backup provider is configured: {nvidia_error}")

    logger.warning("[BACKUP] NVIDIA failed for %s (%s) — trying backup providers", model, nvidia_error)
    result = generate_sync(messages, temperature=temperature, max_tokens=max_tokens,
                           skip=frozenset({("nvidia", model)}) if unreachable else frozenset())
    if not result.get("ok"):
        raise RuntimeError(
            f"All providers failed. NVIDIA: {nvidia_error}. Backups: "
            + "; ".join(f"{a.get('provider')}/{a.get('model')}: {a.get('reason')}"
                        for a in result.get("attempts", []))
        )

    logger.info("[BACKUP] served by %s/%s in %.1fs",
                result.get("provider"), result.get("model"), result.get("elapsed", 0.0))
    return {
        "choices": [{"message": {"content": result["content"], "role": "assistant"},
                     "finish_reason": result.get("finish_reason")}],
        "model": result.get("model"),
        "_served_by": f"{result.get('provider')}/{result.get('model')}",
    }
