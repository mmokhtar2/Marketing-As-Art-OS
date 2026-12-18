"""Found live: a blocked first draft was regenerated past the deadline and the request died with no result."""
import asyncio

import pytest

from app.foundations import contract, quality_gate as fgate


def _run(return_draft, budget, took):
    calls = []

    async def produce(correction):
        calls.append(correction)
        await asyncio.sleep(took)
        return {"n": len(calls)}

    def finalize(out):
        return {"blocked": True}

    return calls, asyncio.run(contract.generate_gated(produce, finalize, budget_secs=budget, return_draft=return_draft))


def test_no_time_for_a_regeneration_returns_the_first_draft():
    calls, (out, gate) = _run(True, budget=0.3, took=0.2)
    assert out == {"n": 1} and gate["draft"] is True and len(calls) == 1


def test_time_left_still_regenerates():
    with pytest.raises(fgate.GateBlocked):
        _run(True, budget=60, took=0.01)


def test_other_callers_still_get_the_error():
    with pytest.raises(fgate.GateBlocked):
        _run(False, budget=0.3, took=0.2)
