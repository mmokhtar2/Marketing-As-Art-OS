"""Small labelled tables with a planted pattern. Not test cases."""
import datetime as dt
import math
import random

from ordi.tests.problems import run

START = dt.date(2024, 1, 1)


def day(i, per_day=2):
    return (START + dt.timedelta(days=i // per_day)).isoformat()


def interaction(n=900, seed=0, unlabelled=20):
    """The outcome depends on two features together, which a linear model cannot express."""
    rng = random.Random(seed)
    rows = []
    for i in range(n + unlabelled):
        a, b, noise = rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1)
        plan = rng.choice(["basic", "plus", "pro"])
        p = 0.9 if (a > 0) != (b > 0) else 0.08
        rows.append({"id": f"r{i:05d}", "date": day(i), "a": round(a, 5), "b": round(b, 5),
                     "noise": round(noise, 5), "plan": plan,
                     "churned": (1 if rng.random() < p else 0) if i < n else None})
    return rows


def linear_numbers(n=900, seed=0, unlabelled=10):
    rng = random.Random(seed)
    rows = []
    for i in range(n + unlabelled):
        x, z = rng.uniform(0, 10), rng.uniform(0, 10)
        rows.append({"id": f"r{i:05d}", "date": day(i), "x": round(x, 4), "z": round(z, 4),
                     "delay": round(5 + 3 * x - 2 * z + rng.gauss(0, 1), 4) if i < n else None})
    return rows


def bumpy_numbers(n=900, seed=0, unlabelled=10):
    rng = random.Random(seed)
    rows = []
    for i in range(n + unlabelled):
        x, z = rng.uniform(0, 10), rng.uniform(0, 10)
        value = 20 * math.sin(x) * (1 if z > 5 else -1) + rng.gauss(0, 1)
        rows.append({"id": f"r{i:05d}", "date": day(i), "x": round(x, 4), "z": round(z, 4),
                     "delay": round(value, 4) if i < n else None})
    return rows


def pure_noise(n=900, seed=0, unlabelled=10, rate=0.3):
    rng = random.Random(seed)
    return [{"id": f"r{i:05d}", "date": day(i), "a": rng.random(), "b": rng.random(),
             "churned": (1 if rng.random() < rate else 0) if i < n else None} for i in range(n + unlabelled)]


def counted(rows_total, positives, seed=0):
    """Exactly `positives` positive rows, spread evenly through time."""
    rng = random.Random(seed)
    marked = {round((k + 0.5) * rows_total / positives) for k in range(positives)} if positives else set()
    return [{"id": f"r{i:05d}", "date": day(i), "a": rng.random(), "b": rng.random(),
             "churned": 1 if i in marked else 0} for i in range(rows_total)]


def signal_244(shape, n=900, positives=244, seed=0, strength=6.0, unlabelled=20):
    """Exactly `positives` of `n` labelled rows are positive, with a strong signal of a chosen shape.

    "linear": the log-odds are a straight-line mix of two columns, which is what a logistic model assumes.
    "nonlinear": positive when `a` and `b` are both clearly high or both clearly low (a * b > 0.14, about 29 percent of
    rows, a little more than the share of positives); neither column on its own says which, so no straight line helps.
    The positives are the `positives` highest of signal plus logistic noise, so the count is exact.
    """
    rng = random.Random(f"{shape}/{seed}")
    rows, scores = [], []
    for i in range(n + unlabelled):
        a, b, c = rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1)
        if shape == "linear":
            signal = a - 0.7 * b
        elif shape == "nonlinear":
            signal = 1.0 if a * b > 0.14 else -1.0
        else:
            raise ValueError(f"unknown shape: {shape}")
        u = min(max(rng.random(), 1e-12), 1 - 1e-12)
        scores.append(strength * signal + math.log(u / (1 - u)))
        rows.append({"id": f"r{i:05d}", "date": day(i), "a": round(a, 5), "b": round(b, 5), "c": round(c, 5)})
    marked = set(sorted(range(n), key=lambda i: -scores[i])[:positives])
    for i, row in enumerate(rows):
        row["churned"] = (1 if i in marked else 0) if i < n else None
    return rows


def predict(rows, target="churned", **params):
    return run("predict", {"target": target, "time_field": "date", **params}, rows)
