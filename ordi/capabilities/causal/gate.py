"""What the data must satisfy before an effect may be estimated (plan section 5).

Nothing in a message here may use causal wording: a job that fails the gate has earned none. Column names are quoted.
A column affected by the treatment cannot always be seen in the data; these are the signs that can be.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Optional

import numpy as np
from scipy.stats import rankdata
from sklearn.linear_model import LinearRegression, LogisticRegression
from sklearn.model_selection import KFold, StratifiedKFold

from ordi.capabilities.causal.inputs import MAX_CATEGORIES, MIN_DOSES, Design, Table, moment
from ordi.core.sufficiency import Requirement

MIN_ROWS = 1000
MIN_PER_GROUP = 100
OVERLAP_LOW, OVERLAP_HIGH = 0.05, 0.95
MAX_OUTSIDE = 0.10                # share of rows allowed outside the overlap range
MAX_EXPLAINED = 0.90              # share of a quantity treatment the covariates may account for
NEAR_COPY = 0.98                  # correlation with the outcome
FOLLOWS = 0.99                    # AUC of one covariate against a binary treatment
RANDOM_GAP = 0.20                 # standardised difference no covariate should show after random assignment
_AFTERWARDS = re.compile(r"(^|_)(post|after|followup|follow_up|subsequent|resulting)(_|$)", re.IGNORECASE)
_BEFORE = re.compile(r"^(prior|pre|previous|past|last|earlier|baseline)_", re.IGNORECASE)


@dataclass
class Verdict:
    requirements: list = field(default_factory=list)       # (Requirement, what to provide)
    problems: list = field(default_factory=list)           # reasons that fail the gate on their own
    flagged: list = field(default_factory=list)
    propensity: Optional[np.ndarray] = None
    overlap: Optional[dict] = None

    @property
    def failed(self) -> bool:
        return bool(self.problems) or any(r.level != "sufficient" for r, _ in self.requirements)

    @property
    def missing(self) -> list[str]:
        return [text for r, text in self.requirements if r.level != "sufficient"] + self.problems


def _need(name: str, have: float, minimum: float, what: str) -> tuple[Requirement, str]:
    return Requirement(name, actual=have, minimum=minimum), f"Provide at least {minimum:g} {what} (have {have:g})."


def _auc(label: np.ndarray, score: np.ndarray) -> float:
    n = int(label.sum())
    return float((rankdata(score)[label > 0.5].sum() - n * (n + 1) / 2) / (n * (len(label) - n)))


def standardised_difference(column: np.ndarray, t: np.ndarray, weights: Optional[np.ndarray] = None) -> float:
    """Difference in means between the groups, in pooled standard deviations (of the unweighted groups)."""
    w = np.ones(len(t)) if weights is None else weights
    one, zero = t > 0.5, t <= 0.5
    spread = np.sqrt((column[one].var() + column[zero].var()) / 2)
    if spread == 0:
        return 0.0
    return float((np.average(column[one], weights=w[one]) - np.average(column[zero], weights=w[zero])) / spread)


def _repeats(values: list, y: np.ndarray) -> bool:
    """Do the groups of one text column account for nearly all of the outcome?"""
    groups: dict = {}
    for value, outcome in zip(values, y):
        groups.setdefault(value, []).append(outcome)
    if len(groups) > MAX_CATEGORIES or np.ptp(y) == 0:
        return False
    means = np.array([np.mean(groups[v]) for v in values])
    return bool(1 - np.sum((y - means) ** 2) / np.sum((y - y.mean()) ** 2) >= NEAR_COPY ** 2)


def _columns(table: Table, design: Design, verdict: Verdict) -> None:
    """Signs that a covariate was measured after the treatment, or is the outcome in another form."""
    stems = [s[:-2] if s.endswith("ed") and len(s) > 5 else s.rstrip("s")
             for s in re.split(r"[^a-z0-9]+", table.outcome.lower()) if len(s) >= 4]
    for name, values in table.covariates.items():
        confirmed = name in table.confirmed

        def fail(reason: str, name: str = name) -> None:
            verdict.problems.append(f"Remove or replace the covariate “{name}”: {reason}.")

        def flag(reason: str, name: str = name) -> None:
            verdict.flagged.append({"column": name, "reason": reason})

        if name in table.declared_post:
            fail("it is declared as measured after treatment")
            continue
        numbers = (None if any(isinstance(v, str) for v in values) else np.array([float(v) for v in values]))
        if numbers is not None and np.ptp(numbers) > 0 and np.ptp(table.y) > 0 and (
                abs(np.corrcoef(numbers, table.y)[0, 1]) >= NEAR_COPY):
            fail("it is almost the same as the outcome")
            continue
        if numbers is None and _repeats(values, table.y):
            fail("it is almost the same as the outcome")
            continue
        if table.times is not None and numbers is None:
            pairs = [(moment(v), moment(when)) for v, when in zip(values, table.times)]
            if any(a is not None and b is not None and a > b + 1e-9 for a, b in pairs):
                fail("it holds dates later than the time of treatment")
                continue
        if table.binary and numbers is not None and np.ptp(numbers) > 0 and 0 < table.t.sum() < len(table.t):
            score = _auc(table.t, numbers)
            if score >= FOLLOWS or score <= 1 - FOLLOWS:
                fail("it follows the treatment almost exactly, so it was probably set by it")
                continue
        if _AFTERWARDS.search(name):
            if not confirmed:
                fail("its name says it was measured after treatment; if it was not, list it in "
                     "params.confirmed_pre_treatment")
                continue
            flag("its name suggests a later measurement; used because you confirmed it came before")
        elif not _BEFORE.search(name) and any(stem in name.lower() for stem in stems):
            flag("its name resembles the outcome: confirm it was measured before treatment")
        if table.design == "randomized" and table.binary and 0 < table.t.sum() < len(table.t):
            gaps = [abs(standardised_difference(design.raw[:, k], table.t))
                    for k, owner in enumerate(design.raw_owners) if owner == name]
            if gaps and max(gaps) > RANDOM_GAP:
                if not confirmed:
                    fail("it differs between the groups although assignment is said to be random: it changed with "
                         "treatment, or assignment was not random")
                    continue
                flag("it differs between the groups although assignment is said to be random")


def propensity(w: np.ndarray, t: np.ndarray, seed: int) -> np.ndarray:
    """Each row's chance of treatment, predicted by a model that did not see that row."""
    out = np.full(len(t), t.mean())
    if w.shape[1] == 0:
        return out
    for train, test in StratifiedKFold(3, shuffle=True, random_state=seed).split(w, t):
        model = LogisticRegression(max_iter=1000).fit(w[train], t[train])
        out[test] = model.predict_proba(w[test])[:, 1]
    return out


def assess(table: Table, design: Design, seed: int) -> Verdict:
    verdict = Verdict()
    n = len(table.t)
    verdict.requirements.append(_need("complete rows", n, MIN_ROWS, "complete rows"))
    if table.binary:
        treated = int(table.t.sum())
        verdict.requirements.append(_need("treated rows", treated, MIN_PER_GROUP, "treated rows"))
        verdict.requirements.append(_need("control rows", n - treated, MIN_PER_GROUP, "control rows"))
    else:
        verdict.requirements.append(_need("different treatment values", table.doses, MIN_DOSES,
                                          "different treatment values"))
    if table.design == "observational":
        verdict.requirements.append(_need("usable covariates", len(set(design.owners)), 1, "usable covariate"))
    if np.ptp(table.y) == 0:
        verdict.problems.append("The outcome must differ between rows; it has one value.")
    _columns(table, design, verdict)
    if verdict.failed:
        return verdict

    if table.binary:
        p = verdict.propensity = propensity(design.matrix, table.t, seed)
        outside = float(np.mean((p < OVERLAP_LOW) | (p > OVERLAP_HIGH)))
        verdict.overlap = {
            "range": [OVERLAP_LOW, OVERLAP_HIGH], "share_outside": round(outside, 6),
            "lowest": round(float(p.min()), 6), "highest": round(float(p.max()), 6)}
        if outside > MAX_OUTSIDE:
            verdict.problems.append(
                f"The groups do not overlap enough: {outside:.1%} of rows have an estimated chance of treatment below "
                f"{OVERLAP_LOW:g} or above {OVERLAP_HIGH:g} (at most {MAX_OUTSIDE:.0%}). Provide comparable treated "
                "and untreated rows.")
    elif design.matrix.shape[1]:
        guess = np.empty(n)
        for train, test in KFold(3, shuffle=True, random_state=seed).split(design.matrix):
            guess[test] = LinearRegression().fit(design.matrix[train], table.t[train]).predict(design.matrix[test])
        explained = max(0.0, float(1 - np.sum((table.t - guess) ** 2) / np.sum((table.t - table.t.mean()) ** 2)))
        verdict.overlap = {"share_explained_by_covariates": round(explained, 6), "limit": MAX_EXPLAINED}
        if explained > MAX_EXPLAINED:
            verdict.problems.append(
                f"The covariates account for {explained:.1%} of the treatment (at most {MAX_EXPLAINED:.0%}): too "
                "little independent variation is left. Provide rows where the treatment varies on its own.")
    return verdict
