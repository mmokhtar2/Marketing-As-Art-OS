"""Harness plumbing: --runs option, run folder, results.csv (check id, engine,
brand, run, pass/fail/blocked, evidence). Run: pytest evals -q --runs=3"""
from __future__ import annotations
import csv, datetime as dt, re
from pathlib import Path
import pytest
from evals.helpers import api

RUN_DIR = Path(__file__).parent / "runs" / dt.datetime.now().strftime("%Y%m%d-%H%M%S")
_rows: list[dict] = []


def pytest_addoption(parser):
    parser.addoption("--runs", type=int, default=1, help="consecutive generations per engine")


def pytest_generate_tests(metafunc):
    if "run_no" in metafunc.fixturenames:
        metafunc.parametrize("run_no", range(1, metafunc.config.getoption("--runs") + 1))
    if "brand" in metafunc.fixturenames:
        metafunc.parametrize("brand", ["gymshark", "second"], indirect=True)


@pytest.fixture(scope="session")
def _clients():
    return {"gymshark": api.pilot(), "second": api.second_brand()}


@pytest.fixture
def brand(request, _clients):
    c = _clients[request.param]
    c.label = request.param
    return c


@pytest.fixture
def run_dir():
    RUN_DIR.mkdir(parents=True, exist_ok=True)
    return RUN_DIR


def _check_id(item) -> tuple[str, str]:
    m = item.get_closest_marker("check")
    cid = m.args[0] if m else item.name
    engine = re.sub(r"^test_|\.py$", "", Path(str(item.fspath)).name)
    return cid, engine


def pytest_configure(config):
    config.addinivalue_line("markers", "check(id): the PLAN.md section 5 check id this test proves")


@pytest.hookimpl(hookwrapper=True)
def pytest_runtest_makereport(item, call):
    out = yield
    rep = out.get_result()
    if rep.when == "call" or (rep.when == "setup" and rep.outcome != "passed"):
        cid, engine = _check_id(item)
        blocked = call.excinfo is not None and call.excinfo.errisinstance(api.Blocked)
        status = "BLOCKED" if blocked or rep.outcome == "skipped" else ("PASS" if rep.outcome == "passed" else "FAIL")
        ev = "" if call.excinfo is None else api.redact(str(call.excinfo.value))[:600]
        params = getattr(item, "callspec", None)
        p = params.params if params else {}
        _rows.append({"check": cid, "engine": engine, "brand": p.get("brand", ""), "run": p.get("run_no", ""),
                      "status": status, "evidence": ev, "test": item.nodeid})
        if blocked:
            rep.outcome, rep.wasxfail = "skipped", f"BLOCKED: {ev}"


def pytest_sessionfinish(session):
    if not _rows:
        return
    RUN_DIR.mkdir(parents=True, exist_ok=True)
    with open(RUN_DIR / "results.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(_rows[0]))
        w.writeheader(); w.writerows(_rows)
    n = {s: sum(r["status"] == s for r in _rows) for s in ("PASS", "FAIL", "BLOCKED")}
    print(f"\n[evals] {n} -> {RUN_DIR / 'results.csv'}")
