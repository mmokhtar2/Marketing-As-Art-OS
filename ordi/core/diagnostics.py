"""Which constraints cannot hold together?  A deletion filter, shared by every optimization capability."""
from __future__ import annotations

import time
from typing import Callable, Optional, Sequence, TypeVar

T = TypeVar("T")


def minimal_conflict(candidates: Sequence[T], infeasible: Callable[[list[T]], Optional[bool]],
                     deadline: float) -> tuple[list[T], bool]:
    """Shrink an infeasible set until removing any one member makes it feasible.

    `infeasible(subset)` returns True, False, or None when the solver could not decide in time.
    `deadline` is a time.monotonic() value. The second return value is False when minimality was not proven.
    Candidates are dropped in halving chunks, then one at a time.
    """
    current, proven = list(candidates), True
    chunk = max(1, len(current) // 2)
    while True:
        index = 0
        while index < len(current):
            if time.monotonic() > deadline:
                return current, False
            trial = current[:index] + current[index + chunk:]
            verdict = infeasible(trial)
            if verdict is True:
                current = trial
            else:
                if verdict is None and chunk == 1:
                    proven = False
                index += chunk
        if chunk == 1:
            return current, proven
        chunk //= 2
