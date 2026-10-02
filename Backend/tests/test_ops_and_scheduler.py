"""Admin routes are operator-only; the scheduler lease allows one runner."""
import asyncio
import sys
import types

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api import ops
from app.core.auth import get_current_user
from app.services import scheduler_lock


def run(coro):
    return asyncio.get_event_loop().run_until_complete(coro)


def make_client(monkeypatch, email, tables):
    async def sb_rest(method, path, json=None, params=None, prefer=None, timeout=10.0):
        if path not in tables:
            raise RuntimeError(f"relation {path} does not exist")
        if method == "GET":
            rows = tables[path]
            uid = (params or {}).get("user_id", "").replace("eq.", "")
            return [r for r in rows if not uid or r.get("user_id") == uid]
        return []

    mod = types.ModuleType("app.services.supabase_rest")
    mod.sb_rest = sb_rest
    monkeypatch.setitem(sys.modules, "app.services.supabase_rest", mod)
    monkeypatch.setenv("MAA_ADMIN_EMAILS", "ops@example.com")
    app = FastAPI()
    app.include_router(ops.router)
    app.dependency_overrides[get_current_user] = lambda: {"id": "u1", "email": email}
    return TestClient(app)


def test_admin_routes_are_invisible_to_ordinary_users(monkeypatch):
    c = make_client(monkeypatch, "someone@example.com", {})
    for path in ("/api/admin/metrics", "/api/admin/errors", "/api/admin/users", "/api/admin/orphans"):
        assert c.get(path).status_code == 404, path
    assert c.post("/api/admin/orphans/e1/resolve", json={"user_id": "u", "plan": "pro"}).status_code == 404


def test_metrics_report_measured_values(monkeypatch):
    c = make_client(monkeypatch, "ops@example.com", {
        "usage_events": [{"feature_key": "strategy", "units": 40, "plan": "growth", "user_id": "a"},
                         {"feature_key": "content", "units": 3, "plan": "growth", "user_id": "a"},
                         {"feature_key": "content", "units": 3, "plan": "pro", "user_id": "b"}],
        "maa_pipeline_traces": [{"selected_model": "m1", "latency_ms": 100, "blocked": False, "validation_result": "pass"},
                                {"selected_model": "m1", "latency_ms": 300, "blocked": False, "validation_result": "flag"},
                                {"selected_model": "m2", "latency_ms": 200, "blocked": True, "validation_result": "fail"}],
        "app_errors": [{"severity": "critical", "kind": "x"}, {"severity": "error", "kind": "y"}],
        "payment_orphans": [{"event_id": "e1"}],
        "user_profiles": [{"plan_tier": "free_trial"}, {"plan_tier": "creator"}, {"plan_tier": "pro"}],
    })
    m = c.get("/api/admin/metrics").json()
    assert m["model_calls"] == 3 and m["atu_used"] == 46 and m["active_users"] == 2
    assert m["median_latency_ms"] == 200 and m["gate_blocks"] == 1
    assert m["calls_by_model"] == {"m1": 2, "m2": 1}
    assert m["errors"] == 2 and m["critical_errors"] == 1 and m["unresolved_payments"] == 1
    assert m["accounts_by_plan"] == {"early_access": 1, "growth": 1, "pro": 1}


def test_missing_source_is_null_not_zero(monkeypatch):
    """An unavailable table must read as 'not available', never as 0."""
    c = make_client(monkeypatch, "ops@example.com", {"usage_events": []})
    m = c.get("/api/admin/metrics").json()
    assert m["model_calls"] == 0                      # measured: genuinely none
    assert m["gate_blocks"] is None and m["median_latency_ms"] is None
    assert m["errors"] is None and m["accounts"] is None
    assert m["sources"]["maa_pipeline_traces"] is False


def test_archive_search_is_scoped_to_the_caller_and_labelled_keyword(monkeypatch):
    c = make_client(monkeypatch, "someone@example.com", {
        "strategies": [
            {"id": 1, "user_id": "u1", "strategy_title": "Ramadan retail plan", "strategy_data": {"x": "luxury retail in Dubai"}},
            {"id": 2, "user_id": "u1", "strategy_title": "B2B SaaS launch", "strategy_data": {}},
            {"id": 3, "user_id": "other", "strategy_title": "Ramadan retail secrets", "strategy_data": {}},
        ],
        "campaigns": [],
    })
    r = c.post("/api/archive/search", json={"query": "ramadan retail"}).json()
    assert r["method"] == "keyword"
    assert [x["id"] for x in r["results"]] == ["1"]          # not the other user's row
    assert r["results"][0]["source_table"] == "strategies"


def test_archive_search_rejects_an_empty_query(monkeypatch):
    c = make_client(monkeypatch, "someone@example.com", {"strategies": [], "campaigns": []})
    assert c.post("/api/archive/search", json={"query": " "}).status_code == 400


# ── scheduler lease ─────────────────────────────────────────────────────────
class Locks:
    def __init__(self):
        self.rows = {}
        self.down = False

    async def sb_rest(self, method, path, json=None, params=None, prefer=None, timeout=10.0):
        if self.down:
            raise RuntimeError("relation scheduler_locks does not exist")
        job = (params or {}).get("job_id", "").replace("eq.", "") or (json or {}).get("job_id")
        if method == "PATCH" and "locked_until" in (params or {}):
            row = self.rows.get(job)
            if row and row["locked_until"] < params["locked_until"].replace("lt.", ""):
                row.update(json)
                return [row]
            return []
        if method == "POST":
            if job in self.rows:
                return []
            self.rows[job] = dict(json)
            return [self.rows[job]]
        return []


@pytest.fixture
def locks(monkeypatch):
    l = Locks()
    mod = types.ModuleType("app.services.supabase_rest")
    mod.sb_rest = l.sb_rest
    monkeypatch.setitem(sys.modules, "app.services.supabase_rest", mod)
    return l


def test_only_one_instance_runs_a_job_per_interval(locks):
    assert run(scheduler_lock.acquire("nurture", 600)) is True
    assert run(scheduler_lock.acquire("nurture", 600)) is False      # second instance, same tick


def test_lease_can_be_taken_again_after_it_expires(locks):
    assert run(scheduler_lock.acquire("nurture", 600)) is True
    locks.rows["nurture"]["locked_until"] = "2000-01-01T00:00:00+00:00"
    assert run(scheduler_lock.acquire("nurture", 600)) is True


def test_jobs_have_independent_leases(locks):
    assert run(scheduler_lock.acquire("a", 600)) and run(scheduler_lock.acquire("b", 600))


def test_job_still_runs_when_the_lock_table_is_missing(locks):
    locks.down = True
    ran = []

    async def job():
        ran.append(1)

    run(scheduler_lock.with_lock("x", job)())
    assert ran == [1]


def test_locked_out_job_does_not_run(locks):
    run(scheduler_lock.acquire("x", 600))
    ran = []

    async def job():
        ran.append(1)

    run(scheduler_lock.with_lock("x", job)())
    assert ran == []
