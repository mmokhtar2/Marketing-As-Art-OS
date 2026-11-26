"""Industry packs: YAML configuration over the shared capabilities (plan section 6). No industry has its own model."""
from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal, Optional

import yaml
from pydantic import BaseModel, ConfigDict, Field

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
    copy_text: dict[str, str] = Field(default_factory=dict, alias="copy")
    guardrails: Guardrails = Field(default_factory=Guardrails)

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
