"""The plain summary of a result: what this shows, what to decide, and what to check.

Every sentence is a template filled with figures and names the result already holds. No language model is involved and
no sentence is written by hand for a sample. ordi.core.explain_guard.summary_problems rejects anything else.
"""
from __future__ import annotations

from typing import Any, Optional

from ordi.core import explain_guard, wording
from ordi.core.explain import number, q, span

PARTS = ("shows", "decide", "check")
CAPABILITIES = ("allocate", "schedule", "route", "forecast", "simulate", "predict", "causal")
MAX_NAMED = 3
UNITS = {"allocate": "items", "schedule": "shifts or jobs", "route": "stops"}      # what a plan change is counted in

REVIEW = "A person must review this before anything is done."
UNMEASURED = "Whether an unmeasured factor explains part of the difference is not known."
ESTIMATES = "These figures are model estimates, not measurements."


def _baseline(block: dict) -> str:
    rule, own = block["rule"], number(block["ordi_objective"])
    start = f"Result {block['label']} ({rule}), under the same constraints"
    if block["status"] == "incomplete":
        return (f"{start}: the rule found no complete plan; demand or required stops it left uncovered: "
                f"{number(block['unmet'])}. The recommended plan covers them all, with an objective of {own}.")
    if block["status"] == "not_applicable":
        return f"{start}: no figure is given, as the rule does not apply to this problem."
    theirs, gain = block["baseline_objective"], block["improvement"]
    if number(gain) == "0":
        return f"{start}: the objective is the same, {own}."
    percent = block["improvement_percent"]
    share = "" if percent is None else f" ({number(percent)} percent)"
    way = "better" if gain > 0 else "worse"
    return (f"{start}: the recommended plan is {way} by {number(abs(gain))}{share}, {own} against {number(theirs)} "
            "for the rule.")


def _stances(comparison: dict, unit: str) -> list[str]:
    out = []
    for stance in comparison["stances"]:
        run, name = stance["run"], stance["name"]
        if run["status"] != "succeeded":
            out.append(f"Under the {name} settings no complete plan was found.")
        elif run["plan_changed"]:
            out.append(f"Under the {name} settings the objective is {number(run['objective'])} and the plan differs "
                       f"in {number(run['items_changed'])} of {number(comparison['items_total'])} {unit}.")
        else:
            out.append(f"Under the {name} settings the objective is {number(run['objective'])} and the plan is "
                       "unchanged.")
    return out


def _sensitivity(block: dict) -> list[str]:
    step = number(block["step_percent"])
    out = [f"Each listed input was moved down and up by {step} percent and solved again. Inputs: "
           f"{number(block['inputs_count'])}. Runs: {number(block['runs'])}. Runs with a different plan: "
           f"{number(block['changed_runs'])}."]
    low, high = block["objective_low"], block["objective_high"]
    if span(low, high):
        out.append(f"Across those runs and the recommended plan the objective ran from {number(low)} to "
                   f"{number(high)}.")
    else:
        out.append(f"Across those runs and the recommended plan the objective stayed at {number(low)}.")
    if block["unsolved_runs"]:
        out.append(f"Runs that found no complete plan: {number(block['unsolved_runs'])}.")
    if block["not_applied_runs"]:
        out.append(f"Runs skipped because the step rounds away on a whole number: "
                   f"{number(block['not_applied_runs'])}.")
    changed = [item["name"] for item in block["inputs"]
               if any(item[side]["run"]["plan_changed"] for side in ("down", "up"))]
    out += [f"The plan changed when this input moved: {q(name)}." for name in changed[:MAX_NAMED]]
    if block["changed_runs"]:
        out.append("A different plan can also be a tie between equally good plans, or a different search path.")
    return out


def _plan(result: dict, shows: list, decide: list, check: list) -> None:
    capability, outputs = result["capability"], result["outputs"]
    comparison = result.get("comparison")
    if capability == "allocate":
        objective = outputs["objective"]
        shows.append(f"The recommended allocation has an objective of {number(objective['value'])}; the aim is to "
                     f"{objective['sense']} it.")
        largest = sorted((a for a in outputs["allocation"] if abs(a["value"]) > 1e-9),
                         key=lambda a: (-abs(a["value"]), a["id"]))
        yes_or_no = outputs["problem_class"] == "MIP" and all(a["value"] == 1 for a in largest)
        decide += [f"Whether to go ahead with {q(a['id'])}." if yes_or_no
                   else f"Whether to act on the amount for {q(a['id'])}: {number(a['value'])}."
                   for a in largest[:MAX_NAMED]]
        decide += [f"Whether the limit {q(row['name'])} should stay as it is; the plan reaches it."
                   for row in outputs["constraints"] if row["binding"] and row["sense"] != "=="][:MAX_NAMED]
        if not decide:
            decide.append("Whether to adopt this allocation.")
    elif capability == "schedule":
        shows.append(f"The recommended schedule has an objective of {number(outputs['objective']['value'])}; lower "
                     "is better.")
        missed = outputs["soft_violations"]
        decide += [f"Whether this missed preference is acceptable: {q(v)}." for v in missed[:MAX_NAMED]]
        if not missed:
            decide.append("Whether to adopt this schedule; no soft preference was missed.")
    else:
        totals = outputs["totals"]
        shows.append(f"The recommended routes serve {number(totals['stops_served'])} of "
                     f"{number(totals['stops_total'])} stops. Vehicles used: {number(totals['vehicles_used'])}. "
                     f"Cost plus penalties is {number(totals['objective'])}; lower is better.")
        left = outputs["unserved"]
        decide += [f"Whether it is acceptable to leave out {q(u['stop'])}." for u in left[:MAX_NAMED]]
        if not left:
            decide.append("Whether to adopt these routes.")
        check.append("Travel times are treated as exact; check them against real journeys.")
        if outputs["gap"] is None:
            check.append("How far these routes are from the cheapest possible ones is not known.")
    if result["method"]["solver_status"] != "optimal":
        check.append("The plan satisfies every hard constraint but was not proven optimal.")
    check.append("The inputs are treated as exact; check them first.")
    if comparison:
        shows.append(_baseline(comparison["baseline"]))
        decide += _stances(comparison, UNITS[capability])
        check += _sensitivity(comparison["sensitivity"])


def _forecast(result: dict, shows: list, decide: list, check: list) -> None:
    outputs = result["outputs"]
    top, rows, model = outputs["levels"][-1], outputs["forecast"], outputs["model_used"]
    first, last = rows[0], rows[-1]
    shows.append(f"The forecast of {q(outputs['series'])} is {number(first['point'])} for {q(first['time'])} and "
                 f"{number(last['point'])} for {q(last['time'])}.")
    for row in (first, last) if len(rows) > 1 else (first,):
        low, high = row[f"lo_{top}"], row[f"hi_{top}"]
        if span(low, high):
            decide.append(f"Whether plans for {q(row['time'])} can cope with anything from {number(low)} to "
                          f"{number(high)}, the {number(top)} percent range.")
        else:
            decide.append(f"Whether to plan on {number(row['point'])} for {q(row['time'])}; the model shows no spread "
                          f"at the {number(top)} percent level, which deserves a second look.")
    metric = outputs["selection_metric"]
    check += [f"Backtest error ({metric.upper()}) of the model used, {q(row['model'])}: {number(row[metric])}."
              for row in outputs["comparison"] if row["model"] == model and row[metric] is not None]
    check += [f"On the backtest the {number(row['level'])} percent range held a share of {number(row['observed'])} "
              "of outcomes." for row in outputs["coverage"] if row["model"] == model]
    if outputs["fallback_reason"]:
        check.append(f"A simpler method was used: {q(outputs['fallback_reason'])}.")
    if outputs["interval_widening"] > 1:
        check.append("The history is short or has gaps, so the ranges were widened.")
    check.append("Whether the past pattern will continue is not known.")
    check.append(ESTIMATES)


def _simulation(result: dict, shows: list, decide: list, check: list) -> None:
    outputs = result["outputs"]
    spread, metric = outputs["base"]["percentiles"], q(outputs["metric"])
    level = result["uncertainty"]["intervals"][0]["level"]
    if span(spread["p5"], spread["p95"]):
        shows.append(f"The median of {metric} across {number(outputs['n_samples'])} samples is "
                     f"{number(spread['p50'])}.")
        shows.append(f"The middle {number(level)} percent of samples fall between {number(spread['p5'])} and "
                     f"{number(spread['p95'])}.")
    else:
        shows.append(f"Almost every one of {number(outputs['n_samples'])} samples gives the same {metric}: "
                     f"{number(spread['p50'])}.")
    tail = outputs["tail"]
    shows.append(f"In the {tail['side']} tail at level {number(tail['level'])}, the average is "
                 f"{number(tail['conditional_mean'])}.")
    decide += [f"Whether a share of {number(t['probability'])} of samples for {q(t['name'])} is acceptable."
               for t in outputs["thresholds"][:MAX_NAMED]]
    decide += [f"Whether to prepare for {q(s['name'])}, where the mean is {number(s['mean'])}."
               for s in outputs["scenarios"][:MAX_NAMED]]
    if not decide:
        decide.append("Whether this spread of outcomes is acceptable.")
    check.append("Every distribution used is an assumption about the future; check it against records.")
    moving = [r for r in outputs["sensitivity"] if r["swing"] != 0]
    if moving:
        check.append(f"The input that moves the result most is {q(moving[0]['variable'])}.")
    check.append("These are simulated outcomes of stated assumptions, not predictions.")


def _prediction(result: dict, shows: list, decide: list, check: list) -> None:
    outputs = result["outputs"]
    if "segments" in outputs:
        shows.append("No model was fitted; observed figures by segment are listed.")
        decide.append("Whether these observed figures are enough, or more data should be collected.")
        check.append("Differences between segments may be chance, and do not show a cause.")
        return
    model = outputs["model_used"]
    row = next(r for r in outputs["metrics"] if r["model"] == model)
    rows = number(outputs["split"]["test"]["rows"])
    if outputs["task"] == "classification":
        shows.append(f"On later rows the model had not seen ({rows}), {q(model)} reached an AUC of "
                     f"{number(row['auc'])}.")
        decide.append(f"Whether an AUC of {number(row['auc'])} is good enough for the intended use.")
        check.append(f"Estimated and observed shares differ by {number(outputs['expected_calibration_error'])} on "
                     "average.")
    else:
        shows.append(f"On later rows the model had not seen ({rows}), {q(model)} had a mean absolute error of "
                     f"{number(row['mae'])}.")
        decide.append(f"Whether an error of {number(row['mae'])} is small enough for the intended use.")
    if outputs["scores"]:
        shows.append(f"Rows with an estimate: {number(outputs['scores_listed'])}.")
        decide.append("Whether to use the estimates to order follow-up work; a person decides each case.")
    else:
        shows.append("No estimate is given for any row.")
    if outputs["fallback_reason"]:
        check.append(f"A simpler method was used: {q(outputs['fallback_reason'])}.")
    check += [f"Check {q(item['column'])} for leakage." for item in outputs["leakage"]["flagged"][:MAX_NAMED]]
    check.append("How the model performs if conditions change is not known.")
    check.append("Performance for particular groups of people was not examined.")


def _treatment(result: dict, shows: list, decide: list, check: list) -> None:
    outputs, earned = result["outputs"], wording.earned(result)
    t, y = q(outputs["treatment"]), q(outputs["outcome"])
    interval = outputs["interval"]
    figures = (f"{number(outputs['estimate'])} ({number(interval['level'])} percent interval "
               f"{number(interval['low'])} to {number(interval['high'])})")
    if earned:
        quantity = outputs["treatment_kind"] == "quantity"
        shows.append(f"Estimated average effect on {y} of one more unit of {t}: {figures}." if quantity
                     else f"Estimated average effect of {t} on {y}: {figures}.")
        decide.append("Whether an effect anywhere in that interval would justify the cost of the action.")
        check.append("This holds only if the listed assumptions hold; the checks do not prove them.")
    else:
        shows.append(wording.NOT_CAUSAL)
        shows.append(f"The difference found in {y} between rows by {t} is {figures}.")
        decide.append("Whether to collect better data, or run a controlled trial, before acting.")
        check.append("These figures describe how the two go together only.")
    check.append(f"Rows used: {number(outputs['sample']['used'])}. Rows left out because a value was missing: "
                 f"{number(outputs['sample']['left_out_incomplete'])}.")
    check += [f"Check {q(c['column'])}." for c in outputs["flagged"][:MAX_NAMED]]
    if outputs["refutations"]:
        check.append(UNMEASURED)


def build(result: dict[str, Any]) -> Optional[dict[str, list[str]]]:
    """The three parts for this result, or None for a capability that has no summary."""
    capability, status = result["capability"], result["status"]
    if capability not in CAPABILITIES:
        return None
    shows: list[str] = []
    decide: list[str] = []
    check: list[str] = []
    if any("SYNTHETIC DEMO DATA" in a for a in result["assumptions"]):
        shows.append("SYNTHETIC DEMO DATA: these figures are generated, not real.")
    if status == "insufficient_data":
        shows.append("Nothing was estimated or planned, because there is not enough data.")
        decide.append("Whether to collect the missing data before deciding anything.")
        check += [f"From the data gate: {q(u)}" for u in result["unknowns"]]
    elif status == "failed" or not result["outputs"]:
        shows.append("No plan was produced.")
        decide.append("Whether to change the inputs and run it again.")
        check += [f"Note from the run: {q(u)}" for u in result["unknowns"]]
    elif status == "infeasible":
        shows.append("No plan satisfies every stated constraint.")
        decide.append("Which of the conflicting constraints can be changed.")
        check += [f"Part of the conflict: {q(c.get('name') or c['id'])}."
                  for c in result["outputs"]["conflicting_constraints"]]
    else:
        write = {"allocate": _plan, "schedule": _plan, "route": _plan, "forecast": _forecast,
                 "simulate": _simulation, "predict": _prediction, "causal": _treatment}[capability]
        write(result, shows, decide, check)
    if result["data_sufficiency"]["level"] == "limited":
        check.append("The data was graded limited, so treat these figures with particular caution.")
    if any(a.startswith("Guardrail: human review") for a in result["assumptions"]):
        check.append(REVIEW)
    if not check:
        check.append("Check the listed assumptions and unknowns.")
    return {"shows": shows, "decide": decide, "check": check}


def render(result: dict[str, Any]) -> Optional[dict[str, list[str]]]:
    """The summary if the guard accepts every sentence of it, otherwise nothing."""
    written = build(result)
    if written is None or explain_guard.summary_problems({**result, "plain_summary": written}):
        return None
    return written
