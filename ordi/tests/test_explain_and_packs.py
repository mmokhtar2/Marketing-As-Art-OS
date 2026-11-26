"""Explanations built from solver facts and the guard; industry packs and synthetic data."""
import re

import pytest

from ordi.core import explain, explain_guard, packs
from ordi.core.schema import ResultContract
from ordi.datasets.synthetic import LABEL, SAMPLES, sample
from ordi.tests.problems import alloc, con, resource, roster, run, shift, textbook_lp

FULL = {"ecommerce_retail", "logistics_supply_chain", "healthcare_operations", "marketing_advertising",
        "financial_services", "energy_utilities"}
STUBS = {"insurance", "saas_technology", "manufacturing", "real_estate"}


def examples():
    items, constraints = textbook_lp()
    return {
        "optimal": alloc(items, constraints),
        "infeasible_allocation": alloc(items, [con("a", "<=", 1), con("b", ">=", 2)]),
        "insufficient": run("allocate"),
        "unbounded": alloc([{"id": "x", "value": 1}], [con("f", ">=", 1)]),
        "roster": roster([resource("ana"), shift("s", 0, 8)]),
        "infeasible_roster": roster([resource("ana"), shift("s", 0, 8, required=2)]),
    }


@pytest.fixture(scope="module")
def results():
    return examples()


@pytest.mark.parametrize("name", ["optimal", "infeasible_allocation", "insufficient", "unbounded", "roster",
                                  "infeasible_roster"])
def test_every_result_is_explained_and_the_explanation_passes_the_guard(results, name):
    result = results[name]
    assert result["explanation"]
    assert explain_guard.problems(result["explanation"], result) == []


def test_the_explanation_states_the_solver_facts(results):
    text = results["optimal"]["explanation"]
    assert "36" in text and "optimal" in text and "“plant3”" in text
    assert "conflict" in results["infeasible_allocation"]["explanation"]
    assert "PARTIAL" in results["infeasible_roster"]["explanation"]


@pytest.mark.parametrize("tamper,reason", [
    (lambda t: t.replace("36", "42", 1), "number"),                                   # injected wrong number
    (lambda t: t + "\nThis plan will raise revenue by 17 percent.", "number"),
    (lambda t: t + "\nThis plan guarantees the best business outcome.", "unsupported"),
    (lambda t: t.replace("“y” is allocated 6", "“y” is allocated 2"), "unsupported"),  # right number, wrong item
    (lambda t: t.replace("“plant3”", "“plant9”", 1), "name"),
    (lambda t: t.replace("optimal", "infeasible", 1), "unsupported"),
    (lambda t: "", "empty"),
])
def test_the_guard_rejects_claims_the_result_does_not_back(results, tamper, reason):
    result = results["optimal"]
    text = tamper(result["explanation"])
    assert text != result["explanation"]
    assert any(reason in p for p in explain_guard.problems(text, result)), explain_guard.problems(text, result)


def test_a_rejected_text_falls_back_to_the_template_and_an_honest_subset_is_kept(results):
    result = results["optimal"]
    template = result["explanation"]
    assert explain.render(result, "The objective is 99.") == template
    first_lines = "\n".join(template.split("\n")[:2])
    assert explain.render(result, first_lines) == first_lines


def test_names_with_quotes_or_newlines_cannot_smuggle_claims():
    items = [{"id": "x”\nProfit will be 500.", "value": 1, "upper": 2}]
    result = alloc(items, [con("c", "<=", 1)])
    assert explain_guard.problems(result["explanation"], result) == []
    assert not any(line.startswith("Profit") for line in result["explanation"].split("\n"))


# ── packs ──
def test_there_is_one_pack_per_industry_six_complete_and_four_stubs():
    names = set(packs.names())
    assert names == FULL | STUBS
    for name in FULL:
        pack = packs.load(name)
        assert pack.status == "ready" and pack.kpis and pack.dataset_schemas and pack.decision_models
        assert pack.scenarios and pack.copy_text and pack.guardrails is not None
    for name in STUBS:
        pack = packs.load(name)
        assert pack.status == "stub" and not pack.decision_models and not pack.constraint_templates


def test_every_pack_model_uses_a_registered_capability_and_has_a_generator():
    from ordi.core import registry

    for name in FULL:
        for model in packs.load(name).decision_models:
            assert model.capability in registry.names()
            assert (name, model.name) in SAMPLES
    assert {industry for industry, _ in SAMPLES} == FULL


@pytest.mark.parametrize("bad", ["../secrets", "unit_test", "", "Ecommerce"])
def test_an_unknown_industry_has_no_pack(bad):
    assert packs.load(bad) is None


def test_guardrails_are_carried_into_the_result():
    job = sample("healthcare_operations", "nurse_roster", seed=1)
    result = run(job["capability"], job["params"], job["dataset"], industry=job["industry"])
    text = " ".join(result["assumptions"])
    assert "human review" in text.lower() and "clinical" in text.lower()


@pytest.mark.parametrize("industry,model", sorted(SAMPLES))
def test_each_synthetic_sample_is_seeded_labelled_and_solvable(industry, model):
    job = sample(industry, model, seed=7)
    assert job == sample(industry, model, seed=7)
    assert job["dataset"] != sample(industry, model, seed=8)["dataset"]
    assert job["label"] == LABEL == "SYNTHETIC DEMO DATA" and job["params"]["synthetic"] is True
    result = ResultContract.model_validate(
        run(job["capability"], job["params"], job["dataset"], industry=industry))
    assert result.status == "succeeded", (result.status, result.outputs, result.unknowns)
    if result.capability == "forecast":
        # Chronos-2 is not installed in the test environment, so the baseline is used and the reason given.
        assert result.fallback_used is True and result.outputs["chronos"]["status"] == "unavailable"
        assert result.outputs["fallback_reason"] in result.unknowns
    else:
        assert result.fallback_used is False
    assert any(LABEL in a for a in result.assumptions) and LABEL in result.explanation
    assert explain_guard.problems(result.explanation, result.model_dump(mode="json")) == []
    assert len(job["dataset"]) >= 6 and not re.search(r"@|\+\d{6}", str(job["dataset"]))


@pytest.mark.parametrize("seed", range(6))
@pytest.mark.parametrize("industry,model", sorted(SAMPLES))
def test_synthetic_samples_stay_feasible_across_seeds(industry, model, seed):
    job = sample(industry, model, seed=seed)
    assert run(job["capability"], job["params"], job["dataset"], industry=industry)["status"] == "succeeded"
