"""A job process uses one maths-library thread unless the operator says otherwise.

In a container limited to one CPU the libraries still see every CPU of the host and start a thread for each, which
made causal jobs several times slower (docs/ordi/worker_sizing.md).
"""
import json
import os
import subprocess
import sys

import pytest

from ordi.tests.conftest import REPO

NAMES = ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS", "NUMEXPR_NUM_THREADS")

# A fresh process, as the worker starts for a job: run one job, then ask the loaded libraries for their threads.
CHILD = """
import json
from ordi.worker.main import execute_job

class Conn:
    def send(self, message): self.message = message
    def close(self): pass

conn = Conn()
execute_job({"id": "55555555-5555-5555-5555-555555555555", "capability": "hello", "industry": "unit_test",
             "params": {}, "dataset": []}, 10, conn)
import numpy, scipy.linalg
from threadpoolctl import threadpool_info
print(json.dumps({"status": conn.message.get("status"), "error": conn.message.get("error"),
                  "threads": [pool["num_threads"] for pool in threadpool_info()]}))
"""


def run_job(**settings):
    environment = {k: v for k, v in os.environ.items() if k not in NAMES}
    child = subprocess.run([sys.executable, "-c", CHILD], cwd=REPO, env={**environment, **settings},
                           capture_output=True, text=True, timeout=120, check=True)
    return json.loads(child.stdout.strip().splitlines()[-1])


def test_a_job_process_uses_one_thread_per_maths_library():
    found = run_job()
    assert found["status"] == "succeeded", found
    assert found["threads"] and set(found["threads"]) == {1}, found


@pytest.mark.skipif((os.cpu_count() or 1) < 2, reason="needs two CPUs to tell the settings apart")
def test_the_operators_setting_is_kept():
    found = run_job(**{name: "2" for name in NAMES})
    assert set(found["threads"]) == {2}, found
