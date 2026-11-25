"""migrations/ordi_001_jobs_results.sql against a real PostgreSQL: row level security, grants and the queue."""
import re
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager

import psycopg
import pytest
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from ordi.tests.conftest import MIGRATION

FUNCTIONS = {
    "ordi_enqueue_job": "select * from public.ordi_enqueue_job(gen_random_uuid(), 'hello', 'x', '{}', '[]', 3)",
    "ordi_claim_job": "select * from public.ordi_claim_job('intruder', 60)",
    "ordi_finish_job":
        "select * from public.ordi_finish_job(gen_random_uuid(), 'intruder', 'succeeded', '{}', null)",
    "ordi_release_job": "select * from public.ordi_release_job(gen_random_uuid(), 'intruder', 'x')",
}


# ── helpers: each call is what the service-role backend or worker would send ──
@contextmanager
def connect(dsn, role="service_role", user=None):
    with psycopg.connect(dsn, autocommit=True, row_factory=dict_row) as conn:
        conn.execute(f"set role {role}")
        if user:
            conn.execute("select set_config('request.jwt.claim.sub', %s, false)", (user,))
        yield conn


def enqueue(conn, user, max_queued=3):
    return conn.execute(
        "select * from public.ordi_enqueue_job(%s, 'hello', 'saas_technology', %s, %s, %s)",
        (user, Jsonb({}), Jsonb([]), max_queued)).fetchone()


def claim(conn, worker="w1", lease=60):
    return conn.execute("select * from public.ordi_claim_job(%s, %s)", (worker, lease)).fetchone()


def finish(conn, job_id, worker="w1", status="succeeded", result=None, error=None):
    return conn.execute(
        "select * from public.ordi_finish_job(%s, %s, %s, %s, %s)",
        (job_id, worker, status, Jsonb(result) if result is not None else None, error)).fetchone()


def release(conn, job_id, worker="w1", error="worker_crashed"):
    return conn.execute("select * from public.ordi_release_job(%s, %s, %s)", (job_id, worker, error)).fetchone()


def status_of(db, job_id):
    return db.execute("select * from public.ordi_jobs where id = %s", (job_id,)).fetchone()


def expire_leases(db):
    db.execute("update public.ordi_jobs set lease_expires_at = now() - interval '1 second' where status = 'running'")


def finished_job_for(pg_dsn, user):
    with connect(pg_dsn) as conn:
        job = enqueue(conn, user)
        claimed = claim(conn)
        assert claimed["id"] == job["id"]
        finish(conn, job["id"], result={"owner": user})
    return job["id"]


# ── the migration itself ──
def test_migration_can_be_run_again(db):
    db.execute(MIGRATION.read_text(encoding="utf-8"))


def test_migration_only_creates_alters_or_drops_ordi_objects():
    sql = re.sub(r"--[^\n]*", "", MIGRATION.read_text(encoding="utf-8")).lower()
    touched = re.findall(
        r"\b(?:create(?:\s+or\s+replace)?|alter|drop)\s+(?:unique\s+)?(?:table|index|policy|function|view|type|trigger)"
        r"\s+(?:if\s+(?:not\s+)?exists\s+)?(?:public\.)?([a-z0-9_]+)", sql)
    assert touched, "the pattern found nothing"
    assert [name for name in touched if not name.startswith("ordi_")] == []
    assert not re.search(r"\b(truncate|drop\s+table|delete\s+from\s+(?!public\.ordi_))", sql)


def test_existing_tables_keep_their_columns_and_security(db):
    before = db.execute(
        "select column_name, data_type from information_schema.columns "
        "where table_schema = 'public' and table_name = 'user_profiles' order by 1").fetchall()
    db.execute(MIGRATION.read_text(encoding="utf-8"))
    after = db.execute(
        "select column_name, data_type from information_schema.columns "
        "where table_schema = 'public' and table_name = 'user_profiles' order by 1").fetchall()
    assert before == after
    assert db.execute("select relrowsecurity from pg_class where oid = 'public.user_profiles'::regclass"
                      ).fetchone()["relrowsecurity"] is False


@pytest.mark.parametrize("table", ["ordi_jobs", "ordi_results"])
def test_row_level_security_is_on(db, table):
    row = db.execute("select relrowsecurity from pg_class where oid = %s::regclass", (f"public.{table}",)).fetchone()
    assert row["relrowsecurity"] is True


# ── two users ──
def test_two_users_cannot_read_each_others_jobs_or_results(pg_dsn, new_user):
    alice, bob = new_user(), new_user()
    alice_job, bob_job = finished_job_for(pg_dsn, alice), finished_job_for(pg_dsn, bob)
    for me, mine, theirs in ((alice, alice_job, bob_job), (bob, bob_job, alice_job)):
        with connect(pg_dsn, "authenticated", me) as conn:
            assert [r["id"] for r in conn.execute("select id from public.ordi_jobs")] == [mine]
            assert [r["job_id"] for r in conn.execute("select job_id from public.ordi_results")] == [mine]
            assert conn.execute("select 1 from public.ordi_jobs where id = %s", (theirs,)).fetchone() is None
            assert conn.execute("select 1 from public.ordi_results where job_id = %s", (theirs,)).fetchone() is None


def test_a_signed_in_role_without_an_identity_sees_nothing(pg_dsn, new_user):
    finished_job_for(pg_dsn, new_user())
    with connect(pg_dsn, "authenticated") as conn:
        assert conn.execute("select * from public.ordi_jobs").fetchall() == []
        assert conn.execute("select * from public.ordi_results").fetchall() == []


@pytest.mark.parametrize("table", ["ordi_jobs", "ordi_results"])
def test_anonymous_visitors_have_no_access(pg_dsn, db, table):
    with connect(pg_dsn, "anon") as conn, pytest.raises(psycopg.errors.InsufficientPrivilege):
        conn.execute(f"select * from public.{table}")


@pytest.mark.parametrize("statement", [
    "insert into public.ordi_jobs (user_id, capability, industry) values (%(me)s, 'hello', 'x')",
    "update public.ordi_jobs set status = 'queued' where user_id = %(me)s",
    "delete from public.ordi_jobs where user_id = %(me)s",
    "insert into public.ordi_results (job_id, user_id, result) values (gen_random_uuid(), %(me)s, '{}')",
    "update public.ordi_results set result = '{}' where user_id = %(me)s",
    "delete from public.ordi_results where user_id = %(me)s",
])
def test_signed_in_users_cannot_write_even_their_own_rows(pg_dsn, new_user, statement):
    me = new_user()
    finished_job_for(pg_dsn, me)
    with connect(pg_dsn, "authenticated", me) as conn, pytest.raises(psycopg.errors.InsufficientPrivilege):
        conn.execute(statement, {"me": me})


@pytest.mark.parametrize("role", ["anon", "authenticated"])
@pytest.mark.parametrize("function", sorted(FUNCTIONS))
def test_only_the_service_role_can_call_the_queue_functions(pg_dsn, db, role, function):
    # Supabase exposes every public function over REST; an open one would let any user claim other users' jobs.
    with connect(pg_dsn, role) as conn, pytest.raises(psycopg.errors.InsufficientPrivilege, match="function"):
        conn.execute(FUNCTIONS[function])


@pytest.mark.parametrize("role,allowed", [("anon", False), ("authenticated", False), ("service_role", True)])
def test_execute_permission_on_the_queue_functions(db, role, allowed):
    # Checked in the catalogue too: table permissions would also stop a call, and would hide an open function.
    rows = db.execute(
        "select proname, has_function_privilege(%s, oid, 'execute') as may from pg_proc "
        "where pronamespace = 'public'::regnamespace and proname like 'ordi\\_%%'", (role,)).fetchall()
    assert {r["proname"]: r["may"] for r in rows} == {name: allowed for name in FUNCTIONS}


# ── enqueue ──
def test_enqueue_creates_a_queued_job(pg_dsn, new_user):
    user = new_user()
    with connect(pg_dsn) as conn:
        job = enqueue(conn, user)
    assert (job["status"], job["attempts"], job["max_attempts"], str(job["user_id"])) == ("queued", 0, 2, user)


def test_a_user_may_have_only_three_jobs_waiting(pg_dsn, new_user):
    user, other = new_user(), new_user()
    with connect(pg_dsn) as conn:
        assert all(enqueue(conn, user) for _ in range(3))
        assert enqueue(conn, user) is None
        assert enqueue(conn, other) is not None
        assert claim(conn)                       # one starts running, which frees a place
        assert enqueue(conn, user) is not None


def test_simultaneous_requests_cannot_exceed_the_queue_limit(pg_dsn, new_user, db):
    user = new_user()

    def attempt(_):
        with connect(pg_dsn) as conn:
            return enqueue(conn, user) is not None

    with ThreadPoolExecutor(12) as pool:
        accepted = sum(pool.map(attempt, range(24)))
    assert accepted == 3
    assert db.execute("select count(*) as n from public.ordi_jobs").fetchone()["n"] == 3


def test_a_second_request_waits_for_the_first_before_counting(pg_dsn, new_user):
    user = new_user()
    with connect(pg_dsn) as conn:
        enqueue(conn, user), enqueue(conn, user)

    def second():
        with connect(pg_dsn) as conn:
            return enqueue(conn, user)

    with connect(pg_dsn) as first, ThreadPoolExecutor(1) as pool:
        with first.transaction():
            assert enqueue(first, user) is not None      # the third place, not yet committed
            pending = pool.submit(second)
            with pytest.raises(TimeoutError):
                pending.result(timeout=1.5)              # it must be waiting, not counting two
        assert pending.result(timeout=30) is None


# ── claim ──
def test_claim_takes_the_oldest_job_and_marks_who_holds_it(pg_dsn, new_user):
    user = new_user()
    with connect(pg_dsn) as conn:
        first = enqueue(conn, user)
        enqueue(conn, user)
        job = claim(conn, "worker-a", 90)
    assert job["id"] == first["id"]
    assert (job["status"], job["claimed_by"], job["attempts"]) == ("running", "worker-a", 1)
    assert (job["lease_expires_at"] - job["started_at"]).total_seconds() == 90


def test_claim_on_an_empty_queue_returns_nothing(pg_dsn, db):
    with connect(pg_dsn) as conn:
        assert claim(conn) is None


def test_claim_skips_a_job_another_transaction_has_locked(pg_dsn, new_user):
    user = new_user()
    with connect(pg_dsn) as conn:
        first, second = enqueue(conn, user), enqueue(conn, user)
    with psycopg.connect(pg_dsn) as holder:
        holder.execute("select * from public.ordi_jobs where id = %s for update", (first["id"],))
        with connect(pg_dsn) as conn:
            conn.execute("set statement_timeout = '3s'")      # waiting on the lock would fail the test
            assert claim(conn)["id"] == second["id"]
        holder.rollback()


def test_simultaneous_workers_never_claim_the_same_job(pg_dsn, new_user):
    users = [new_user() for _ in range(10)]
    with connect(pg_dsn) as conn:
        queued = {enqueue(conn, u)["id"] for u in users for _ in range(2)}

    def drain(n):
        taken = []
        with connect(pg_dsn) as conn:
            while job := claim(conn, f"w{n}"):
                taken.append(job["id"])
        return taken

    with ThreadPoolExecutor(8) as pool:
        claimed = [job for taken in pool.map(drain, range(8)) for job in taken]
    assert len(claimed) == len(set(claimed)) == 20
    assert set(claimed) == queued


# ── finish and retry ──
def test_finish_records_status_and_result_together(pg_dsn, new_user, db):
    with connect(pg_dsn) as conn:
        job = enqueue(conn, new_user())
        claim(conn)
        done = finish(conn, job["id"], status="infeasible", result={"outputs": {}})
    assert (done["status"], done["claimed_by"], done["lease_expires_at"]) == ("infeasible", None, None)
    assert done["finished_at"] is not None
    stored = db.execute("select * from public.ordi_results where job_id = %s", (job["id"],)).fetchone()
    assert (stored["user_id"], stored["result"]) == (job["user_id"], {"outputs": {}})


def test_a_failed_job_keeps_its_error_and_stores_no_result(pg_dsn, new_user, db):
    with connect(pg_dsn) as conn:
        job = enqueue(conn, new_user())
        claim(conn)
        done = finish(conn, job["id"], status="failed", error="timeout")
    assert (done["status"], done["error"]) == ("failed", "timeout")
    assert db.execute("select count(*) as n from public.ordi_results").fetchone()["n"] == 0


def test_a_worker_that_lost_the_job_cannot_finish_it(pg_dsn, new_user, db):
    with connect(pg_dsn) as conn:
        job = enqueue(conn, new_user())
        claim(conn, "old")
        expire_leases(db)
        claim(conn, "new")
        assert finish(conn, job["id"], "old", result={"stale": True}) is None
        assert release(conn, job["id"], "old") is None
        assert finish(conn, job["id"], "new", result={"stale": False}) is not None
        assert finish(conn, job["id"], "new", status="failed") is None          # terminal states are final
    assert status_of(db, job["id"])["status"] == "succeeded"
    assert db.execute("select result from public.ordi_results").fetchall() == [{"result": {"stale": False}}]


@pytest.mark.parametrize("status", ["queued", "running", "done"])
def test_finish_accepts_only_terminal_states(pg_dsn, new_user, status):
    with connect(pg_dsn) as conn:
        job = enqueue(conn, new_user())
        claim(conn)
        with pytest.raises(psycopg.errors.RaiseException):
            finish(conn, job["id"], status=status)


def test_an_infrastructure_failure_is_retried_once_only(pg_dsn, new_user):
    with connect(pg_dsn) as conn:
        job = enqueue(conn, new_user())
        claim(conn)
        assert release(conn, job["id"])["status"] == "queued"
        assert claim(conn)["attempts"] == 2
        done = release(conn, job["id"])
    assert (done["status"], done["error"]) == ("failed", "worker_crashed")
    assert done["finished_at"] is not None


def test_a_job_abandoned_by_a_dead_worker_is_picked_up_once_then_failed(pg_dsn, new_user, db):
    with connect(pg_dsn) as conn:
        job = enqueue(conn, new_user())
        claim(conn, "dies")
        assert claim(conn, "other") is None          # lease still valid: left alone
        expire_leases(db)
        again = claim(conn, "other")
        assert (again["id"], again["attempts"], again["claimed_by"]) == (job["id"], 2, "other")
        expire_leases(db)
        assert claim(conn, "third") is None
    row = status_of(db, job["id"])
    assert (row["status"], row["error"]) == ("failed", "worker_lost")


def test_deleting_an_account_removes_its_jobs_and_results(pg_dsn, new_user, db):
    user, other = new_user(), new_user()
    finished_job_for(pg_dsn, user)
    finished_job_for(pg_dsn, other)
    db.execute("delete from auth.users where id = %s", (user,))
    assert [str(r["user_id"]) for r in db.execute("select user_id from public.ordi_jobs")] == [other]
    assert [str(r["user_id"]) for r in db.execute("select user_id from public.ordi_results")] == [other]
