"""The `comparison` and `plain_summary` blocks of the result contract.

Both are optional: results stored before they existed stay valid. When present, every figure in them was computed by
ORDI (ordi.core.compare and ordi.core.summary); these models refuse a block whose figures disagree with each other.
"""
from __future__ import annotations

import math
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

SIMPLE_RULE_LABEL = "vs a simple rule"
STANCES = ("conservative", "balanced", "aggressive")
OPTIMISATION = ("allocate", "schedule", "route")
STEP_PERCENT = 10


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


def close(a: float, b: float) -> bool:
    return math.isclose(a, b, rel_tol=1e-7, abs_tol=1e-6)


def objective_of(capability: str, outputs: dict) -> float:
    """The one number an optimisation is judged by."""
    if capability == "route":
        return float(outputs["totals"]["objective"])
    return float(outputs["objective"]["value"])


class Baseline(_Strict):
    """The same problem, under the same constraints, solved by a documented simple rule."""

    label: Literal["vs a simple rule"]
    rule: Literal["proportional split", "first-fit", "nearest-neighbour"]
    rule_description: str = Field(min_length=1)
    status: Literal["feasible", "incomplete", "not_applicable"]
    sense: Literal["maximize", "minimize"]
    ordi_objective: float
    baseline_objective: Optional[float]
    improvement: Optional[float]            # positive: the solver's plan is better than the rule's
    improvement_percent: Optional[float]    # None when a percentage would mislead (signs differ, or a zero base)
    unmet: int = Field(ge=0)                # demand or required stops the rule left uncovered
    computed_by: str = Field(min_length=1)
    checked_by: str = Field(min_length=1)
    provenance: Literal["model_generated"]

    @model_validator(mode="after")
    def _consistent(self) -> "Baseline":
        figures = (self.baseline_objective, self.improvement)
        if self.status != "feasible":
            if any(x is not None for x in (*figures, self.improvement_percent)):
                raise ValueError("a rule that found no complete plan carries no objective and no improvement")
            return self
        if any(x is None for x in figures) or self.unmet:
            raise ValueError("a feasible baseline needs its objective and the improvement, with nothing unmet")
        better = self.ordi_objective - self.baseline_objective
        if self.sense == "minimize":
            better = -better
        if not close(self.improvement, better):
            raise ValueError("the improvement does not equal the difference of the two objectives")
        if self.improvement_percent is not None and (
                self.baseline_objective == 0             # printed to two decimals
                or abs(self.improvement_percent - 100 * better / abs(self.baseline_objective)) > 0.0051):
            raise ValueError("the improvement percentage does not match the two objectives")
        return self


class Applied(_Strict):
    """One change made to the inputs before a re-solve."""

    target: str = Field(min_length=1)
    operation: Literal["scale", "add"]
    amount: float
    values_changed: int = Field(ge=0)


class Run(_Strict):
    status: Literal["succeeded", "infeasible", "failed", "insufficient_data", "not_applied"]
    solver_status: Optional[str]
    objective: Optional[float]
    plan_changed: Optional[bool]
    items_changed: Optional[int] = Field(ge=0)

    @model_validator(mode="after")
    def _consistent(self) -> "Run":
        figures = (self.objective, self.plan_changed, self.items_changed)
        if self.status == "succeeded":
            if any(x is None for x in figures) or not (self.solver_status or "").strip():
                raise ValueError("a succeeded run needs its solver status, objective and plan change")
            if self.plan_changed != (self.items_changed > 0):
                raise ValueError("plan_changed disagrees with the count of changed items")
        elif any(x is not None for x in figures):
            raise ValueError("a run without a plan carries no objective and no plan change")
        return self


class Stance(_Strict):
    name: Literal["conservative", "balanced", "aggressive"]
    description: str = Field(min_length=1)
    changes: list[Applied]
    run: Run


class Shifted(_Strict):
    changes: list[Applied]
    run: Run


class InputSwing(_Strict):
    name: str = Field(min_length=1)
    down: Shifted
    up: Shifted


class Sensitivity(_Strict):
    step_percent: int = Field(ge=1, le=50)
    inputs: list[InputSwing] = Field(min_length=1)
    inputs_count: int
    runs: int = Field(ge=0)                 # re-solves actually made
    changed_runs: int = Field(ge=0)
    unsolved_runs: int = Field(ge=0)
    not_applied_runs: int = Field(ge=0)     # the step rounded away on whole-number inputs
    plan_changes: bool
    objective_low: float                    # over the base plan and every re-solve that found one
    objective_high: float

    @model_validator(mode="after")
    def _consistent(self) -> "Sensitivity":
        every = [side.run for item in self.inputs for side in (item.down, item.up)]
        solved = [r for r in every if r.status != "not_applied"]
        counts = (len(self.inputs), len(solved), sum(r.plan_changed is True for r in solved),
                  sum(r.status != "succeeded" for r in solved), len(every) - len(solved))
        if counts != (self.inputs_count, self.runs, self.changed_runs, self.unsolved_runs, self.not_applied_runs):
            raise ValueError("the sensitivity counts do not match the runs listed")
        if self.plan_changes != (self.changed_runs > 0):
            raise ValueError("plan_changes disagrees with the runs listed")
        found = [r.objective for r in solved if r.objective is not None]
        if self.objective_low > self.objective_high or any(
                not (self.objective_low - 1e-6 <= v <= self.objective_high + 1e-6) for v in found):
            raise ValueError("the objective range does not hold every run")
        return self


class Comparison(_Strict):
    dataset_hash: str = Field(min_length=1)
    items_total: int = Field(ge=0)          # items, shifts or tasks, or stops: what a plan change is counted in
    baseline: Baseline
    stances: list[Stance]
    sensitivity: Sensitivity
    provenance: Literal["model_generated"]

    @model_validator(mode="after")
    def _consistent(self) -> "Comparison":
        if tuple(s.name for s in self.stances) != STANCES:
            raise ValueError(f"the stances must be {', '.join(STANCES)}, in that order")
        base = self.baseline.ordi_objective
        low, high = self.sensitivity.objective_low, self.sensitivity.objective_high
        if not low - 1e-6 <= base <= high + 1e-6:
            raise ValueError("the objective range does not hold the recommended plan")
        return self


class PlainSummary(_Strict):
    shows: list[str] = Field(min_length=1)      # what this shows
    decide: list[str] = Field(min_length=1)     # what to decide
    check: list[str] = Field(min_length=1)      # what to check
