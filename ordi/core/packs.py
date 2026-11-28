"""Industry packs: YAML configuration over the shared capabilities (plan section 6). No industry has its own model."""
from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal, Optional

import yaml
from pydantic import BaseModel, ConfigDict, Field, model_validator

from ordi.core.comparison import STANCES

DIRECTORY = Path(__file__).resolve().parents[1] / "industries"
_NAME = re.compile(r"^[a-z][a-z_]{0,63}$")


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Kpi(_Strict):
    name: str
    unit: str
    description: str


class ConstraintTemplate(_Strict):
    name: str
    constraint: dict[str, Any]
    note: str


class DecisionModel(_Strict):
    name: str
    capability: str
    description: str
    params: dict[str, Any] = Field(default_factory=dict)
    constraint_templates: list[str] = Field(default_factory=list)


class Scenario(_Strict):
    name: str
    description: str


class Target(_Strict):
    """Which inputs of a job: dataset rows, named constraints, or a setting in its params (ordi.core.changes)."""

    part: Literal["rows", "constraints", "params"]   # not "on": YAML reads that as true
    field: str
    where: dict[str, Any] = Field(default_factory=dict)

    def target(self) -> dict[str, Any]:
        return {"part": self.part, "field": self.field, "where": dict(self.where)}


class Change(Target):
    scale: Optional[float] = Field(default=None, gt=0)
    add: Optional[float] = None

    @model_validator(mode="after")
    def _one(self) -> "Change":
        if (self.scale is None) == (self.add is None):
            raise ValueError("a change needs either scale or add")
        return self

    def operation(self) -> tuple[str, float]:
        return ("scale", self.scale) if self.scale is not None else ("add", self.add)


class SensitivityInput(Target):
    name: str


class Stance(_Strict):
    """One of the three planning settings: the changes it makes to each optimisation model's inputs."""

    name: Literal["conservative", "balanced", "aggressive"]
    description: str                                                  # the setting across the industry
    descriptions: dict[str, str] = Field(default_factory=dict)        # what it changes in each model
    changes: dict[str, list[Change]] = Field(default_factory=dict)

    def describe(self, model: str) -> str:
        """The words stored beside a re-solve: about this model only, or the setting's own when it changes nothing."""
        return self.descriptions.get(model, self.description)


GRID_STEPS = 5           # points on each What-If lever
MAX_GRID = 25            # solves of one industry's grid
SCENARIOS = 4


class Lever(Target):
    """One input a What-If slider moves. `steps` are multipliers (scale) or amounts added (add)."""

    id: str = Field(pattern=r"^[a-z][a-z_]{0,31}$")
    name: str = Field(min_length=1)
    unit: str = Field(min_length=1)                      # of the changed input's own value
    operation: Literal["scale", "add"]
    steps: list[float]

    @property
    def neutral(self) -> float:
        return 1.0 if self.operation == "scale" else 0.0

    @model_validator(mode="after")
    def _grid(self) -> "Lever":
        if len(self.steps) != GRID_STEPS or sorted(set(self.steps)) != self.steps:
            raise ValueError(f"lever {self.id} needs {GRID_STEPS} different steps in rising order")
        if self.neutral not in self.steps:
            raise ValueError(f"lever {self.id} must include the unchanged value {self.neutral:g}")
        if self.operation == "scale" and self.steps[0] <= 0:
            raise ValueError(f"lever {self.id}: a multiplier must be above zero")
        return self


class WhatIfScenario(_Strict):
    """A named point of the grid. Base changes nothing; the others move one or two levers."""

    id: str = Field(pattern=r"^[a-z][a-z_]{0,31}$")
    name: str = Field(min_length=1)
    description: str = Field(min_length=1)
    settings: dict[str, float] = Field(default_factory=dict)


class Dimension(_Strict):
    id: str = Field(pattern=r"^[a-z][a-z_]{0,31}$")
    name: str = Field(min_length=1)
    value: float = Field(ge=0)          # assumed points per unit allocated
    floor: float = Field(ge=0)
    ceiling: float = Field(gt=0)


class Minimum(_Strict):
    """The least the named dimensions must hold between them."""

    id: str = Field(pattern=r"^[a-z][a-z_]{0,31}$")
    name: str = Field(min_length=1)
    dimensions: list[str] = Field(min_length=1)
    amount: float = Field(ge=0)


class Alternative(_Strict):
    id: str = Field(pattern=r"^[a-z][a-z_]{0,31}$")
    name: str = Field(min_length=1)
    description: str = Field(min_length=1)
    minimums: list[Minimum] = Field(default_factory=list)


class CapitalDecision(_Strict):
    """One amount divided across named dimensions: a policy, and the alternatives it is compared with."""

    title: str
    total: float = Field(gt=0)
    unit: str
    value_unit: str
    horizon_months: int = Field(gt=0)
    note: str
    dimensions: list[Dimension]
    policy: list[Minimum] = Field(min_length=1)
    alternatives: list[Alternative]

    @model_validator(mode="after")
    def _whole(self) -> "CapitalDecision":
        ids = [d.id for d in self.dimensions]
        if len(ids) != len(set(ids)) or any(d.floor > d.ceiling for d in self.dimensions):
            raise ValueError("each dimension is named once, with its floor at most its ceiling")
        if not sum(d.floor for d in self.dimensions) <= self.total <= sum(d.ceiling for d in self.dimensions):
            raise ValueError("the total cannot be divided within the floors and ceilings")
        every = [m for m in self.policy] + [m for a in self.alternatives for m in a.minimums]
        if any(set(m.dimensions) - set(ids) for m in every):
            raise ValueError("a minimum names an unknown dimension")
        if len(self.alternatives) < 3 or len({a.id for a in self.alternatives}) != len(self.alternatives):
            raise ValueError("at least three different alternatives are needed")
        if "policy" in {a.id for a in self.alternatives}:
            raise ValueError("'policy' is the run under the policy itself")
        return self


class WhatIf(_Strict):
    """The precomputed What-If grid of one decision model (ordi.core.whatif)."""

    model: str
    objective_name: str
    objective_unit: str
    constraint_units: dict[str, str] = Field(default_factory=dict)
    time_limit_s: Optional[int] = Field(default=None, ge=1, le=25)    # for the grid's runs, where the job's is short
    levers: list[Lever] = Field(min_length=2, max_length=2)
    scenarios: list[WhatIfScenario]
    capital_decision: Optional[CapitalDecision] = None

    @model_validator(mode="after")
    def _grid(self) -> "WhatIf":
        steps = {lever.id: lever.steps for lever in self.levers}
        if len(steps) != len(self.levers):
            raise ValueError("lever ids must differ")
        if len(steps[self.levers[0].id]) * len(steps[self.levers[1].id]) > MAX_GRID:
            raise ValueError(f"the grid may hold at most {MAX_GRID} runs")
        if len(self.scenarios) != SCENARIOS or self.scenarios[0].id != "base" or self.scenarios[0].settings:
            raise ValueError(f"{SCENARIOS} scenarios are needed, the first called base and changing nothing")
        if len({s.id for s in self.scenarios}) != SCENARIOS:
            raise ValueError("scenario ids must differ")
        neutral = {lever.id: lever.neutral for lever in self.levers}
        for scenario in self.scenarios[1:]:
            if not scenario.settings:
                raise ValueError(f"scenario {scenario.id} changes nothing")
            for lever, step in scenario.settings.items():
                if lever not in steps or step not in steps[lever] or step == neutral[lever]:
                    raise ValueError(f"scenario {scenario.id}: {lever} = {step:g} is not a changed point of the grid")
        return self


class Guardrails(_Strict):
    human_review_required: bool = False
    no_automated_decisions: bool = False
    notes: list[str] = Field(default_factory=list)

    def statements(self) -> list[str]:
        out = []
        if self.human_review_required:
            out.append("Guardrail: human review is required before acting on this plan.")
        if self.no_automated_decisions:
            out.append("Guardrail: decision support only; no automated decisions.")
        return out + [f"Guardrail: {note}" for note in self.notes]


class Pack(_Strict):
    industry: str
    title: str
    status: Literal["ready", "stub"]
    kpis: list[Kpi] = Field(default_factory=list)
    dataset_schemas: dict[str, dict[str, str]] = Field(default_factory=dict)
    constraint_templates: list[ConstraintTemplate] = Field(default_factory=list)
    decision_models: list[DecisionModel] = Field(default_factory=list)
    scenarios: list[Scenario] = Field(default_factory=list)
    stances: list[Stance] = Field(default_factory=list)
    sensitivity: dict[str, list[SensitivityInput]] = Field(default_factory=dict)
    copy_text: dict[str, str] = Field(default_factory=dict, alias="copy")
    guardrails: Guardrails = Field(default_factory=Guardrails)
    what_if: Optional[WhatIf] = None

    @model_validator(mode="after")
    def _what_if_model(self) -> "Pack":
        if self.what_if and self.what_if.model not in {m.name for m in self.decision_models}:
            raise ValueError("what_if names a decision model the pack does not have")
        return self

    @model_validator(mode="after")
    def _comparisons(self) -> "Pack":
        if self.stances:
            if tuple(s.name for s in self.stances) != STANCES:
                raise ValueError(f"stances must be {', '.join(STANCES)}, in that order")
            if self.stances[1].changes or self.stances[1].descriptions:
                raise ValueError("the balanced stance is the plan as asked for, so it changes nothing")
            for stance in self.stances:
                if set(stance.descriptions) != set(stance.changes):
                    raise ValueError(f"the {stance.name} stance must describe each model it changes, and no other")
        return self

    def model_for(self, capability: str, name: Optional[str] = None) -> Optional[DecisionModel]:
        return next((m for m in self.decision_models
                     if m.capability == capability and (name is None or m.name == name)), None)


def names() -> list[str]:
    return sorted(p.stem for p in DIRECTORY.glob("*.yaml"))


@lru_cache(maxsize=None)
def load(industry: str) -> Optional[Pack]:
    """None for an industry without a pack. The name is checked before it touches the file system."""
    if not _NAME.match(industry or ""):
        return None
    path = DIRECTORY / f"{industry}.yaml"
    if not path.is_file():
        return None
    pack = Pack.model_validate(yaml.safe_load(path.read_text(encoding="utf-8")))
    if pack.industry != industry:
        raise ValueError(f"{path.name} declares industry {pack.industry!r}")
    return pack
