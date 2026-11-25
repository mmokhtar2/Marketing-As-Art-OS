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
