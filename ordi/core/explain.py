"""Plain-language explanations written from solver facts only. No language model is involved.

`lines(result)` is the complete set of sentences a result supports. explain_guard accepts nothing else, so a
future model-written text could select and order these sentences but could not add a claim.
"""
from __future__ import annotations

from typing import Any, Optional

from ordi.core import explain_guard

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
        out.append("There is not enough data to build a plan.")
        out += [f"Needed: {q(u)}." for u in result["unknowns"]]
    elif status == "failed":
        out.append("No plan was produced.")
        out += [f"Note: {q(u)}." for u in result["unknowns"]]
    elif result["capability"] == "allocate" and outputs:
        out += _allocation(outputs, status)
    elif result["capability"] == "schedule" and outputs:
        out += _schedule(outputs, status)
    if status in ("succeeded", "infeasible"):
        if status == "succeeded" and solver_status != "optimal":
            out.append("This plan satisfies every hard constraint but was not proven optimal.")
        if result["fallback_used"]:
            out.append("Template default settings were used; check them before relying on this.")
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


def render(result: dict[str, Any], candidate: Optional[str] = None) -> Optional[str]:
    """`candidate` if the guard accepts it, otherwise the template. None if even the template is rejected."""
    if candidate is not None and not explain_guard.problems(candidate, result):
        return candidate
    template = "\n".join(lines(result))
    return template if not explain_guard.problems(template, result) else None
