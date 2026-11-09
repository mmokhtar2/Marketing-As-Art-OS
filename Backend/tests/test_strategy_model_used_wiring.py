"""
Part A1.8: the Strategy PDF export's letterhead meta-cell ("Engine: ...")
and the in-UI model badge both read `strategy._model_used` — see
Frontend/app/(dashboard)/strategy-engine/page.tsx (the "Engine" meta-cell in
exportStrategyPDF) and Frontend/components/day2/QualityScoreBadge.tsx, whose
own docstring said plainly: "Backend/main.py does not currently
compute/return _quality_score, _model_used or _complexity for strategies".
Because main.py never set `_model_used` anywhere, the PDF always fell back
to the literal string "not reported", even though app.pipeline.run()
(the governed generation seam) knows exactly which provider/model won —
it's `GovernedResult.selected_model`, already surfaced in the response as
`governance.model`, just never threaded onto the strategy object itself.

This file proves the fix at both ends of the seam, no network/model calls:
  - app.pipeline.run()'s GovernedResult.selected_model is a real, non-empty
    model string whenever generation actually ran.
  - main.py's generate_strategy attaches that value (and .complexity) onto
    the returned/persisted strategy dict as `_model_used`/`_complexity`,
    confirmed by reading main.py directly (same style as
    test_phase0_pipeline.py's test_inline_strategy_no_longer_hardcodes_its_model),
    using getattr() so the pipeline-unavailable "fails open" _Degraded path
    (which defines selected_model but not complexity) can never turn a
    graceful degradation into a hard crash.
"""
import asyncio
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

from app import pipeline  # noqa: E402

MAIN = "nvidia/nemotron-3-super-120b-a12b"
FAST = "nvidia/nemotron-3-nano-30b-a3b"


def run(coro):
    return asyncio.get_event_loop_policy().new_event_loop().run_until_complete(coro)


def _main_src() -> str:
    return (BACKEND / "main.py").read_text(encoding="utf-8")


class _Router:
    def __init__(self, answer=MAIN):
        self.answer = answer

    async def select_model(self, task_type=None, brand_id=None):
        return self.answer


async def _gen_ok(model_id):
    return {"strategy_title": "Test Strategy"}, "some generated text"


def _run_pipeline(**kw):
    base = dict(
        supabase=None, user_id="u1", feature="strategy", task_type="strategy",
        brief_text="a 90 day strategy brief for Acme", brief={}, generate=_gen_ok,
        default_main=MAIN, default_fast=FAST, router=_Router(),
        objective_alignment=0.99, standards_alignment=0.99, cep_distinctiveness=0.1,
    )
    base.update(kw)
    return run(pipeline.run(**base))


def test_governed_result_carries_a_real_model_string_not_a_placeholder():
    """The exact value main.py now reads via `getattr(gov, "selected_model",
    None)` must be a genuine model/provider id — never empty, never the
    literal fallback the frontend used to always show."""
    res = _run_pipeline()
    assert res.selected_model
    assert res.selected_model not in ("", "not reported", None)
    assert res.selected_model in (MAIN, FAST)
    # .public(), returned to the frontend as `governance.model`, must carry
    # the identical value — no second, divergent source of truth.
    assert res.public()["model"] == res.selected_model


def test_generate_strategy_attaches_model_used_and_complexity_to_parsed_strategy():
    src = _main_src()
    i = src.index("    parsed = gov.output\n")
    assert i > 0, "generate_strategy's `parsed = gov.output` line moved or was removed"
    body = src[i:i + 1800]

    assert 'parsed["_model_used"] = getattr(gov, "selected_model", None)' in body, (
        "generate_strategy must attach the real selected_model onto the "
        "strategy dict, like _ledger/_quality_gate already are -- otherwise "
        "the PDF/UI Engine field has nothing to read and shows 'not reported'"
    )
    assert 'parsed["_complexity"] = getattr(gov, "complexity", None)' in body

    # Must happen BEFORE persistence/return, so a strategy reloaded later
    # from `strategies.strategy_data` also carries the real engine, not
    # just the live response of the call that generated it.
    assert body.index('parsed["_model_used"]') < body.index("db_insert_async")
    assert body.index('parsed["_model_used"]') < body.index('"strategy": parsed')
