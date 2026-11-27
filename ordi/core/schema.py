"""The result contract every capability returns (plan section 4), and what a capability is given."""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

from ordi.core import wording
from ordi.core.comparison import OPTIMISATION, Comparison, PlainSummary, close, objective_of

ResultStatus = Literal["succeeded", "failed", "infeasible", "insufficient_data", "cancelled"]
# "associational": a treatment question answered without a causal claim (capability causal only).
Provenance = Literal["model_generated", "measured", "associational"]
SufficiencyLevel = Literal["sufficient", "limited", "insufficient"]

# Their output is a projection, never a measurement.
ALWAYS_MODEL_GENERATED = frozenset({"forecast", "simulate", "predict"})


@dataclass(frozen=True)
class JobContext:
    job_id: str
    capability: str
    industry: str
    params: dict[str, Any] = field(default_factory=dict)
    dataset: list[dict[str, Any]] = field(default_factory=list)


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class DataWindow(_Strict):
    start: Optional[str] = None
    end: Optional[str] = None


class Inputs(_Strict):
    data_window: Optional[DataWindow]
    row_count: int = Field(ge=0)
    dataset_hash: str = Field(min_length=1)


class Method(_Strict):
    name: str = Field(min_length=1)
    version: str = Field(min_length=1)
    solver_status: Optional[str]


class Uncertainty(_Strict):
    intervals: Optional[list[dict[str, Any]]] = None
    scenarios: Optional[list[dict[str, Any]]] = None
    n_samples: Optional[int] = Field(default=None, ge=0)
    seed: Optional[int] = None

    @property
    def is_stated(self) -> bool:
        return bool(self.intervals) or bool(self.scenarios) or self.n_samples is not None or self.seed is not None


class Check(_Strict):
    name: str
    passed: bool
    detail: str = ""


class DataSufficiency(_Strict):
    level: SufficiencyLevel
    checks: list[Check]


def _all_finite(value: Any) -> bool:
    if isinstance(value, float):
        return math.isfinite(value)
    if isinstance(value, dict):
        return all(_all_finite(v) for v in value.values())
    if isinstance(value, (list, tuple)):
        return all(_all_finite(v) for v in value)
    return True


class ResultContract(_Strict):
    """No field of the plan's contract has a default: a capability must say each thing, even when the answer is
    "none". `comparison` and `plain_summary` came later and default to None, so earlier results stay valid."""

    job_id: str = Field(min_length=1)
    capability: str = Field(min_length=1)
    industry: str = Field(min_length=1)
    status: ResultStatus
    inputs: Inputs
    assumptions: list[str]
    constraints: list[str]
    method: Method
    outputs: dict[str, Any]
    uncertainty: Uncertainty
    data_sufficiency: DataSufficiency
    fallback_used: bool
    unknowns: list[str]
    provenance: Provenance
    explanation: Optional[str]
    comparison: Optional[Comparison] = None
    plain_summary: Optional[PlainSummary] = None

    @model_validator(mode="after")
    def _rules(self) -> "ResultContract":
        if self.status == "succeeded" and not self.outputs:
            raise ValueError("a succeeded result must have outputs")
        if self.status == "insufficient_data" and (self.outputs or self.data_sufficiency.level != "insufficient"):
            raise ValueError("insufficient_data carries no outputs and a data_sufficiency level of 'insufficient'")
        if self.outputs:
            if not (self.method.solver_status or "").strip():
                raise ValueError("outputs without method.solver_status are not allowed")
            if not self.uncertainty.is_stated:
                raise ValueError("outputs without uncertainty are not allowed")
        projected = self.capability in ALWAYS_MODEL_GENERATED or bool(self.uncertainty.scenarios)
        if projected and self.provenance != "model_generated":
            raise ValueError("forecasts and scenarios must have provenance 'model_generated'")
        if self.provenance == "associational" and self.capability != "causal":
            raise ValueError("provenance 'associational' belongs to the causal capability")
        if self.capability == "causal":
            plain = self.model_dump()
            claim = self.outputs.get("claim")
            if claim == "causal" and not wording.earned(plain):
                raise ValueError("a causal claim needs a passed gate and three passed refutations")
            if claim == "causal" and self.provenance != "model_generated":
                raise ValueError("a causal estimate is model_generated")
            if self.outputs and claim != "causal" and self.provenance != "associational":
                raise ValueError("a result without a causal claim must have provenance 'associational'")
            terms = wording.unearned(plain)
            if terms:
                raise ValueError(f"causal wording is not allowed here: {', '.join(terms)}")
        # NaN and infinity cannot be stored as JSON, and are never a result.
        compared = None if self.comparison is None else self.comparison.model_dump()
        if not _all_finite([self.outputs, self.uncertainty.intervals, self.uncertainty.scenarios, compared]):
            raise ValueError("every number in a result must be finite")
        self._added_blocks()
        return self

    def _added_blocks(self) -> None:
        """The rules of `comparison` and `plain_summary`."""
        if self.comparison is None and self.plain_summary is None:
            return
        plain = self.model_dump(mode="json")
        framed = wording.framing(plain)
        if framed:
            raise ValueError("a comparison is against a simple rule, never against the reader's own process: "
                             f"{', '.join(framed)}")
        if self.comparison is not None:
            if self.capability not in OPTIMISATION or self.status != "succeeded":
                raise ValueError("a comparison belongs to a succeeded allocation, schedule or route")
            if self.comparison.dataset_hash != self.inputs.dataset_hash:
                raise ValueError("the comparison was made on other data than this result")
            if not close(self.comparison.baseline.ordi_objective, objective_of(self.capability, self.outputs)):
                raise ValueError("the compared objective is not the objective of this result")
            terms = wording.claims(plain["comparison"])
            if terms:
                raise ValueError(f"causal wording is not allowed in a comparison: {', '.join(terms)}")
        if self.plain_summary is not None:
            from ordi.core import explain_guard          # it reads the templates, which read this module

            problems = explain_guard.summary_problems(plain)
            if problems:
                raise ValueError(f"the plain summary is not backed by the result: {'; '.join(problems[:5])}")
