"""What a result of this capability must satisfy before it is returned. Any violation fails the job."""
from __future__ import annotations

from typing import Any

from ordi.core import wording


def violations(result: dict[str, Any]) -> list[str]:
    found = []
    outputs = result["outputs"]
    if outputs:
        if outputs["claim"] not in ("causal", "associational"):
            found.append("the claim is neither causal nor associational")
        low, high = outputs["interval"]["low"], outputs["interval"]["high"]
        if not low <= outputs["estimate"] <= high:
            found.append("the estimate lies outside its interval")
        refutations = outputs["refutations"]
        if outputs["claim"] == "causal":
            if sorted(r["name"] for r in refutations) != sorted(wording.REFUTATIONS):
                found.append("a causal claim needs all three refutations")
            if not all(r["passed"] is True for r in refutations):
                found.append("a causal claim after a failed refutation")
            if result["provenance"] != "model_generated" or result["fallback_used"]:
                found.append("a causal claim marked as a fallback")
        elif result["provenance"] != "associational" or not result["fallback_used"]:
            found.append("a result without a causal claim is not marked associational")
    terms = wording.unearned(result)
    if terms:
        found.append(f"causal wording without a causal claim: {', '.join(terms)}")
    return found
