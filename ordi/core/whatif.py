"""Solve the What-If grid of one stored result ahead of time. Every run is a real solve by the same capability that
made the result; nothing is interpolated. The pack (ordi.core.packs.WhatIf) says which inputs the sliders move.

    block = whatif.build(job, result)       # None when the pack gives this model no grid

The worker does not call this: one grid solves the problem up to 25 times.
"""
from __future__ import annotations

import hashlib
import itertools
import json
from typing import Any, Callable, Optional

from ordi.core import changes, compare, packs
from ordi.core import whatif_contract as contract
from ordi.core.audit import dataset_hash
from ordi.core.comparison import OPTIMISATION, objective_of
from ordi.core.errors import InputError

ITEMS = {"allocate": "items", "schedule": "shifts or jobs", "route": "stops"}


def config_hash(config: packs.WhatIf, job: dict) -> str:
    """Changes when the grid, the job's settings or its data change, so that a stored block can be seen to be stale."""
    parts = {"config": config.model_dump(mode="json"), "params": job["params"],
             "dataset": dataset_hash(job["dataset"])}
    text = json.dumps(parts, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _round(value: float) -> float:
    return round(float(value), 9) + 0.0


def _targeted(params: dict, rows: list[dict], lever: packs.Lever) -> list[float]:
    """The values a lever moves, as they stand in these inputs."""
    where = dict(lever.where)
    if lever.part == "params":
        holder: Any = params
        for name in lever.field.split("."):
            holder = holder[name]
        return [holder]
    pool = rows if lever.part == "rows" else params.get("constraints") or []
    found = [item[lever.field] for item in pool
             if item.get(lever.field) is not None
             and all(item.get(k) in (v if isinstance(v, list) else [v]) for k, v in where.items())]
    return found


def shown_value(job: dict, lever: packs.Lever, step: float) -> float:
    """What the slider reads at a step: the input's own value where every targeted input holds the same one, and
    otherwise the percent of the supplied values (scale) or the amount added (add)."""
    before = _targeted(job["params"], job["dataset"], lever)
    if before and len(set(before)) == 1:
        if step == lever.neutral:
            return _round(before[0])
        params, rows, _ = changes.apply(job["params"], job["dataset"], lever.target(), lever.operation, step)
        return _round(_targeted(params, rows, lever)[0])
    return _round(step * 100) if lever.operation == "scale" else _round(step)


def _unit(job: dict, lever: packs.Lever) -> str:
    if len(set(_targeted(job["params"], job["dataset"], lever))) == 1:
        return lever.unit
    return "percent of the supplied values" if lever.operation == "scale" else f"{lever.unit} added"


def _objective_value(capability: str, result: dict) -> float:
    return _round(objective_of(capability, result["outputs"]))


def _outputs(capability: str, config: packs.WhatIf, rows: list[dict], result: dict) -> list[dict]:
    out = result["outputs"]
    found: list[dict] = []

    def add(identifier: str, name: str, unit: str, value: float) -> None:
        found.append({"id": identifier, "name": name, "unit": unit, "value": _round(value)})

    if capability == "allocate":
        for c in out["constraints"]:
            if c.get("share_limit") is None:
                unit = config.constraint_units[c["name"]]
                add(c["name"], f"{c['name'].replace('_', ' ')} used", unit, c["activity"])
        add("items_chosen", "items given an amount", "items", sum(a["value"] > 0 for a in out["allocation"]))
    elif capability == "schedule":
        placed = out["assignments"]
        add("assignments", "assignments made", "assignments", len(placed))
        if out["problem"] == "rostering":
            add("soft_violations", "preferences not met", "preferences", len(out["soft_violations"])
                if isinstance(out["soft_violations"], list) else out["soft_violations"])
        else:
            due = {r["id"]: r.get("due") for r in rows if r.get("type") == "task"}
            late = [a["end"] - due[a["demand"]] for a in placed
                    if due.get(a["demand"]) is not None and a["end"] > due[a["demand"]]]
            add("late_jobs", "jobs finishing after their due time", "jobs", len(late))
            add("late_minutes", "minutes after due times, in total", "minutes", sum(late))
            add("last_finish", "last job finishes at", "minute", max((a["end"] for a in placed), default=0))
    else:
        totals = out["totals"]
        add("distance", "distance travelled", out["distance_unit"], totals["distance"])
        add("vehicles_used", "vehicles used", "vehicles", totals["vehicles_used"])
        add("stops_served", "stops served", "stops", totals["stops_served"])
    return found


def _binding(capability: str, config: packs.WhatIf, params: dict, rows: list[dict], result: dict) -> list[dict]:
    """The limits a plan uses in full: as the solver reports them for allocations, and counted from the plan and the
    run's own inputs for schedules and routes."""
    out = result["outputs"]
    found: list[dict] = []

    def add(name: str, activity: Optional[float] = None, limit: Optional[float] = None,
            unit: Optional[str] = None) -> None:
        found.append({"name": name, "activity": None if activity is None else _round(activity),
                      "limit": None if limit is None else _round(limit), "unit": unit})

    if capability == "allocate":
        for c in out["constraints"]:
            if not c["binding"]:
                continue
            if c.get("share_limit") is None:
                add(c["name"].replace("_", " "), c["activity"], c["rhs"], config.constraint_units[c["name"]])
            else:
                add(c["name"].replace("_", " "))
        return found
    if capability == "schedule":
        resources = [r for r in rows if r.get("type") == "resource"]
        placed = out["assignments"]
        if out["problem"] == "rostering":
            general = (params.get("constraints") or {}).get("max_shifts_per_resource") \
                if isinstance(params.get("constraints"), dict) else None
            full = 0
            for r in resources:
                limits = [v for v in (r.get("max_shifts"), general) if v is not None]
                full += bool(limits) and sum(a["resource"] == r["id"] for a in placed) >= min(limits)
            if full:
                add("shifts allowed per person", full, len(resources), "people at their limit")
        else:
            full = 0
            for r in resources:
                ends = [window[1] for window in r.get("available") or []]
                last = max((a["end"] for a in placed if a["resource"] == r["id"]), default=None)
                full += bool(ends) and last is not None and last >= max(ends)
            if full:
                add("available hours", full, len(resources), "resources busy until their last available minute")
        return found
    vehicles = {r["id"]: r for r in rows if r.get("type") == "vehicle"}
    used = out["routes"]
    loaded = sum(route["load"] >= vehicles[route["vehicle"]]["capacity"] - 1e-6 for route in used)
    if loaded:
        add("vehicle capacity", loaded, len(vehicles), "vehicles loaded to capacity")
    if len(used) == len(vehicles):
        add("vehicles available", len(used), len(vehicles), "vehicles")
    return found


def _room(capability: str, config: packs.WhatIf, result: dict) -> list[dict]:
    """The most-that-may-be-used limits of an allocation that its plan leaves partly unused."""
    if capability != "allocate":
        return []
    return [{"name": c["name"].replace("_", " "), "activity": _round(c["activity"]), "limit": _round(c["rhs"]),
             "unit": config.constraint_units[c["name"]]}
            for c in result["outputs"]["constraints"]
            if not c["binding"] and c.get("share_limit") is None and c["sense"] == "<="]


def _conflicts(result: dict) -> list[str]:
    if result["status"] == "failed":                     # the last note says why no plan is given
        return [str(u) for u in result["unknowns"][-1:]]
    listed = result["outputs"].get("conflicting_constraints") or []
    found = [c.get("description") or c.get("name") or c.get("id") for c in listed]
    return [str(x) for x in found if x][:contract.EXAMPLES] or [str(u) for u in result["unknowns"]][:2]


def _words(capability: str, value: Any) -> str:
    """One item's place in a plan, in words."""
    if value is None:
        return "not in the plan"
    if capability == "allocate":
        return contract.number(value)
    if capability == "schedule":
        return ", ".join(f"{resource} at {start}" for resource, start in value) or "unfilled"
    return f"after {value}"


def _plan(capability: str, base: dict, own: dict) -> dict:
    moved = [name for name in sorted(set(base) | set(own))
             if compare.items_changed(capability, {name: base.get(name)} if name in base else {},
                                      {name: own.get(name)} if name in own else {})]
    return {"items_total": len(set(base) | set(own)), "items_changed": len(moved),
            "examples": [{"id": name, "base": _words(capability, base.get(name)),
                          "value": _words(capability, own.get(name))} for name in moved[:contract.EXAMPLES]]}


def _solve(job: dict, params: dict, rows: list[dict], identifier: str) -> dict:
    """One run through the registry, as a worker job runs it; contradictory changed inputs are a failed run."""
    from ordi.core import registry          # the registry loads every capability

    try:
        return registry.run({**job, "id": identifier, "params": params, "dataset": rows})
    except InputError as problem:
        return {"status": "failed", "method": {"solver_status": None}, "outputs": {}, "unknowns": [str(problem)]}


def grid_params(config: packs.WhatIf, params: dict) -> dict:
    """The job's settings as every run of the grid is solved: the pack may allow the solver longer."""
    return params if config.time_limit_s is None else {**params, "time_limit_s": config.time_limit_s}


def _notes(result: dict) -> list[str]:
    """What the engine itself said about how good or how repeatable this plan is."""
    marks = ("cost was not improved", "time limit ended", "stopped by the clock", "may give a different")
    return [str(u) for u in result["unknowns"] if any(mark in str(u) for mark in marks)]


def grid(config: packs.WhatIf) -> list[tuple[int, ...]]:
    return list(itertools.product(*(range(len(lever.steps)) for lever in config.levers)))


def build(job: dict, result: dict, on_run: Optional[Callable[[int, str], None]] = None) -> Optional[dict]:
    """The validated what-if block of a stored result, or None when the pack gives its model no grid."""
    pack = packs.load(job["industry"])
    config = pack.what_if if pack else None
    if not config or job["params"].get("model") != config.model:
        return None
    capability = job["capability"]
    if capability not in OPTIMISATION or result["status"] != "succeeded":
        raise ValueError("a what-if grid belongs to a succeeded allocation, schedule or route")

    levers = [{"id": lever.id, "name": lever.name, "unit": _unit(job, lever), "operation": lever.operation,
               "base_index": lever.steps.index(lever.neutral),
               "steps": [{"amount": step, "value": shown_value(job, lever, step)} for step in lever.steps]}
              for lever in config.levers]
    runs = []
    for index, at in enumerate(grid(config)):
        params, rows, settings = grid_params(config, job["params"]), job["dataset"], []
        for lever, shown, position in zip(config.levers, levers, at, strict=True):
            step, moved = lever.steps[position], 0
            if step != lever.neutral:
                params, rows, done = changes.apply(params, rows, lever.target(), lever.operation, step)
                moved = done["values_changed"]
            settings.append({"lever": lever.id, "amount": step, "value": shown["steps"][position]["value"],
                             "values_changed": moved})
        solved = _solve(job, params, rows, f"whatif-{job['industry']}-{config.model}-{index}")
        runs.append((at, settings, params, rows, solved))
        if on_run:
            on_run(index, solved["status"])

    base_point = grid(config).index(tuple(lever.steps.index(lever.neutral) for lever in config.levers))
    base_run = runs[base_point][4]
    if base_run["status"] != "succeeded" or \
            not contract.close(objective_of(capability, base_run["outputs"]), objective_of(capability,
                                                                                         result["outputs"])):
        raise ValueError("the Base run does not give the stored result's objective")
    sense = "minimize" if capability == "route" else result["outputs"]["objective"]["sense"]
    objective = {"name": config.objective_name, "unit": config.objective_unit, "sense": sense}
    base_plan = compare.plan_of(capability, base_run["outputs"])
    base_value = _objective_value(capability, base_run)
    base_outputs = {o["id"]: o["value"]
                    for o in _outputs(capability, config, job["dataset"], base_run)}

    points = []
    for index, (at, settings, params, rows, solved) in enumerate(runs):
        point: dict[str, Any] = {
            "index": index, "at": list(at), "settings": settings, "status": solved["status"],
            "solver_status": solved["method"]["solver_status"], "objective": None, "delta": None, "outputs": [],
            "binding": [], "room": [], "conflicts": [], "notes": [], "plan": None}
        if solved["status"] == "succeeded":
            own = _objective_value(capability, solved)
            change = contract.difference(own, base_value)
            point.update(
                objective=own, delta={"objective": change, "percent": contract._percent(change, base_value, own)},
                outputs=[{**o, "delta": None if o["id"] not in base_outputs
                          else contract.difference(o["value"], base_outputs[o["id"]])}
                         for o in _outputs(capability, config, rows, solved)],
                binding=_binding(capability, config, params, rows, solved),
                room=_room(capability, config, solved), notes=_notes(solved),
                plan=_plan(capability, base_plan, compare.plan_of(capability, solved["outputs"])))
        else:
            point["conflicts"] = _conflicts(solved)
        points.append(point)

    items = ITEMS[capability]
    shown_levers = [contract.Lever.model_validate(lever) for lever in levers]
    goal = contract.Objective.model_validate(objective)
    built = [contract.Point.model_validate({**p, "summary": ["to be written"]}) for p in points]
    for point, model in zip(points, built, strict=True):
        point["summary"] = contract.sentences(goal, shown_levers, model, built[base_point], items)

    named = []
    for scenario in config.scenarios:
        at = tuple(lever.steps.index(scenario.settings.get(lever.id, lever.neutral)) for lever in config.levers)
        named.append({"id": scenario.id, "name": scenario.name, "description": scenario.description,
                      "point": grid(config).index(at)})

    block = {"label": contract.LABEL, "model": config.model, "capability": capability, "items": items,
             "config_hash": config_hash(config, job), "dataset_hash": result["inputs"]["dataset_hash"],
             "provenance": "model_generated", "objective": objective, "levers": levers, "scenarios": named,
             "base_point": base_point, "solves": len(points), "points": points,
             "capital_decision": capital_decision(job["industry"], config.capital_decision)
             if config.capital_decision else None}
    return contract.WhatIfBlock.model_validate(block).model_dump(mode="json")


# ---------------------------------------------------------------- the capital decision

def capital_job(industry: str, plan: packs.CapitalDecision, identifier: str,
                minimums: list[packs.Minimum]) -> dict:
    """Divide the total across the dimensions for the most assumed value, under the given minimums."""
    rows = [{"id": d.id, "value": d.value, "lower": d.floor, "upper": d.ceiling} for d in plan.dimensions]
    rules = [{"name": "total", "sense": "==", "rhs": plan.total}]
    rules += [{"name": m.id, "coefficients": {name: 1 for name in m.dimensions}, "sense": ">=", "rhs": m.amount}
              for m in minimums]
    return {"id": f"capital-{industry}-{identifier}", "capability": "allocate", "industry": industry,
            "dataset": rows, "params": {"objective": {"sense": "maximize", "field": "value"}, "constraints": rules,
                                        "use_template_defaults": False, "seed": 0, "synthetic": True}}


def capital_decision(industry: str, plan: packs.CapitalDecision) -> dict:
    from ordi.core import registry

    asked = [("policy", "Policy minimums", "Every policy minimum, and nothing more.", plan.policy)]
    asked += [(a.id, a.name, a.description, a.minimums) for a in plan.alternatives]
    runs = []
    for identifier, name, description, minimums in asked:
        job = capital_job(industry, plan, identifier, minimums)
        solved = registry.run(job)
        run: dict[str, Any] = {
            "id": identifier, "name": name, "description": description, "status": solved["status"],
            "solver_status": solved["method"]["solver_status"], "dataset_hash": solved["inputs"]["dataset_hash"],
            "value": None, "value_delta": None, "shares": [], "share_deltas": [], "policy": [], "meets_policy": False}
        if solved["status"] == "succeeded":
            held = {a["id"]: _round(a["value"]) for a in solved["outputs"]["allocation"]}
            groups = []
            for m in plan.policy:
                amount = _round(sum(held[d] for d in m.dimensions))
                groups.append({"id": m.id, "name": m.name, "amount": amount, "minimum": m.amount,
                               "met": amount >= m.amount - 1e-6})
            run.update(value=_round(sum(d.value * held[d.id] for d in plan.dimensions)),
                       shares=[{"id": d.id, "amount": held[d.id]} for d in plan.dimensions],
                       policy=groups, meets_policy=all(g["met"] for g in groups))
        runs.append(run)

    def models() -> list[contract.Allocation]:
        return [contract.Allocation.model_validate({**run, "summary": ["to be written"]}) for run in runs]

    best = contract.recommended_of(models())
    if best is None:
        raise ValueError("no allocation meets the policy")
    best_held = {s.id: s.amount for s in best.shares}
    for run in runs:
        if run["status"] == "succeeded":
            run["value_delta"] = contract.difference(run["value"], best.value)
            run["share_deltas"] = [{"id": s["id"], "amount": contract.difference(s["amount"], best_held[s["id"]])}
                                   for s in run["shares"]]
    head = {"title": plan.title, "total": plan.total, "unit": plan.unit, "value_unit": plan.value_unit,
            "horizon_months": plan.horizon_months, "note": plan.note,
            "dimensions": [d.model_dump() for d in plan.dimensions]}
    shell = contract.CapitalDecision.model_construct(
        **{**head, "dimensions": [contract.DimensionRow(**d.model_dump()) for d in plan.dimensions],
           "runs": models()})
    made = {m.id: m for m in shell.runs}
    for run in runs:
        run["summary"] = contract.alternative_sentences(shell, made[run["id"]], made[best.id])
    return contract.CapitalDecision.model_validate(
        {**head, "runs": runs, "recommended": best.id,
         "recommendation": contract.recommendation_sentences(shell, made[best.id])}).model_dump(mode="json")
