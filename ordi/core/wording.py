"""Causal wording is earned. It is allowed only on a result that is labelled causal and passed its gate and every
refutation (plan sections 5 and 7). Quoted names are the user's own column names and are not claims."""
from __future__ import annotations

import re
from typing import Any

CAUSAL = re.compile(
    r"\b(caus(?:e|es|ed|al|ally|ality|ing|ation)|effects?|affect(?:s|ed|ing)?|impact(?:s|ed|ing)?|due\s+to|"
    r"because\s+of|attributable|lead(?:s|ing)?\s+to|led\s+to|drives|driven|result(?:s|ed|ing)?\s+in|"
    r"thanks\s+to|uplift|boost(?:s|ed|ing)?)\b", re.IGNORECASE)

# Sentences that deny a causal reading. Only these exact sentences may use the words.
NOT_CAUSAL = "This is not a causal claim."
DISCLAIMERS = (NOT_CAUSAL, "This shows what the model uses, not what causes the outcome.",
               "What the model relies on is not evidence of what causes the outcome.",
               "Differences between segments may be chance, and do not show a cause.")

_QUOTED = re.compile(r"“[^”]*”")
_NAMES = {"treatment", "outcome", "covariate", "column", "covariates_used"}   # keys holding the user's own names
REFUTATIONS = ("placebo_treatment", "random_common_cause", "data_subset")
# A comparison is made against a documented simple rule. Nobody's own way of working was ever measured.
FRAMING = re.compile(r"\b(?:your|their|the|our)\s+(?:current|existing|present)\s+"
                     r"(?:process|practice|approach|plan|method|system|way)\b|\bcurrent\s+process\b",
                     re.IGNORECASE)


def causal_terms(text: str) -> list[str]:
    for sentence in DISCLAIMERS:
        text = text.replace(sentence, " ")
    return [match.group(0) for match in CAUSAL.finditer(_QUOTED.sub(" ", text))]


def earned(result: dict[str, Any]) -> bool:
    """May this result speak of causes?"""
    outputs = result.get("outputs") or {}
    refutations = outputs.get("refutations") or []
    return (result.get("capability") == "causal" and result.get("status") == "succeeded"
            and outputs.get("claim") == "causal"
            and (result.get("data_sufficiency") or {}).get("level") != "insufficient"
            and sorted(r.get("name") for r in refutations) == sorted(REFUTATIONS)
            and all(r.get("passed") is True for r in refutations))


def _strings(value: Any):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for key, item in value.items():
            if key not in _NAMES:
                yield from _strings(item)
    elif isinstance(value, (list, tuple)):
        for item in value:
            yield from _strings(item)


def claims(value: Any) -> list[str]:
    """Causal words in any readable string of a value."""
    return sorted({term.lower() for text in _strings(value) for term in causal_terms(text)})


def framing(result: dict[str, Any]) -> list[str]:
    """Wording that presents a comparison as one against the reader's own process."""
    parts = [result.get(k) for k in ("comparison", "plain_summary", "explanation", "assumptions", "unknowns")]
    return sorted({m.group(0).lower() for text in _strings(parts) for m in FRAMING.finditer(text)})


def unearned(result: dict[str, Any]) -> list[str]:
    """Causal words anywhere in the readable parts of a result that has not earned them."""
    if earned(result):
        return []
    return claims([result.get(k) for k in ("assumptions", "constraints", "unknowns", "outputs", "data_sufficiency",
                                           "explanation", "comparison", "plain_summary")])
