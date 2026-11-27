"""The comparison block: the simple rules, the three stances, the sensitivity runs and the contract that holds them."""
import copy

import pytest
from pydantic import ValidationError

from ordi.capabilities.allocate import baseline as allocate_rule
from ordi.capabilities.route import baseline as route_rule
from ordi.capabilities.schedule import baseline as schedule_rule
from ordi.core import changes, compare, packs, registry
from ordi.core.comparison import OPTIMISATION, STANCES
from ordi.core.schema import JobContext, ResultContract
from ordi.datasets.synthetic import SAMPLES, sample
from ordi.tests.problems import con, resource, shift, task
from ordi.tests.routing import depot, matrix, stop, vehicle


def context(capability, params, rows):
    return JobContext(job_id="b", capability=capability, industry="unit_test", params=params, dataset=rows)


def allocation(items, constraints, sense="maximize"):
    return context("allocate", {"objective": {"sense": sense, "field": "value"}, "constraints": constraints}, items)


def amounts(found):
    return {a["id"]: a["value"] for a in found["allocation"]}


def job_for(industry, model, seed=0):
    made = sample(industry, model, seed=seed)
    return {"id": f"compare-{industry}-{model}", "capability": made["capability"], "industry": industry,
            "params": made["params"], "dataset": made["dataset"]}


OPTIMISATION_SAMPLES = sorted(key for key in SAMPLES if sample(*key)["capability"] in OPTIMISATION)


# ── the simple rules, worked by hand ──
def test_proportional_split_gives_every_item_the_same_fraction_of_its_limit():
    items = [{"id": "a", "value": 3, "upper": 10}, {"id": "b", "value": 1, "upper": 30}]
    found = allocate_rule.solve(allocation(items, [con("budget", "<=", 10)]))
    assert found["rule"] == "proportional split" and found["status"] == "feasible"
    assert amounts(found) == pytest.approx({"a": 2.5, "b": 7.5}) and found["objective"] == pytest.approx(15)


def test_proportional_split_scales_the_over_represented_side_to_keep_a_share_rule():
    items = [{"id": "a", "value": 1, "upper": 10, "g": "x"}, {"id": "b", "value": 1, "upper": 10, "g": "y"}]
    floor = {"name": "x_floor", "kind": "share", "where": {"g": "x"}, "sense": ">=", "share": 0.8}
    found = allocate_rule.solve(allocation(items, [con("budget", "<=", 10), floor]))
    assert found["status"] == "feasible" and amounts(found) == pytest.approx({"a": 8, "b": 2})


def test_proportional_split_meets_a_total_that_must_be_equal():
    items = [{"id": n, "value": v, "upper": 0.5} for n, v in (("a", 1), ("b", 2), ("c", 3), ("d", 4))]
    found = allocate_rule.solve(allocation(items, [con("all", "==", 1)]))
    assert amounts(found) == pytest.approx(dict.fromkeys("abcd", 0.25)) and found["objective"] == pytest.approx(2.5)


def test_proportional_split_rounds_whole_numbers_down_inside_the_limits():
    items = [{"id": "a", "value": 1, "upper": 7, "type": "integer"},
             {"id": "b", "value": 1, "upper": 7, "type": "integer"}]
    found = allocate_rule.solve(allocation(items, [con("budget", "<=", 9)]))
    assert found["status"] == "feasible" and amounts(found) == {"a": 4, "b": 4}


def test_first_fit_takes_items_in_the_order_listed():
    items = [{"id": n, "value": v, "cost": c, "type": "binary"}
             for n, v, c in (("a", 1, 6), ("b", 9, 5), ("c", 2, 4))]
    found = allocate_rule.solve(allocation(items, [con("budget", "<=", 10, field="cost")]))
    assert found["rule"] == "first-fit" and amounts(found) == {"a": 1, "b": 0, "c": 1} and found["objective"] == 3


def test_a_rule_that_cannot_keep_a_constraint_says_so_and_gives_no_figure():
    items = [{"id": n, "value": 1, "cost": c, "type": "binary"} for n, c in (("a", 9), ("b", 5), ("c", 5))]
    found = allocate_rule.solve(allocation(items, [con("budget", "<=", 10, field="cost"), con("two", ">=", 2)]))
    assert (found["status"], found["objective"]) == ("incomplete", None)


def test_the_rule_is_not_applied_to_a_mix_it_does_not_describe():
    items = [{"id": "a", "value": 1, "type": "binary"}, {"id": "b", "value": 1, "upper": 4}]
    assert allocate_rule.solve(allocation(items, [con("c", "<=", 2)]))["status"] == "not_applicable"


def test_first_fit_roster_fills_skilled_shifts_first_then_the_first_listed_person():
    rows = [resource("ana", skills=["icu"], max_shifts=1), resource("bo", max_shifts=1),
            shift("day", 0, 8), shift("night", 20, 28, skill="icu")]
    found = schedule_rule.solve(context("schedule", {"problem": "rostering"}, rows))
    assert found["status"] == "feasible"
    assert {(a["demand"], a["resource"]) for a in found["assignments"]} == {("night", "ana"), ("day", "bo")}


def test_first_fit_roster_reports_what_it_could_not_cover():
    rows = [resource("ana", max_shifts=1), resource("bo", max_shifts=1, available=[[0, 8]]),
            shift("early", 0, 8), shift("late", 20, 28)]
    found = schedule_rule.solve(context("schedule", {"problem": "rostering"}, rows))
    assert (found["status"], found["unmet"], found["objective"]) == ("incomplete", 1, None)
    solved = registry.run({"id": "r", "capability": "schedule", "industry": "unit_test",
                           "params": {"problem": "rostering"}, "dataset": rows})
    assert solved["status"] == "succeeded"          # the same rules can be met; the simple rule just does not


def test_first_fit_jobs_go_to_whichever_resource_can_start_them_soonest():
    rows = [resource("m1"), resource("m2"), task("a", 10, release=0), task("b", 5, release=0),
            task("c", 4, release=1, due=8)]
    found = schedule_rule.solve(context("schedule", {"problem": "intervals"}, rows))
    placed = {a["demand"]: (a["resource"], a["start"]) for a in found["assignments"]}
    assert placed == {"a": ("m1", 0), "b": ("m2", 0), "c": ("m2", 5)}
    assert found["objective"] == 1            # "c" finishes at 9, one minute after its due time


def test_first_fit_jobs_wait_for_the_jobs_they_follow_and_for_the_resource_to_be_open():
    rows = [resource("m1", available=[[0, 6], [20, 60]]), task("second", 5, after=["first"]), task("first", 5)]
    found = schedule_rule.solve(context("schedule", {"problem": "intervals", "horizon": 60}, rows))
    assert [(a["demand"], a["start"]) for a in found["assignments"]] == [("first", 0), ("second", 20)]


def test_nearest_neighbour_visits_the_closest_reachable_stop_next():
    table = matrix({"hub": (0, 0), "far": (0, 30), "near": (0, 10), "middle": (0, 20)})
    rows = [depot(), vehicle("v", 10), stop("far"), stop("near"), stop("middle")]
    found = route_rule.solve(context("route", {"matrix": table}, rows))
    assert [s["stop"] for s in found["plan"]["routes"][0]["stops"]] == ["near", "middle", "far"]
    assert found["status"] == "feasible" and found["objective"] == found["plan"]["totals"]["objective"]


def test_nearest_neighbour_reports_required_stops_it_leaves_behind():
    table = matrix({"hub": (0, 0), "a": (0, 10), "b": (0, 20)})
    rows = [depot(), vehicle("v", 1), stop("a"), stop("b")]
    found = route_rule.solve(context("route", {"matrix": table}, rows))
    assert (found["status"], found["unmet"], found["objective"]) == ("incomplete", 1, None)


# ── changes ──
def test_a_change_leaves_the_inputs_given_untouched_and_counts_what_moved():
    params = {"speed_kmh": 30, "constraints": [{"name": "budget", "rhs": 100}]}
    rows = [{"type": "stop", "service_time": 10}, {"type": "vehicle", "capacity": 4}]
    kept = copy.deepcopy((params, rows))
    new_params, new_rows, done = changes.apply(
        params, rows, {"part": "rows", "field": "service_time", "where": {"type": "stop"}}, "scale", 1.15)
    assert new_rows[0]["service_time"] == 12 and done["values_changed"] == 1        # 11.5 rounds half up
    assert (params, rows) == kept and new_params == params
    budget = {"part": "constraints", "field": "rhs", "where": {"name": "budget"}}
    assert changes.apply(params, rows, budget, "scale", 0.85)[0]["constraints"][0]["rhs"] == 85
    speed = {"part": "params", "field": "speed_kmh"}
    assert changes.apply(params, rows, speed, "scale", 0.85)[0]["speed_kmh"] == 25.5


def test_a_change_scales_every_weight_of_a_table_and_adds_to_whole_numbers():
    rows = [{"type": "resource", "max_shifts": 5, "preferences": {"a": 2, "b": -1}}]
    scaled = changes.apply({}, rows, {"part": "rows", "field": "preferences"}, "scale", 1.1)[1]
    assert scaled[0]["preferences"] == pytest.approx({"a": 2.2, "b": -1.1})
    fewer = changes.apply({}, rows, {"part": "rows", "field": "max_shifts"}, "add", -1)[1]
    assert fewer[0]["max_shifts"] == 4


@pytest.mark.parametrize("target", [
    {"part": "rows", "field": "no_such_field"}, {"part": "params", "field": "constraints.min_rest"},
    {"part": "constraints", "field": "rhs", "where": {"name": "absent"}}])
def test_a_change_that_names_nothing_is_an_error(target):
    with pytest.raises(ValueError, match="names nothing"):
        changes.apply({"constraints": []}, [{"id": "a"}], target, "scale", 1.1)


# ── packs ──
@pytest.mark.parametrize("industry", packs.names())
def test_every_pack_defines_the_three_stances_for_every_optimisation_model(industry):
    pack = packs.load(industry)
    models = {m.name for m in pack.decision_models if m.capability in OPTIMISATION}
    assert models, industry
    conservative, balanced, aggressive = pack.stances
    assert tuple(s.name for s in pack.stances) == STANCES == ("conservative", "balanced", "aggressive")
    assert balanced.changes == {}
    assert set(conservative.changes) == set(aggressive.changes) == set(pack.sensitivity) == models
    assert all(conservative.changes[m] and aggressive.changes[m] and pack.sensitivity[m] for m in models)
    assert all(conservative.changes[m] != aggressive.changes[m] for m in models)
    assert set(conservative.descriptions) == set(aggressive.descriptions) == models
    assert all(conservative.describe(m) != aggressive.describe(m) for m in models)
    assert all(balanced.describe(m) == balanced.description for m in models)
    for m in models:                     # each sentence is about its own model
        travels = "travel" in (conservative.describe(m) + aggressive.describe(m)).lower()
        assert travels == (pack.model_for(next(x.capability for x in pack.decision_models if x.name == m),
                                          m).capability == "route"), m
    for m in models:
        names = [i.name for i in pack.sensitivity[m]]
        assert len(names) == len(set(names))


@pytest.mark.parametrize("industry,model", OPTIMISATION_SAMPLES)
@pytest.mark.parametrize("seed", [0, 3])
def test_every_pack_change_names_something_in_its_sample(industry, model, seed):
    job, pack = job_for(industry, model, seed), packs.load(industry)
    for stance in (pack.stances[0], pack.stances[2]):
        moved = 0
        for change in stance.changes[model]:
            moved += changes.apply(job["params"], job["dataset"], change.target(), *change.operation())[2][
                "values_changed"]
        assert moved, (stance.name, model)
    for item in pack.sensitivity[model]:
        target = item.target()
        if target["where"].get("id") == compare.LARGEST:
            target["where"]["id"] = job["dataset"][0]["id"]
        changes.apply(job["params"], job["dataset"], target, "scale", 1.1)


@pytest.mark.parametrize("damage", [
    lambda p: p["stances"].reverse(),
    lambda p: p["stances"].pop(),
    lambda p: p["stances"][1].update(changes={"stock_budget": [{"part": "rows", "field": "upper", "scale": 2}]}),
    lambda p: p["stances"][0]["changes"]["stock_budget"][0].update(add=1),
    lambda p: p["stances"][0]["changes"]["stock_budget"][0].pop("scale"),
    lambda p: p["stances"][0]["descriptions"].pop("stock_budget"),
    lambda p: p["stances"][2]["descriptions"].update(other="A model it does not change."),
])
def test_a_pack_with_malformed_stances_is_refused(damage):
    raw = packs.load("ecommerce_retail").model_dump(by_alias=True, exclude_none=True)
    packs.Pack.model_validate(raw)
    damage(raw)
    with pytest.raises(ValidationError):
        packs.Pack.model_validate(raw)


# ── a whole comparison, made by the engines ──
@pytest.fixture(scope="module")
def stock():
    job = job_for("ecommerce_retail", "stock_budget")
    return job, compare.attach(job, registry.run(job))


def test_the_comparison_holds_the_baseline_the_stances_and_the_sensitivity(stock):
    job, result = stock
    block = result["comparison"]
    assert block["dataset_hash"] == result["inputs"]["dataset_hash"] and block["items_total"] == 18
    base = block["baseline"]
    own = result["outputs"]["objective"]["value"]
    assert base["label"] == "vs a simple rule" and base["status"] == "feasible"
    assert base["ordi_objective"] == own and base["improvement"] == pytest.approx(own - base["baseline_objective"])
    assert base["improvement"] > 0 and base["computed_by"] == "ordi.capabilities.allocate.baseline"
    assert base["checked_by"] == "ordi.capabilities.allocate.check"
    conservative, balanced, aggressive = block["stances"]
    assert balanced["changes"] == [] and balanced["run"]["objective"] == own
    assert balanced["run"]["plan_changed"] is False
    assert conservative["run"]["objective"] < own < aggressive["run"]["objective"]
    sensitivity = block["sensitivity"]
    assert sensitivity["step_percent"] == 10 and sensitivity["runs"] == 2 * sensitivity["inputs_count"] == 8
    assert sensitivity["objective_low"] <= own <= sensitivity["objective_high"]
    assert sensitivity["plan_changes"] is True


def test_the_rule_obeys_the_constraints_the_solver_was_given(stock):
    job, result = stock
    found = allocate_rule.solve(JobContext(job_id="b", capability="allocate", industry=job["industry"],
                                           params=job["params"], dataset=job["dataset"]))
    chosen, rows = amounts(found), job["dataset"]
    for c in job["params"]["constraints"]:
        if c.get("kind") == "share":
            part = sum(r["unit_cost"] * chosen[r["id"]] for r in rows if r["category"] == "apparel")
            assert part <= c["share"] * sum(r["unit_cost"] * chosen[r["id"]] for r in rows) + 1e-6
        else:
            assert sum(r[c["field"]] * chosen[r["id"]] for r in rows) <= c["rhs"] + 1e-6
    assert found["objective"] == pytest.approx(result["comparison"]["baseline"]["baseline_objective"])


def test_a_sensitivity_figure_is_a_real_solve_of_the_changed_inputs(stock):
    job, result = stock
    first = result["comparison"]["sensitivity"]["inputs"][0]
    assert first["name"] == "purchase budget"
    params, rows, _ = changes.apply(job["params"], job["dataset"], packs.load(job["industry"]).sensitivity[
        "stock_budget"][0].target(), "scale", 0.9)
    again = registry.run({**job, "params": params, "dataset": rows})
    assert first["down"]["run"]["objective"] == again["outputs"]["objective"]["value"]
    assert first["down"]["changes"][0]["amount"] == 0.9


def test_the_same_job_gives_the_same_comparison(stock):
    job, result = stock
    assert compare.attach(job, registry.run(job)) == result


def test_a_step_that_rounds_away_is_not_solved_and_is_counted():
    job = job_for("healthcare_operations", "nurse_roster")
    job["params"] = {**job["params"], "constraints": {"min_rest": 1}}
    block = compare.attach(job, registry.run(job))["comparison"]
    rest = next(i for i in block["sensitivity"]["inputs"] if i["name"] == "minimum rest hours")
    assert rest["down"]["run"]["status"] == rest["up"]["run"]["status"] == "not_applied"
    assert block["sensitivity"]["not_applied_runs"] == 2


def test_only_a_succeeded_optimisation_is_compared():
    forecast = job_for("ecommerce_retail", "demand_forecast")
    result = registry.run(forecast)
    assert compare.attach(forecast, result) is result and result["comparison"] is None
    impossible = job_for("ecommerce_retail", "stock_budget")
    impossible["params"] = {**impossible["params"], "constraints": [con("a", "<=", 1), con("b", ">=", 2)]}
    result = registry.run(impossible)
    assert result["status"] == "infeasible" and compare.attach(impossible, result)["comparison"] is None


def test_a_pack_without_settings_for_a_model_cannot_be_compared():
    job = job_for("ecommerce_retail", "stock_budget")
    result = registry.run(job)
    with pytest.raises(ValueError, match="no comparison"):
        compare.attach({**job, "params": {**job["params"], "model": "other"}}, result)


def test_swapping_two_identical_vehicles_is_not_a_different_plan():
    def routes(first, second):
        return {"unserved": [], "routes": [
            {"vehicle": first, "start_depot": "hub", "stops": [{"stop": "a"}, {"stop": "b"}]},
            {"vehicle": second, "start_depot": "hub", "stops": [{"stop": "c"}]}]}

    one, two = compare.plan_of("route", routes("v1", "v2")), compare.plan_of("route", routes("v2", "v1"))
    assert compare.items_changed("route", one, two) == 0
    moved = compare.plan_of("route", {"unserved": [{"stop": "c"}], "routes": routes("v1", "v2")["routes"][:1]})
    assert compare.items_changed("route", one, moved) == 1


# ── the contract ──
def test_a_result_stored_before_the_new_blocks_is_still_valid(stock):
    old = {k: v for k, v in stock[1].items() if k not in ("comparison", "plain_summary")}
    validated = ResultContract.model_validate(old)
    assert validated.comparison is None and validated.plain_summary is None


def set_path(value, *path):
    def apply(result):
        node = result["comparison"]
        for key in path[:-1]:
            node = node[key]
        node[path[-1]] = value

    return apply


@pytest.mark.parametrize("damage,message", [
    (set_path("vs your current process", "baseline", "label"), "vs a simple rule|current process"),
    (set_path(1.0, "baseline", "improvement"), "improvement"),
    (set_path(1.0, "baseline", "ordi_objective"), "improvement|objective"),
    (set_path(99.0, "baseline", "improvement_percent"), "percentage"),
    (set_path("incomplete", "baseline", "status"), "carries no objective"),
    (set_path(3, "sensitivity", "changed_runs"), "counts|plan_changes"),
    (set_path(0.0, "sensitivity", "objective_high"), "range"),
    (set_path("other", "dataset_hash"), "other data"),
    (set_path(False, "stances", 1, "run", "plan_changed"), None),
    (set_path(True, "stances", 1, "run", "plan_changed"), "disagrees"),
    (lambda r: r["comparison"]["stances"].reverse(), "stances"),
    (set_path("This raises sales because of price.", "stances", 0, "description"), "causal wording"),
    (set_path("Better than your current process.", "stances", 0, "description"), "simple rule"),
    (set_path(float("nan"), "baseline", "ordi_objective"), "finite|improvement|objective"),
])
def test_the_contract_refuses_a_comparison_that_does_not_hold_together(stock, damage, message):
    result = {**copy.deepcopy(stock[1]), "plain_summary": None}
    ResultContract.model_validate(result)
    damage(result)
    if message is None:                      # the control: a value it already holds changes nothing
        ResultContract.model_validate(result)
        return
    with pytest.raises(ValidationError, match=message):
        ResultContract.model_validate(result)


def test_a_comparison_belongs_to_an_optimisation_only(stock):
    result = {**copy.deepcopy(stock[1]), "plain_summary": None, "capability": "simulate"}
    with pytest.raises(ValidationError, match="allocation, schedule or route"):
        ResultContract.model_validate(result)
