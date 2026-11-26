"""allocate: budget, portfolio, product-mix and capacity allocation (LP, MIP, convex QP). Pyomo + HiGHS."""
from __future__ import annotations

VERSION = "1.0.0"


def run(context):
    from ordi.capabilities.allocate import solve      # solver libraries load only in a job that needs them

    return solve.run(context)
