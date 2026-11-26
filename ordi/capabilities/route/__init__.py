"""route: vehicle routing with time windows, capacities and depots, with OR-Tools."""
from __future__ import annotations

VERSION = "1.0.0"


def run(context):
    from ordi.capabilities.route import solve         # the solver libraries load only in a job that needs them

    return solve.run(context)
