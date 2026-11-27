"""Plain-language explanations written from solver facts only. No language model is involved.

`lines(result)` is the complete set of sentences a result supports. explain_guard accepts nothing else, so a
future model-written text could select and order these sentences but could not add a claim.
"""
from __future__ import annotations

from typing import Any, Optional

from ordi.core import explain_guard, wording

MAX_ITEMS = 8
SYNTHETIC_SENTENCE = "SYNTHETIC DEMO DATA: these figures are generated, not real."


def number(value: float) -> str:
    text = f"{value:.6f}".rstrip("0").rstrip(".")
    return "0" if text in ("-0", "") else text


def clean(name: Any) -> str:
    """A name as it is quoted: one line, and unable to close its own quotation."""
    return " ".join(str(name).replace("“", "'").replace("”", "'").split())


def q(name: Any) -> str:
    return f"“{clean(name)}”"


def lines(result: dict[str, Any]) -> list[str]:
    outputs, status = result["outputs"], result["status"]
    solver_status = (result["method"]["solver_status"] or "not solved").replace("_", " ")
    out = [f"Solver status: {solver_status}."]
    if any("SYNTHETIC DEMO DATA" in a for a in result["assumptions"]):
        out.append(SYNTHETIC_SENTENCE)
    if status == "insufficient_data":
        out.append("There is not enough data for an estimate." if result["capability"] == "causal"
                   else "There is not enough data to build a plan.")
        out += [f"Needed: {q(u)}." for u in result["unknowns"]]
    elif status == "failed":
        out.append("No plan was produced.")
        out += [f"Note: {q(u)}." for u in result["unknowns"]]
    elif result["capability"] == "allocate" and outputs:
        out += _allocation(outputs, status)
    elif result["capability"] == "schedule" and outputs:
        out += _schedule(outputs, status)
    elif result["capability"] == "forecast" and outputs:
        out += _forecast(outputs, result["data_sufficiency"]["level"])
    elif result["capability"] == "simulate" and outputs:
        out += _simulation(outputs)
    elif result["capability"] == "route" and outputs:
        out += _route(outputs, status)
    elif result["capability"] == "predict" and outputs:
        out += _prediction(outputs)
    elif result["capability"] == "causal" and outputs:
        out += _treatment(outputs, wording.earned(result))
    default_note = "Template default settings were used; check them before relying on this."
    if result["capability"] == "route" and result["fallback_used"] and outputs:
        out.append(default_note)
    if status in ("succeeded", "infeasible") and result["capability"] in ("allocate", "schedule"):
        if status == "succeeded" and solver_status != "optimal":
            out.append("This plan satisfies every hard constraint but was not proven optimal.")
        if result["fallback_used"]:
            out.append(default_note)
        out.append("These figures treat the inputs as exact.")
    return out


def _allocation(outputs: dict[str, Any], status: str) -> list[str]:
    if status == "infeasible":
        out = ["No plan satisfies all of these constraints together."]
        out += [f"Part of the conflict: {q(c['name'])}." for c in outputs["conflicting_constraints"]]
        out += [f"Changing the limit of {q(r['name'])} to {number(r['new_limit'])} removes this conflict."
                for r in outputs["relaxations"] if r["restores_feasibility"] and r["new_limit"] is not None]
        if not outputs["minimal"]:
            out.append("The conflict set may be larger than necessary.")
        return out
    objective = outputs["objective"]
    out = [f"The {objective['sense']}d objective is {number(objective['value'])}."]
    chosen = sorted((a for a in outputs["allocation"] if abs(a["value"]) > 1e-9),
                    key=lambda a: (-abs(a["value"]), a["id"]))
    out += [f"{q(a['id'])} is allocated {number(a['value'])}." for a in chosen[:MAX_ITEMS]]
    if len(chosen) > MAX_ITEMS:
        out.append("Smaller allocations are listed in the result.")
    if not chosen:
        out.append("Nothing is allocated.")
    for row in sorted(outputs["constraints"], key=lambda r: not r["binding"])[:MAX_ITEMS]:
        if row["binding"]:
            out.append(f"{q(row['name'])} is at its limit.")
            price = row["shadow_price"]
            # A share limit's price is per unit of its rearranged form, which would mislead in words.
            if price is not None and abs(price) > 1e-6 and row["share_limit"] is None:
                out.append(f"At the margin, raising the {q(row['name'])} limit by one unit changes the objective "
                           f"by {number(price)}.")
        else:
            out.append(f"{q(row['name'])} is not binding; its margin is {number(row['slack'])}.")
    return out


def _schedule(outputs: dict[str, Any], status: str) -> list[str]:
    if status == "infeasible":
        out = ["No schedule satisfies every hard rule."]
        out += [f"Part of the conflict: {q(c['id'])}." for c in outputs["conflicting_constraints"]]
        if not outputs["minimal"]:
            out.append("The conflict set may be larger than necessary.")
        partial = outputs["partial_plan"]
        if partial is None:
            out.append("No partial plan was found in the time allowed.")
        else:
            out.append("A PARTIAL plan is included; it does not meet all demand.")
            out += [f"Unmet: {q(u['demand'])} has {number(u['assigned'])} of {number(u['required'])}."
                    for u in partial["unmet"][:MAX_ITEMS]]
        return out
    out = [f"The minimized objective value is {number(outputs['objective']['value'])}."]
    for a in outputs["assignments"][:MAX_ITEMS]:
        if a["start"] is None:
            out.append(f"{q(a['demand'])} is assigned to {q(a['resource'])}.")
        else:
            out.append(f"{q(a['demand'])} runs on {q(a['resource'])} from {number(a['start'])} "
                       f"to {number(a['end'])}.")
    if len(outputs["assignments"]) > MAX_ITEMS:
        out.append("Further assignments are listed in the result.")
    out += [f"Not fully met: {q(v)}." for v in outputs["soft_violations"][:MAX_ITEMS]]
    if not outputs["soft_violations"]:
        out.append("No soft preference was missed.")
    return out


def span(low: float, high: float) -> bool:
    """Is there any spread to speak of between two figures, as they are printed?"""
    return number(low) != number(high)


def _forecast(outputs: dict[str, Any], level: str) -> list[str]:
    top = outputs["levels"][-1]
    model = outputs["model_used"]
    out = [f"The forecast uses {q(model)}."]
    for row in outputs["forecast"][:MAX_ITEMS]:
        low, high = row[f"lo_{top}"], row[f"hi_{top}"]
        if span(low, high):
            out.append(f"{q(row['time'])}: {number(row['point'])}, between {number(low)} and {number(high)} at the "
                       f"{number(top)} percent level.")
        else:
            out.append(f"{q(row['time'])}: {number(row['point'])}, with no spread at the {number(top)} percent "
                       "level.")
    if len(outputs["forecast"]) > MAX_ITEMS:
        out.append("Later periods are listed in the result.")
    metric = outputs["selection_metric"]
    for row in outputs["comparison"]:
        if row[metric] is not None:
            out.append(f"Backtest error ({metric.upper()}) of {q(row['model'])}: {number(row[metric])}.")
    for row in outputs["coverage"]:
        if row["model"] == model:
            out.append(f"On the backtest, the {number(row['level'])} percent interval of {q(model)} contained a "
                       f"share of {number(row['observed'])} of {number(row['points'])} outcomes.")
    if outputs["fallback_reason"]:
        out.append(f"Fallback: {q(outputs['fallback_reason'])}.")
    if level != "sufficient":
        out.append("The history is short or incomplete, so treat this forecast with particular caution.")
    out.append("These are model estimates, not measurements.")
    return out


def _simulation(outputs: dict[str, Any]) -> list[str]:
    base, tail, metric = outputs["base"], outputs["tail"], q(outputs["metric"])
    spread = base["percentiles"]
    out = [f"Across {number(outputs['n_samples'])} samples the mean of {metric} is {number(base['mean'])}."]
    if span(spread["p5"], spread["p95"]):
        out.append(f"The median is {number(spread['p50'])}; the central range of samples runs from "
                   f"{number(spread['p5'])} to {number(spread['p95'])}.")
    else:
        out.append(f"The median is {number(spread['p50'])}, and almost every sample has that same value.")
    if span(tail["value_at_level"], tail["conditional_mean"]) or span(tail["value_at_level"], spread["p50"]):
        out.append(f"In the {tail['side']} tail at level {number(tail['level'])}, the boundary is "
                   f"{number(tail['value_at_level'])} and the average beyond it is "
                   f"{number(tail['conditional_mean'])}.")
    else:
        out.append(f"The {tail['side']} tail at level {number(tail['level'])} does not differ from the median.")
    for t in outputs["thresholds"][:MAX_ITEMS]:
        way = "above" if t["op"] == ">" else "below"
        out.append(f"{q(t['name'])}: the share of samples {way} {number(t['value'])} is "
                   f"{number(t['probability'])}.")
    for row in [r for r in outputs["sensitivity"] if r["swing"] != 0][:3]:
        out.append(f"Moving {q(row['variable'])} from its low to its high value changes the result by "
                   f"{number(row['swing'])}.")
    for s in outputs["scenarios"][:MAX_ITEMS]:
        out.append(f"Under {q(s['name'])} the mean is {number(s['mean'])}, a change of "
                   f"{number(s['change_in_mean'])}.")
    out.append("These are simulated outcomes of the stated assumptions, not predictions.")
    return out


def _unserved(rows: list[dict]) -> list[str]:
    out = [f"Not served: {q(u['stop'])}, because {q(u['detail'])}." for u in rows[:MAX_ITEMS]]
    if len(rows) > MAX_ITEMS:
        out.append("Further unserved stops are listed in the result.")
    return out


def _route(outputs: dict[str, Any], status: str) -> list[str]:
    if status == "infeasible":
        out = ["No plan serves every required stop."]
        out += [f"Part of the conflict: {q(c['id'])}." for c in outputs["conflicting_constraints"][:MAX_ITEMS]]
        if not outputs["minimal"]:
            out.append("The conflict set may be larger than necessary.")
        plan = outputs["partial_plan"]
        totals = plan["totals"]
        out.append(f"A PARTIAL plan is included; it serves {number(totals['stops_served'])} of "
                   f"{number(totals['stops_total'])} stops.")
        return out + _unserved(plan["unserved"])
    totals, unit = outputs["totals"], q(outputs["distance_unit"])
    out = [f"The plan serves {number(totals['stops_served'])} of {number(totals['stops_total'])} stops; vehicles "
           f"used: {number(totals['vehicles_used'])}.",
           f"Total distance is {number(totals['distance'])} ({unit}); travel and vehicle cost is "
           f"{number(totals['cost'])}."]
    for r in outputs["routes"][:MAX_ITEMS]:
        out.append(f"{q(r['vehicle'])}: stops {number(r['stop_count'])}, load {number(r['load'])}, distance "
                   f"{number(r['distance'])}, back at minute {number(r['return_arrival'])}.")
    if len(outputs["routes"]) > MAX_ITEMS:
        out.append("Further routes are listed in the result.")
    out += _unserved(outputs["unserved"])
    if totals["penalty"]:
        out.append(f"Penalties for unserved stops add {number(totals['penalty'])}.")
    out.append("Every route passed an independent check of capacity, time windows and depot rules.")
    if outputs["gap"] is None:
        out.append("How far this plan is from the cheapest possible one is not known.")
    if outputs["search"]["stopped_by"] == "time_limit":
        out.append("The time limit ended the search, so a repeat run may differ.")
    out.append("Travel times are treated as exact.")
    return out


def _prediction(outputs: dict[str, Any]) -> list[str]:
    if "segments" in outputs:
        out = ["No model was fitted; these are observed figures from the rows supplied."]
        measure = "share" if outputs["task"] == "classification" else "average"
        for s in outputs["segments"][:MAX_ITEMS]:
            out.append(f"Where {q(s['column'])} is {q(s['segment'])}: observed {measure} {number(s['observed'])} "
                       f"across rows: {number(s['rows'])}.")
        if len(outputs["segments"]) > MAX_ITEMS:
            out.append("Further segments are listed in the result.")
        return out
    model, split = outputs["model_used"], outputs["split"]
    out = [f"The estimate uses {q(model)}.",
           f"Models learned from earlier rows ({number(split['train']['rows'])}) and were measured on later rows "
           f"({number(split['test']['rows'])}) they had not seen."]
    for row in outputs["metrics"]:
        if outputs["task"] == "classification":
            out.append(f"Later period, {q(row['model'])}: AUC {number(row['auc'])}, PR-AUC "
                       f"{number(row['pr_auc'])}, log loss {number(row['log_loss'])}.")
        else:
            out.append(f"Later period, {q(row['model'])}: mean absolute error {number(row['mae'])}, root mean "
                       f"squared error {number(row['rmse'])}.")
    if outputs["task"] == "classification":
        out.append(f"The share of positive outcomes in the later period was {number(outputs['test_positive_rate'])}.")
        out.append(f"Calibration: estimated and observed shares differ by "
                   f"{number(outputs['expected_calibration_error'])} on average.")
    else:
        coverage = outputs["interval_coverage"]
        out.append(f"The {number(coverage['level'])} percent ranges contained a share of "
                   f"{number(coverage['observed'])} of later outcomes.")
    for d in outputs["drivers"][:3]:
        out.append(f"{q(d['feature'])} is among the inputs the model relies on most.")
    if outputs["drivers"]:
        out.append("This shows what the model uses, not what causes the outcome.")
    for item in outputs["leakage"]["rejected"][:MAX_ITEMS]:
        out.append(f"Left out {q(item['column'])}: {q(item['reason'])}.")
    for item in outputs["leakage"]["flagged"][:MAX_ITEMS]:
        out.append(f"Check {q(item['column'])} for leakage: {q(item['reason'])}.")
    if outputs["fallback_reason"]:
        out.append(f"Fallback: {q(outputs['fallback_reason'])}.")
    if outputs["scores"]:
        out.append("Row figures are model estimates with the error shown above; they are not facts about any "
                   "individual.")
    else:
        out.append("No estimate is given for any row.")
    return out


def _treatment(outputs: dict[str, Any], earned: bool) -> list[str]:
    t, y = q(outputs["treatment"]), q(outputs["outcome"])
    interval = outputs["interval"]
    span = (f"{number(outputs['estimate'])} ({number(interval['level'])} percent interval "
            f"{number(interval['low'])} to {number(interval['high'])})")
    out = [] if earned else [wording.NOT_CAUSAL]
    out.append(f"Treatment: {t}. Outcome: {y}. Rows used: {number(outputs['sample']['used'])}.")
    quantity = outputs["treatment_kind"] == "quantity"
    if earned:
        out.append(f"Estimated average effect on {y} of one more unit of {t}: {span}." if quantity
                   else f"Estimated average effect of {t} on {y}: {span}.")
    elif outputs["refutations"]:
        out.append(f"Adjusted difference in {y}: {span}.")
    else:
        out.append(f"Plain difference in {y}: {span}.")
    if outputs["refutations"]:
        out.append(f"Without any adjustment the difference is {number(outputs['unadjusted']['difference'])}.")
    if earned:
        out.append("All checks passed: a shuffled treatment, an added random column, and subsets of the rows.")
        out.append("This is a causal estimate only if the stated assumptions hold; the checks do not prove them.")
        if outputs["design"] == "randomized":
            out.append("It relies on assignment having been random, as declared, and on no interference between rows.")
        else:
            out.append("It assumes no unmeasured factor links treatment and outcome, comparable groups, and no "
                       "interference between rows.")
    else:
        out += [f"Check not passed: {q(r['detail'])}." for r in outputs["refutations"] if not r["passed"]]
        out.append(f"These figures describe how {t} and {y} go together in these rows.")
    out += [f"Check {q(c['column'])}: {q(c['reason'])}." for c in outputs["flagged"][:MAX_ITEMS]]
    return out


def render(result: dict[str, Any], candidate: Optional[str] = None) -> Optional[str]:
    """`candidate` if the guard accepts it, otherwise the template. None if even the template is rejected."""
    if candidate is not None and not explain_guard.problems(candidate, result):
        return candidate
    template = "\n".join(lines(result))
    return template if not explain_guard.problems(template, result) else None
