"""Realism of the demo data, the stored refusals, long series, and what every stored result must satisfy."""
import json
import re
from pathlib import Path

import pytest

from ordi.capabilities.forecast import models
from ordi.core import explain_guard, packs, wording
from ordi.core.audit import dataset_hash
from ordi.core.comparison import OPTIMISATION, STANCES
from ordi.core.schema import ResultContract
from ordi.datasets.synthetic import LABEL, MISSING, PLANTED, REFUSALS, SAMPLES, refusal, sample
from ordi.tests.problems import run
from ordi.tests.series import dated, forecast, seasonal

ROOT = Path(__file__).resolve().parents[2]
STORED = sorted((ROOT / "ordi" / "fixtures" / "samples").glob("*.json"))
REFUSED = sorted((ROOT / "ordi" / "fixtures" / "refusals").glob("*.json"))
# The 95 percent intervals stored before the data was made noisier and incomplete (main at e2f68ab).
EARLIER_WIDTH = {
    ("ecommerce_retail", "promotion_lift"): 4.259616 - 3.139775,
    ("financial_services", "fee_waiver"): 183.011231 - 139.640693,
    ("logistics_supply_chain", "extra_staff"): 3.633527 - 3.247841,
    ("marketing_advertising", "outreach_response"): 6.867608 - 4.567511,
    ("saas_technology", "success_review"): 132.418809 - 112.896945,
}


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def stored(industry, model):
    return read(ROOT / "ordi" / "fixtures" / "samples" / f"{industry}__{model}.json")


def solve(job):
    return run(job["capability"], job["params"], job["dataset"], industry=job["industry"])


# ── every stored result ──
def test_every_decision_model_has_one_stored_sample():
    assert sorted(p.stem for p in STORED) == sorted(f"{i}__{m}" for i, m in SAMPLES)
    assert sorted(p.stem for p in REFUSED) == sorted(f"{i}__{m}" for i, m in REFUSALS)


@pytest.mark.parametrize("path", STORED + REFUSED, ids=lambda p: f"{p.parent.name}-{p.stem}")
def test_every_stored_result_passes_every_guard(path):
    result = read(path)["result"]
    ResultContract.model_validate(result)
    assert explain_guard.problems(result["explanation"], result) == []
    assert explain_guard.summary_problems(result) == []
    assert wording.unearned(result) == [] and wording.framing(result) == []
    assert result["plain_summary"] and all(result["plain_summary"][p] for p in ("shows", "decide", "check"))
    text = result["explanation"] + " " + json.dumps(result["plain_summary"], ensure_ascii=False)
    assert not re.search(r"(?:from|between) (-?[\d.]+) (?:to|and) \1(?![\d.])", text), text


@pytest.mark.parametrize("path", STORED, ids=lambda p: p.stem)
def test_every_stored_sample_comes_from_the_current_generator_and_pack(path):
    industry, model = path.stem.split("__")
    job, kept = sample(industry, model), read(path)
    assert kept["result"]["inputs"]["dataset_hash"] == dataset_hash(job["dataset"])
    assert kept["job"]["params"] == json.loads(json.dumps(job["params"]))


@pytest.mark.parametrize("path", STORED, ids=lambda p: p.stem)
def test_exactly_the_optimisations_carry_a_comparison_made_by_the_pack_settings(path):
    result = read(path)["result"]
    block = result["comparison"]
    if result["capability"] not in OPTIMISATION:
        assert block is None
        return
    industry, model = path.stem.split("__")
    pack = packs.load(industry)
    assert block["baseline"]["label"] == "vs a simple rule"
    assert [s["name"] for s in block["stances"]] == list(STANCES)
    assert [s["description"] for s in block["stances"]] == [s.describe(model) for s in pack.stances]
    if result["capability"] != "route":                 # a plan without travel never says it changed travel
        assert not any("travel" in s["description"].lower() for s in block["stances"])
    assert [i["name"] for i in block["sensitivity"]["inputs"]] == [i.name for i in pack.sensitivity[model]]
    balanced = block["stances"][1]["run"]
    assert balanced["plan_changed"] is False
    assert balanced["objective"] == block["baseline"]["ordi_objective"]
    assert "vs a simple rule" in " ".join(result["plain_summary"]["shows"])
    assert "current process" not in json.dumps(result).lower()


@pytest.mark.parametrize("industry,model", sorted(
    (p.stem.split("__") for p in STORED
     if read(p)["result"]["capability"] == "allocate"), key=str))
def test_a_stored_allocation_comparison_is_reproduced_by_solving_again(industry, model):
    from ordi.core import compare, registry

    made = sample(industry, model)
    job = {"id": f"sample-{industry}-{model}-0", "capability": "allocate", "industry": industry,
           "params": made["params"], "dataset": made["dataset"]}
    again = compare.attach(job, registry.run(job))["comparison"]
    kept = stored(industry, model)["result"]["comparison"]
    assert again["baseline"] == kept["baseline"]
    for new, old in zip(again["stances"], kept["stances"]):
        assert new["run"]["objective"] == pytest.approx(old["run"]["objective"], rel=1e-6)
    assert again["sensitivity"]["objective_low"] == pytest.approx(kept["sensitivity"]["objective_low"], rel=1e-6)
    assert again["sensitivity"]["objective_high"] == pytest.approx(kept["sensitivity"]["objective_high"], rel=1e-6)


# ── missing values ──
def test_each_industry_has_a_dataset_with_missing_values():
    assert sorted(industry for industry, _ in MISSING) == packs.names()


@pytest.mark.parametrize("industry,model", sorted(MISSING))
def test_the_missing_values_are_few_seeded_and_never_the_outcome_or_treatment(industry, model):
    job = sample(industry, model, seed=4)
    assert job == sample(industry, model, seed=4)
    columns, share = MISSING[(industry, model)]
    for column in columns:
        blank = [i for i, r in enumerate(job["dataset"]) if r[column] is None]
        assert 0 < len(blank) <= share * len(job["dataset"]) + 1e-9
        assert not any(i + 1 in blank for i in blank) and 0 not in blank
    for named in ("target", "treatment", "outcome"):
        assert job["params"].get(named) not in columns


@pytest.mark.parametrize("industry,model", sorted(MISSING))
def test_a_result_says_that_values_were_missing(industry, model):
    result = stored(industry, model)["result"]
    said = " ".join(result["assumptions"] + result["unknowns"])
    assert re.search(r"left out|[Bb]lank|filled by straight-line interpolation", said), said


# ── claim triage ──
def triage_auc(result):
    outputs = result["outputs"]
    return next(m["auc"] for m in outputs["metrics"] if m["model"] == outputs["model_used"])


def test_the_stored_claim_triage_is_only_moderately_accurate():
    result = stored("insurance", "claim_triage")["result"]
    assert 0.75 <= triage_auc(result) <= 0.82
    assert all(m["auc"] <= 0.82 for m in result["outputs"]["metrics"])
    assert result["outputs"]["model_used"] != "average" and result["outputs"]["scores"]


@pytest.mark.parametrize("seed", range(1, 8))
def test_claim_triage_stays_realistic_on_other_seeds(seed):
    result = solve(sample("insurance", "claim_triage", seed=seed))
    assert result["status"] == "succeeded"
    # A little wider than the stored sample's band: 600 test rows still leave room for chance.
    assert all(m["auc"] <= 0.84 for m in result["outputs"]["metrics"]), result["outputs"]["metrics"]
    assert 0.74 <= triage_auc(result) <= 0.835


# ── the energy stress test ──
def assert_meaningful_tail(result):
    outputs = result["outputs"]
    spread = outputs["base"]["percentiles"]
    assert outputs["metric"] == "reserve_margin" and spread["p50"] > 0
    assert spread["p95"] - spread["p5"] > 100
    interval = result["uncertainty"]["intervals"][0]
    assert interval["lower"] != interval["upper"] and (interval["lower"], interval["upper"]) != (0, 0)
    shortfall = next(t for t in outputs["thresholds"] if t["name"] == "shortfall")["probability"]
    assert 0 < shortfall < 0.1
    assert outputs["tail"]["side"] == "lower" and outputs["tail"]["conditional_mean"] < spread["p5"]
    assert outputs["tail"]["conditional_mean"] < 0.5 * spread["p50"]
    assert any(s["change_in_mean"] < -50 for s in outputs["scenarios"])


def test_the_stored_outage_stress_has_a_meaningful_tail():
    assert_meaningful_tail(stored("energy_utilities", "outage_stress")["result"])


@pytest.mark.parametrize("seed", range(1, 8))
def test_the_outage_stress_keeps_its_tail_on_other_seeds(seed):
    assert_meaningful_tail(solve(sample("energy_utilities", "outage_stress", seed=seed)))


# ── planted effects under noisier, incomplete data ──
@pytest.mark.parametrize("industry,model", sorted(EARLIER_WIDTH))
def test_a_planted_effect_stays_inside_an_honestly_wider_interval(industry, model):
    outputs = stored(industry, model)["result"]["outputs"]
    low, high = outputs["interval"]["low"], outputs["interval"]["high"]
    assert outputs["claim"] == "causal" and low <= PLANTED[(industry, model)] <= high
    assert high - low > 1.1 * EARLIER_WIDTH[(industry, model)]
    assert outputs["sample"]["left_out_incomplete"] > 0


# ── refusals ──
def test_the_refusals_cover_three_gates_in_three_industries():
    kinds = {read(p)["result"]["capability"] for p in REFUSED}
    industries = {read(p)["result"]["industry"] for p in REFUSED}
    assert kinds == {"predict", "causal", "forecast"} and len(industries) == 3 == len(REFUSED)


@pytest.mark.parametrize("path", REFUSED, ids=lambda p: p.stem)
def test_each_stored_refusal_is_what_the_gate_says_today(path):
    kept = read(path)
    industry, model = path.stem.split("__")
    job, result = refusal(industry, model), kept["result"]
    assert kept["label"] == LABEL and any(LABEL in a for a in result["assumptions"])
    assert result["status"] == "insufficient_data" and result["outputs"] == {}
    assert result["method"]["solver_status"] is None and result["comparison"] is None
    assert result["data_sufficiency"]["level"] == "insufficient" and result["unknowns"]
    assert result["inputs"]["dataset_hash"] == dataset_hash(job["dataset"])
    assert job["dataset"] == sample(industry, model)["dataset"][:REFUSALS[(industry, model)]]
    again = solve(job)
    assert (again["status"], again["unknowns"]) == (result["status"], result["unknowns"])
    assert "Nothing was estimated or planned" in " ".join(result["plain_summary"]["shows"])


@pytest.mark.parametrize("industry,model", sorted(REFUSALS))
@pytest.mark.parametrize("seed", [1, 2, 3])
def test_a_cut_down_dataset_is_refused_on_other_seeds_too(industry, model, seed):
    assert solve(refusal(industry, model, seed=seed))["status"] == "insufficient_data"


# ── long series ──
def watch_models(monkeypatch):
    seen = []
    real = models.statistical

    def watched(season, ets="ZZZ"):
        found = real(season, ets)

        def watch(model):
            def predict(history, horizon, levels):
                seen.append((len(history), ets))
                return model(history, horizon, levels)

            return predict

        return {name: watch(model) for name, model in found.items()}

    monkeypatch.setattr(models, "statistical", watched)
    return seen


def test_a_long_series_keeps_its_whole_history_but_fits_one_model_and_says_so(monkeypatch):
    monkeypatch.setattr(models, "LONG_SERIES", 100)
    seen = watch_models(monkeypatch)
    result = forecast(dated(seasonal(400, noise=1.0)), horizon=7)
    assert result["status"] == "succeeded" and {ets for _, ets in seen} == {"ANA"}
    assert max(length for length, _ in seen) == 400
    assert any("400 periods" in a and "no trend, additive season" in a for a in result["assumptions"])
    assert "auto_ets" in {row["model"] for row in result["outputs"]["comparison"]}


def test_a_long_series_with_a_season_too_long_to_model_gets_the_plain_model(monkeypatch):
    monkeypatch.setattr(models, "LONG_SERIES", 100)
    seen = watch_models(monkeypatch)
    result = forecast(dated(seasonal(400, noise=1.0)), horizon=7, season_length=52)
    assert result["status"] == "succeeded" and {ets for _, ets in seen} == {"ANN"}
    assert result["outputs"]["backtest"]["failed_models"] == {}


def test_a_series_inside_the_limit_searches_every_model(monkeypatch):
    seen = watch_models(monkeypatch)
    result = forecast(dated(seasonal(200, noise=1.0)), horizon=7)
    assert {ets for _, ets in seen} == {"ZZZ"}
    assert not any("one model" in a for a in result["assumptions"])


@pytest.mark.parametrize("length,season,model", [
    (4_000, 24, None), (4_001, 24, "ANA"), (20_000, 7, "ANA"), (20_000, 1, "ANN"), (20_000, 25, "ANN"),
    (20_000, 52, "ANN")])
def test_which_series_get_one_model(length, season, model):
    assert models.restricted(length, season) == model
