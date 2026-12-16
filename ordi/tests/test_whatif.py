"""The What-If grids (ordi.core.whatif): pack rules, real solves, determinism, and every stored figure and sentence."""
import copy
import json
import re
from pathlib import Path

import pytest

from ordi.core import packs, wording, whatif
from ordi.core import whatif_contract as contract
from ordi.core.explain import number
from ordi.datasets.synthetic import sample

ROOT = Path(__file__).resolve().parents[2]
SAMPLES = ROOT / "ordi" / "fixtures" / "samples"
INDUSTRIES = packs.names()
# Allocations are solved to a proven best plan in well under a second each, so a whole grid can be solved again here.
# Schedules and routes take longer; for them the stored points of the four scenarios are solved again.
QUICK = [n for n in INDUSTRIES
         if packs.load(n).model_for("allocate", packs.load(n).what_if.model) is not None]


def stored(industry):
    model = packs.load(industry).what_if.model
    return json.loads((SAMPLES / f"{industry}__{model}.json").read_text(encoding="utf-8"))


def changed(industry, change):
    block = copy.deepcopy(stored(industry)["what_if"])
    change(block)
    return block


def test_all_ten_industries_have_a_grid_and_no_other_sample_stores_one():
    assert len(INDUSTRIES) == 10
    wanted = {f"{n}__{packs.load(n).what_if.model}" for n in INDUSTRIES}
    found = {p.stem for p in SAMPLES.glob("*.json") if "what_if" in json.loads(p.read_text(encoding="utf-8"))}
    assert found == wanted


@pytest.mark.parametrize("industry", INDUSTRIES)
def test_the_pack_asks_for_a_small_grid_and_four_scenarios(industry):
    config = packs.load(industry).what_if
    assert len(config.levers) == 2 and all(len(lever.steps) == 5 for lever in config.levers)
    assert len(whatif.grid(config)) == 25
    assert [s.id for s in config.scenarios][0] == "base" and len(config.scenarios) == 4
    assert all(1 <= len(s.settings) <= 3 for s in config.scenarios[1:])


@pytest.mark.parametrize("industry", INDUSTRIES)
def test_the_stored_block_meets_its_contract_and_comes_from_the_current_pack_and_data(industry):
    example = stored(industry)
    block = contract.WhatIfBlock.model_validate(example["what_if"])
    config = packs.load(industry).what_if
    made = sample(industry, config.model, seed=0)
    assert block.config_hash == whatif.config_hash(config, example["job"])
    assert example["job"]["params"] == json.loads(json.dumps(made["params"]))
    assert example["job"]["dataset"] == json.loads(json.dumps(made["dataset"]))
    assert block.dataset_hash == example["result"]["inputs"]["dataset_hash"]
    assert [s.id for s in block.scenarios] == [s.id for s in config.scenarios]
    assert all(block.points[s.point].status == "succeeded" for s in block.scenarios)
    assert wording.claims(example["what_if"]) == []


@pytest.mark.parametrize("industry", INDUSTRIES)
def test_every_number_in_a_sentence_is_a_figure_the_block_stores(industry):
    block = stored(industry)["what_if"]

    def figures(value):
        if isinstance(value, bool) or value is None or isinstance(value, str):
            return
        if isinstance(value, (int, float)):
            yield value
        else:
            for item in value.values() if isinstance(value, dict) else value:
                yield from figures(item)

    held = {number(abs(v)) for v in figures(block)}
    for point in block["points"]:
        for line in point["summary"]:
            # Quoted names are the pack's and the data's own, and a conflict is quoted as the engine reported it.
            plain = re.sub(r"“[^”]*”", " ", line)
            for digits in re.findall(r"\d+(?:\.\d+)?", plain):
                assert digits in held, (point["index"], line, digits)


@pytest.mark.parametrize("industry", QUICK)
def test_a_whole_grid_solved_again_gives_the_stored_objectives(industry):
    example = stored(industry)
    block, again = example["what_if"], whatif.build(example["job"], example["result"])
    assert [p["status"] for p in again["points"]] == [p["status"] for p in block["points"]]
    for old, new in zip(block["points"], again["points"], strict=True):
        assert (new["objective"] is None) == (old["objective"] is None)
        if old["objective"] is not None:
            assert new["objective"] == pytest.approx(old["objective"], rel=2e-3), old["index"]   # the MIP gap
    if block["capital_decision"]:
        assert again["capital_decision"] == block["capital_decision"]


@pytest.mark.parametrize("industry", ["financial_services", "marketing_advertising", "healthcare_operations"])
def test_a_grid_is_the_same_each_time_it_is_made(industry):
    example = stored(industry)
    assert whatif.build(example["job"], example["result"]) == whatif.build(example["job"], example["result"])


@pytest.mark.parametrize("industry", [n for n in INDUSTRIES if n not in QUICK])
def test_the_scenario_runs_of_schedules_and_routes_solve_again(industry):
    from ordi.core import changes

    example = stored(industry)
    block, job, config = example["what_if"], example["job"], packs.load(industry).what_if
    for scenario in config.scenarios:
        params, rows = whatif.grid_params(config, job["params"]), job["dataset"]
        for lever in config.levers:
            if lever.id in scenario.settings:
                params, rows, _ = changes.apply(params, rows, lever.target(), lever.operation,
                                                scenario.settings[lever.id])
        solved = whatif._solve(job, params, rows, f"again-{scenario.id}")
        point = block["points"][next(s["point"] for s in block["scenarios"] if s["id"] == scenario.id)]
        assert solved["status"] == point["status"]
        capability = job["capability"]
        # A routing search proves no best plan, and another platform may end on another one: allow it a little room.
        room = 0.05 if capability == "route" else 1e-9
        assert whatif.objective_of(capability, solved["outputs"]) == pytest.approx(point["objective"], rel=room)


def test_the_sliders_move_what_the_pack_says_and_nothing_else():
    example = stored("financial_services")
    block, job = example["what_if"], example["job"]
    limits = {c["name"]: c["rhs"] for c in job["params"]["constraints"]}
    capital, staff = block["levers"]
    assert [s["value"] for s in capital["steps"]] == [round(limits["capital_budget"] * s, 9)
                                                      for s in (0.7, 0.85, 1, 1.15, 1.3)]
    assert [s["value"] for s in staff["steps"]] == [limits["staff_capacity"] + s for s in (-16, -8, 0, 8, 16)]
    projects = {r["id"]: r for r in job["dataset"]}
    for point in block["points"]:
        chosen = point["outputs"]
        used = {o["id"]: o["value"] for o in chosen}
        assert used["capital_budget"] <= point["settings"][0]["value"] + 1e-6
        assert used["staff_capacity"] <= point["settings"][1]["value"] + 1e-6
        assert point["delta"]["objective"] == pytest.approx(point["objective"] - 6220)
    assert sum(p["npv"] for p in projects.values()) >= max(p["objective"] for p in block["points"])


@pytest.mark.parametrize("change,words", [
    (lambda b: b["points"][0]["delta"].update(objective=1), "difference from Base"),
    (lambda b: b["points"][0]["summary"].append("A made-up sentence."), "sentences"),
    (lambda b: b["points"].pop(), "every point of the grid"),
    (lambda b: b["points"][0]["settings"][0].update(value=1), "grid point"),
    (lambda b: b["points"][0]["outputs"][0].update(delta=99999), "difference of"),
    (lambda b: b.update(solves=24), "count of solves"),
    (lambda b: b.update(label="a live run"), "label"),
    (lambda b: b["capital_decision"].update(recommended="resilience_first"), "recommended"),
    (lambda b: b["capital_decision"]["runs"][0]["shares"][0].update(amount=0), "add up"),
    (lambda b: b["capital_decision"]["recommendation"].append("Approve it."), "recommendation"),
])
def test_the_contract_refuses_a_block_that_does_not_follow_from_its_figures(change, words):
    with pytest.raises(ValueError, match=words):
        contract.WhatIfBlock.model_validate(changed("financial_services", change))


def test_the_capital_decision_recommends_the_best_value_that_meets_the_policy():
    decision = stored("financial_services")["what_if"]["capital_decision"]
    config = packs.load("financial_services").what_if.capital_decision
    assert decision["total"] == 100 and decision["horizon_months"] == 12 and len(decision["dimensions"]) == 9
    assert len(decision["runs"]) >= 4 and len(config.alternatives) >= 3
    best = next(r for r in decision["runs"] if r["id"] == decision["recommended"])
    for run in decision["runs"]:
        held = {s["id"]: s["amount"] for s in run["shares"]}
        assert sum(held.values()) == pytest.approx(100)
        for floor in config.dimensions:
            assert floor.floor - 1e-9 <= held[floor.id] <= floor.ceiling + 1e-9
        meets = all(sum(held[d] for d in m.dimensions) >= m.amount - 1e-6 for m in config.policy)
        assert meets == run["meets_policy"]
        if meets:
            assert run["value"] <= best["value"] + 1e-9
    # Growth first earns more assumed value only by leaving the policy.
    growth = next(r for r in decision["runs"] if r["id"] == "growth_first")
    assert growth["value"] > best["value"] and not growth["meets_policy"]


def test_a_model_without_a_grid_gets_none_and_a_pack_grid_is_checked():
    example = stored("financial_services")
    other = {**example["job"], "params": {**example["job"]["params"], "model": "portfolio"}}
    assert whatif.build(other, example["result"]) is None
    config = packs.load("financial_services").what_if.model_dump()
    for broken, words in (
            ({"levers": config["levers"][:1]}, "at least 2"),
            ({"scenarios": config["scenarios"][:3]}, "scenarios"),
            ({"levers": [{**config["levers"][0], "steps": [0.5, 1, 2]}, config["levers"][1]]}, "steps"),
            ({"scenarios": config["scenarios"][:3] + [{**config["scenarios"][3], "settings": {"capital": 0.9}}]},
             "grid")):
        with pytest.raises(ValueError, match=words):
            packs.WhatIf.model_validate({**config, **broken})
