"""Identification with DoWhy, estimation with EconML: a doubly robust learner for a yes/no treatment, linear double
machine learning for a quantity. Nuisance models are linear (covariates and their squares), cross-fitted three ways,
with a fixed seed. The final stage is a single constant: the average effect.
"""
from __future__ import annotations

import logging
import warnings
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Any

import numpy as np
import pandas as pd
from dowhy import CausalModel
from sklearn.linear_model import LinearRegression, LogisticRegression

LEVEL = 95
MIN_PROPENSITY = 0.02


@dataclass
class Estimate:
    value: float
    low: float
    high: float
    method: str
    adjusted_for: int               # model inputs DoWhy identified for backdoor adjustment
    model: Any                      # DoWhy objects, for the refutations
    identified: Any
    estimate: Any

    @property
    def standard_error(self) -> float:
        return (self.high - self.low) / (2 * 1.959964)


@contextmanager
def quiet():
    """The libraries warn and log freely; a job's output is its result."""
    logging.getLogger("dowhy").setLevel(logging.CRITICAL)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        yield


def run(matrix: np.ndarray, t: np.ndarray, y: np.ndarray, binary: bool, seed: int) -> Estimate:
    width = matrix.shape[1]
    values = matrix if width else np.zeros((len(t), 1))       # a randomized table may have no covariates
    names = [f"w{k}" for k in range(values.shape[1])]
    frame = pd.DataFrame(values, columns=names)
    frame["t"] = t.astype(int) if binary else t
    frame["y"] = y
    if binary:
        method = "backdoor.econml.dr.LinearDRLearner"
        settings = {"model_propensity": LogisticRegression(max_iter=1000), "model_regression": LinearRegression(),
                    "min_propensity": MIN_PROPENSITY, "cv": 3, "random_state": seed}
    else:
        method = "backdoor.econml.dml.LinearDML"
        settings = {"model_y": LinearRegression(), "model_t": LinearRegression(), "cv": 3, "random_state": seed}
    with quiet():
        model = CausalModel(frame, treatment="t", outcome="y", common_causes=names)
        # Adjust for every covariate given. DoWhy's default searches all subsets of them first, which grows
        # exponentially (27 seconds at 20 inputs when measured).
        identified = model.identify_effect(proceed_when_unidentifiable=True, method_name="maximal-adjustment")
        estimate = model.estimate_effect(identified, method_name=method, control_value=0, treatment_value=1,
                                         method_params={"init_params": settings, "fit_params": {}})
        low, high = estimate.estimator.estimator.ate_interval(T0=0, T1=1, alpha=1 - LEVEL / 100)
    return Estimate(float(np.ravel(estimate.value)[0]), float(np.ravel(low)[0]), float(np.ravel(high)[0]),
                    method.split(".")[-1], len(identified.get_backdoor_variables()), model, identified, estimate)
