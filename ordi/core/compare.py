"""Compare an optimisation result with a simple rule, with the pack's three stances, and with itself under changed
inputs. Every figure is a real solve by the same capability that made the result.

    result = compare.attach(job, registry.run(job))

This is called when the stored demo samples are built. The worker does not call it: it multiplies the solving time of
one job by about ten, which the job time limit does not allow for.
"""
from __future__ import annotations

from typing import Any, Optional

from ordi.core import changes, packs, summary
from ordi.core.comparison import OPTIMISATION, SIMPLE_RULE_LABEL, STANCES, STEP_PERCENT, close, objective_of
from ordi.core.errors import InputError
from ordi.core.schema import ResultContract

LARGEST = "$largest"          # in a pack: the item with the largest value of the field times the amount allocated


def plan_of(capability: str, outputs: dict) -> dict[str, Any]:
    """The recommended plan as one entry per item, task, shift or stop, so two plans can be compared."""
    if capability == "allocate":
        return {a["id"]: a["value"] for a in outputs["allocation"]}
    if capability == "schedule":
        held: dict[str, list] = {}
        for a in outputs["assignments"]:
            held.setdefault(a["demand"], []).append((a["resource"], a["start"]))
        return {demand: sorted(found, key=str) for demand, found in held.items()}
    # A stop's place is the stop or depot before it, so swapping two identical vehicles is not a different plan.
    places: dict[str, Any] = {u["stop"]: None for u in outputs["unserved"]}
    for route in outputs["routes"]:
        previous = route["start_depot"]
        for visit in route["stops"]:
            places[visit["stop"]] = previous
            previous = visit["stop"]
    return places


def items_changed(capability: str, base: dict, other: dict) -> int:
    names = set(base) | set(other)
    if capability == "allocate":
        return sum(not close(base.get(n, 0.0), other.get(n, 0.0)) for n in names)
    return sum(base.get(n) != other.get(n) for n in names)


def _items_total(capability: str, rows: list[dict]) -> int:
    if capability == "allocate":
        return len(rows)
    wanted = ("shift", "task") if capability == "schedule" else ("stop",)
    return sum(r.get("type") in wanted for r in rows)


def _run(job: dict, params: dict, rows: list[dict], base_plan: dict) -> dict:
    from ordi.core import registry          # the registry loads every capability

    capability = job["capability"]
    try:
        result = registry.run({**job, "params": params, "dataset": rows})
    except InputError:                       # the changed figures contradict each other
        return {"status": "failed", "solver_status": None, "objective": None, "plan_changed": None,
                "items_changed": None}
    solver_status = result["method"]["solver_status"]
    if result["status"] != "succeeded":
        return {"status": result["status"], "solver_status": solver_status, "objective": None, "plan_changed": None,
                "items_changed": None}
    moved = items_changed(capability, base_plan, plan_of(capability, result["outputs"]))
    return {"status": "succeeded", "solver_status": solver_status,
            "objective": objective_of(capability, result["outputs"]), "plan_changed": moved > 0,
            "items_changed": moved}


def _changed_run(job: dict, wanted: list[tuple[dict, str, float]], base_plan: dict) -> tuple[list, dict]:
    """Apply the changes and solve again. Nothing is solved if the changes leave every value as it was."""
    params, rows, applied = job["params"], job["dataset"], []
    for target, operation, amount in wanted:
        params, rows, done = changes.apply(params, rows, target, operation, amount)
        applied.append(done)
    if applied and not any(done["values_changed"] for done in applied):
        return applied, {"status": "not_applied", "solver_status": None, "objective": None, "plan_changed": None,
                         "items_changed": None}
    return applied, _run(job, params, rows, base_plan)


def _resolved(target: dict, job: dict, plan: dict) -> dict:
    """Replace `$largest` by the id of the item that weighs most in the recommended allocation."""
    where = target.get("where") or {}
    if where.get("id") != LARGEST:
        return target
    field = target["field"]
    weights = [(abs(r[field] * plan.get(r["id"], 0.0)), -position, r["id"])
               for position, r in enumerate(job["dataset"]) if r.get(field) is not None]
    return {**target, "where": {**where, "id": max(weights)[2]}}


def _baseline(job: dict, result: dict) -> dict:
    capability = job["capability"]
    if capability == "allocate":
        from ordi.capabilities.allocate import baseline
    elif capability == "schedule":
        from ordi.capabilities.schedule import baseline
    else:
        from ordi.capabilities.route import baseline
    from ordi.core.schema import JobContext

    context = JobContext(job_id=str(job["id"]), capability=capability, industry=job["industry"],
                         params=job["params"], dataset=job["dataset"])
    found = baseline.solve(context)
    own = objective_of(capability, result["outputs"])
    theirs = found["objective"] if found["status"] == "feasible" else None
    gain = percent = None
    if theirs is not None:
        gain = own - theirs if found["sense"] == "maximize" else theirs - own
        gain = 0.0 if close(own, theirs) else round(gain, 9) + 0.0
        # A percentage of a negative or zero base, or across a change of sign, would mislead.
        if theirs > 0 and own >= 0:
            percent = round(100 * gain / theirs, 2) + 0.0
    return {"label": SIMPLE_RULE_LABEL, "rule": found["rule"], "rule_description": found["description"],
            "status": found["status"], "sense": found["sense"], "ordi_objective": own, "baseline_objective": theirs,
            "improvement": gain, "improvement_percent": percent, "unmet": found["unmet"],
            "computed_by": f"ordi.capabilities.{capability}.baseline",
            "checked_by": f"ordi.capabilities.{capability}.check", "provenance": "model_generated"}


def comparison_of(job: dict, result: dict) -> Optional[dict]:
    """The comparison block for a succeeded optimisation, or None when there is nothing to compare."""
    capability = job["capability"]
    if capability not in OPTIMISATION or result["status"] != "succeeded":
        return None
    pack = packs.load(job["industry"])
    model = job["params"].get("model")
    inputs = pack.sensitivity.get(model) if pack else None
    if not inputs or [s.name for s in pack.stances] != list(STANCES):
        raise ValueError(f"the {job['industry']} pack defines no comparison for the model {model!r}")
    plan = plan_of(capability, result["outputs"])

    stances = []
    for stance in pack.stances:
        wanted = [(change.target(), *change.operation()) for change in stance.changes.get(model, [])]
        applied, run = _changed_run(job, wanted, plan)
        stances.append({"name": stance.name, "description": stance.describe(model), "changes": applied,
                        "run": run})

    swings = []
    for item in inputs:
        target = _resolved(item.target(), job, plan)
        sides = {}
        for side, factor in (("down", 1 - STEP_PERCENT / 100), ("up", 1 + STEP_PERCENT / 100)):
            applied, run = _changed_run(job, [(target, "scale", round(factor, 9))], plan)
            sides[side] = {"changes": applied, "run": run}
        swings.append({"name": item.name, **sides})
    runs = [side["run"] for item in swings for side in (item["down"], item["up"])]
    solved = [r for r in runs if r["status"] != "not_applied"]
    changed = sum(r["plan_changed"] is True for r in solved)
    found = [objective_of(capability, result["outputs"])] + [r["objective"] for r in solved
                                                            if r["objective"] is not None]
    sensitivity = {"step_percent": STEP_PERCENT, "inputs": swings, "inputs_count": len(swings), "runs": len(solved),
                   "changed_runs": changed, "unsolved_runs": sum(r["status"] != "succeeded" for r in solved),
                   "not_applied_runs": len(runs) - len(solved), "plan_changes": changed > 0,
                   "objective_low": min(found), "objective_high": max(found)}
    return {"dataset_hash": result["inputs"]["dataset_hash"],
            "items_total": _items_total(capability, job["dataset"]), "baseline": _baseline(job, result),
            "stances": stances, "sensitivity": sensitivity, "provenance": "model_generated"}


def attach(job: dict, result: dict) -> dict:
    """The result with its comparison and a summary that includes it, validated against the contract again."""
    block = comparison_of(job, result)
    if block is None:
        return result
    updated = {**result, "comparison": block, "plain_summary": None}
    # Validate the block first, so a summary is only ever written from a consistent one.
    updated = ResultContract.model_validate(updated).model_dump(mode="json")
    updated["plain_summary"] = summary.render(updated)
    return ResultContract.model_validate(updated).model_dump(mode="json")
