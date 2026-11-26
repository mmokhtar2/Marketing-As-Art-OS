"""Validation measures, written with NumPy and SciPy so no further library is needed."""
from __future__ import annotations

import numpy as np
from scipy.stats import rankdata

CLIP = 1e-6


def auc(y: np.ndarray, score: np.ndarray) -> float:
    """Share of positive/negative pairs ranked correctly; a tie counts as half."""
    positive = y > 0.5
    n, m = int(positive.sum()), int((~positive).sum())
    if not n or not m:
        raise ValueError("AUC needs both outcomes")
    return float((rankdata(score)[positive].sum() - n * (n + 1) / 2) / (n * m))


def average_precision(y: np.ndarray, score: np.ndarray) -> float:
    """Area under the precision-recall steps, taking all rows with one score together."""
    order = np.argsort(-score, kind="stable")
    ordered, scores = y[order], score[order]
    ends = np.flatnonzero(np.append(np.diff(scores) != 0, True))
    hits = np.cumsum(ordered)[ends]
    recall = hits / y.sum()
    precision = hits / (ends + 1)
    return float(np.sum(np.diff(np.concatenate([[0.0], recall])) * precision))


def log_loss(y: np.ndarray, p: np.ndarray) -> float:
    p = np.clip(p, CLIP, 1 - CLIP)
    return float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)))


def brier(y: np.ndarray, p: np.ndarray) -> float:
    return float(np.mean((p - y) ** 2))


def mae(y: np.ndarray, guess: np.ndarray) -> float:
    return float(np.mean(np.abs(guess - y)))


def rmse(y: np.ndarray, guess: np.ndarray) -> float:
    return float(np.sqrt(np.mean((guess - y) ** 2)))


def r2(y: np.ndarray, guess: np.ndarray) -> float:
    total = np.sum((y - y.mean()) ** 2)
    return float(1 - np.sum((guess - y) ** 2) / total) if total > 0 else 0.0


def rank_correlation(a: np.ndarray, b: np.ndarray) -> float:
    ra, rb = rankdata(a), rankdata(b)
    if np.ptp(ra) == 0 or np.ptp(rb) == 0:
        return 0.0
    return float(np.corrcoef(ra, rb)[0, 1])


def calibration(y: np.ndarray, p: np.ndarray, bins: int = 10) -> tuple[list[dict], float]:
    """Equal-sized groups in order of estimate, and the average gap between estimate and outcome."""
    table, gap = [], 0.0
    for number, group in enumerate(np.array_split(np.argsort(p, kind="stable"), bins), start=1):
        if len(group):
            estimated, observed = float(p[group].mean()), float(y[group].mean())
            gap += len(group) / len(y) * abs(estimated - observed)
            table.append({"bin": number, "rows": int(len(group)), "mean_estimate": round(estimated, 6),
                          "observed_rate": round(observed, 6)})
    return table, gap
