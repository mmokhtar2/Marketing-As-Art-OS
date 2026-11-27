"""The stored results behind the demo pages (plan phase 5): contract, label, uncertainty, and the wave B rows."""
import json
import re
from pathlib import Path

import pytest

from ordi.benchmarks.wave_b_samples import WAVE_B
from ordi.core import explain_guard, packs, wording
from ordi.core.audit import dataset_hash
from ordi.core.schema import ResultContract
from ordi.datasets.synthetic import LABEL, PLANTED, sample

ROOT = Path(__file__).resolve().parents[2]
SAMPLES = ROOT / "docs" / "ordi" / "samples"
UNMEASURED = "Whether an unmeasured factor explains part of the difference is not known."
PLAN_NAMES = {
    "insurance": "Insurance", "saas_technology": "SaaS & Technology", "manufacturing": "Manufacturing",
    "healthcare_operations": "Healthcare Operations", "energy_utilities": "Energy & Utilities",
    "real_estate": "Real Estate", "marketing_advertising": "Marketing & Advertising"}
STORED = sorted(SAMPLES.glob("*.json"))
SHOWN = [(industry, model) for industry, models in WAVE_B.items() for model in models]


def read(industry, model):
    return json.loads((SAMPLES / f"{industry}__{model}.json").read_text(encoding="utf-8"))


def plan_row(industry):
    plan = (ROOT / "docs" / "ORDI_CLAUDE_CODE_PLAN.md").read_text(encoding="utf-8")
    line = next(x for x in plan.splitlines() if x.startswith(f"| {PLAN_NAMES[industry]} |"))
    return sorted(w.strip() for w in line.split("|")[2].split("(")[0].split("+"))


@pytest.mark.parametrize("path", STORED, ids=lambda p: p.stem)
def test_every_stored_sample_meets_the_contract_and_is_labelled(path):
    stored = json.loads(path.read_text(encoding="utf-8"))
    assert stored["label"] == LABEL == "SYNTHETIC DEMO DATA"
    result = ResultContract.model_validate(stored["result"])
    assert result.status == "succeeded" and result.outputs
    assert result.method.solver_status and result.method.solver_status.strip()
    u = result.uncertainty
    assert u.intervals or u.scenarios or u.n_samples is not None or u.seed is not None
    assert path.stem.startswith(f"{result.industry}__")
    assert any(LABEL in a for a in result.assumptions) and LABEL in result.explanation


def guard_complaints(path):
    """What today's explanation and wording guards say against one stored result."""
    result = json.loads(path.read_text(encoding="utf-8"))["result"]
    try:
        found = explain_guard.problems(result["explanation"], result)
    except KeyError as missing:
        found = [f"the stored outputs lack {missing}"]
    return found + wording.unearned(result)


@pytest.mark.parametrize("industry,model", SHOWN)
def test_each_wave_b_demo_sample_passes_the_explanation_and_wording_guards(industry, model):
    assert guard_complaints(SAMPLES / f"{industry}__{model}.json") == []


def test_the_only_samples_the_guards_reject_are_the_ones_stored_before_the_guards_changed():
    """Six results stored by earlier phases and not regenerated since. The first three are on wave A pages; the other
    three are on no page. A new name here is a new fault; a name that disappears should be removed."""
    assert {p.stem for p in STORED if guard_complaints(p)} == {
        "ecommerce_retail__stock_budget", "financial_services__capital_budget", "financial_services__portfolio",
        "marketing_advertising__activation_routes", "marketing_advertising__campaign_simulation",
        "marketing_advertising__lead_conversion"}


@pytest.mark.parametrize("industry", sorted(WAVE_B))
def test_each_wave_b_industry_stores_the_capabilities_of_its_plan_row(industry):
    assert sorted(read(industry, m)["result"]["capability"] for m in WAVE_B[industry]) == plan_row(industry)


@pytest.mark.parametrize("industry,model", SHOWN)
def test_each_shown_sample_comes_from_the_seeded_generator_and_the_current_pack(industry, model):
    stored, made = read(industry, model), sample(industry, model, seed=0)
    result = stored["result"]
    assert result["inputs"]["row_count"] == len(made["dataset"])
    assert result["inputs"]["dataset_hash"] == dataset_hash(made["dataset"])
    assert stored["job"]["params"] == json.loads(json.dumps(made["params"]))
    pack = packs.load(industry)
    assert pack.status == "ready"
    assert pack.guardrails.human_review_required and pack.guardrails.no_automated_decisions
    assert [a for a in result["assumptions"] if a.startswith("Guardrail: ")] == pack.guardrails.statements()


@pytest.mark.parametrize("path", [p for p in STORED
                                  if json.loads(p.read_text(encoding="utf-8"))["result"]["capability"] == "causal"],
                         ids=lambda p: p.stem)
def test_every_stored_treatment_study_states_its_limit_and_earned_its_wording(path):
    stored = json.loads(path.read_text(encoding="utf-8"))
    result = stored["result"]
    assert UNMEASURED in result["unknowns"]
    assert wording.earned(result)
    interval = result["outputs"]["interval"]
    industry, model = path.stem.split("__")
    assert stored["planted_effect"] == PLANTED[(industry, model)]
    assert interval["low"] <= stored["planted_effect"] <= interval["high"]


def test_the_claim_triage_sample_uses_claim_facts_only():
    job = sample("insurance", "claim_triage")
    assert set(job["dataset"][0]) == {"id", "date", "extended_handling", "estimated_amount", "missing_documents",
                                      "claim_line", "report_delay_days"}
    outputs = read("insurance", "claim_triage")["result"]["outputs"]
    assert set(outputs["features_used"]) == set(job["dataset"][0]) - {"id", "date", "extended_handling"}


def test_a_wave_b_pack_documents_every_column_of_the_data_it_demonstrates():
    schemas = {"claims_forecast": "claims_history", "arr_forecast": "arr_history",
               "occupancy_forecast": "occupancy_history", "downtime_stress": "downtime_history"}
    for industry, model in SHOWN:
        if industry not in ("insurance", "saas_technology", "manufacturing", "real_estate"):
            continue
        documented = packs.load(industry).dataset_schemas[schemas.get(model, model)]
        columns = {key for row in sample(industry, model)["dataset"] for key in row}
        assert columns - set(documented) <= {"day"}, (industry, model, columns - set(documented))


def test_no_sample_holds_contact_details():
    for path in STORED:
        assert not re.search(r"@\w+\.\w|\+\d{6}", path.read_text(encoding="utf-8")), path.name
