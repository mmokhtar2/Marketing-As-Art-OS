"""
Complexity Classifier - Day 2 (Sprint 2.3)
Tags every incoming generation request as simple | standard | deep using
nemotron-3-nano-30b-a3b (the same reasoning model used elsewhere as MODEL_REASONING).

The tag feeds ModelRouter.select_model() so routing decisions are visible in
logs and can prefer faster/cheaper models for "simple" tasks and the deep
reasoning chain (DeepSeek v4 / gpt-oss-120b) for "deep" tasks.
"""

import logging
import re
from typing import Literal, Optional

logger = logging.getLogger(__name__)

ComplexityLabel = Literal["simple", "standard", "deep"]

CLASSIFIER_MODEL = "nvidia/nemotron-3-nano-30b-a3b"

_CLASSIFIER_PROMPT = """Classify the complexity of this marketing task in exactly one word: simple, standard, or deep.

simple = short, single-fact, low-reasoning (e.g. rewrite a caption, translate a line, one-line summary)
standard = normal generation task requiring brand context (e.g. a social post, an email, a persona)
deep = multi-step reasoning, financial/strategic analysis, competitive synthesis, or long-form chain-of-thought (e.g. SWOT, 12-week strategy, market-opportunity, forecast)

Task: {task_description}

Reply with exactly one word: simple, standard, or deep."""


class ComplexityClassifier:
    """Wraps a single NVIDIA NIM call to nemotron-3-nano-30b-a3b for complexity tagging."""

    def __init__(self, call_fn=None):
        """
        Args:
            call_fn: async callable(model, messages, temperature, max_tokens, extra_body)
                     Same signature as main.py's call_nvidia_async, injected so this
                     module has no hard dependency on the NVIDIA client.
        """
        self.call_fn = call_fn

    async def classify(self, task_description: str, task_type: Optional[str] = None) -> ComplexityLabel:
        """
        Returns one of "simple" | "standard" | "deep".

        Falls back to a deterministic heuristic (based on task_type and text length)
        if the model call fails, so routing never breaks on a classifier outage.
        """
        # Fast static fallback path for known-heavy task types — avoids an extra
        # model round-trip for tasks that are always "deep" or always "simple".
        static_map = {
            "swot": "deep", "strategy": "deep", "market_opportunity": "deep",
            "forecast": "deep", "intelligence": "deep",
            "brand_dna": "standard", "audience": "standard", "content": "standard",
            "campaigns": "standard", "landing_pages": "standard", "leads": "standard",
            "chat_fast": "simple", "translate": "simple", "rewrite": "simple",
        }
        if task_type and task_type in static_map and self.call_fn is None:
            return static_map[task_type]  # type: ignore

        if self.call_fn is None:
            return self._heuristic(task_description, task_type)

        try:
            messages = [{"role": "user", "content": _CLASSIFIER_PROMPT.format(task_description=task_description[:800])}]
            response = await self.call_fn(CLASSIFIER_MODEL, messages, 0.0, 8, None)
            text = _extract_text(response).strip().lower()
            match = re.search(r"\b(simple|standard|deep)\b", text)
            if match:
                label = match.group(1)
                logger.info(f"[complexity] '{task_description[:40]}...' -> {label}")
                return label  # type: ignore
        except Exception as e:
            logger.warning(f"Complexity classifier call failed, using heuristic: {e}")

        return self._heuristic(task_description, task_type)

    @staticmethod
    def _heuristic(task_description: str, task_type: Optional[str]) -> ComplexityLabel:
        deep_types = {"swot", "strategy", "market_opportunity", "forecast", "intelligence"}
        simple_types = {"chat_fast", "translate", "rewrite"}
        if task_type in deep_types:
            return "deep"
        if task_type in simple_types:
            return "simple"
        length = len(task_description or "")
        if length < 80:
            return "simple"
        if length > 400:
            return "deep"
        return "standard"


def _extract_text(response) -> str:
    """Extract text from either an OpenAI-SDK-style response object or a raw dict."""
    try:
        return response.choices[0].message.content or ""
    except AttributeError:
        pass
    try:
        return response["choices"][0]["message"]["content"] or ""
    except Exception:
        return str(response)


async def classify_complexity(task_description: str, task_type: Optional[str] = None, call_fn=None) -> ComplexityLabel:
    """Module-level convenience wrapper — instantiate-and-call in one line."""
    classifier = ComplexityClassifier(call_fn=call_fn)
    return await classifier.classify(task_description, task_type)
