"""CR1-CR7: Competitor Radar."""
import json
import uuid

import pytest

from evals.helpers import engines as E

AXES = ["price tier", "community strength", "product technology", "brand awareness",
        "digital/social presence", "retail footprint"]
INTERNAL = "a failed analysis is not an analysis with no findings"


@pytest.mark.check("CR1")
def test_cr1_radar_returns_data(brand, run_no, run_dir):
    data = E.ok(brand, "competitor", run_no, run_dir)
    blob = json.dumps(data).lower()
    assert data.get("status") not in ("failed", "error", "timeout"), f"radar job ended {data.get('status')}"
    for c in E.profile(brand)["competitors"]:
        assert c["name"].lower() in blob, f"{c['name']} missing from radar"


@pytest.mark.check("CR2")
def test_cr2_valid_brand_never_not_found(brand, run_no, run_dir):
    status, data = E.generate(brand, "competitor", run_no, run_dir)
    assert "brand not found" not in json.dumps(data).lower(), f"HTTP {status}: Brand not found for a valid brand"


@pytest.mark.check("CR3")
def test_cr3_invalid_brand_is_404(run_no, brand, run_dir):
    status, data = E.generate(brand, "competitor", 1, run_dir, brand_id=str(uuid.uuid4()))
    blob = json.dumps(data).lower()
    assert status == 404, f"unknown brand id returned HTTP {status}"
    assert INTERNAL not in blob, "internal sentence shown to the user"


@pytest.mark.check("CR4")
def test_cr4_axes_defined_and_sourced(brand, run_no, run_dir):
    data = E.ok(brand, "competitor", run_no, run_dir)
    blob = json.dumps(data).lower()
    missing = [a for a in AXES if a not in blob and a.replace(" ", "_").replace("/", "_") not in blob]
    assert not missing, f"radar axes missing: {missing}"
    scores = [s for v in E.find_all(data, "scores", "axes") for s in (v if isinstance(v, list) else [v])]
    assert scores, "no per-axis scores"
    for s in scores:
        assert isinstance(s, dict) and (s.get("source_url") or s.get("inferred")), f"unsourced score: {s}"


@pytest.mark.check("CR5")
def test_cr5_competitor_set_equals_fact_sheet(brand, run_no, run_dir):
    data = E.ok(brand, "competitor", run_no, run_dir)
    comps = [c for v in E.find_all(data, "competitors") if isinstance(v, list) for c in v if isinstance(c, dict)]
    assert comps, "no competitor list"
    user = {c["name"].lower() for c in E.profile(brand)["competitors"]}
    for c in comps:
        if str(c.get("name", "")).lower() not in user:
            assert c.get("origin") == "added by system" and c.get("reason"), f"unlabelled extra competitor: {c.get('name')}"


@pytest.mark.check("CR6")
def test_cr6_not_hardcoded(brand, run_no, run_dir):
    """Nothing is hardcoded to Gymshark, and nothing leaks the other way: each brand's radar carries its own
    fact-sheet competitors and none of the other brand's names (a skip here would be counted as BLOCKED)."""
    blob = json.dumps(E.ok(brand, "competitor", run_no, run_dir)).lower()
    own, other = E.profile(brand), E.other(brand)
    own_names = {own["name"].lower()} | {c["name"].lower() for c in own["competitors"]}
    leaked = [n for n in [other["name"]] + [c["name"] for c in other["competitors"]]
              if n.lower() in blob and n.lower() not in own_names]
    assert not leaked, f"{other['name']} data in {own['name']}'s radar: {leaked}"


@pytest.mark.check("CR7")
@pytest.mark.parametrize("job_id", ["does-not-exist", str(uuid.uuid4())])
def test_cr7_unknown_job_has_clear_state(run_no, brand, job_id):
    r = brand.get(f"/api/competitor/status/{job_id}")
    body = r.json() if "json" in r.headers.get("content-type", "") else {}
    assert r.status_code in (200, 404, 410), f"HTTP {r.status_code}"
    state = str(body.get("status") or body.get("detail") or "")
    assert state and any(k in json.dumps(body).lower() for k in ("retry", "re-run", "rerun", "expired", "not found")), \
        f"blank or unclear state: {body}"
