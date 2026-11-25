"""A job all the way through: the real web app, a real PostgreSQL queue, the real worker process.

Only Supabase's REST layer is a stand-in (fake_postgrest.py). Auth is replaced, because there is no Supabase Auth.
The same run against real Supabase and Render is a preview-stack check, not covered here.
"""
import os
import subprocess
import sys
import time

import pytest

from ordi.core.schema import ResultContract
from ordi.tests.conftest import REPO


@pytest.fixture
def web(postgrest, new_user, monkeypatch):
    """The real application with ORDI on, two signed-in admins, pointed at the local database."""
    monkeypatch.setenv("ORDI_ENABLED", "true")
    monkeypatch.setenv("MAA_ADMIN_EMAILS", "alice@example.com,bob@example.com")
    monkeypatch.setenv("MAA_EVAL_MODE", "0")
    import main
    from fastapi.testclient import TestClient
    from app.core import auth
    from app.services import access, supabase_rest

    users = {name: {"id": new_user(), "email": f"{name}@example.com"} for name in ("alice", "bob")}
    monkeypatch.setattr(auth, "_verify_token", lambda token: users[token])
    monkeypatch.setattr(supabase_rest, "SUPABASE_URL", postgrest.url)
    monkeypatch.setattr(supabase_rest, "_SERVICE_KEY", postgrest.key)
    access._profile_cache.clear()
    client = TestClient(main.app)
    return lambda name, method, url, **kw: client.request(
        method, url, headers={"Authorization": f"Bearer {name}"}, **kw)


@pytest.fixture
def start_worker(postgrest, tmp_path):
    processes = []

    def start(**env):
        environment = {k: v for k, v in os.environ.items() if not k.startswith("ORDI_")}
        environment.update(NEXT_PUBLIC_SUPABASE_URL=postgrest.url, SUPABASE_SECRET_KEY=postgrest.key,
                           ORDI_ENABLED="true", ORDI_POLL_INTERVAL_S="0.2", PYTHONUNBUFFERED="1")
        environment.update(env)
        log = tmp_path / f"worker-{len(processes)}.log"
        handle = log.open("w")
        process = subprocess.Popen([sys.executable, "-m", "ordi.worker.main"], cwd=REPO, env=environment,
                                   stdout=handle, stderr=subprocess.STDOUT)
        processes.append((process, handle))
        return process, log

    yield start
    for process, handle in processes:
        process.kill()
        process.wait(30)
        handle.close()


def wait_for(get, status, timeout=90):
    deadline = time.monotonic() + timeout
    while True:
        body = get()
        if body["status"] == status:
            return body
        assert time.monotonic() < deadline, f"job stayed {body['status']}"
        time.sleep(0.2)


def create(web, name="alice"):
    response = web(name, "POST", "/api/ordi/jobs", json={
        "capability": "hello", "industry": "energy_utilities", "params": {"seed": 5},
        "dataset": [{"load": 1.5}, {"load": 2.5}]})
    assert response.status_code == 202, response.text
    return response.json()["job_id"]


def test_a_job_runs_end_to_end_and_only_its_owner_can_read_it(web, start_worker, postgrest):
    job_id = create(web)
    _, log = start_worker()
    body = wait_for(lambda: web("alice", "GET", f"/api/ordi/jobs/{job_id}").json(), "succeeded")
    result = ResultContract.model_validate(body["result"])
    assert (result.job_id, result.outputs["rows_received"], result.uncertainty.seed) == (job_id, 2, 5)
    assert web("bob", "GET", f"/api/ordi/jobs/{job_id}").status_code == 404
    assert postgrest.key not in log.read_text(errors="replace")


def test_killing_the_worker_mid_job_leaves_the_web_service_working_and_the_job_is_recovered(
        web, start_worker, postgrest, db):
    job_id = create(web)
    postgrest.hold_finish = True                        # the worker is stopped while saving its result
    first, _ = start_worker()
    assert postgrest.finish_arrived.wait(90), "the first worker never finished computing"
    first.kill()
    first.wait(30)
    postgrest.hold_finish = False
    postgrest.release_held.set()

    assert web("alice", "GET", "/health").status_code == 200
    assert web("alice", "GET", f"/api/ordi/jobs/{job_id}").json()["status"] == "running"
    assert create(web)                                   # new work is still accepted

    db.execute("update public.ordi_jobs set lease_expires_at = now() - interval '1 second' where id = %s", (job_id,))
    start_worker()
    body = wait_for(lambda: web("alice", "GET", f"/api/ordi/jobs/{job_id}").json(), "succeeded")
    assert body["attempts"] == 2


def test_a_worker_with_the_kill_switch_on_stays_up_and_claims_nothing(web, start_worker, postgrest):
    job_id = create(web)
    process, _ = start_worker(ORDI_KILL_SWITCH="true")
    time.sleep(4)
    assert process.poll() is None
    assert web("alice", "GET", f"/api/ordi/jobs/{job_id}").json()["status"] == "queued"
    assert ("POST", "rpc/ordi_claim_job") not in postgrest.calls


def test_a_disabled_worker_stays_up_without_credentials(start_worker, postgrest):
    process, log = start_worker(ORDI_ENABLED="false", NEXT_PUBLIC_SUPABASE_URL="", SUPABASE_SECRET_KEY="")
    time.sleep(3)
    assert process.poll() is None, log.read_text(errors="replace")
    assert postgrest.calls == []


def test_an_enabled_worker_without_credentials_exits_with_a_clear_message(start_worker):
    process, log = start_worker(NEXT_PUBLIC_SUPABASE_URL="", SUPABASE_SECRET_KEY="")
    assert process.wait(60) != 0
    assert "NEXT_PUBLIC_SUPABASE_URL" in log.read_text(errors="replace")
