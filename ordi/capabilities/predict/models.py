"""The three models that are compared: the average, a linear model, and XGBoost.

Each has estimate(x) and contributions(x): how much each input moved each estimate (for classification, on the
log-odds scale). One thread and a fixed seed, so a run repeats.
"""
from __future__ import annotations

from typing import Callable

import numpy as np
from scipy.optimize import minimize
from scipy.special import expit

ROUNDS = 400
EARLY_STOP = 30
RIDGE = 1.0


class ModelUnavailable(RuntimeError):
    pass


class Fitted:
    def __init__(self, estimate: Callable[[np.ndarray], np.ndarray],
                 contributions: Callable[[np.ndarray], np.ndarray], version: str = ""):
        self.estimate = estimate
        self.contributions = contributions
        self.version = version


def _average(task, x, y) -> Fitted:
    value = float(y.mean())
    return Fitted(lambda m: np.full(len(m), value), lambda m: np.zeros(m.shape))


def _linear(task, x, y) -> Fitted:
    with np.errstate(all="ignore"):
        middle = np.array([np.median(c[~np.isnan(c)]) if (~np.isnan(c)).any() else 0.0 for c in x.T])
    gaps = np.flatnonzero(np.isnan(x).any(axis=0))          # columns with blanks also get a "was blank" input

    def widen(m):
        return np.column_stack([np.where(np.isnan(m), middle, m), np.isnan(m[:, gaps]).astype(float)])

    wide = widen(x)
    centre, spread = wide.mean(axis=0), wide.std(axis=0)
    spread[spread == 0] = 1.0

    def standard(m):
        return np.clip((widen(m) - centre) / spread, -50, 50)

    z = standard(x)
    if task == "classification":
        def loss(w):
            raw = w[0] + z @ w[1:]
            value = np.sum(np.logaddexp(0, raw) - y * raw) + RIDGE / 2 * np.sum(w[1:] ** 2)
            error = expit(raw) - y
            return value, np.concatenate([[error.sum()], z.T @ error + RIDGE * w[1:]])

        rate = np.clip(y.mean(), 1e-6, 1 - 1e-6)
        start = np.zeros(z.shape[1] + 1)
        start[0] = np.log(rate / (1 - rate))
        w = minimize(loss, start, jac=True, method="L-BFGS-B", options={"maxiter": 500}).x
        intercept, coefficients, link = w[0], w[1:], expit
    else:
        intercept = y.mean()
        coefficients = np.linalg.solve(z.T @ z + RIDGE * np.eye(z.shape[1]), z.T @ (y - intercept))

        def link(raw):
            return raw

    def contributions(m):
        parts = standard(m) * coefficients
        out = parts[:, : x.shape[1]].copy()
        out[:, gaps] += parts[:, x.shape[1]:]
        return out

    return Fitted(lambda m: link(intercept + standard(m) @ coefficients), contributions)


def _xgboost(task, x, y, x_tune, y_tune, seed) -> Fitted:
    try:
        import xgboost as xgb
    except Exception as error:  # noqa: BLE001 - a missing library or missing system library both mean "not usable"
        raise ModelUnavailable(type(error).__name__) from error        # no paths or internals in a result
    classify = task == "classification"
    parameters = {"objective": "binary:logistic" if classify else "reg:squarederror",
                  "eval_metric": "logloss" if classify else "rmse", "tree_method": "hist", "max_depth": 3,
                  "eta": 0.05, "min_child_weight": 5, "subsample": 0.9, "lambda": 1.0,
                  "nthread": 1, "seed": seed, "verbosity": 0}

    def table(m, labels=None):
        return xgb.DMatrix(m, label=labels, missing=np.nan, nthread=1)

    model = xgb.train(parameters, table(x, y), num_boost_round=ROUNDS, evals=[(table(x_tune, y_tune), "tuning")],
                      early_stopping_rounds=EARLY_STOP, verbose_eval=False)
    used = (0, model.best_iteration + 1)
    return Fitted(lambda m: model.predict(table(m), iteration_range=used).astype(float),
                  lambda m: model.predict(table(m), iteration_range=used, pred_contribs=True)[:, :-1].astype(float),
                  version=f"xgboost {xgb.__version__}")


def fit(name: str, task: str, x_train: np.ndarray, y_train: np.ndarray, x_tune: np.ndarray, y_tune: np.ndarray,
        seed: int, columns: list[str]) -> Fitted:
    """`columns` names the inputs, for anyone watching what a model was given."""
    if name == "average":
        return _average(task, x_train, y_train)
    if name == "linear":
        return _linear(task, x_train, y_train)
    return _xgboost(task, x_train, y_train, x_tune, y_tune, seed)
