"""The one touch point in Backend/main.py: off by default, and unable to stop the platform booting.

Each case imports the real application in a fresh interpreter, because mounting is decided at import time.
"""
import json
import os
import subprocess
import sys
import textwrap

import pytest

from ordi.tests.conftest import BACKEND

PROBE = textwrap.dedent('''
    import importlib.abc, json, os, sys

    broken = os.environ.get("PROBE_BREAK")
    if broken:
        class Broken(importlib.abc.MetaPathFinder):
            def find_spec(self, name, path=None, target=None):
                if name == "app.api.ordi":
                    raise {"ImportError": ImportError, "SyntaxError": SyntaxError,
                           "RuntimeError": RuntimeError}[broken]("injected ordi failure")
        sys.meta_path.insert(0, Broken())

    import main
    from fastapi.testclient import TestClient

    client = TestClient(main.app, raise_server_exceptions=False)
    job = "33333333-3333-3333-3333-333333333333"
    requests = [("GET", "/api/ordi"), ("GET", "/api/ordi/jobs"), ("POST", "/api/ordi/jobs"),
                ("GET", f"/api/ordi/jobs/{job}"), ("PUT", f"/api/ordi/jobs/{job}"),
                ("DELETE", f"/api/ordi/jobs/{job}"), ("GET", "/api/ordi/anything/else")]
    print("PROBE=" + json.dumps({
        "statuses": {f"{m} {p}": client.request(m, p, json={} if m in ("POST", "PUT") else None).status_code
                     for m, p in requests},
        "health": client.get("/health").status_code,
        "paths": sorted(main.app.openapi()["paths"]),
        "router_imported": "app.api.ordi" in sys.modules,
        "ordi_package_imported": any(m == "ordi" or m.startswith("ordi.") for m in sys.modules),
    }))
''')


def probe(**env):
    environment = {k: v for k, v in os.environ.items() if not k.startswith(("ORDI_", "PROBE_"))}
    environment.pop("PYTHONPATH", None)
    environment.update(env, PYTHONIOENCODING="utf-8", MAA_EVAL_MODE="0")
    # cwd is Backend/, as on Render, and the repository root is NOT on the path.
    done = subprocess.run([sys.executable, "-c", PROBE], cwd=BACKEND, env=environment, capture_output=True,
                          text=True, encoding="utf-8", errors="replace", timeout=240)
    lines = [line for line in done.stdout.splitlines() if line.startswith("PROBE=")]
    assert done.returncode == 0 and lines, f"app did not boot:\n{done.stdout[-3000:]}\n{done.stderr[-3000:]}"
    return json.loads(lines[-1][6:]), done.stdout


@pytest.fixture(scope="module")
def disabled():
    return probe()[0]


@pytest.fixture(scope="module")
def enabled():
    return probe(ORDI_ENABLED="true")[0]


def test_unset_every_ordi_url_is_404(disabled):
    assert set(disabled["statuses"].values()) == {404}, disabled["statuses"]
    assert disabled["router_imported"] is False
    assert [p for p in disabled["paths"] if "ordi" in p] == []


@pytest.mark.parametrize("value", ["false", "0", "1", "yes", ""])
def test_anything_but_true_leaves_it_off(value):
    result, _ = probe(ORDI_ENABLED=value)
    assert set(result["statuses"].values()) == {404}, result["statuses"]
    assert result["router_imported"] is False


def test_enabled_adds_exactly_the_two_job_routes(disabled, enabled):
    assert sorted(set(enabled["paths"]) - set(disabled["paths"])) == ["/api/ordi/jobs", "/api/ordi/jobs/{job_id}"]
    assert set(disabled["paths"]) <= set(enabled["paths"])
    assert enabled["statuses"]["POST /api/ordi/jobs"] == 401
    assert enabled["health"] == disabled["health"] == 200


def test_the_web_service_never_imports_the_worker_package(enabled):
    assert enabled["router_imported"] is True
    assert enabled["ordi_package_imported"] is False


@pytest.mark.parametrize("failure", ["ImportError", "SyntaxError", "RuntimeError"])
def test_a_broken_ordi_router_never_stops_the_platform(failure):
    result, output = probe(ORDI_ENABLED="true", PROBE_BREAK=failure)
    assert result["health"] == 200
    assert set(result["statuses"].values()) == {404}
    assert "[WARN] ORDI router not loaded" in output
