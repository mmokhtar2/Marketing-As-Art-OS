"""causal: gate, estimate, refute, then decide what may be claimed.

A result is labelled causal only when the gate passed and all three refutations passed. Otherwise it is
associational (or, when the gate failed, nothing at all) and carries no causal wording.
"""
from __future__ import annotations

import importlib.metadata

import numpy as np

from ordi.capabilities.causal import check, gate, inputs
from ordi.core import report
from ordi.core.errors import InputError, SolutionRejected
from ordi.core.schema import Check, DataSufficiency, JobContext, ResultContract, Uncertainty
from ordi.core.sufficiency import evaluate

MAX_BALANCE_ROWS = 40
# Plain names, so that a message about a check never reads as a claim.
CHECK_NAMES = {"placebo_treatment": "shuffled treatment", "random_common_cause": "added random column",
               "data_subset": "subsets of the rows"}
DROPPED_WARNING = 0.2


def _r(value: float) -> float:
    return round(float(value), 6) + 0.0


def _method() -> tuple[str, str]:
    versions = []
    for package in ("dowhy", "econml"):
        try:
            versions.append(f"{package} {importlib.metadata.version(package)}")
        except importlib.metadata.PackageNotFoundError:
            versions.append(f"{package} not installed")
    return "dowhy-econml", ", ".join(versions)


def _finish(result: ResultContract) -> ResultContract:
    """The last check, on the finished result: wording included."""
    rejected = check.violations(result.model_dump(mode="json"))
    if rejected:
        raise SolutionRejected("; ".join(rejected[:5]))
    return result


def _refuse(context: JobContext, sufficiency: DataSufficiency, missing: list[str]) -> ResultContract:
    missing = missing + ["No estimate was made. For the plain difference in these rows, send params.mode = "
                         "'associational'."]
    return _finish(report.build(
        context, status="insufficient_data", method=_method(), solver_status=None,
        sufficiency=sufficiency.model_copy(update={"level": "insufficient"}), unknowns=missing))


def _plain(table) -> tuple[float, float, float]:
    """The unadjusted difference in means (or slope), with a normal 95 percent interval."""
    t, y = table.t, table.y
    if table.binary:
        one, zero = y[t > 0.5], y[t <= 0.5]
        value = one.mean() - zero.mean()
        error = np.sqrt(one.var(ddof=1) / len(one) + zero.var(ddof=1) / len(zero))
    else:
        centred = t - t.mean()
        value = float(centred @ y / (centred @ centred))
        residual = y - y.mean() - value * centred
        error = np.sqrt(np.sum(residual ** 2 * centred ** 2)) / (centred @ centred)
    return float(value), float(value - 1.959964 * error), float(value + 1.959964 * error)


def _balance(table, design, verdict) -> list[dict]:
    out = []
    if table.binary:
        p = np.clip(verdict.propensity, 0.02, 0.98)
        weights = np.where(table.t > 0.5, 1 / p, 1 / (1 - p))
        for k, name in enumerate(design.raw_names):
            out.append({"covariate": name,
                        "standardised_difference": _r(gate.standardised_difference(design.raw[:, k], table.t)),
                        "weighted_difference": _r(gate.standardised_difference(design.raw[:, k], table.t, weights))})
        out.sort(key=lambda row: (-abs(row["standardised_difference"]), row["covariate"]))
    else:
        for k, name in enumerate(design.raw_names):
            column = design.raw[:, k]
            link = 0.0 if np.ptp(column) == 0 else float(np.corrcoef(column, table.t)[0, 1])
            out.append({"covariate": name, "correlation_with_treatment": _r(link)})
        out.sort(key=lambda row: (-abs(row["correlation_with_treatment"]), row["covariate"]))
    return out[:MAX_BALANCE_ROWS]


def _counts(table) -> dict:
    out = {"used": int(len(table.t)), "given": table.rows_given, "left_out_incomplete": table.rows_dropped}
    if table.binary:
        out.update(treated=int(table.t.sum()), control=int(len(table.t) - table.t.sum()))
    return out


def run(context: JobContext) -> ResultContract:
    seed = report.seed_of(context)
    mode = context.params.get("mode", "estimate")
    if mode not in ("estimate", "associational"):
        raise InputError("mode must be estimate or associational")
    parsed = inputs.parse(context)
    if parsed.table is None:
        empty = DataSufficiency(level="insufficient",
                                checks=[Check(name="inputs", passed=False, detail=" ".join(parsed.missing))])
        return _refuse(context, empty, parsed.missing)
    table = parsed.table
    if mode == "associational":
        return _associational_only(context, table)

    design = inputs.encode(table)
    verdict = gate.assess(table, design, seed)
    checks = list(evaluate([r for r, _ in verdict.requirements]).checks)
    checks += [Check(name="design checks", passed=not verdict.problems, detail=" ".join(verdict.problems))]
    if verdict.failed:
        return _refuse(context, DataSufficiency(level="insufficient", checks=checks), verdict.missing)

    from ordi.capabilities.causal import estimate, refute       # DoWhy and EconML load only past the gate

    found = estimate.run(design.matrix, table.t, table.y, table.binary, seed)
    refutations = refute.run(found, seed)
    passed = all(r["passed"] for r in refutations)
    plain_value, plain_low, plain_high = _plain(table)
    dropped = table.rows_dropped / table.rows_given
    flagged = verdict.flagged
    outputs = {
        "claim": "causal" if passed else "associational",
        "estimand": ("average treatment effect" if table.binary else "average effect of one more unit") if passed
        else "adjusted difference",
        "design": table.design, "treatment": table.treatment, "outcome": table.outcome,
        "treatment_kind": "yes or no" if table.binary else "quantity",
        "estimate": _r(found.value), "interval": {"level": estimate.LEVEL, "low": _r(found.low),
                                                  "high": _r(found.high)},
        "unadjusted": {"difference": _r(plain_value), "low": _r(plain_low), "high": _r(plain_high)},
        "estimator": found.method, "sample": _counts(table), "overlap": verdict.overlap,
        "balance": _balance(table, design, verdict),
        "covariates_used": sorted(set(design.owners)), "excluded": design.excluded,
        "flagged": flagged, "refutations": refutations}

    randomized = table.design == "randomized"
    assumptions = [
        ("Assignment to treatment was random, as you declared; this was not verified." if randomized else
         "Unconfoundedness: no unmeasured factor is linked to both who was treated and the outcome. It cannot be "
         "tested from these rows."),
        "Overlap: every kind of row could have been treated or not.",
        "No interference: one row's treatment does not change another row's outcome.",
        "Each covariate was measured before treatment, and the treatment is the same thing on every row.",
        "The models of treatment and outcome are linear in the covariates and their squares; stronger shapes or "
        "combinations are missed."]
    unknowns = ["Whether an unmeasured factor explains part of the difference is not known.",
                "Whether the result holds for other people, places or times is not known."]
    unknowns += [f"Check “{c['column']}”: {c['reason']}." for c in flagged]
    if dropped > 0:
        unknowns.append(f"Rows left out because a value was missing: {table.rows_dropped}. If values are missing for "
                        "a reason linked to treatment, the figures are off.")
    if not passed:
        failed = [r for r in refutations if not r["passed"]]
        unknowns += [f"Check not passed, {CHECK_NAMES[r['name']]}: {r['detail']}." for r in failed]
        unknowns.append("Because a check was not passed, these figures describe how the two go together only.")
    if verdict.overlap and not table.binary:
        unknowns.append("For a quantity treatment, one average per unit is reported; the response may not be a line.")
    level = "sufficient" if passed and not flagged and dropped <= DROPPED_WARNING else "limited"
    return _finish(report.build(
        context, status="succeeded", method=_method(), solver_status="estimated_and_checked",
        provenance="model_generated" if passed else "associational",
        sufficiency=DataSufficiency(level=level, checks=checks), outputs=outputs, assumptions=assumptions,
        constraints=[f"At least {gate.MIN_ROWS} complete rows, and for a yes or no treatment {gate.MIN_PER_GROUP} in "
                     "each group.", "The groups must overlap, and no covariate may be measured after treatment."],
        unknowns=unknowns, fallback_used=not passed,
        uncertainty=Uncertainty(intervals=[{"quantity": "estimate", "level": estimate.LEVEL, "lo": _r(found.low),
                                            "hi": _r(found.high)}], n_samples=refute.RUNS, seed=seed)))


def _associational_only(context: JobContext, table) -> ResultContract:
    """The plain difference in these rows (plan section 5: below the gate, associational only)."""
    smaller = min(table.t.sum(), len(table.t) - table.t.sum()) if table.binary else None
    usable = len(table.t) >= 3 and np.ptp(table.t) > 0 and (smaller is None or smaller >= 2)
    if not usable:
        short = DataSufficiency(level="insufficient", checks=[Check(
            name="rows to compare", passed=False, detail="two rows in each group, or a treatment that differs")])
        return _refuse(context, short, ["Provide at least two rows in each group."])
    value, low, high = _plain(table)
    reason = "only the plain difference was requested"
    outputs = {"claim": "associational", "estimand": "unadjusted difference", "design": table.design,
               "treatment": table.treatment, "outcome": table.outcome,
               "treatment_kind": "yes or no" if table.binary else "quantity",
               "estimate": _r(value), "interval": {"level": 95, "low": _r(low), "high": _r(high)},
               "unadjusted": {"difference": _r(value), "low": _r(low), "high": _r(high)},
               "estimator": "difference in means" if table.binary else "least squares slope",
               "sample": _counts(table), "overlap": None, "balance": [], "covariates_used": [], "excluded": [],
               "flagged": [], "refutations": []}
    return _finish(report.build(
        context, status="succeeded", method=_method(), solver_status="descriptive_only", outputs=outputs,
        provenance="associational",
        sufficiency=DataSufficiency(level="limited", checks=[Check(
            name="complete rows", passed=len(table.t) >= gate.MIN_ROWS,
            detail=f"have {len(table.t)}, an estimate needs {gate.MIN_ROWS}")]),
        assumptions=["The figures are observed in these rows, with no adjustment."], fallback_used=True,
        unknowns=[reason, "Differences between the groups before treatment were not examined."],
        uncertainty=Uncertainty(intervals=[{"quantity": "estimate", "level": 95, "lo": _r(low), "hi": _r(high)}],
                                n_samples=0, seed=report.seed_of(context))))
