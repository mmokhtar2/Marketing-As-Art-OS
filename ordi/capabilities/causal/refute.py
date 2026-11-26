"""Three DoWhy refutations. Each is run RUNS times with its own seed, and judged on every run, not on DoWhy's
p-value (with many rows that test rejects differences too small to matter).

  placebo_treatment     treatment is shuffled. The real estimate must be larger in size than every shuffled one (a
                        shuffled estimate beats a real signal about once in RUNS + 1 times when there is none), and the
                        shuffled ones must average within one standard error of zero.
  random_common_cause   a random column is added. No run may move the estimate by more than a tenth of itself.
  data_subset           four fifths of the rows are kept. Every run must keep the sign and stay within half of the
                        estimate.

These thresholds are this module's own rules. Passing them does not show that the assumptions hold.
"""
from __future__ import annotations

import numpy as np

from ordi.capabilities.causal.estimate import Estimate, quiet

RUNS = 20
CAUSE_SHIFT = 0.10
SUBSET_SHARE = 0.8
SUBSET_SHIFT = 0.50


def _runs(found: Estimate, method: str, seed: int, **options) -> np.ndarray:
    values = []
    for k in range(RUNS):
        refutation = found.model.refute_estimate(
            found.identified, found.estimate, method_name=method, num_simulations=1,
            random_state=(seed * 1000 + k) % (2**32 - 1), show_progress_bar=False, **options)
        values.append(float(np.ravel(refutation.new_effect)[0]))
    return np.array(values)


def placebo_verdict(value: float, standard_error: float, runs: np.ndarray) -> tuple[bool, str]:
    if abs(value) <= np.abs(runs).max():
        return False, "a shuffled treatment gave an estimate at least as large"
    if abs(runs.mean()) > standard_error:
        return False, "shuffled treatments did not average near zero"
    return True, "every shuffled estimate was smaller, and they averaged near zero"


def cause_verdict(value: float, runs: np.ndarray) -> tuple[bool, str]:
    if np.abs(runs - value).max() > CAUSE_SHIFT * abs(value):
        return False, "adding a random column moved the estimate by more than a tenth"
    return True, "adding a random column barely moved the estimate"


def subset_verdict(value: float, runs: np.ndarray) -> tuple[bool, str]:
    if np.any(np.sign(runs) != np.sign(value)) or np.abs(runs - value).max() > SUBSET_SHIFT * abs(value):
        return False, "some four fifths of the rows gave a very different estimate"
    return True, "every four fifths of the rows gave a similar estimate"


def run(found: Estimate, seed: int) -> list[dict]:
    with quiet():
        shuffled = _runs(found, "placebo_treatment_refuter", seed, placebo_type="permute")
        added = _runs(found, "random_common_cause", seed)
        subsets = _runs(found, "data_subset_refuter", seed, subset_fraction=SUBSET_SHARE)
    judged = (("placebo_treatment", shuffled, placebo_verdict(found.value, found.standard_error, shuffled)),
              ("random_common_cause", added, cause_verdict(found.value, added)),
              ("data_subset", subsets, subset_verdict(found.value, subsets)))
    return [{"name": name, "passed": bool(passed), "detail": detail, "runs": RUNS,
             "mean": round(float(values.mean()), 6) + 0.0, "lowest": round(float(values.min()), 6) + 0.0,
             "highest": round(float(values.max()), 6) + 0.0}
            for name, values, (passed, detail) in judged]
