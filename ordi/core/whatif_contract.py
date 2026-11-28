"""The `what_if` block stored beside a demo sample: runs solved ahead of time, which a page only chooses between.

Nothing in the block is interpolated or estimated from other runs. These models refuse a block whose differences,
sentences or recommendation do not follow from the figures it stores. The sentences are the templates below.
"""
from __future__ import annotations

import itertools
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

from ordi.core import wording
from ordi.core.comparison import close
from ordi.core.explain import number, q

LABEL = "precomputed scenarios, not a live run"
STATUSES = ("succeeded", "infeasible", "failed", "insufficient_data")
EXAMPLES = 5              # changed items named for one run
Status = Literal["succeeded", "infeasible", "failed", "insufficient_data"]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


def difference(a: float, b: float) -> float:
    """a minus b, without the noise of binary fractions."""
    return round(a - b, 9) + 0.0


class Objective(_Strict):
    name: str
    unit: str
    sense: Literal["maximize", "minimize"]


class Step(_Strict):
    amount: float                        # the multiplier or the amount added
    value: float                         # what the slider shows, in `unit` of its lever


class Lever(_Strict):
    id: str
    name: str
    unit: str
    operation: Literal["scale", "add"]
    base_index: int = Field(ge=0)
    steps: list[Step] = Field(min_length=2)

    @model_validator(mode="after")
    def _ordered(self) -> "Lever":
        values = [s.value for s in self.steps]
        if self.base_index >= len(self.steps) or values != sorted(set(values)):
            raise ValueError(f"lever {self.id}: the shown values must rise, with the base among them")
        return self


class Scenario(_Strict):
    id: str
    name: str
    description: str
    point: int = Field(ge=0)


class Setting(_Strict):
    lever: str
    amount: float
    value: float
    values_changed: int = Field(ge=0)


class Output(_Strict):
    id: str
    name: str
    unit: str
    value: float
    delta: Optional[float]               # against Base; None when Base has no such figure


class Limit(_Strict):
    """A limit this run uses in full."""

    name: str
    activity: Optional[float]
    limit: Optional[float]
    unit: Optional[str]


class Delta(_Strict):
    objective: float
    percent: Optional[float]             # None when a percentage would mislead


class Example(_Strict):
    id: str
    base: str
    value: str


class Plan(_Strict):
    items_total: int = Field(ge=0)
    items_changed: int = Field(ge=0)
    examples: list[Example]


class Point(_Strict):
    index: int = Field(ge=0)
    at: list[int]                        # the step of each lever
    settings: list[Setting]
    status: Status
    solver_status: Optional[str]
    objective: Optional[float]
    delta: Optional[Delta]
    outputs: list[Output]
    binding: list[Limit]
    room: list[Limit]                    # limits of an allocation that are not used in full
    conflicts: list[str]
    notes: list[str]                     # the engine's own notes on this plan
    plan: Optional[Plan]
    summary: list[str] = Field(min_length=1)

    @model_validator(mode="after")
    def _figures(self) -> "Point":
        if self.status == "succeeded":
            if self.objective is None or self.plan is None or not (self.solver_status or "").strip():
                raise ValueError("a solved run needs its solver status, objective and plan")
            if self.conflicts:
                raise ValueError("a solved run has no rules in conflict")
        elif self.objective is not None or self.delta is not None or self.plan is not None or self.outputs \
                or self.binding or self.room or self.notes:
            raise ValueError("a run without a plan carries no figure")
        return self


# ---------------------------------------------------------------- the sentences

def _setting_sentence(lever: Lever, setting: Setting) -> str:
    base = lever.steps[lever.base_index].value
    if setting.values_changed == 0:
        return f"{q(lever.name)} stays at {number(setting.value)} {lever.unit}: the step changes no input value."
    return f"{q(lever.name)}: {number(base)} in Base, {number(setting.value)} in this run ({lever.unit})."


def _limits_sentence(binding: list[Limit]) -> str:
    if not binding:
        return "No limit listed for this model is used in full in this run."
    named = []
    for limit in binding:
        if limit.activity is None:
            named.append(q(limit.name))
        else:
            named.append(f"{q(limit.name)} ({number(limit.activity)} of {number(limit.limit)} {limit.unit})")
    return f"Used in full in this run: {', '.join(named)}."


def _proof_sentences(point: Point, items: str) -> list[str]:
    """Said of every plan that is not proven the best one."""
    if point.solver_status == "optimal":
        return []
    if items == "stops":
        out = ["Not proven to be the cheapest plan: the routing search proves no lower bound."]
    else:
        out = ["The solver stopped at its limit, so this plan is not proven to be the best one."]
    return out + [f"Reported: {q(note)}." for note in point.notes]


def sentences(objective: Objective, levers: list[Lever], point: Point, base: Point, items: str) -> list[str]:
    """What changed from Base, and which limits this run meets. Every figure is one the block stores."""
    by_id = {lever.id: lever for lever in levers}
    moved = [s for s in point.settings if s.amount != by_id[s.lever].steps[by_id[s.lever].base_index].amount]
    if not moved:
        out = ["This is the Base run, solved with the inputs as supplied."]
    else:
        out = [_setting_sentence(by_id[s.lever], s) for s in moved]
    if point.status != "succeeded":
        if point.status == "infeasible":
            out.append("No plan meets every rule at these settings, so no objective is given.")
        else:
            out.append("The run found no plan at these settings, so no objective is given.")
        out += [f"Reported: {q(c)}." for c in point.conflicts]
        return out
    way = "higher is better" if objective.sense == "maximize" else "lower is better"
    own = number(point.objective)
    if not moved:
        out.append(f"{objective.name}: {own} {objective.unit} ({way}).")
    elif point.delta is None:
        out.append(f"{objective.name}: {own} {objective.unit} ({way}). Base found no plan to compare with.")
    elif number(point.delta.objective) == "0":
        out.append(f"{objective.name}: {own} {objective.unit}, the same as in Base.")
    else:
        word = "above" if point.delta.objective > 0 else "below"
        share = "" if point.delta.percent is None else f" ({number(abs(point.delta.percent))} percent)"
        out.append(f"{objective.name}: {own} {objective.unit}, {number(abs(point.delta.objective))}{share} {word} "
                   f"the {number(base.objective)} of Base ({way}).")
    if moved and base.status == "succeeded":
        if point.plan.items_changed:
            out.append(f"The plan differs from the Base plan in {number(point.plan.items_changed)} of "
                       f"{number(point.plan.items_total)} {items}.")
            if point.delta is not None and number(point.delta.objective) == "0":
                out.append("A different plan with the same objective is another plan that scores equally.")
        else:
            out.append("The plan is the same as the Base plan.")
    out.append(_limits_sentence(point.binding))
    if point.room:
        spare = [f"{q(x.name)} ({number(x.activity)} of {number(x.limit)} {x.unit})" for x in point.room]
        out.append(f"Not used in full: {', '.join(spare)}.")
    return out + _proof_sentences(point, items)


# ---------------------------------------------------------------- the capital decision

class Share(_Strict):
    id: str
    amount: float


class Group(_Strict):
    """A minimum, and what one run holds against it."""

    id: str
    name: str
    amount: float                        # held by this run
    minimum: float
    met: bool


class Allocation(_Strict):
    id: str
    name: str
    description: str
    status: Status
    solver_status: Optional[str]
    dataset_hash: str
    value: Optional[float]
    value_delta: Optional[float]         # against the recommended run
    shares: list[Share]
    share_deltas: list[Share]
    policy: list[Group]
    meets_policy: bool
    summary: list[str] = Field(min_length=1)


class DimensionRow(_Strict):
    id: str
    name: str
    value: float
    floor: float
    ceiling: float


class CapitalDecision(_Strict):
    title: str
    total: float
    unit: str
    value_unit: str
    horizon_months: int
    note: str
    dimensions: list[DimensionRow]
    runs: list[Allocation] = Field(min_length=4)
    recommended: str
    recommendation: list[str] = Field(min_length=1)

    @model_validator(mode="after")
    def _consistent(self) -> "CapitalDecision":
        by_id = {run.id: run for run in self.runs}
        if len(by_id) != len(self.runs) or self.recommended not in by_id:
            raise ValueError("the recommended run is not one of the runs listed")
        best = recommended_of(self.runs)
        if best is None or best.id != self.recommended:
            raise ValueError("the recommended run is not the highest assumed value among those that meet the policy")
        ids = [d.id for d in self.dimensions]
        for run in self.runs:
            if run.status != "succeeded":
                if run.value is not None or run.shares or run.share_deltas or run.policy or run.meets_policy:
                    raise ValueError("a run without an allocation carries no figure")
                continue
            if [s.id for s in run.shares] != ids or [s.id for s in run.share_deltas] != ids:
                raise ValueError("a run must hold every dimension, in order")
            held = {s.id: s.amount for s in run.shares}
            if abs(sum(held.values()) - self.total) > 1e-6:
                raise ValueError("an allocation does not add up to the total")
            if any(not d.floor - 1e-6 <= held[d.id] <= d.ceiling + 1e-6 for d in self.dimensions):
                raise ValueError("an allocation leaves a floor or ceiling")
            if not close(run.value, sum(d.value * held[d.id] for d in self.dimensions)):
                raise ValueError("the assumed value does not follow from the allocation")
            if run.meets_policy != all(g.met for g in run.policy) or \
                    any(g.met != (g.amount >= g.minimum - 1e-6) for g in run.policy):
                raise ValueError("the policy check does not follow from the amounts")
            if not close(run.value_delta, run.value - best.value) or any(
                    not close(d.amount, held[d.id] - {s.id: s.amount for s in best.shares}[d.id])
                    for d in run.share_deltas):
                raise ValueError("a difference does not follow from the two allocations")
        for run in self.runs:
            if run.summary != alternative_sentences(self, run, best):
                raise ValueError(f"the sentences of {run.id} are not what its figures give")
        if self.recommendation != recommendation_sentences(self, best):
            raise ValueError("the recommendation is not what the figures give")
        return self


def recommended_of(runs: list[Allocation]) -> Optional[Allocation]:
    """The highest assumed value among the runs that meet every policy minimum; the earlier listed on a tie."""
    found = None
    for run in runs:
        if run.status == "succeeded" and run.meets_policy and (found is None or run.value > found.value + 1e-9):
            found = run
    return found


def recommendation_sentences(decision: "CapitalDecision", best: Allocation) -> list[str]:
    solved = [r for r in decision.runs if r.status == "succeeded"]
    meeting = [r for r in solved if r.meets_policy]
    out = [f"Recommended: {q(best.name)}. It has the highest assumed value, {number(best.value)} "
           f"{decision.value_unit}, among the {number(len(meeting))} of {number(len(solved))} solved allocations that "
           "meet every policy minimum."]
    out += [f"{g.name}: {number(g.amount)} {decision.unit}, against a minimum of {number(g.minimum)}."
            for g in best.policy]
    return out


def alternative_sentences(decision: "CapitalDecision", run: Allocation, best: Allocation) -> list[str]:
    """The trade-off against the recommended run."""
    if run.status != "succeeded":
        return ["The run found no allocation that meets its rules."]
    if run.id == best.id:
        return [f"This is the recommended allocation: {number(run.value)} {decision.value_unit}."]
    gap = run.value_delta
    if number(gap) == "0":
        out = [f"Assumed value: the same as the recommended allocation, {number(run.value)} {decision.value_unit}."]
    else:
        word = "more" if gap > 0 else "less"
        out = [f"Assumed value: {number(run.value)} {decision.value_unit}, {number(abs(gap))} {word} than the "
               "recommended allocation."]
    names = {d.id: d.name for d in decision.dimensions}
    for sign, word in ((1, "More"), (-1, "Less")):
        moved = [f"{q(names[d.id])} by {number(abs(d.amount))}" for d in run.share_deltas
                 if sign * d.amount > 1e-9]
        if moved:
            out.append(f"{word} than recommended ({decision.unit}): {', '.join(moved)}.")
    missed = [g for g in run.policy if not g.met]
    out += [f"Does not meet the policy: {q(g.name)} is {number(g.amount)} {decision.unit}, below the minimum of "
            f"{number(g.minimum)}." for g in missed]
    if not missed:
        out.append("Meets every policy minimum.")
    return out


# ---------------------------------------------------------------- the block

class WhatIfBlock(_Strict):
    label: Literal["precomputed scenarios, not a live run"]
    model: str
    capability: str
    items: str                            # what a plan change is counted in
    config_hash: str = Field(min_length=1)
    dataset_hash: str = Field(min_length=1)
    provenance: Literal["model_generated"]
    objective: Objective
    levers: list[Lever] = Field(min_length=2, max_length=2)
    scenarios: list[Scenario] = Field(min_length=4, max_length=4)
    base_point: int = Field(ge=0)
    solves: int = Field(ge=1, le=25)
    points: list[Point]
    capital_decision: Optional[CapitalDecision] = None

    @model_validator(mode="after")
    def _consistent(self) -> "WhatIfBlock":
        grid = [list(at) for at in itertools.product(*(range(len(lever.steps)) for lever in self.levers))]
        if [p.at for p in self.points] != grid or [p.index for p in self.points] != list(range(len(grid))):
            raise ValueError("the runs must cover every point of the grid once, in order")
        if self.solves != len(self.points):
            raise ValueError("the count of solves does not match the runs listed")
        base_at = [lever.base_index for lever in self.levers]
        if self.base_point >= len(self.points) or self.points[self.base_point].at != base_at:
            raise ValueError("the base point is not the unchanged point of the grid")
        base = self.points[self.base_point]
        if base.status != "succeeded":
            raise ValueError("Base must be solved")
        base_outputs = {o.id: o.value for o in base.outputs}
        for point in self.points:
            for lever, setting, step in zip(self.levers, point.settings, point.at, strict=True):
                if (setting.lever, setting.amount, setting.value) != \
                        (lever.id, lever.steps[step].amount, lever.steps[step].value):
                    raise ValueError(f"run {point.index}: its settings are not those of its grid point")
            if point.status == "succeeded":
                if point.delta is None or not close(point.delta.objective, point.objective - base.objective):
                    raise ValueError(f"run {point.index}: the difference from Base is wrong")
                share = _percent(point.delta.objective, base.objective, point.objective)
                if (point.delta.percent is None) != (share is None) or \
                        (share is not None and abs(share - point.delta.percent) > 0.0051):
                    raise ValueError(f"run {point.index}: the percentage does not match the two objectives")
                for output in point.outputs:
                    theirs = base_outputs.get(output.id)
                    if (output.delta is None) != (theirs is None) or \
                            (theirs is not None and not close(output.delta, output.value - theirs)):
                        raise ValueError(f"run {point.index}: the difference of {output.id} is wrong")
            if point.summary != sentences(self.objective, self.levers, point, base, self.items):
                raise ValueError(f"run {point.index}: the sentences are not what its figures give")
        if self.scenarios[0].id != "base" or self.scenarios[0].point != self.base_point or \
                any(s.point >= len(self.points) for s in self.scenarios):
            raise ValueError("the scenarios must name stored runs, Base first")
        terms = wording.claims(self.model_dump(mode="json"))
        if terms:
            raise ValueError(f"causal wording is not allowed in a what-if block: {', '.join(terms)}")
        framed = wording.FRAMING.findall(" ".join(wording._strings(self.model_dump(mode="json"))))
        if framed:
            raise ValueError(f"a what-if run is never compared with the reader's own process: {', '.join(framed)}")
        return self


def _percent(delta: float, base: float, own: float) -> Optional[float]:
    """As in the comparisons: no percentage of a negative or zero base, or across a change of sign."""
    if base > 0 and own >= 0:
        return round(100 * delta / base, 2) + 0.0
    return None
