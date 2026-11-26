"""The thin router, Backend/app/api/ordi.py, with the database replaced by a recorder."""
import uuid

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api import ordi as ordi_api
from app.core.auth import get_current_user
from app.services import supabase_rest
from ordi.core import registry

ADMIN = {"id": str(uuid.uuid4()), "email": "founder@example.com"}
JOB_ID = str(uuid.uuid4())
BODY = {"capability": "hello", "industry": "real_estate"}


class Database:
    def __init__(self):
        self.calls = []
        self.replies = {}
        self.error = None

    async def __call__(self, method, path, json=None, params=None, prefer=None, timeout=10.0):
        self.calls.append((method, path, json, params))
        if self.error:
            raise self.error
        return self.replies.get(path, [])


@pytest.fixture
def database(monkeypatch):
    db = Database()
    monkeypatch.setattr(supabase_rest, "sb_rest", db)
    monkeypatch.setenv("MAA_ADMIN_EMAILS", ADMIN["email"])
    return db


def client(user=ADMIN):
    app = FastAPI()
    app.include_router(ordi_api.router)
    if user is not None:
        app.dependency_overrides[get_current_user] = lambda: user
    return TestClient(app)


def queued_row(**overrides):
    row = {"id": JOB_ID, "user_id": ADMIN["id"], "capability": "hello", "industry": "real_estate",
           "status": "queued", "attempts": 0, "error": None, "created_at": "2026-11-25T00:00:00+00:00",
           "updated_at": "2026-11-25T00:00:00+00:00", "dataset": [{"private": 1}], "params": {},
           "claimed_by": "worker-host-1"}
    row.update(overrides)
    return row


def test_the_router_offers_exactly_the_registered_capabilities():
    assert sorted(ordi_api.CAPABILITIES) == registry.names()


def test_only_create_and_get_exist():
    routes = sorted((m, r.path) for r in ordi_api.router.routes for m in r.methods)
    assert routes == [("GET", "/api/ordi/jobs/{job_id}"), ("POST", "/api/ordi/jobs")]


@pytest.mark.parametrize("method,url", [("post", "/api/ordi/jobs"), ("get", f"/api/ordi/jobs/{JOB_ID}")])
def test_signed_out_callers_are_refused(database, method, url):
    response = getattr(client(user=None), method)(url, **({"json": BODY} if method == "post" else {}))
    assert response.status_code == 401
    assert database.calls == []


@pytest.mark.parametrize("user", [
    {"id": str(uuid.uuid4()), "email": "customer@example.com"},
    {"id": str(uuid.uuid4()), "email": None},
    {**ADMIN, "api_key_id": "key-1"},          # an API key never confers admin
])
def test_everyone_but_an_admin_gets_404(database, user):
    api = client(user)
    assert api.post("/api/ordi/jobs", json=BODY).status_code == 404
    assert api.post("/api/ordi/jobs", json={"nonsense": 1}).status_code == 404
    assert api.get(f"/api/ordi/jobs/{JOB_ID}").status_code == 404
    assert database.calls == []


def test_create_queues_the_job_for_the_signed_in_user(database):
    database.replies["rpc/ordi_enqueue_job"] = [queued_row()]
    response = client().post("/api/ordi/jobs", json={**BODY, "params": {"seed": 3}, "dataset": [{"v": 1}]})
    assert response.status_code == 202
    assert response.json() == {"job_id": JOB_ID, "status": "queued", "capability": "hello",
                               "industry": "real_estate", "created_at": "2026-11-25T00:00:00+00:00"}
    method, path, sent, _ = database.calls[0]
    assert (method, path) == ("POST", "rpc/ordi_enqueue_job")
    assert sent == {"p_user_id": ADMIN["id"], "p_capability": "hello", "p_industry": "real_estate",
                    "p_params": {"seed": 3}, "p_dataset": [{"v": 1}], "p_max_queued": 3}


@pytest.mark.parametrize("body", [
    {**BODY, "user_id": str(uuid.uuid4())},     # identity never comes from the body
    {**BODY, "capability": "optimise_everything"},
    {**BODY, "industry": "Real Estate!"},
    {**BODY, "dataset": [1, 2]},
    {"capability": "hello"},
])
def test_bad_requests_are_rejected_before_the_database(database, body):
    assert client().post("/api/ordi/jobs", json=body).status_code == 422
    assert database.calls == []


def test_a_dataset_over_the_row_limit_is_rejected(database, monkeypatch):
    monkeypatch.setenv("ORDI_MAX_ROWS", "2")
    response = client().post("/api/ordi/jobs", json={**BODY, "dataset": [{}, {}, {}]})
    assert response.status_code == 413
    assert response.json()["detail"] == {"error": "dataset_too_large", "rows": 3, "limit": 2}
    assert database.calls == []


def test_a_full_queue_answers_429(database, monkeypatch):
    monkeypatch.setenv("ORDI_MAX_QUEUED_PER_USER", "5")
    response = client().post("/api/ordi/jobs", json=BODY)
    assert response.status_code == 429
    assert response.json()["detail"] == {"error": "ordi_queue_full", "limit": 5}
    assert database.calls[0][2]["p_max_queued"] == 5


@pytest.mark.parametrize("method,url", [("post", "/api/ordi/jobs"), ("get", f"/api/ordi/jobs/{JOB_ID}")])
def test_a_database_failure_answers_503_without_details(database, method, url):
    database.error = RuntimeError("relation ordi_jobs does not exist, key=sb-secret")
    response = getattr(client(), method)(url, **({"json": BODY} if method == "post" else {}))
    assert response.status_code == 503
    assert response.json()["detail"] == {"error": "ordi_unavailable"}


def test_get_reads_only_the_callers_own_job(database):
    assert client().get(f"/api/ordi/jobs/{JOB_ID}").status_code == 404
    _, path, _, params = database.calls[0]
    assert path == "ordi_jobs"
    assert (params["id"], params["user_id"]) == (f"eq.{JOB_ID}", f"eq.{ADMIN['id']}")
    assert "dataset" not in params["select"]
    assert len(database.calls) == 1             # no result lookup for a job that is not theirs


def test_get_returns_status_without_internal_columns(database):
    database.replies["ordi_jobs"] = [queued_row(status="running")]
    body = client().get(f"/api/ordi/jobs/{JOB_ID}").json()
    assert body == {"job_id": JOB_ID, "status": "running", "capability": "hello", "industry": "real_estate",
                    "attempts": 0, "error": None, "created_at": "2026-11-25T00:00:00+00:00",
                    "updated_at": "2026-11-25T00:00:00+00:00", "result": None}
    assert len(database.calls) == 1


def test_get_returns_the_result_once_finished(database):
    database.replies["ordi_jobs"] = [queued_row(status="succeeded")]
    database.replies["ordi_results"] = [{"result": {"outputs": {"ok": True}}}]
    assert client().get(f"/api/ordi/jobs/{JOB_ID}").json()["result"] == {"outputs": {"ok": True}}
    _, _, _, params = database.calls[1]
    assert (params["job_id"], params["user_id"]) == (f"eq.{JOB_ID}", f"eq.{ADMIN['id']}")


def test_a_malformed_job_id_never_reaches_the_database(database):
    assert client().get("/api/ordi/jobs/1%20or%201=1").status_code == 422
    assert database.calls == []
