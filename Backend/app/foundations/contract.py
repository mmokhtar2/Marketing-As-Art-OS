"""Output contract shared by every engine (PLAN.md W1).

`finalize()` is the last step of every generation. On the engine's output it:
  1. omits sentences carrying invented statistics or internal tokens
  2. replaces any sentiment field with the one shared sentiment object
  3. rewrites market fields to the canonical market list and labels anything
     else `suggested_expansion`
  4. attaches the `inputs_used` trace and, when a Plan Ledger exists, the one
     public `ledger` view
  5. runs the Quality Gate and attaches `quality_gate`
It returns the gate; the caller regenerates or blocks when `gate["blocked"]`.
"""
from __future__ import annotations

import time
from typing import Any, Awaitable, Callable, Optional

from . import ledger_view, markets as _markets, quality_gate as _gate, sentiment as _sentiment
from .brand import BrandProfile

SUGGESTED_LABEL = "suggested expansion (outside the brand's stated markets)"


def finalize(engine: str, output: dict, profile: BrandProfile, *, request_inputs: tuple = (),
             ledger: Optional[dict] = None, ai_context: Optional[dict] = None,
             require_brand_name: bool = False, shared_sentiment: Optional[dict] = None,
             channel_reasons: Optional[dict] = None, ledger_gate: Optional[dict] = None,
             extra_checks: Optional[list] = None, attach_competitors: bool = False) -> dict:
    if not isinstance(output, dict):
        return _gate.evaluate(engine, output, extra_checks=[{
            "id": "SHAPE", "name": "output is a JSON object", "status": "fail", "critical": True,
            "evidence": [f"got {type(output).__name__}"]}])

    removed = _gate.repair(output)
    _sentiment.enforce(output, shared_sentiment)

    suggested = _markets.enforce(output, profile.markets)
    if profile.markets:
        output["markets"] = list(profile.markets)
        output["market_source"] = profile.market_source
    if suggested:
        output["suggested_expansion"] = suggested
        output["suggested_expansion_label"] = SUGGESTED_LABEL

    previous = output.get("inputs_used")
    if isinstance(previous, dict):
        output["inputs_used_flags"] = previous
        previous = [f"request.{k}" for k, v in previous.items() if v]
    elif not isinstance(previous, list):
        previous = []
    output["inputs_used"] = profile.inputs_used(*[str(p) for p in previous], *request_inputs)

    if require_brand_name and profile.name:
        output.setdefault("brand_name", profile.name)

    if attach_competitors and profile.competitors and "competitors" not in output:
        # The competitor set every engine works from (Fact Sheet names/domains).
        output["competitors"] = [dict(c) for c in profile.competitors]

    if ledger:
        view = ledger_view.public_ledger(ledger, ai_context, channel_reasons)
        if view:
            output["ledger"] = view

    gate = _gate.evaluate(engine, output, brand_name=profile.name, markets=profile.markets,
                          require_brand_name=require_brand_name, ledger_gate=ledger_gate,
                          extra_checks=extra_checks)
    if removed:
        gate["sentences_omitted"] = removed
    output["quality_gate"] = gate
    return gate


async def generate_gated(produce: Callable[[str], Awaitable[dict]], finalize_fn: Callable[[dict], dict],
                         budget_secs: float = 75.0, max_retries: int = _gate.MAX_RETRIES,
                         return_draft: bool = False) -> tuple[dict, dict]:
    """produce(correction) -> engine output; finalize_fn(output) -> gate.
    Regenerates on a critical failure (at most `max_retries` times, and only
    while the request's time budget allows), then raises GateBlocked."""
    started, correction = time.monotonic(), ""
    out: Any = None
    gate: dict = {}
    for attempt in range(max_retries + 1):
        _t = time.monotonic()
        out = await produce(correction)
        took = time.monotonic() - _t
        gate = finalize_fn(out)
        gate["attempts"] = attempt + 1
        if not gate.get("blocked"):
            return out, gate
        if return_draft and time.monotonic() - started + took * 1.25 > budget_secs:
            # A regeneration takes about as long as the first run. Not enough time left: hand back the first
            # draft, marked as a draft with the checks that did not pass, instead of an error.
            gate["retry_skipped"] = "not enough time left for a regeneration"
            gate["draft"] = True
            return out, gate
        if time.monotonic() - started > budget_secs:
            gate["retry_skipped"] = "time budget for this request was used up"
            break
        correction = _gate.correction_text(gate)
    raise _gate.GateBlocked(gate)
