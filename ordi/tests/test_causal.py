"""causal: planted effects, the data gate, the refutations and the wording that depends on them."""
import copy
import random

import numpy as np
import pytest

from ordi.core import explain, explain_guard, wording
from ordi.core.errors import InputError, SolutionRejected
from ordi.core.schema import ResultContract
from ordi.datasets.synthetic import PLANTED, sample
from ordi.tests.problems import run
from ordi.tests.treatment import (CAUSAL_WORDS, causal, confounded, one_extreme_row, quantity, randomized,
                                  readable_text)


def assert_explained(result):
    ResultContract.model_validate(result)
    assert result["explanation"]
    assert explain_guard.problems(result["explanation"], result) == []


def passed(result):
    return {r["name"]: r["passed"] for r in result["outputs"]["refutations"]}


@pytest.fixture(scope="module")
def good():
    return causal(confounded())


@pytest.fixture(scope="module")
def weak():
    return causal(confounded(effect=0.0, seed=3), industry="marketing_advertising")


# ── a planted effect ──
def test_a_planted_effect_is_recovered_and_labelled_causal(good):
    assert good["status"] == "succeeded", good
    outputs = good["outputs"]
    assert outputs["claim"] == "causal" and outputs["estimand"] == "average treatment effect"
    assert outputs["interval"]["low"] <= 2.0 <= outputs["interval"]["high"]
    assert outputs["estimator"] == "LinearDRLearner" and outputs["interval"]["level"] == 95
    assert passed(good) == {"placebo_treatment": True, "random_common_cause": True, "data_subset": True}
    assert all(r["runs"] == 20 and r["lowest"] <= r["mean"] <= r["highest"] for r in outputs["refutations"])
    assert good["provenance"] == "model_generated" and good["fallback_used"] is False
    assert good["data_sufficiency"]["level"] == "sufficient"
    assert good["method"]["name"] == "dowhy-econml" and "dowhy 0.14" in good["method"]["version"]
    text = " ".join(good["assumptions"])
    for word in ("Unconfoundedness", "Overlap", "No interference"):
        assert word in text
    assert_explained(good)
    assert "Estimated average effect of “t” on “y”" in good["explanation"]
    assert "only if the stated assumptions hold" in good["explanation"]


def test_the_naive_difference_is_wrong_and_the_adjusted_one_is_right(good):
    outputs = good["outputs"]
    assert outputs["unadjusted"]["low"] > 3.5                    # the truth is 2: confounding more than doubles it
    assert abs(outputs["estimate"] - 2.0) < 0.2


def test_balance_and_overlap_are_summarised(good):
    outputs = good["outputs"]
    worst = outputs["balance"][0]
    assert worst["covariate"] == "x1" and abs(worst["standardised_difference"]) > 0.5
    assert abs(worst["weighted_difference"]) < abs(worst["standardised_difference"]) / 3
    assert 0 <= outputs["overlap"]["share_outside"] <= 0.10
    assert outputs["sample"]["used"] == outputs["sample"]["treated"] + outputs["sample"]["control"] == 2000
    assert good["uncertainty"]["intervals"][0]["lo"] == outputs["interval"]["low"]


def test_the_same_seed_gives_the_same_result_whatever_the_row_order(good):
    rows = confounded()
    random.Random(3).shuffle(rows)
    again = causal(rows)
    assert again["outputs"] == good["outputs"] and again["uncertainty"] == good["uncertainty"]
    other = causal(confounded(), seed=7)
    assert other["uncertainty"]["seed"] == 7 and other["outputs"]["estimate"] != good["outputs"]["estimate"]


def test_a_randomized_table_may_come_without_covariates():
    result = causal(randomized(), covariates=None, design="randomized")
    assert result["status"] == "succeeded" and result["outputs"]["claim"] == "causal", result
    assert result["outputs"]["interval"]["low"] <= 1.0 <= result["outputs"]["interval"]["high"]
    assert any("random" in a and "not verified" in a for a in result["assumptions"])
    assert "relies on assignment having been random" in result["explanation"]
    assert_explained(result)


def test_a_quantity_treatment_gives_the_effect_of_one_more_unit():
    result = causal(quantity())
    outputs = result["outputs"]
    assert outputs["estimator"] == "LinearDML" and outputs["claim"] == "causal", result
    assert outputs["interval"]["low"] <= 1.5 <= outputs["interval"]["high"]
    assert outputs["unadjusted"]["low"] > 2.0
    assert "of one more unit of “t”" in result["explanation"]
    assert_explained(result)


def test_two_text_values_need_to_say_which_is_treated():
    rows = confounded()
    for row in rows:
        row["t"] = "offer" if row["t"] else "none"
    with pytest.raises(InputError, match="treated_value"):
        causal(rows)
    assert causal(rows, treated_value="offer")["outputs"]["claim"] == "causal"


# ── the interval covers the planted effect ──
def coverage(make, truth, seeds, binary=True):
    from ordi.capabilities.causal import estimate, inputs
    from ordi.core.schema import JobContext

    inside = 0
    for seed in range(seeds):
        context = JobContext(job_id="c", capability="causal", industry="unit_test", dataset=make(seed),
                             params={"treatment": "t", "outcome": "y", "covariates": ["x1", "x2"]})
        table = inputs.parse(context).table
        design = inputs.encode(table)
        found = estimate.run(design.matrix, table.t, table.y, table.binary, seed=0)
        inside += found.low <= truth <= found.high
    return inside / seeds


# 200 runs of a correct 95 percent interval fall below 0.90 about twice in a thousand.
@pytest.mark.parametrize("name,make,truth", [
    ("constant effect", lambda s: confounded(n=1000, seed=100 + s), 2.0),
    ("effect that varies", lambda s: confounded(n=1000, seed=400 + s, varying=1.0), 2.0),
    ("quantity", lambda s: quantity(n=1000, seed=700 + s), 1.5),
])
def test_the_interval_covers_the_planted_effect_at_about_its_stated_rate(name, make, truth):
    rate = coverage(make, truth, 200)
    print(f"coverage, {name}: {rate:.3f}")
    assert 0.90 <= rate <= 1.0, (name, rate)


@pytest.mark.parametrize("industry,model", sorted(PLANTED))
def test_each_pack_sample_recovers_its_planted_effect(industry, model):
    job = sample(industry, model, seed=3)
    result = run(job["capability"], job["params"], job["dataset"], industry=industry)
    outputs = result["outputs"]
    assert outputs["claim"] == "causal", result["unknowns"]
    error = (outputs["interval"]["high"] - outputs["interval"]["low"]) / 3.92
    assert abs(outputs["estimate"] - PLANTED[(industry, model)]) < 4 * error
    assert "SYNTHETIC DEMO DATA" in result["explanation"]
    assert "PLANTED" not in str(job) and "truth" not in str(job["params"])
    assert_explained(result)


# ── the gate: nothing is estimated and nothing causal is said ──
def assert_refused(result, *words):
    assert result["status"] == "insufficient_data", (result["status"], result["outputs"].get("claim"))
    assert result["outputs"] == {} and result["data_sufficiency"]["level"] == "insufficient"
    assert result["method"]["solver_status"] is None
    for word in words:
        assert any(word in u for u in result["unknowns"]), (word, result["unknowns"])
    assert CAUSAL_WORDS.findall(readable_text(result)) == []
    assert wording.unearned(result) == []
    assert_explained(result)


@pytest.mark.parametrize("industry", ["unit_test", "marketing_advertising", "financial_services", "saas_technology",
                                      "healthcare_operations", "ecommerce_retail", "logistics_supply_chain"])
def test_a_refusal_has_no_causal_wording_in_any_industry(industry):
    assert_refused(causal(confounded(n=500), industry=industry), "1000")


def test_a_job_with_nothing_in_it_says_what_to_send():
    assert_refused(run("causal"), "params.treatment", "params.outcome", "params.covariates")


def test_999_rows_are_refused_and_1000_accepted():
    assert_refused(causal(confounded(n=999)), "999")
    assert causal(confounded(n=1000))["status"] == "succeeded"


def few_treated(count):
    rows = randomized(n=1200)
    marked = set(random.Random(1).sample(range(1200), count))
    for i, row in enumerate(rows):
        row["t"] = int(i in marked)
    return rows


def test_too_few_treated_or_control_rows_are_refused():
    assert_refused(causal(few_treated(99)), "treated rows", "99")
    assert_refused(causal(few_treated(1200 - 99)), "control rows", "99")
    assert causal(few_treated(125))["status"] == "succeeded"


def test_groups_that_do_not_overlap_are_refused():
    assert_refused(causal(confounded(strength=8.0)), "overlap")


def test_an_observational_table_needs_covariates():
    assert_refused(causal(confounded(), covariates=None), "params.covariates")
    rows = confounded()
    for row in rows:
        row["x1"] = row["x2"] = 1
    assert_refused(causal(rows), "usable covariate")


def test_a_constant_outcome_is_refused():
    rows = confounded()
    for row in rows:
        row["y"] = 5
    assert_refused(causal(rows), "differ")


def with_column(name, value, rows=None):
    rows = rows or confounded()
    rng = random.Random(11)
    for row in rows:
        row[name] = value(row, rng)
    return rows


@pytest.mark.parametrize("name,value,reason", [
    ("post_visits", lambda r, g: 3 * g.random() + r["t"], "name says"),
    ("visits_after", lambda r, g: 3 * g.random() + r["t"], "name says"),
    ("followup_score", lambda r, g: g.random(), "name says"),
    ("coupon_value", lambda r, g: r["t"] * (5 + g.random()), "follows the treatment"),
    ("total_spend", lambda r, g: r["y"] * 2 + g.random() * 0.01, "almost the same as the outcome"),
])
def test_a_column_that_looks_measured_afterwards_fails_the_gate(name, value, reason):
    result = causal(with_column(name, value), covariates=["x1", "x2", name])
    assert_refused(result, reason)
    assert any(f"“{name}”" in u for u in result["unknowns"])


def test_a_declared_column_fails_the_gate():
    assert_refused(causal(confounded(), post_treatment_columns=["x2"]), "declared")


def test_a_date_later_than_the_treatment_fails_the_gate():
    rows = with_column("last_visit", lambda r, g: "2025-03-01" if g.random() < 0.5 else "2024-01-01")
    for row in rows:
        row["when"] = "2025-01-01"
    assert_refused(causal(rows, covariates=["x1", "last_visit"], time_field="when"), "later than")


def test_after_random_assignment_a_covariate_that_differs_between_groups_fails_the_gate():
    rows = with_column("pages_seen", lambda r, g: g.gauss(0, 1) + 0.6 * r["t"], randomized())
    params = dict(covariates=["x1", "pages_seen"], design="randomized")
    assert_refused(causal(rows, **params), "differs between the groups")
    confirmed = causal(rows, confirmed_pre_treatment=["pages_seen"], **params)
    assert confirmed["status"] == "succeeded"
    assert [f["column"] for f in confirmed["outputs"]["flagged"]] == ["pages_seen"]


def test_a_confirmed_name_is_used_but_flagged():
    rows = with_column("after_hours_visits", lambda r, g: g.random())
    result = causal(rows, covariates=["x1", "x2", "after_hours_visits"],
                    confirmed_pre_treatment=["after_hours_visits"])
    assert result["status"] == "succeeded" and result["data_sufficiency"]["level"] == "limited"
    assert result["outputs"]["flagged"][0]["column"] == "after_hours_visits"
    assert any("after_hours_visits" in u for u in result["unknowns"])


def test_a_copy_of_the_outcome_cannot_be_confirmed():
    rows = with_column("y_copy", lambda r, g: r["y"])
    assert_refused(causal(rows, covariates=["x1", "y_copy"], confirmed_pre_treatment=["y_copy"]), "almost the same")


def test_an_earlier_value_of_the_outcome_is_an_ordinary_covariate():
    rows = with_column("prior_y", lambda r, g: r["x1"] + g.gauss(0, 1))
    result = causal(rows, covariates=["x1", "x2", "prior_y"])
    assert result["status"] == "succeeded" and result["outputs"]["flagged"] == []


def test_incomplete_rows_are_left_out_and_said():
    rows = confounded()
    for row in rows[:500]:
        row["x2"] = None
    result = causal(rows)
    assert result["outputs"]["sample"] == {**result["outputs"]["sample"], "used": 1500, "left_out_incomplete": 500}
    assert result["data_sufficiency"]["level"] == "limited"
    assert any("500" in u for u in result["unknowns"])


def test_a_quantity_with_too_few_values_or_set_by_the_covariates_is_refused():
    rows = quantity()
    for row in rows:
        row["t"] = max(-1, min(2, round(row["t"])))
    assert_refused(causal(rows), "different treatment values")
    assert_refused(causal(quantity(noise=0.1)), "account for")


# ── refutations: failing any one downgrades to associational ──
def assert_associational(result, failed):
    assert result["status"] == "succeeded", result
    outputs = result["outputs"]
    assert passed(result)[failed] is False, result["outputs"]["refutations"]
    assert outputs["claim"] == "associational" and outputs["estimand"] == "adjusted difference"
    assert result["provenance"] == "associational" and result["fallback_used"] is True
    assert result["data_sufficiency"]["level"] == "limited"
    assert result["explanation"].split("\n").count("This is not a causal claim.") == 1
    assert "Adjusted difference" in result["explanation"]
    assert CAUSAL_WORDS.findall(readable_text(result)) == []
    assert_explained(result)


def test_no_real_effect_fails_the_shuffled_treatment_check(weak):
    assert_associational(weak, "placebo_treatment")


def test_an_effect_resting_on_one_row_fails_the_subset_check():
    assert_associational(causal(one_extreme_row()), "data_subset")


def test_an_estimate_an_irrelevant_column_can_move_fails_the_random_column_check(weak):
    assert_associational(weak, "random_common_cause")


@pytest.mark.parametrize("verdict,name", [("placebo_verdict", "placebo_treatment"),
                                          ("cause_verdict", "random_common_cause"),
                                          ("subset_verdict", "data_subset")])
def test_each_check_alone_is_enough_to_downgrade(monkeypatch, verdict, name):
    from ordi.capabilities.causal import refute

    monkeypatch.setattr(refute, verdict, lambda *a: (False, "made to fail"))
    result = causal(confounded())
    assert [n for n, ok in passed(result).items() if not ok] == [name]
    assert_associational(result, name)


def test_the_rules_of_the_checks():
    from ordi.capabilities.causal import refute

    quiet = np.array([0.1, -0.1, 0.05, -0.05])
    assert refute.placebo_verdict(1.0, 0.1, quiet)[0]
    assert not refute.placebo_verdict(0.1, 0.1, quiet)[0]                       # no larger than a shuffled one
    assert not refute.placebo_verdict(1.0, 0.1, np.array([0.5, 0.6, 0.4]))[0]   # shuffled ones lean one way
    assert refute.cause_verdict(1.0, np.array([1.09, 0.91]))[0]
    assert not refute.cause_verdict(1.0, np.array([1.0, 1.11]))[0]
    assert refute.subset_verdict(1.0, np.array([1.49, 0.51]))[0]
    assert not refute.subset_verdict(1.0, np.array([1.0, 0.49]))[0]
    assert not refute.subset_verdict(0.2, np.array([0.2, -0.01]))[0]
    assert refute.subset_verdict(-1.0, np.array([-1.2, -0.8]))[0]


# ── plain differences ──
def test_the_associational_mode_gives_the_plain_difference_only():
    result = causal(confounded(n=300), mode="associational", industry="marketing_advertising")
    assert result["status"] == "succeeded" and result["outputs"]["claim"] == "associational"
    assert result["outputs"]["estimand"] == "unadjusted difference" and result["outputs"]["refutations"] == []
    assert result["provenance"] == "associational" and result["fallback_used"] is True
    assert "Plain difference" in result["explanation"]
    assert CAUSAL_WORDS.findall(readable_text(result)) == []
    assert_explained(result)


def test_the_plain_mode_still_needs_two_groups():
    rows = confounded(n=50)
    for row in rows:
        row["t"] = 1
    assert_refused(causal(rows, mode="associational"), "each group")


# ── the wording guard ──
@pytest.mark.parametrize("claim", [
    "The offer caused the rise in “y”.",
    "The effect of “t” on “y” is large.",
    "“y” rose due to “t”.",
    "“t” had an impact on “y”.",
    "“t” leads to a higher “y”.",
    "This is a causal estimate only if the stated assumptions hold; the checks do not prove them.",
    "This is not a causal claim. But “t” caused it.",
])
def test_an_injected_causal_claim_on_an_associational_result_is_rejected(weak, claim):
    text = weak["explanation"] + "\n" + claim
    found = explain_guard.problems(text, weak)
    assert any("causal wording" in p for p in found), found
    assert explain.render(weak, text) == weak["explanation"]


def test_causal_wording_is_rejected_on_other_capabilities_too():
    result = run("simulate", {"variables": {"x": {"distribution": "normal", "mean": 1, "std": 1}},
                              "metric": {"name": "m", "expression": "x"}})
    text = result["explanation"] + "\nThe change was caused by the campaign."
    assert any("causal wording" in p for p in explain_guard.problems(text, result))


def test_the_contract_refuses_causal_wording_that_was_not_earned(weak):
    for change in ({"unknowns": weak["unknowns"] + ["The effect of the offer is large."]},
                   {"assumptions": weak["assumptions"] + ["This caused growth."]},
                   {"explanation": weak["explanation"] + "\nIt had an impact."},
                   {"outputs": {**weak["outputs"], "estimand": "average treatment effect"}}):
        with pytest.raises(ValueError, match="causal wording"):
            ResultContract.model_validate({**weak, **change})


def test_the_contract_refuses_a_causal_claim_that_was_not_earned(good):
    broken = copy.deepcopy(good)
    broken["outputs"]["refutations"][0]["passed"] = False
    with pytest.raises(ValueError, match="causal claim"):
        ResultContract.model_validate(broken)
    missing = copy.deepcopy(good)
    del missing["outputs"]["refutations"][1]
    with pytest.raises(ValueError, match="causal claim"):
        ResultContract.model_validate(missing)
    weakly = copy.deepcopy(good)
    weakly["data_sufficiency"]["level"] = "insufficient"
    with pytest.raises(ValueError, match="causal claim"):
        ResultContract.model_validate(weakly)


def test_the_provenance_must_match_the_claim(weak):
    with pytest.raises(ValueError, match="associational"):
        ResultContract.model_validate({**weak, "provenance": "model_generated"})
    hello = run("hello")
    with pytest.raises(ValueError, match="belongs to the causal capability"):
        ResultContract.model_validate({**hello, "provenance": "associational"})


def test_a_column_named_like_a_causal_word_is_only_a_name():
    rows = with_column("impact", lambda r, g: r["x1"] + g.gauss(0, 1), confounded(effect=0.0, seed=3))
    result = causal(rows, covariates=["x1", "x2", "impact"])
    assert result["outputs"]["claim"] == "associational"
    assert_explained(result)


# ── the result checker and unusable input ──
@pytest.mark.parametrize("tamper,expected", [
    (lambda r: r["outputs"].update(estimate=99), "outside its interval"),
    (lambda r: r["outputs"]["refutations"][0].update(passed=False), "failed refutation"),
    (lambda r: r["outputs"]["refutations"].pop(), "all three"),
    (lambda r: r.update(fallback_used=True), "fallback"),
    (lambda r: r["outputs"].update(claim="certain"), "neither"),
])
def test_the_checker_catches_a_tampered_result(good, tamper, expected):
    from ordi.capabilities.causal import check

    assert check.violations(good) == []
    broken = copy.deepcopy(good)
    tamper(broken)
    assert any(expected in v for v in check.violations(broken)), check.violations(broken)


def test_a_rejected_result_fails_the_job(monkeypatch):
    from ordi.capabilities.causal import check

    monkeypatch.setattr(check, "violations", lambda *a: ["bad"])
    with pytest.raises(SolutionRejected):
        causal(confounded())


@pytest.mark.parametrize("change,params", [
    (lambda r: r[1].update(y="much"), {}),
    (lambda r: r[1].update(y=float("inf")), {}),
    (lambda r: r[1].update(x1={"a": 1}), {}),
    (lambda r: r[1].update(x1="text"), {}),
    (lambda r: None, {"design": "guess"}),
    (lambda r: None, {"mode": "guess"}),
    (lambda r: None, {"covariates": "x1"}),
    (lambda r: None, {"covariates": ["x1", "t"]}),
    (lambda r: None, {"outcome": "t"}),
    (lambda r: [row.update(x1=f"v{i}") for i, row in enumerate(r)], {}),
])
def test_unusable_input_is_refused_as_an_error(change, params):
    rows = confounded()
    change(rows)
    with pytest.raises(InputError):
        causal(rows, **params)


def test_a_column_that_is_not_in_the_rows_is_asked_for():
    assert_refused(causal(confounded(), covariates=["x1", "ghost"]), "“ghost”")


def test_too_many_rows_are_refused(monkeypatch):
    from ordi.capabilities.causal import inputs

    assert inputs.MAX_ROWS == 50_000
    monkeypatch.setattr(inputs, "MAX_ROWS", 100)
    with pytest.raises(InputError, match="100"):
        causal(confounded())


def test_too_much_work_for_one_job_is_refused_with_the_limit(monkeypatch):
    from ordi.capabilities.causal import inputs

    assert inputs.MAX_WORK == 1_200_000             # rows times model inputs; measured to fit the job limits
    monkeypatch.setattr(inputs, "MAX_WORK", 7999)   # 2000 rows, two covariates and their squares: 8000
    with pytest.raises(InputError, match="7999"):
        causal(confounded())
    monkeypatch.setattr(inputs, "MAX_WORK", 8000)
    assert causal(confounded())["status"] == "succeeded"
