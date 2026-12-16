"""
Shared NVIDIA NIM API client for Zone 10 / Zone 11 engines.
Import: from app.services.nvidia_client import nvidia_call
"""
import os
import httpx
import json
from typing import Optional

import os as _os
# meta/llama-3.3-70b-instruct was retired upstream on 2026-08-26 (HTTP 410).
# Model ids are environment-driven so the next retirement needs no deploy.
_MODEL_MAIN = _os.getenv("MODEL_MAIN", "nvidia/nemotron-3-ultra-550b-a55b")


NVIDIA_API_KEY = os.getenv(
    "NVIDIA_API_KEY",
    "",
)
NVIDIA_BASE = "https://integrate.api.nvidia.com/v1"

# Model aliases.
#
# RETIREMENT (2026-09-14). openai/gpt-oss-120b now returns HTTP 410 Gone from
# https://integrate.api.nvidia.com/v1/chat/completions — observed live, exactly
# as meta/llama-3.3-70b-instruct did on 2026-08-26. MODEL_GPT_OSS is imported
# by six modules (nurture_service, crm_engine, rlhf_engine, lead_gen_engine,
# lead_scoring_engine, landing_page_html), so every one of them had been
# failing its model call; nvidia_call swallows the error into
# {'content': None, 'error': ...}, so each caller degraded quietly rather than
# reporting anything.
#
# The default now points at openai/gpt-oss-20b — the id main.py marks
# "PROVEN 3/3, median 0.3s (2026-08-28)" and which /health reports as the live
# `fast` model.
#
# Every id is environment-driven so the NEXT retirement needs a variable
# change rather than a deploy. That was already true of MODEL_MAIN; it should
# always have been true of the rest.
# DEAD DEFAULTS REPLACED 2026-09-16, from measurement (GET /api/models/probe
# against production with the live key), not from a catalogue page:
#
#   z-ai/glm4.7                 410 Gone, end-of-life 2026-09-03
#   deepseek-ai/deepseek-v3.2   404 — no such id, it never existed
#
# Both were live defaults. MODEL_GLM drives Arabic NLU and intent extraction
# (whatsapp_service sentiment, lead_scoring_engine step 1, lead_gen_engine
# Arabic content) — the Arabic path is core to this product and it was calling
# a retired endpoint. nvidia_call swallows errors into {'content': None,
# 'error': ...}, so every one of those callers degraded silently.
#
# Replacements, both measured 5/5 successful today:
#   z-ai/glm-5.3              5/5 ok, 5-12s   (same vendor family as glm4.7)
#   mistralai/mistral-nemotron 5/5 ok, ~2s
#
# deepseek-ai/deepseek-v4-flash-0731 IS in the catalogue but timed out at 181s
# when probed, so it is deliberately NOT used here.
MODEL_GLM      = _os.getenv("MODEL_GLM",      "z-ai/glm-5.3")                     # Arabic NLU / intent extraction
MODEL_NEMO     = _os.getenv("MODEL_NEMO",     "nvidia/nemotron-3-ultra-550b-a55b")  # Scoring, win probability
MODEL_GPT_OSS  = _os.getenv("MODEL_GPT_OSS",  "nvidia/nemotron-3.5-bolt-e4b")               # Summaries, messages
MODEL_DEEPSEEK = _os.getenv("MODEL_DEEPSEEK", "nvidia/nemotron-3.5-bolt-e4b")        # B2B company analysis (was deepseek-v3.2 = 404)
MODEL_MAIN     = _MODEL_MAIN        # General generation


async def _nvidia_call_direct(
    model: str,
    messages: list,
    temperature: float = 0.2,
    max_tokens: int = 1024,
    timeout_secs: float = 30.0,
    json_mode: bool = False,
) -> dict:
    """
    Async NVIDIA NIM call. Returns the content string under key 'content'.
    On any error returns {'content': None, 'error': str}.
    """
    headers = {
        "Authorization": f"Bearer {NVIDIA_API_KEY}",
        "Accept": "application/json",
        "Content-Type": "application/json",
    }
    payload: dict = {
        "model": model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    if json_mode:
        payload["response_format"] = {"type": "json_object"}

    try:
        async with httpx.AsyncClient(timeout=timeout_secs) as client:
            resp = await client.post(
                f"{NVIDIA_BASE}/chat/completions",
                headers=headers,
                json=payload,
            )
            resp.raise_for_status()
            data = resp.json()
            _choice = (data.get("choices") or [{}])[0]
            _msg = _choice.get("message") or {}
            content = _msg.get("content")
            _finish = _choice.get("finish_reason")

            # REASONING CHANNEL (2026-09-14). openai/gpt-oss models can return
            # an empty `content` while putting the answer in
            # `reasoning_content`, and can spend the whole max_tokens budget
            # reasoning and return content = "" with finish_reason "length".
            # Observed live on a landing-page build: HTTP 200, no error, 137s,
            # empty content. Reading only `content` made that look identical
            # to a model that legitimately had nothing to say.
            if not content:
                _reasoning = _msg.get("reasoning_content") or _msg.get("reasoning")
                if _reasoning:
                    content = _reasoning
            if not content:
                return {
                    "content": None,
                    "error": (
                        f"model returned no content (finish_reason={_finish!r}; "
                        f"if 'length', the token budget was consumed before the "
                        f"answer was emitted)"
                    ),
                    "finish_reason": _finish,
                }
            # ── ATU ledger (Day 1, step 1.4): every successful model call logs
            # (workspace, feature_key, model, ATU weight) via request context ──
            try:
                from app.services.atu_ledger import log_model_call
                usage = data.get("usage") or {}
                await log_model_call(model, metadata={
                    "prompt_tokens": usage.get("prompt_tokens"),
                    "completion_tokens": usage.get("completion_tokens"),
                })
            except Exception:
                pass  # telemetry never breaks the request
            return {"content": content, "error": None, "finish_reason": _finish}
    except Exception as exc:
        return {"content": None, "error": str(exc)}


async def nvidia_call(
    model: str,
    messages: list,
    temperature: float = 0.2,
    max_tokens: int = 1024,
    timeout_secs: float = 30.0,
    json_mode: bool = False,
) -> dict:
    """NVIDIA first; backup providers only if NVIDIA returns nothing usable.

    UNIVERSAL BACKUP (2026-09-16)
    -----------------------------
    Eight modules call this — nurture_service, whatsapp_service, crm_engine,
    rlhf_engine, lead_gen_engine, lead_scoring_engine, landing_page_html — and
    every one of them degrades QUIETLY when it returns {'content': None}, which
    is how a retired model (gpt-oss-120b, glm4.7) went unnoticed for weeks.
    Putting the backup here means all eight are covered at once and none can be
    forgotten later.

    NVIDIA stays primary: _nvidia_call_direct runs first and its result is
    returned untouched when it works. Providers with no API key are skipped, so
    with only NVIDIA_API_KEY set nothing changes.

    On total failure this still returns {'content': None, 'error': ...}. The
    contract is unchanged and no caller receives invented content.
    """
    result = await _nvidia_call_direct(
        model=model, messages=messages, temperature=temperature,
        max_tokens=max_tokens, timeout_secs=timeout_secs, json_mode=json_mode,
    )
    if result.get("content"):
        return result

    try:
        from app.services import llm_router as _llm
        if not [p for p in _llm.configured_providers() if p["name"] != "nvidia"]:
            return result  # no backup configured — original error stands
        backup = await _llm.generate(
            messages=messages, temperature=temperature, max_tokens=max_tokens,
            total_budget_secs=float(_os.getenv("BACKUP_BUDGET_SECS", "60")),
            max_attempt_secs=float(_os.getenv("BACKUP_ATTEMPT_SECS", "30")),
        )
        if backup.get("ok"):
            return {
                "content": backup["content"],
                "error": None,
                "finish_reason": backup.get("finish_reason"),
                # Named so a caller (and /health) can tell a backup answer from
                # a primary one. Silent substitution is how stale models hide.
                "served_by": f"{backup.get('provider')}/{backup.get('model')}",
            }
        return {
            "content": None,
            "error": (f"NVIDIA: {result.get('error')}. Backups: "
                      + "; ".join(f"{a.get('provider')}/{a.get('model')}: {a.get('reason')}"
                                  for a in backup.get("attempts", []))),
        }
    except Exception as exc:
        return {"content": None,
                "error": f"{result.get('error')} (backup router failed: {exc})"}


def _iter_balanced_spans(s: str):
    """Yield (start, end) of every top-level balanced {...} / [...] block,
    ignoring braces that appear inside JSON string literals."""
    openers = {"{": "}", "[": "]"}
    i, n = 0, len(s)
    while i < n:
        ch = s[i]
        if ch in openers:
            closer = openers[ch]
            depth = 0
            in_str = False
            esc = False
            j = i
            while j < n:
                c = s[j]
                if in_str:
                    if esc:
                        esc = False
                    elif c == "\\":
                        esc = True
                    elif c == '"':
                        in_str = False
                elif c == '"':
                    in_str = True
                elif c == ch:
                    depth += 1
                elif c == closer:
                    depth -= 1
                    if depth == 0:
                        yield (i, j + 1)
                        i = j
                        break
                j += 1
        i += 1


def parse_json_response(content: Optional[str]) -> dict:
    """Parse JSON out of an LLM response, tolerating prose around it.

    REASONING-MODEL FIX (2026-09-24).
    ---------------------------------
    This used to be: strip fences, json.loads, and on failure return
    {"raw": content}. Two problems, both live:

      1. The models in use are REASONING models (z-ai/glm-5.3,
         nvidia/nemotron-*). They routinely emit their thinking before the
         JSON, so a bare json.loads fails on a reply that DOES contain valid
         JSON.
      2. The failure value {"raw": ...} is a NON-EMPTY dict, so every caller
         written as `parsed = parse_json_response(...)` /
         `return parsed if parsed else <fallback>` treated the failure as a
         SUCCESS and silently skipped its own fallback.

    Measured consequence: a lead's arabic_intent_signals column held the
    model's raw chain-of-thought instead of signals, and because the caller's
    zero-fallback never ran, `urgency_language` and the rest read as absent ->
    intent and urgency scored 0 on EVERY lead. Two of the five scoring
    dimensions were structurally dead, and the composite score was quietly
    computed from three.

    Now: fences are stripped, then a direct parse is tried, then every
    balanced {...}/[...] span in the text is tried in order. {"raw": ...} is
    returned only when the reply genuinely contains no parseable JSON -- and
    callers should test for their expected keys rather than mere truthiness.
    """
    if not content:
        return {}
    stripped = content.strip()
    if stripped.startswith("```"):
        lines = stripped.split("\n")
        stripped = "\n".join(lines[1:-1]) if len(lines) > 2 else stripped
    try:
        return json.loads(stripped)
    except json.JSONDecodeError:
        pass

    # Reasoning models wrap the answer in prose. Try each balanced span.
    for start, end in _iter_balanced_spans(stripped):
        candidate = stripped[start:end]
        try:
            parsed = json.loads(candidate)
        except json.JSONDecodeError:
            continue
        # Returned as-is, exactly as the direct json.loads path above does.
        # The nurture step-plan caller tests `isinstance(step_plan, list)`, so
        # wrapping a list in a dict here would silently defeat it.
        if isinstance(parsed, (dict, list)):
            return parsed

    return {"raw": content}
