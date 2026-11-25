"""Is there enough data to model? (plan section 5)

The core only grades requirements. Each capability states its own thresholds, so none are hard-coded here.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Optional, Sequence

from ordi.core.schema import Check, DataSufficiency


@dataclass(frozen=True)
class Requirement:
    name: str
    actual: float
    minimum: float                   # at or above: sufficient for the model
    floor: Optional[float] = None    # between floor and minimum: limited (fallback only)

    @property
    def level(self) -> str:
        if self.actual >= self.minimum:
            return "sufficient"
        if self.floor is not None and self.actual >= self.floor:
            return "limited"
        return "insufficient"


_WORST_FIRST = ("insufficient", "limited", "sufficient")


def evaluate(requirements: Sequence[Requirement]) -> DataSufficiency:
    """The worst requirement decides. An empty list is a programming error, not a pass."""
    if not requirements:
        raise ValueError("no sufficiency requirements were given")
    return DataSufficiency(
        level=min((r.level for r in requirements), key=_WORST_FIRST.index),
        checks=[Check(name=r.name, passed=r.actual >= r.minimum,
                      detail=f"have {r.actual:g}, need at least {r.minimum:g}") for r in requirements],
    )
