"""Building the result contract the same way in every optimization capability."""
from __future__ import annotations

from typing import Any, Optional

from ordi.core import explain, packs, summary
from ordi.core.audit import dataset_hash
from ordi.core.comparison import PlainSummary
from ordi.core.errors import InputError
from ordi.core.schema import DataSufficiency, Inputs, JobContext, Method, ResultContract, Uncertainty

SYNTHETIC_ASSUMPTION = "SYNTHETIC DEMO DATA: the input is generated, not customer or market data."


def seed_of(context: JobContext) -> int:
    value = context.params.get("seed", 0)
    if isinstance(value, bool) or not isinstance(value, int) or not 0 <= value < 2**31:
        raise InputError("seed must be a whole number between 0 and 2147483647")
    return value


def time_limit_of(context: JobContext, default: float, maximum: float) -> float:
    value = context.params.get("time_limit_s", default)
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 < value <= maximum:
        raise InputError(f"time_limit_s must be above 0 and at most {maximum:g} seconds")
    return float(value)


def build(context: JobContext, *, status: str, method: tuple[str, str], solver_status: Optional[str],
          sufficiency: DataSufficiency, outputs: Optional[dict[str, Any]] = None,
          assumptions: Optional[list[str]] = None, constraints: Optional[list[str]] = None,
          unknowns: Optional[list[str]] = None, fallback_used: bool = False,
          uncertainty: Optional[Uncertainty] = None, provenance: str = "model_generated") -> ResultContract:
    assumptions = list(assumptions or [])
    if context.params.get("synthetic") is True:
        assumptions.insert(0, SYNTHETIC_ASSUMPTION)
    pack = packs.load(context.industry)
    if pack:
        assumptions += pack.guardrails.statements()
    result = ResultContract(
        job_id=context.job_id, capability=context.capability, industry=context.industry, status=status,
        inputs=Inputs(data_window=None, row_count=len(context.dataset), dataset_hash=dataset_hash(context.dataset)),
        assumptions=assumptions, constraints=list(constraints or []),
        method=Method(name=method[0], version=method[1], solver_status=solver_status),
        outputs=outputs or {},
        # By default a deterministic solve: nothing was sampled. The seed is what reproduces it.
        uncertainty=(uncertainty or Uncertainty(n_samples=0, seed=seed_of(context))) if outputs
        else Uncertainty(),
        data_sufficiency=sufficiency, fallback_used=fallback_used, unknowns=list(unknowns or []),
        provenance=provenance, explanation=None)
    plain = result.model_dump(mode="json")
    plain["explanation"] = explain.render(plain)
    written = summary.render(plain)
    return result.model_copy(update={"explanation": plain["explanation"],
                                     "plain_summary": None if written is None else PlainSummary(**written)})
