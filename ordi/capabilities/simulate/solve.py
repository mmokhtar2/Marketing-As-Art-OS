"""Seeded Monte Carlo over stated distributions or a supplied history.

params
  variables   {name: {"distribution": normal(mean, std) | lognormal(mean_log, std_log) | uniform(low, high) |
              triangular(low, mode, high) | discrete(values, probabilities) | fixed(value) |
              bootstrap(column) | fit_normal(column)}}          # the last two read the dataset
  metric      {"name", "expression": number | variable name | {"op": add|sub|mul|div|min|max, "args": [...]}}
  n_samples?, seed?, correlations? [{"a", "b", "rho"}], scenarios? [{"name", "changes": {variable:
  {"shift": s} | {"scale": k} | a distribution}}], thresholds? [{"name", "op": "<"|">", "value"}],
  worse? "lower"|"higher", tail_level?

Each variable has its own random stream derived from the seed and its name, so the same draws are reused by every
stress scenario and do not depend on the order of the request. Expressions are data, never evaluated as code.
"""
from __future__ import annotations

import hashlib
import importlib.metadata
import math
from typing import Any, Callable

import numpy as np
from scipy import special, stats

from ordi.capabilities.simulate import check
from ordi.core import report
from ordi.core.errors import InputError, SolutionRejected
from ordi.core.schema import Check, DataSufficiency, JobContext, ResultContract, Uncertainty
from ordi.core.sufficiency import Requirement, evaluate

DEFAULT_SAMPLES, MIN_SAMPLES, MAX_SAMPLES = 10_000, 1_000, 1_000_000
MAX_CELLS = 20_000_000              # samples x variables
MAX_VARIABLES, MAX_SCENARIOS, MAX_DEPTH, MAX_NODES = 50, 20, 32, 500
HISTORY_FLOOR, HISTORY_ENOUGH = 12, 24
PERCENTILES = (1, 5, 10, 25, 50, 75, 90, 95, 99)
OPERATORS = {"add": (2, None), "sub": (2, 2), "mul": (2, None), "div": (2, 2), "min": (1, None), "max": (1, None)}

Transform = Callable[[np.ndarray], np.ndarray]       # standard normal draws -> values of the variable


def _number(value: Any, where: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise InputError(f"{where} must be a number")
    return float(value)


def _history(rows: list[dict], column: Any, name: str) -> np.ndarray:
    if not isinstance(column, str):
        raise InputError(f"{name}.column must name a dataset field")
    return np.array([_number(r[column], f"{name}: {column}") for r in rows if r.get(column) is not None])


def _transform(name: str, spec: Any, rows: list[dict]) -> Transform:
    if not isinstance(spec, dict):
        raise InputError(f"variable {name!r} needs a distribution")
    kind = spec.get("distribution")
    value = lambda key: _number(spec.get(key), f"{name}.{key}")          # noqa: E731
    if kind in ("normal", "lognormal"):
        suffix = "" if kind == "normal" else "_log"
        mean, std = value("mean" + suffix), value("std" + suffix)
        if std < 0:
            raise InputError(f"{name}.std{suffix} must not be negative")
        if kind == "normal":
            return lambda z: mean + std * z
        return lambda z: np.exp(mean + std * z)
    if kind == "uniform":
        low, high = value("low"), value("high")
        if high < low:
            raise InputError(f"{name}.high must not be below low")
        return lambda z: low + (high - low) * special.ndtr(z)
    if kind == "triangular":
        low, mode, high = value("low"), value("mode"), value("high")
        if not low <= mode <= high or low == high:
            raise InputError(f"{name}: needs low <= mode <= high with low below high")
        c = (mode - low) / (high - low)
        return lambda z: stats.triang.ppf(special.ndtr(z), c, loc=low, scale=high - low)
    if kind == "discrete":
        values, weights = spec.get("values"), spec.get("probabilities")
        if (not isinstance(values, list) or not isinstance(weights, list) or not values
                or len(values) != len(weights)):
            raise InputError(f"{name}: values and probabilities must be lists of the same length")
        values = np.array([_number(v, f"{name}.values") for v in values])
        weights = np.array([_number(w, f"{name}.probabilities") for w in weights])
        if (weights < 0).any() or abs(weights.sum() - 1) > 1e-9:
            raise InputError(f"{name}: probabilities must be non-negative and add to 1")
        edges = np.cumsum(weights)
        return lambda z: values[np.minimum(np.searchsorted(edges, special.ndtr(z), side="right"), len(values) - 1)]
    if kind == "fixed":
        constant = value("value")
        return lambda z: np.full(np.shape(z), constant)
    if kind in ("bootstrap", "fit_normal"):
        data = _history(rows, spec.get("column"), name)
        if kind == "fit_normal":
            mean, std = float(data.mean()), float(data.std(ddof=1))
            return lambda z: mean + std * z
        ordered = np.sort(data)
        return lambda z: ordered[np.minimum((special.ndtr(z) * len(ordered)).astype(int), len(ordered) - 1)]
    raise InputError(f"variable {name!r}: unknown distribution {kind!r}")


def _compile(node: Any, names: set, depth: int = 0, count: list = None) -> Callable[[dict], Any]:
    count = [0] if count is None else count
    count[0] += 1
    if depth > MAX_DEPTH or count[0] > MAX_NODES:
        raise InputError("the expression is too large or nested too deeply")
    if isinstance(node, str):
        if node not in names:
            raise InputError(f"the expression names an unknown variable: {node[:60]!r}")
        return lambda values: values[node]
    if not isinstance(node, dict):
        constant = _number(node, "a constant in the expression")
        return lambda values: constant
    operator, arguments = node.get("op"), node.get("args")
    if operator not in OPERATORS or not isinstance(arguments, list):
        raise InputError(f"unknown op {operator!r}; use {', '.join(OPERATORS)} with a list of args")
    least, most = OPERATORS[operator]
    if len(arguments) < least or (most and len(arguments) > most):
        raise InputError(f"op {operator!r} has the wrong number of args")
    parts = [_compile(a, names, depth + 1, count) for a in arguments]
    combine = {"add": np.add, "sub": np.subtract, "mul": np.multiply, "div": np.divide,
               "min": np.minimum, "max": np.maximum}[operator]

    def apply(values: dict):
        total = parts[0](values)
        for part in parts[1:]:
            total = combine(total, part(values))
        return total

    return apply


def _evaluate(expression, values: dict, size: int) -> np.ndarray:
    with np.errstate(all="ignore"):
        out = np.broadcast_to(np.asarray(expression(values), dtype=float), (size,))
    if not np.isfinite(out).all():
        raise InputError("the metric is not finite for some samples (check for division by zero or overflow)")
    return out


def _draws(names: list[str], size: int, seed: int, correlations: Any) -> dict[str, np.ndarray]:
    z = {}
    for name in names:
        key = int.from_bytes(hashlib.sha256(name.encode("utf-8")).digest()[:8], "big")
        z[name] = np.random.default_rng(np.random.SeedSequence([seed, key])).standard_normal(size)
    if not correlations:
        return z
    if not isinstance(correlations, list):
        raise InputError("correlations must be a list")
    index = {name: i for i, name in enumerate(names)}
    matrix = np.eye(len(names))
    for entry in correlations:
        if not isinstance(entry, dict):
            raise InputError("each correlation needs a, b and rho")
        a, b = entry.get("a"), entry.get("b")
        if a not in index or b not in index or a == b:
            raise InputError("a correlation names an unknown variable, or one variable twice")
        rho = _number(entry.get("rho"), "rho")
        if not -1 <= rho <= 1:
            raise InputError("rho must be between -1 and 1")
        matrix[index[a], index[b]] = matrix[index[b], index[a]] = rho
    try:
        factor = np.linalg.cholesky(matrix)
    except np.linalg.LinAlgError:
        raise InputError("the correlations are impossible together: the matrix is not positive definite") from None
    joined = factor @ np.vstack([z[name] for name in names])
    return {name: joined[i] for i, name in enumerate(names)}


def _summary(samples: np.ndarray) -> dict:
    quantiles = np.percentile(samples, PERCENTILES)
    return {"mean": float(samples.mean()), "std": float(samples.std(ddof=1)),
            "min": float(samples.min()), "max": float(samples.max()),
            "percentiles": {f"p{p}": float(v) for p, v in zip(PERCENTILES, quantiles)}}


def run(context: JobContext) -> ResultContract:
    params, rows = context.params, context.dataset
    seed = report.seed_of(context)
    method = ("numpy-monte-carlo", f"numpy {np.__version__}; scipy {importlib.metadata.version('scipy')}")
    variables, metric = params.get("variables") or {}, params.get("metric")
    if not isinstance(variables, dict) or len(variables) > MAX_VARIABLES:
        raise InputError(f"variables must be an object with at most {MAX_VARIABLES} entries")
    missing = []
    if not variables:
        missing.append("Variables: a distribution for each uncertain input, or a history column to resample")
    if not isinstance(metric, dict) or not metric.get("name") or "expression" not in metric:
        missing.append('A metric: {"name", "expression"} saying what to compute from the variables')
    requirements = [Requirement("variables", actual=len(variables), minimum=1),
                    Requirement("metric", actual=0 if isinstance(metric, dict) is False else 1, minimum=1)]
    fitted: dict[str, int] = {}
    for name, spec in variables.items():
        if isinstance(spec, dict) and spec.get("distribution") in ("bootstrap", "fit_normal"):
            fitted[name] = len(_history(rows, spec.get("column"), name))
            requirements.append(Requirement(f"history for {name}", actual=fitted[name], minimum=HISTORY_ENOUGH,
                                            floor=HISTORY_FLOOR))
            if fitted[name] < HISTORY_FLOOR:
                missing.append(f"At least {HISTORY_FLOOR} observations in column {spec.get('column')!r} for "
                               f"variable {name!r}; {fitted[name]} were given")
    sufficiency = evaluate(requirements)
    if missing:
        return report.build(context, status="insufficient_data", method=method, solver_status=None,
                            sufficiency=DataSufficiency(level="insufficient", checks=sufficiency.checks),
                            unknowns=missing)
    if not fitted and sufficiency.level == "sufficient":
        sufficiency = DataSufficiency(level="limited", checks=sufficiency.checks + [
            Check(name="observed history", passed=False, detail="every variable is an assumption you supplied")])

    size = params.get("n_samples", DEFAULT_SAMPLES)
    if isinstance(size, bool) or not isinstance(size, int) or not MIN_SAMPLES <= size <= MAX_SAMPLES \
            or size * len(variables) > MAX_CELLS:
        raise InputError(f"n_samples must be {MIN_SAMPLES} to {MAX_SAMPLES}, and samples x variables at most "
                         f"{MAX_CELLS}")
    worse = params.get("worse", "lower")
    if worse not in ("lower", "higher"):
        raise InputError("worse must be lower or higher")
    level = _number(params.get("tail_level", 0.95), "tail_level")
    if not 0.5 <= level <= 0.999:
        raise InputError("tail_level must be between 0.5 and 0.999")
    names = sorted(variables)
    transforms = {name: _transform(name, variables[name], rows) for name in names}
    expression = _compile(metric["expression"], set(names))
    z = _draws(names, size, seed, params.get("correlations"))
    values = {name: transforms[name](z[name]) for name in names}
    samples = _evaluate(expression, values, size)
    base = _summary(samples)

    side = "lower" if worse == "lower" else "upper"
    value = float(np.percentile(samples, 100 * (1 - level) if side == "lower" else 100 * level))
    if side == "lower" and abs(level - 0.95) < 1e-12:
        value = base["percentiles"]["p5"]
    elif side == "upper" and abs(level - 0.95) < 1e-12:
        value = base["percentiles"]["p95"]
    beyond = samples[samples <= value] if side == "lower" else samples[samples >= value]
    tail = {"level": level, "side": side, "value_at_level": value, "conditional_mean": float(beyond.mean())}

    thresholds = []
    for entry in params.get("thresholds") or []:
        if not isinstance(entry, dict) or entry.get("op") not in ("<", ">") or not entry.get("name"):
            raise InputError('each threshold needs a name, an op of "<" or ">", and a value')
        limit = _number(entry.get("value"), "threshold value")
        hit = samples < limit if entry["op"] == "<" else samples > limit
        thresholds.append({"name": str(entry["name"]), "op": entry["op"], "value": limit,
                           "probability": float(hit.mean())})

    scenarios = []
    given = params.get("scenarios") or []
    if not isinstance(given, list) or len(given) > MAX_SCENARIOS:
        raise InputError(f"scenarios must be a list of at most {MAX_SCENARIOS}")
    for scenario in given:
        if not isinstance(scenario, dict) or not scenario.get("name") or not isinstance(scenario.get("changes"), dict):
            raise InputError("each scenario needs a name and its changes")
        changed = dict(values)
        for name, change in scenario["changes"].items():
            if name not in variables:
                raise InputError(f"scenario {scenario['name']!r} changes an unknown variable: {name!r}")
            if isinstance(change, dict) and set(change) <= {"shift", "scale"} and change:
                changed[name] = (values[name] * _number(change.get("scale", 1), "scale")
                                 + _number(change.get("shift", 0), "shift"))
            else:
                changed[name] = _transform(name, change, rows)(z[name])
        summary = _summary(_evaluate(expression, changed, size))
        scenarios.append({"name": str(scenario["name"]), "mean": summary["mean"],
                          "change_in_mean": summary["mean"] - base["mean"], "percentiles": summary["percentiles"]})

    ranks = stats.rankdata(samples)
    low_z, high_z = special.ndtri(0.1), special.ndtri(0.9)
    middle = {name: transforms[name](np.zeros(1)) for name in names}
    sensitivity = []
    for name in names:
        constant = np.ptp(values[name]) == 0 or np.ptp(samples) == 0
        correlation = 0.0 if constant else float(np.corrcoef(stats.rankdata(values[name]), ranks)[0, 1])
        ends = [float(_evaluate(expression, {**middle, name: transforms[name](np.array([at]))}, 1)[0])
                for at in (low_z, high_z)]
        sensitivity.append({"variable": name, "rank_correlation": correlation, "low": ends[0], "high": ends[1],
                            "swing": ends[1] - ends[0]})
    sensitivity.sort(key=lambda r: (-abs(r["swing"]), r["variable"]))

    outputs = {"metric": str(metric["name"]), "n_samples": size, "base": base,
               "monte_carlo_standard_error": base["std"] / math.sqrt(size), "tail": tail,
               "thresholds": thresholds, "scenarios": scenarios, "sensitivity": sensitivity}
    rejected = check.violations(outputs)
    if rejected:
        raise SolutionRejected("; ".join(rejected[:5]))

    assumptions = []
    for name in names:
        kind = variables[name]["distribution"]
        if name in fitted:
            assumptions.append(f"“{name}” is {'resampled' if kind == 'bootstrap' else 'a normal fit'} from "
                               f"{fitted[name]} observations, assumed to describe the future.")
            blank = len(rows) - fitted[name]
            if blank:
                assumptions.append(f"Rows without a value for “{name}” were left out: {blank}. If values are "
                                   "missing for a reason linked to their size, the figures are off.")
        else:
            assumptions.append(f"“{name}” follows a {kind} distribution you supplied: an assumption, not observed "
                               "data.")
    assumptions.append("Variables are independent apart from the correlations stated (a Gaussian copula).")
    unknowns = ["Whether the stated distributions describe reality was not tested.",
                "Sensitivity moves one variable at a time and ignores correlations."]
    if scenarios:
        unknowns.append("Scenarios are stress cases chosen by hand; no probability is attached to them.")
    return report.build(
        context, status="succeeded", method=method, solver_status="sampled", sufficiency=sufficiency,
        outputs=outputs, assumptions=assumptions, unknowns=unknowns,
        constraints=[f"{metric['name']} computed from {', '.join(names)} in {size} samples"],
        uncertainty=Uncertainty(
            n_samples=size, seed=seed,
            intervals=[{"level": 90, "lower": base["percentiles"]["p5"], "upper": base["percentiles"]["p95"]}],
            scenarios=[{"name": s["name"], "mean": s["mean"]} for s in scenarios] or None))
