"""Length caps on free-text engine inputs, shared by /api/jobs and the metered routes.

The check runs BEFORE any usage is reserved, so a rejected input is never charged.
"""
from __future__ import annotations

from fastapi import HTTPException

NAME_MAX = 200      # brand name, industry, competitor, market ...
LONG_MAX = 2000     # goals, descriptions, notes
CONTEXT_MAX = 20000 # text the app loads or generated itself, then sends back
# Fields the user does not type: read-only brand-profile pre-fill, stored context,
# and earlier engine results. Everything nested under one of these gets CONTEXT_MAX.
# brand_name is deliberately absent: a name longer than NAME_MAX is not a name.
_CONTEXT_KEYS = frozenset({
    "industry", "budget", "monthly_budget", "target_market",
    "brand_dna", "brand_context", "context", "intelligence_context", "persona_context",
    "strategy_context", "analysis_context", "custom_prompt_override",
    "strategy", "analysis", "prediction", "kpis",
})
_NAME_KEYS = ("name", "industry", "market", "competitor", "sector", "category", "country", "city", "url", "domain")


def check_input_lengths(value, key: str = "", depth: int = 0, context: bool = False) -> None:
    """Reject over-long free text with a typed 422 BEFORE any task starts, so a
    rejected input never reserves or charges ATU (the charge happens on the
    replayed engine call, which is never made)."""
    if depth > 6:
        return
    context = context or key.lower() in _CONTEXT_KEYS
    if isinstance(value, str):
        if context:
            cap = CONTEXT_MAX
        else:
            cap = NAME_MAX if any(k in key.lower() for k in _NAME_KEYS) else LONG_MAX
        if len(value) > cap:
            raise HTTPException(422, detail={
                "error": "input_too_long",
                "message": f"That entry is too long ({len(value)} characters). Please keep it under {cap} characters.",
                "field": key or None, "max_length": cap, "retry": False})
    elif isinstance(value, dict):
        for k, v in value.items():
            check_input_lengths(v, str(k), depth + 1, context)
    elif isinstance(value, list):
        for v in value[:200]:
            check_input_lengths(v, key, depth + 1, context)

# Metered features whose body is legitimately large or free-form by design (images,
# audio, chat transcripts, raw model prompts). They are NOT length-capped here.
UNCAPPED_FEATURES = frozenset({"image", "vision", "brand_vision", "voice", "chat", "neural_api", "google_ai"})
# A whole request body beyond this is refused for capped features (200 items x 2000 chars is 400 KB).
MAX_BODY_BYTES = 512_000
