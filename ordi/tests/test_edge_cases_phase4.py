"""Cases found by measuring and reviewing causal after it first passed."""
import json
import os
import subprocess
import sys
import time

import numpy as np

from ordi.tests.conftest import REPO


def test_a_text_column_that_repeats_the_outcome_fails_the_gate():
    from ordi.tests.treatment import causal, confounded

    rows = confounded(n=1200)
    for row in rows:
        row["y"] = int(row["y"] > 1)
        row["code"] = "yes" if row["y"] else "no"
    result = causal(rows, covariates=["x1", "x2", "code"])
    assert result["status"] == "insufficient_data", result["outputs"].get("claim")
    assert any("“code”" in u and "almost the same" in u for u in result["unknowns"])


def test_one_missing_treatment_time_does_not_switch_off_the_date_check():
    from ordi.tests.treatment import causal, confounded

    rows = confounded(n=1200)
    for i, row in enumerate(rows):
        row["when"] = None if i == 0 else "2025-01-01"
        row["last_visit"] = "2025-03-01" if i % 2 else "2024-01-01"
    result = causal(rows, covariates=["x1", "last_visit"], time_field="when")
    assert result["status"] == "insufficient_data"
    assert any("later than" in u for u in result["unknowns"])


def test_many_covariates_do_not_make_identification_explode():
    from ordi.capabilities.causal import estimate

    rng = np.random.default_rng(0)
    matrix = rng.normal(size=(1200, 40))
    t = (rng.random(1200) < 0.5).astype(float)
    y = 2 * t + matrix[:, 0] + rng.normal(size=1200)
    began = time.monotonic()
    found = estimate.run(matrix, t, y, True, 0)
    assert time.monotonic() - began < 30
    assert found.adjusted_for == 40


SCRIPT = """
import json
from ordi.tests.treatment import causal, confounded
rows = confounded(n=1200)
for i, row in enumerate(rows):
    for k in range(3, 9):
        row[f"x{k}"] = ((i * 37 + k * 11) % 101) / 101
result = causal(rows, covariates=[f"x{k}" for k in range(1, 9)])
print("OUT=" + json.dumps(result["outputs"], sort_keys=True))
"""


def test_the_same_job_gives_the_same_figures_in_every_process():
    seen = []
    for hash_seed in ("1", "2", "3"):
        child = subprocess.run([sys.executable, "-c", SCRIPT], cwd=REPO, capture_output=True, text=True,
                               timeout=200, check=True, env={**os.environ, "PYTHONHASHSEED": hash_seed})
        seen.append(json.loads(next(x for x in child.stdout.splitlines() if x.startswith("OUT="))[4:]))
    assert seen[0] == seen[1] == seen[2]
