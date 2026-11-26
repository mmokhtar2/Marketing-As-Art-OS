"""Shared fixtures for the OR/DI tests.

Run from the repository root:  python -m pytest ordi/tests

Nothing here talks to a real Supabase project. The database is a throwaway local PostgreSQL started by `pgserver`
in a temporary directory, prepared to look like Supabase (the three API roles, `auth.users`, `auth.uid()` and the
permissive default grants), and `fake_postgrest` puts an HTTP front on it for the web router and the worker.
"""
import os
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
BACKEND = REPO / "Backend"
MIGRATION = REPO / "migrations" / "ordi_001_jobs_results.sql"
for _path in (str(BACKEND), str(REPO)):
    if _path not in sys.path:
        sys.path.insert(0, _path)

# Forced, not setdefault: these tests must never inherit a real project's URL or key from the shell.
STUB_ENV = {
    "SUPABASE_URL": "https://stub.supabase.co",
    "NEXT_PUBLIC_SUPABASE_URL": "https://stub.supabase.co",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY": "stub",
    "SUPABASE_SECRET_KEY": "stub",
    "NVIDIA_API_KEY": "stub",
    "NVIDIA_API_KEY_2": "",
    "MAA_ENV_STRICT": "0",
}
os.environ.update(STUB_ENV)
for _name in [n for n in os.environ if n.startswith("ORDI_") and n != "ORDI_TEST_REAL_CHRONOS"]:
    del os.environ[_name]

import pytest  # noqa: E402

for _name in ("ORDI_CHRONOS_ALLOW_DOWNLOAD",):        # no test run may download model weights
    os.environ.pop(_name, None)


def pytest_configure(config):
    config.addinivalue_line("markers", "real_chronos: needs the real model; opt in with ORDI_TEST_REAL_CHRONOS=1")

# What a fresh Supabase project already has before any migration of ours runs. The default privileges are as
# generous as Supabase's, so the migration's REVOKEs are proven necessary rather than passing by accident.
SUPABASE_LIKE = """
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema public, auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
create table public.user_profiles (user_id uuid primary key, plan_tier text);
"""


@pytest.fixture(scope="session")
def pg_dsn(tmp_path_factory):
    pgserver = pytest.importorskip("pgserver", reason="install ordi/tests/requirements.txt (Python 3.9-3.12)")
    psycopg = pytest.importorskip("psycopg")
    server = pgserver.get_server(tmp_path_factory.mktemp("ordi_pg"), cleanup_mode="stop")
    dsn = server.get_uri()
    with psycopg.connect(dsn, autocommit=True) as conn:
        conn.execute(SUPABASE_LIKE)
        conn.execute(MIGRATION.read_text(encoding="utf-8"))
    yield dsn
    server.cleanup()


@pytest.fixture
def db(pg_dsn):
    """A superuser connection to an empty queue."""
    import psycopg
    from psycopg.rows import dict_row

    with psycopg.connect(pg_dsn, autocommit=True, row_factory=dict_row) as conn:
        conn.execute("truncate public.ordi_results, public.ordi_jobs, auth.users cascade")
        yield conn


@pytest.fixture
def new_user(db):
    import uuid

    def make() -> str:
        user_id = str(uuid.uuid4())
        db.execute("insert into auth.users (id) values (%s)", (user_id,))
        return user_id

    return make


@pytest.fixture
def postgrest(pg_dsn, db):
    from ordi.tests.fake_postgrest import FakePostgrest

    with FakePostgrest(pg_dsn) as server:
        yield server
