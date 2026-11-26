"""Stand-ins for the job subprocess, used to provoke the worker's limits. They run in a real child process, so
they must be importable module-level functions."""
import os
import time


def never_returns(job, max_rows, conn):
    time.sleep(120)


def crashes(job, max_rows, conn):
    os._exit(17)


def hogs_memory(job, max_rows, conn):
    block = b"x" * (400 * 1024 * 1024)          # written, so it is resident memory
    time.sleep(120)
    conn.send({"error": str(len(block))})


def tampered_router(job, max_rows, conn):
    """The real job process, with a schedule that overstates how early each vehicle gets back."""
    from ordi.capabilities.route import solve
    from ordi.worker.main import execute_job

    real = solve.schedule

    def wrong(*args, **kwargs):
        plan = real(*args, **kwargs)
        for route in plan["routes"]:
            route["return_arrival"] = route["departure"]
        return plan

    solve.schedule = wrong
    execute_job(job, max_rows, conn)


def tampered_solver(job, max_rows, conn):
    """The real job process, with a solver that lies: the constraint checker must stop it."""
    from ordi.capabilities.allocate import solve
    from ordi.worker.main import execute_job

    real = solve.solve_model

    def wrong(*args, **kwargs):
        outcome = real(*args, **kwargs)
        outcome.values = {k: v + 1000 for k, v in outcome.values.items()}
        return outcome

    solve.solve_model = wrong
    execute_job(job, max_rows, conn)
