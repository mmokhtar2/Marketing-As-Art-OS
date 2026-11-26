"""Tables with a known effect of a treatment. Not test cases."""
import json
import math
import random
import re

from ordi.tests.problems import run

# Deliberately separate from ordi.core.wording, so a hole in that pattern is not copied into the tests.
CAUSAL_WORDS = re.compile(r"\b(caus\w*|effects?|affect\w*|impact\w*|due to|because of|leads? to|led to)\b", re.I)


def _chance(score):
    return 1 / (1 + math.exp(-score))


def confounded(n=2000, effect=2.0, seed=0, strength=1.0, varying=0.0):
    """x1 raises both the chance of treatment and the outcome. `varying` makes the effect differ with x2."""
    rng = random.Random(seed)
    rows = []
    for i in range(n):
        a, b = rng.gauss(0, 1), rng.gauss(0, 1)
        t = int(rng.random() < _chance(strength * a + 0.3 * b))
        own = effect + varying * b
        rows.append({"id": f"u{i}", "x1": a, "x2": b, "t": t, "y": own * t + 3 * a + b + rng.gauss(0, 1)})
    return rows


def randomized(n=2000, effect=1.0, seed=0):
    rng = random.Random(seed)
    rows = []
    for i in range(n):
        a = rng.gauss(0, 1)
        t = int(rng.random() < 0.5)
        rows.append({"id": f"u{i}", "x1": a, "x2": rng.gauss(0, 1), "t": t, "y": effect * t + a + rng.gauss(0, 1)})
    return rows


def quantity(n=2000, effect=1.5, seed=0, noise=1.0):
    rng = random.Random(seed)
    rows = []
    for i in range(n):
        a = rng.gauss(0, 1)
        t = 0.8 * a + rng.gauss(0, noise)
        rows.append({"id": f"u{i}", "x1": a, "x2": rng.gauss(0, 1), "t": t, "y": effect * t + 2 * a + rng.gauss(0, 1)})
    return rows


def one_extreme_row(n=1500, seed=0, size=4000.0):
    """No effect at all, except one treated row with an enormous outcome."""
    rows = randomized(n, effect=0.0, seed=seed)
    next(r for r in rows if r["t"] == 1)["y"] = size
    return rows


def causal(rows, industry="unit_test", **params):
    settings = {"treatment": "t", "outcome": "y", "covariates": ["x1", "x2"], **params}
    return run("causal", {k: v for k, v in settings.items() if v is not None}, rows, industry=industry)


def readable_text(result):
    """Everything a person reads in a result, without the capability's own name and the user's column names."""
    shown = {k: v for k, v in result.items() if k not in ("capability", "job_id", "industry")}
    text = json.dumps(shown, ensure_ascii=False)
    text = text.replace("This is not a causal claim.", "")
    return re.sub(r"“[^”]*”", " ", text)
