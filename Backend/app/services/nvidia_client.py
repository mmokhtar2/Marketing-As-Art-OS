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
_MODEL_MAIN = _os.getenv("MODEL_MAIN", "nvidia/nemotron-3-super-120b-a12b")


NVIDIA_API_KEY = os.getenv(
    "NVIDIA_API_KEY",
    "",
)
NVIDIA_BASE = "https://integrate.api.nvidia.com/v1"

# Model aliases — verified against API Codes.docx (June 2026)
MODEL_GLM      = "z-ai/glm4.7"                       # Arabic NLU / intent extraction (GLM 4.7)
MODEL_NEMO     = "nvidia/nemotron-3-super-120b-a12b"  # Scoring, win probability (Nemotron Super 120B)
MODEL_GPT_OSS  = "openai/gpt-oss-120b"               # Summaries, messages (GPT-OSS 120B)
MODEL_DEEPSEEK = "deepseek-ai/deepseek-v3.2"          # B2B company analysis (DeepSeek V3.2)
MODEL_MAIN     = _MODEL_MAIN        # General generation (Llama 3.3 70B)


async def nvidia_call(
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
            content = data["choices"][0]["message"]["content"]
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
            return {"content": content, "error": None}
    except Exception as exc:
        return {"content": None, "error": str(exc)}


def parse_json_response(content: Optional[str]) -> dict:
    """Safely parse JSON from an LLM response string."""
    if not content:
        return {}
    # Strip markdown code fences if present
    stripped = content.strip()
    if stripped.startswith("```"):
        lines = stripped.split("\n")
        stripped = "\n".join(lines[1:-1]) if len(lines) > 2 else stripped
    try:
        return json.loads(stripped)
    except json.JSONDecodeError:
        return {"raw": content}
