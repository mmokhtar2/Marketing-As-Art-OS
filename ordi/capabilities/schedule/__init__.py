"""schedule: shifts, assignment, appointments and production scheduling. OR-Tools CP-SAT."""
from __future__ import annotations

VERSION = "1.0.0"


def run(context):
    from ordi.capabilities.schedule import solve      # solver libraries load only in a job that needs them

    return solve.run(context)
