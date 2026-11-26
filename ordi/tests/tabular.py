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


def predict(rows, target="churned", **params):
    return run("predict", {"target": target, "time_field": "date", **params}, rows)
