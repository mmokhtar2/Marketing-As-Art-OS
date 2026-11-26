"""simulate: seeded Monte Carlo with NumPy and SciPy: distributions, stress tests, tail risk, sensitivity."""
from __future__ import annotations

VERSION = "1.0.0"


def run(context):
    from ordi.capabilities.simulate import solve      # numeric libraries load only in a job that needs them

    return solve.run(context)
