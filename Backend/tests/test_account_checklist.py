"""The first-run checklist reports only what the database holds."""
from fastapi.testclient import TestClient

import main


class _Query:
    def __init__(self, rows):
        self.rows = rows

    def __getattr__(self, _name):
        return lambda *a, **k: self

    def execute(self):
        if self.rows is None:
            raise RuntimeError("unreadable")
        return type("Result", (), {"data": self.rows})()


def _steps(monkeypatch, tables):
    fake = type("Db", (), {"table": lambda self, name: _Query(tables.get(name, []))})()
    monkeypatch.setattr(main, "supabase", fake)
    main.app.dependency_overrides[main.get_current_user] = lambda: {"id": "u-test"}
    try:
        body = TestClient(main.app, raise_server_exceptions=False).get("/api/account/checklist").json()
    finally:
        main.app.dependency_overrides.pop(main.get_current_user, None)
    return {s["id"]: s["done"] for s in body["steps"]}


def test_a_new_account_has_nothing_done(monkeypatch):
    assert _steps(monkeypatch, {}) == {"brand": False, "connect": False, "first_run": False}


def test_rows_mark_their_step_done(monkeypatch):
    got = _steps(monkeypatch, {"brand_dna": [{"id": 1}], "oauth_tokens": [{"provider": "x"}], "campaigns": [{"id": 1}]})
    assert got == {"brand": True, "connect": True, "first_run": True}


def test_an_unreadable_table_is_unknown_not_missing(monkeypatch):
    assert _steps(monkeypatch, {"strategies": None})["first_run"] is None
