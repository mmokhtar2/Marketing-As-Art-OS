"""RS1-RS2: resilience. The provider-down matrix is driven through an eval-only
fault-injection header that the backend honours only when EVAL_FAULT_INJECTION is on."""
import json
import re

import pytest

from evals.helpers import api, engines as E

ENGINES = ["brand_dna", "audience", "swot", "intelligence", "strategy", "market_opportunity", "content", "image"]
FAULTS = ["500", "timeout", "429", "malformed_json", "empty"]


def _call(brand, engine, fault):
    path, body = E._payload(E.profile(brand), engine, brand, {"platform": "Instagram"} if engine == "content" else {})
    return brand.post(path, json=body, headers={"X-Eval-Fault": fault})


@pytest.mark.check("RS1")
@pytest.mark.parametrize("fault", FAULTS)
@pytest.mark.parametrize("engine", ENGINES)
def test_rs1_primary_down_falls_back(brand, run_no, engine, fault):
    if engine == "image":
        api.require_image_generation()          # BLOCKED while the image feature is off, never a pass
    r = _call(brand, engine, f"primary:{fault}")
    assert r.status_code == 200, f"{engine} with primary {fault}: HTTP {r.status_code} {r.text[:120]}"
    assert E.find_all(r.json(), "provider_chain", "fallback_used"), f"{engine}: no trace that a backup answered"


@pytest.mark.check("RS1")
@pytest.mark.parametrize("engine", ENGINES)
def test_rs1_all_down_is_friendly_and_recovers(brand, run_no, engine):
    if engine == "image":
        api.require_image_generation()
    r = _call(brand, engine, "all:500")
    assert r.status_code in (502, 503), f"{engine} with all providers down: HTTP {r.status_code}"
    detail = json.dumps(r.json()) if "json" in r.headers.get("content-type", "") else r.text
    assert "Internal Server Error" not in detail and not re.search(r"Traceback|nvapi-|gsk_", detail), detail[:160]
    assert "try again" in detail.lower() or "retry" in detail.lower(), f"no retry guidance: {detail[:160]}"
    assert _call(brand, engine, "none").status_code == 200, f"{engine} did not recover"


@pytest.mark.check("RS2")
def test_rs2_model_ids_from_env(run_no):
    src = (api.ROOT / "Backend" / "main.py").read_text(encoding="utf-8", errors="ignore")
    hard = [m for m in re.findall(r'"model"\s*:\s*"([a-z0-9\-_.]+/[a-z0-9\-_.]+)"', src)]
    assert not hard, f"hardcoded model ids in request bodies: {sorted(set(hard))[:6]}"


@pytest.mark.check("RS2")
def test_rs2_health_checks_live_models(run_no):
    c = api.pilot()
    r = c.get("/api/system/generation-health", auth=False)
    if r.status_code in (401, 403):
        r = c.get("/api/system/generation-health")
    assert r.status_code == 200, f"health endpoint HTTP {r.status_code}"
    models = [m for v in E.find_all(r.json(), "models") if isinstance(v, list) for m in v]
    assert models and all(isinstance(m, dict) and "live" in m for m in models), \
        "health endpoint does not check configured model ids against the providers' live /models lists"
