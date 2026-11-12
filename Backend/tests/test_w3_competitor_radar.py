"""W3 (CR1-CR7): Competitor Radar, run in-process with the model stubbed.
Applies the assertions of evals/test_competitor_radar.py."""
import json
import uuid
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from tests._route_harness import E, Fakes, USERS, main, run

AXES = ["price tier", "community strength", "product technology", "brand awareness",
        "digital/social presence", "retail footprint"]
INTERNAL = "a failed analysis is not an analysis with no findings"


def _scores(v):
    return {k: {"value": v, "reasoning": "general knowledge"} for k in main.fnd_radar.AXIS_KEYS}


def _reply(names, extra=None):
    comps = [{"name": n, "scores": _scores(4), "strengths": ["a"], "weaknesses": ["b"], "threat_level": "HIGH"}
             for n in names] + (extra or [])
    return {"brand": {"scores": _scores(3)}, "competitors": comps, "opportunities": ["o"], "threats": ["t"],
            "recommended_positioning": "p", "counter_strategy": "c", "market_gap": "g"}


@pytest.fixture
def radar(monkeypatch):
    fakes = Fakes(monkeypatch)
    state = {"reply": None, "success": True}

    async def _gw(messages, candidates, **kw):
        fakes.prompts.append(messages[-1]["content"])
        if not state["success"]:
            return SimpleNamespace(success=False, correlation_id="cid", error="all down")
        return SimpleNamespace(success=True, parsed=state["reply"], text=json.dumps(state["reply"]),
                               provider="groq", model="m")

    async def _owned(user):
        return [main.BRAND_IDS[user["id"]]] if hasattr(main, "BRAND_IDS") else []

    from tests import _route_harness as h

    async def _owned_ids(user):
        return [h.BRAND_IDS[user["id"]]]

    monkeypatch.setattr(main.generation_gateway, "run", _gw)
    monkeypatch.setattr(main, "_owned_brand_ids", _owned_ids)
    monkeypatch.setattr(main, "_gateway_candidates", lambda models: [])
    main._jobs.clear()

    def go(who="gymshark", names=("Lululemon", "Alphalete Athletics"), brand_id=None, extra=None, brand="Gymshark",
           industry="E-Commerce & Retail"):
        state["reply"] = _reply(names, extra)
        req = main.CompetitorRequest(brand_name=brand, industry=industry, brand_id=brand_id,
                                     competitors=[main.CompetitorEntry(name=n) for n in names])
        tasks = main.BackgroundTasks()
        out = run(main.analyze_competitors(req, tasks, current_user=USERS[who]))
        for t in tasks.tasks:
            run(t.func(*t.args, **t.kwargs))
        return run(main.competitor_status(out["job_id"], current_user=USERS[who])), out["job_id"]

    return SimpleNamespace(go=go, state=state, fakes=fakes)


def test_cr1_cr2_valid_brand_returns_radar_with_fact_sheet_competitors(radar):
    data, _ = radar.go(brand_id="brand-gym")
    blob = json.dumps(data).lower()
    assert data["status"] == "done" and "brand not found" not in blob
    assert "lululemon" in blob and "alphalete athletics" in blob
    assert data["result"]["competitors"][1]["domain"] == "alphaleteathletics.com"


def test_cr3_unknown_brand_id_is_a_friendly_404(radar):
    with pytest.raises(HTTPException) as e:
        radar.go(brand_id=str(uuid.uuid4()))
    assert e.value.status_code == 404 and e.value.detail["retry"] is True
    assert e.value.detail["message"] == "We couldn't load the competitor assessment. Try again."
    assert INTERNAL not in json.dumps(e.value.detail).lower() and not main._jobs


def test_cr4_six_labelled_axes_every_score_sourced_or_inferred(radar):
    data, _ = radar.go()
    blob = json.dumps(data).lower()
    assert not [a for a in AXES if a not in blob and a.replace(" ", "_").replace("/", "_") not in blob]
    scores = [s for v in E.find_all(data, "scores", "axes") for s in (v if isinstance(v, list) else [v])]
    assert len(scores) == 18  # brand + two competitors, six axes each
    for s in scores:
        assert isinstance(s, dict) and (s.get("source_url") or s.get("inferred")) and s.get("reasoning")


def test_cr5_extra_competitor_is_labelled_added_by_system_with_reason(radar):
    data, _ = radar.go(extra=[{"name": "Nike", "scores": _scores(5), "added_reason": "Largest in the category."}])
    comps = [c for v in E.find_all(data, "competitors") if isinstance(v, list) for c in v if isinstance(c, dict)]
    extra = [c for c in comps if c["name"] == "Nike"]
    assert extra and extra[0]["origin"] == "added by system" and extra[0]["reason"]
    assert all(c["origin"] == "user-supplied" for c in comps if c["name"] != "Nike")


def test_cr6_second_brand_has_no_gymshark_data(radar):
    data, _ = radar.go(who="second", names=("Clio", "LegalZoom"), brand="Harbour & Finch Legal",
                       industry="Legal Services")
    blob = json.dumps(data).lower()
    assert "gymshark" not in blob and "lululemon" not in blob and "clio" in blob


@pytest.mark.parametrize("job_id", ["does-not-exist", str(uuid.uuid4())])
def test_cr7_unknown_job_has_a_clear_state(radar, job_id):
    r = run(main.competitor_status(job_id, current_user=USERS["gymshark"]))
    body = json.loads(r.body)
    assert r.status_code == 404 and body["status"] == "not_found" and body["retry"] is True
    assert "re-run" in body["message"].lower()


def test_cr7_job_is_not_visible_to_another_tenant(radar):
    _, job_id = radar.go()
    r = run(main.competitor_status(job_id, current_user=USERS["second"]))
    assert r.status_code == 404


def test_failed_analysis_is_an_error_state_never_empty_findings(radar):
    radar.state["success"] = False
    req = main.CompetitorRequest(brand_name="Gymshark", industry="x", competitors=[main.CompetitorEntry(name="Lululemon")])
    tasks = main.BackgroundTasks()
    out = run(main.analyze_competitors(req, tasks, current_user=USERS["gymshark"]))
    for t in tasks.tasks:
        run(t.func(*t.args, **t.kwargs))
    data = run(main.competitor_status(out["job_id"], current_user=USERS["gymshark"]))
    assert data["status"] == "error" and data["result"] is None and data["retry"] is True
    assert data["error"] == "We couldn't load the competitor assessment. Try again."
    assert not [t for t, _ in radar.fakes.saved if t == "competitor_data"], "a failed analysis is not stored"


def test_job_state_survives_loss_of_process_memory(radar):
    data, job_id = radar.go()
    main._jobs.clear()  # simulate a restart / another instance
    again = run(main.competitor_status(job_id, current_user=USERS["gymshark"]))
    assert again["status"] == "done" and again["result"]["competitors"]
