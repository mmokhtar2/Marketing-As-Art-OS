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
