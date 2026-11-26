"""predict: tabular propensity and regression with time-split validation and a leakage guard."""
import copy
import random
import sys

import numpy as np
import pytest

from ordi.core import explain_guard
from ordi.core.errors import InputError, SolutionRejected
from ordi.core.schema import ResultContract
from ordi.tests.tabular import (bumpy_numbers, counted, day, interaction, linear_numbers, predict, pure_noise)


def assert_explained(result):
    ResultContract.model_validate(result)
    assert result["explanation"]
    assert explain_guard.problems(result["explanation"], result) == []


@pytest.fixture(scope="module")
def signal():
    return predict(interaction())


# ── the happy path ──
def test_it_learns_a_planted_pattern_and_reports_validation(signal):
    assert signal["status"] == "succeeded", signal
    outputs = signal["outputs"]
    assert outputs["model_used"] == "xgboost" and signal["fallback_used"] is False
    assert signal["method"]["solver_status"] == "validated_on_time_split"
    scores = {m["model"]: m for m in outputs["metrics"]}
    assert set(scores) == {"xgboost", "linear", "average"}
    for row in scores.values():
        assert {"auc", "pr_auc", "log_loss", "brier"} <= set(row)
    assert scores["xgboost"]["auc"] > 0.85 > scores["linear"]["auc"]
    assert scores["average"]["auc"] == 0.5
    assert [d["feature"] for d in outputs["drivers"][:2]] in (["a", "b"], ["b", "a"])
    assert sum(d["share"] for d in outputs["drivers"]) == pytest.approx(1, abs=1e-4)
    assert outputs["calibration"] and sum(c["rows"] for c in outputs["calibration"]) == outputs["split"]["test"]["rows"]
    assert 0 <= outputs["expected_calibration_error"] <= 1
    assert signal["provenance"] == "model_generated"
    assert any("cause" in u.lower() for u in signal["unknowns"])
    assert_explained(signal)


def test_rows_without_an_outcome_are_scored_as_estimates(signal):
    outputs = signal["outputs"]
    assert outputs["scores_total"] == outputs["scores_listed"] == len(outputs["scores"]) == 20
    values = [s["estimated_probability"] for s in outputs["scores"]]
    assert values == sorted(values, reverse=True) and all(0 <= v <= 1 for v in values)
    assert {s["id"] for s in outputs["scores"]} == {f"r{i:05d}" for i in range(900, 920)}


def test_the_uncertainty_is_a_seeded_resample_of_the_later_period(signal):
    uncertainty = signal["uncertainty"]
    assert uncertainty["n_samples"] == 200 and uncertainty["seed"] == 0
    interval = next(i for i in uncertainty["intervals"] if i["quantity"] == "test AUC")
    auc = next(m for m in signal["outputs"]["metrics"] if m["model"] == "xgboost")["auc"]
    assert interval["lo"] <= auc <= interval["hi"] and interval["level"] == 90


def test_the_same_seed_gives_the_same_result_whatever_the_row_order(signal):
    shuffled = interaction()
    random.Random(5).shuffle(shuffled)
    again = predict(shuffled)
    assert again["outputs"] == signal["outputs"] and again["uncertainty"] == signal["uncertainty"]


def test_the_scored_list_is_capped():
    rows = interaction(n=900, unlabelled=1300)
    outputs = predict(rows)["outputs"]
    assert outputs["scores_total"] == 1300 and outputs["scores_listed"] == len(outputs["scores"]) == 1000


# ── time split: future rows never train ──
def test_the_split_is_in_time_order_and_never_divides_a_period():
    from ordi.capabilities.predict import inputs

    times = np.array([i // 7 for i in range(900)], dtype=float)
    random.Random(1).shuffle(times)
    split = inputs.time_split(times)
    train, tune, test = (times[split[k]] for k in ("train", "tuning", "test"))
    assert train.max() < tune.min() and tune.max() < test.min()
    assert len(train) + len(tune) + len(test) == 900
    assert 0.5 < len(train) / 900 < 0.7 and 0.1 < len(test) / 900 < 0.3


def test_the_result_states_a_split_that_moves_forward_in_time(signal):
    split = signal["outputs"]["split"]
    assert split["train"]["to"] < split["tuning"]["from"] <= split["tuning"]["to"] < split["test"]["from"]
    assert sum(split[k]["rows"] for k in ("train", "tuning", "test")) == 900


def test_nothing_from_the_later_period_reaches_the_training_calls(monkeypatch):
    from ordi.capabilities.predict import models

    rows = interaction()
    for i, row in enumerate(rows):
        row["position"] = i                      # carried as a feature, so every training matrix shows its rows
    seen = []
    real = models.fit

    def spy(name, task, x_train, y_train, x_tune, y_tune, seed, columns):
        k = columns.index("position")
        seen.append((name, x_train[:, k].max(), x_tune[:, k].min(), x_tune[:, k].max()))
        return real(name, task, x_train, y_train, x_tune, y_tune, seed, columns)

    monkeypatch.setattr(models, "fit", spy)
    result = predict(rows)
    first_test = 720                             # 900 labelled rows, the latest fifth held out
    assert {name for name, *_ in seen} == {"xgboost", "linear", "average"}
    for name, train_max, tune_min, tune_max in seen:
        assert train_max < tune_min and tune_max < first_test, name
    assert result["outputs"]["split"]["test"]["rows"] == 180


def test_changing_the_later_period_cannot_change_the_model(signal):
    rows = interaction()
    for row in rows[720:900]:                    # rewrite the whole held-out period
        row.update(churned=1 - row["churned"], a=row["a"] * 50, plan="brand-new-plan")
    changed = predict(rows)
    assert changed["outputs"]["scores"] == signal["outputs"]["scores"]
    assert changed["outputs"]["selection"] == signal["outputs"]["selection"]
    assert changed["outputs"]["features_used"] == signal["outputs"]["features_used"]
    assert changed["outputs"]["metrics"] != signal["outputs"]["metrics"]


def test_a_label_horizon_keeps_unsettled_outcomes_out_of_training():
    plain = predict(interaction())["outputs"]["split"]
    gapped = predict(interaction(), label_horizon_days=10)
    split = gapped["outputs"]["split"]
    assert split["embargo_rows"] == 40 and plain["embargo_rows"] == 0
    assert split["train"]["rows"] == plain["train"]["rows"] - 20
    assert split["test"] == plain["test"]


def test_without_a_label_horizon_the_assumption_is_stated(signal):
    assert any("label_horizon_days" in a for a in signal["assumptions"])


# ── refusals ──
def assert_refused(result, *words):
    assert result["status"] == "insufficient_data", result["status"]
    assert result["outputs"] == {} and result["data_sufficiency"]["level"] == "insufficient"
    assert result["method"]["solver_status"] is None
    for word in words:
        assert any(word in u for u in result["unknowns"]), (word, result["unknowns"])
    assert_explained(result)


def test_fewer_than_500_labelled_rows_are_refused():
    assert_refused(predict(counted(499, 100)), "500", "499")


def test_fewer_than_30_positives_are_refused():
    assert_refused(predict(counted(800, 29)), "30", "29")


def test_fewer_than_30_negatives_are_refused():
    assert_refused(predict(counted(600, 580)), "30", "negative")


def test_one_class_data_is_refused():
    for value in (0, 1):
        rows = counted(700, 0)
        for row in rows:
            row["churned"] = value
        assert_refused(predict(rows), "30")


def test_exactly_the_minimum_is_accepted():
    rows = counted(500, 30)
    assert predict(rows)["status"] == "succeeded"


def test_unlabelled_rows_do_not_count_towards_the_minimum():
    rows = counted(499, 100) + [{"id": f"u{i}", "date": day(i), "a": 0.1, "b": 0.2, "churned": None}
                                for i in range(500)]
    assert_refused(predict(rows), "499")


def test_fewer_than_two_usable_features_are_refused():
    rows = [{"id": r["id"], "date": r["date"], "a": r["a"], "same": 1, "churned": r["churned"]}
            for r in counted(600, 100)]
    assert_refused(predict(rows), "feature")


def test_positives_missing_from_the_latest_period_are_refused():
    rows = counted(600, 0)
    for row in rows[:200]:
        row["churned"] = 1
    assert_refused(predict(rows), "latest")


def test_too_few_time_periods_are_refused():
    rows = counted(600, 100)
    for i, row in enumerate(rows):
        row["date"] = "2024-01-01" if i % 2 else "2024-01-02"
    assert_refused(predict(rows), "time")


def test_a_job_with_nothing_in_it_says_what_to_send():
    from ordi.tests.problems import run

    assert_refused(run("predict"), "params.target", "params.time_field")


def test_a_short_regression_table_is_refused():
    assert_refused(predict(linear_numbers(n=200), target="delay"), "500")


def test_a_constant_outcome_is_refused():
    rows = linear_numbers()
    for row in rows[:900]:
        row["delay"] = 4.0
    assert_refused(predict(rows, target="delay", task="regression"), "differ")


@pytest.mark.parametrize("change,params", [
    (lambda r: r[3].update(date="soon"), {}),
    (lambda r: r[3].update(date=None), {}),
    (lambda r: r[3].update(churned=2), {"task": "classification"}),
    (lambda r: r[3].update(a=float("nan")), {}),
    (lambda r: r[3].update(a={"nested": 1}), {}),
    (lambda r: r[3].update(id=r[4]["id"]), {}),
    (lambda r: None, {"task": "ranking"}),
    (lambda r: None, {"features": ["ghost"]}),
    (lambda r: None, {"features": ["churned"]}),
    (lambda r: None, {"features": "a"}),
    (lambda r: None, {"label_horizon_days": -1}),
    (lambda r: None, {"mode": "guess"}),
])
def test_unusable_input_is_refused_as_an_error(change, params):
    rows = interaction()
    change(rows)
    with pytest.raises(InputError):
        predict(rows, **params)


def test_text_outcomes_need_the_positive_value():
    rows = interaction()
    for row in rows[:900]:
        row["churned"] = "left" if row["churned"] else "stayed"
    with pytest.raises(InputError, match="positive_value"):
        predict(rows)
    assert predict(rows, positive_value="left")["status"] == "succeeded"


# ── leakage ──
def leaky(column, value, rows=None):
    rows = rows or interaction()
    for i, row in enumerate(rows):
        row[column] = value(i, row)
    return rows


def rejected(result):
    return {c["column"]: c["reason"] for c in result["outputs"]["leakage"]["rejected"]}


@pytest.mark.parametrize("column,value,reason", [
    ("copy", lambda i, r: r["churned"], "identical"),
    ("refund", lambda i, r: None if r["churned"] is None else r["churned"] * 100 + (i % 13) / 100, "almost perfectly"),
    ("inverse", lambda i, r: None if r["churned"] is None else -r["churned"] * 7.5, "almost perfectly"),
    ("exit_survey", lambda i, r: 3 if r["churned"] else None, "blank"),
    ("status", lambda i, r: "gone" if r["churned"] else "here", "almost perfectly"),
    ("closed_on", lambda i, r: "2030-01-01" if r["churned"] else None, "later than"),
])
def test_a_column_that_gives_the_outcome_away_is_rejected(signal, column, value, reason):
    result = predict(leaky(column, value))
    assert reason in rejected(result)[column]
    assert column not in result["outputs"]["features_used"]
    assert result["outputs"]["scores"] == signal["outputs"]["scores"]            # it had no influence at all
    assert any(column in u for u in result["unknowns"])
    assert f"“{column}”" in result["explanation"]
    assert_explained(result)


def test_a_later_date_is_rejected_even_when_it_says_nothing_about_the_outcome():
    rows = leaky("reviewed_on", lambda i, r: "2031-05-05" if i % 3 else None)
    assert "later than" in rejected(predict(rows))["reviewed_on"]


def test_a_declared_column_is_rejected():
    result = predict(interaction(), leakage_columns=["noise"])
    assert "declared" in rejected(result)["noise"]


def test_a_name_that_resembles_the_outcome_is_flagged_not_silently_used():
    rows = leaky("previous_churn_count", lambda i, r: i % 4)
    result = predict(rows)
    flagged = {c["column"]: c["reason"] for c in result["outputs"]["leakage"]["flagged"]}
    assert "name" in flagged["previous_churn_count"]
    assert "previous_churn_count" in result["outputs"]["features_used"]
    assert result["data_sufficiency"]["level"] == "limited"
    assert any("previous_churn_count" in u for u in result["unknowns"])


def test_a_confirmed_column_is_used_but_stays_flagged():
    value = lambda i, r: None if r["churned"] is None else r["churned"] + (i % 5) / 100     # noqa: E731
    result = predict(leaky("risk_flag", value), allow_columns=["risk_flag"])
    assert "risk_flag" in result["outputs"]["features_used"]
    assert any(c["column"] == "risk_flag" for c in result["outputs"]["leakage"]["flagged"])
    assert result["data_sufficiency"]["level"] == "limited"


def test_a_copy_of_the_outcome_cannot_be_confirmed():
    result = predict(leaky("copy", lambda i, r: r["churned"]), allow_columns=["copy"])
    assert "identical" in rejected(result)["copy"]


def test_identifiers_dates_and_free_text_are_not_features():
    rows = leaky("note", lambda i, r: f"free text {i}")
    for i, row in enumerate(rows):
        row["opened_on"] = day(max(i - 50, 0))
    outputs = predict(rows)["outputs"]
    left_out = {c["column"]: c["reason"] for c in outputs["excluded"]}
    assert set(left_out) == {"note", "opened_on"}
    assert not {"id", "date", "churned", "note", "opened_on"} & set(outputs["features_used"])


def test_leakage_rejections_that_leave_too_little_refuse_the_model():
    rows = [{"id": r["id"], "date": r["date"], "a": r["a"], "copy": r["churned"], "churned": r["churned"]}
            for r in counted(600, 100)]
    assert_refused(predict(rows), "copy", "feature")


# ── fallbacks ──
def test_without_xgboost_a_baseline_is_returned_and_said(monkeypatch):
    monkeypatch.setitem(sys.modules, "xgboost", None)               # `import xgboost` now raises
    rows = linear_numbers()
    result = predict(rows, target="delay")
    outputs = result["outputs"]
    assert result["status"] == "succeeded" and result["fallback_used"] is True
    assert outputs["model_used"] == "linear" and "XGBoost" in outputs["fallback_reason"]
    assert outputs["fallback_reason"] in result["unknowns"]
    assert [m["model"] for m in outputs["metrics"]] == ["linear", "average"]
    assert result["method"]["name"] == "ordi-linear-baseline"
    assert_explained(result)


def test_a_baseline_that_does_better_is_returned_instead():
    result = predict(linear_numbers(), target="delay")
    assert result["outputs"]["model_used"] == "linear" and result["fallback_used"] is True
    assert "did not beat" in result["outputs"]["fallback_reason"]
    assert_explained(result)


def test_noise_gives_no_scores_and_says_no_pattern_was_found():
    result = predict(pure_noise(seed=2))
    outputs = result["outputs"]
    assert outputs["model_used"] == "average" and result["fallback_used"] is True
    assert outputs["scores"] == [] and outputs["drivers"] == []
    assert result["data_sufficiency"]["level"] == "limited"
    assert_explained(result)


# ── regression ──
def test_regression_reports_errors_baselines_and_intervals():
    result = predict(bumpy_numbers(), target="delay")
    outputs = result["outputs"]
    assert outputs["task"] == "regression" and outputs["model_used"] == "xgboost"
    scores = {m["model"]: m for m in outputs["metrics"]}
    assert {"mae", "rmse", "r2"} <= set(scores["xgboost"])
    assert scores["xgboost"]["rmse"] < scores["linear"]["rmse"]
    assert outputs["interval_coverage"]["level"] == 80 and 0.6 <= outputs["interval_coverage"]["observed"] <= 1
    for row in outputs["scores"]:
        assert row["lo"] <= row["estimate"] <= row["hi"]
    assert any(i["quantity"] == "test MAE" for i in result["uncertainty"]["intervals"])
    assert_explained(result)


def test_missing_feature_values_are_allowed():
    rows = interaction()
    for row in rows[::9]:
        row["a"] = None
        row["plan"] = None
    assert predict(rows)["status"] == "succeeded"


# ── description instead of a model ──
def test_describe_mode_segments_without_fitting_anything():
    rows = counted(120, 20)
    for i, row in enumerate(rows):
        row["plan"] = "basic" if i % 2 else "pro"
    result = predict(rows, mode="describe")
    assert result["status"] == "succeeded" and result["fallback_used"] is True
    assert result["method"]["solver_status"] == "descriptive_only"
    outputs = result["outputs"]
    assert "scores" not in outputs and "metrics" not in outputs
    plans = [s for s in outputs["segments"] if s["column"] == "plan"]
    assert sum(s["rows"] for s in plans) == 120
    assert result["data_sufficiency"]["level"] == "limited"
    assert "No model was fitted" in result["explanation"]
    assert_explained(result)


def test_a_refusal_points_to_the_description_mode():
    assert_refused(predict(counted(100, 10)), "describe")


# ── metrics, checker, explanation ──
def test_the_metrics_match_hand_calculations():
    from ordi.capabilities.predict import metrics

    y = np.array([1, 0, 1, 0, 0.0])
    p = np.array([0.9, 0.8, 0.7, 0.7, 0.1])
    assert metrics.auc(y, p) == pytest.approx((3 + 1.5) / 6, abs=1e-12)      # pairs won by each positive
    # thresholds 0.9, 0.8, 0.7, 0.1: precision 1, 1/2, 2/4 at recall 1/2, 1/2, 1
    assert metrics.average_precision(y, p) == pytest.approx(0.5 * 1 + 0.5 * 0.5, abs=1e-12)
    assert metrics.brier(y, p) == pytest.approx(np.mean((p - y) ** 2))
    assert metrics.log_loss(np.array([1.0, 0.0]), np.array([0.5, 0.5])) == pytest.approx(np.log(2))


def test_auc_counts_ties_as_half():
    from ordi.capabilities.predict import metrics

    assert metrics.auc(np.array([1.0, 0.0]), np.array([0.4, 0.4])) == 0.5
    assert metrics.auc(np.array([1.0, 0.0, 1.0, 0.0]), np.array([0.9, 0.1, 0.8, 0.2])) == 1.0


@pytest.mark.parametrize("tamper,expected", [
    (lambda o: o["split"]["train"].update(to="2099-01-01"), "time"),
    (lambda o: o["scores"][0].update(estimated_probability=1.5), "probability"),
    (lambda o: o["leakage"]["rejected"].append({"column": "a", "reason": "x"}), "rejected"),
    (lambda o: o["drivers"].append({"feature": "ghost", "share": 0}), "driver"),
    (lambda o: o["metrics"][0].update(auc=1.2), "metric"),
    (lambda o: o.update(model_used="average"), "scores"),
    (lambda o: o.update(scores_total=1), "scores"),
])
def test_the_checker_catches_a_tampered_result(signal, tamper, expected):
    from ordi.capabilities.predict import check

    outputs = copy.deepcopy(signal["outputs"])
    assert check.violations(outputs) == []
    tamper(outputs)
    assert any(expected in v for v in check.violations(outputs)), check.violations(outputs)


def test_a_rejected_result_fails_the_job(monkeypatch):
    from ordi.capabilities.predict import check

    monkeypatch.setattr(check, "violations", lambda *a: ["bad"])
    with pytest.raises(SolutionRejected):
        predict(interaction())


def test_predict_is_always_model_generated(signal):
    broken = {**signal, "provenance": "measured"}
    with pytest.raises(ValueError, match="model_generated"):
        ResultContract.model_validate(broken)


def test_the_explanation_does_not_claim_causes(signal):
    text = signal["explanation"].lower()
    assert "not what causes" in text
    for word in ("drives", "because of", "leads to", "impact of"):
        assert word not in text
