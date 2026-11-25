"""Hello world: proves the queue, the worker and the result contract. It runs no model."""
from __future__ import annotations

from ordi.core.audit import dataset_hash
from ordi.core.schema import Inputs, JobContext, Method, ResultContract, Uncertainty
from ordi.core.sufficiency import Requirement, evaluate

VERSION = "0.1.0"


def run(context: JobContext) -> ResultContract:
    rows = len(context.dataset)
    return ResultContract(
        job_id=context.job_id,
        capability=context.capability,
        industry=context.industry,
        status="succeeded",
        inputs=Inputs(data_window=None, row_count=rows, dataset_hash=dataset_hash(context.dataset)),
        assumptions=["Hello-world capability: no model is run."],
        constraints=[],
        method=Method(name="hello", version=VERSION, solver_status="not_applicable"),
        outputs={"message": "hello from ordi", "rows_received": rows},
        uncertainty=Uncertainty(n_samples=rows, seed=int(context.params.get("seed", 0))),
        data_sufficiency=evaluate([Requirement("rows", actual=rows, minimum=0)]),
        fallback_used=False,
        unknowns=[],
        provenance="measured",
        explanation=None,
    )
