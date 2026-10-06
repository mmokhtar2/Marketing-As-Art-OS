"""
Automation engine: what actually happens when a rule runs.

Before this module, POST /api/automation/run wrote a log row saying
`outcome: "success"` and did nothing else. Every rule "succeeded" every time,
whatever it was meant to do. A rule now runs a real executor, and a rule type
with no executor is logged as `not_executed` with the reason, never as success.

Executors
  budget_optimization   reads campaign delivery from the connected ad account
                        and produces a reallocation recommendation. It does
                        NOT move money: changing live ad budgets is left to the
                        account owner, who applies or dismisses the suggestion.
  content_distribution  publishes the owner's scheduled posts that are due.

Other rule types (ab_testing, competitor_monitor, sentiment_shield,
funnel_healing) have no executor yet and say so.
"""
from __future__ import annotations

from typing import Awaitable, Callable, Optional

# Below these, cost-per-result is noise, and recommending a shift would be
# presenting chance as a finding.
MIN_SPEND = 20.0
MIN_RESULTS = 5
MAX_SHIFT_SHARE = 0.20      # never suggest moving more than 20% of a budget


def recommend_budget(campaigns: list[dict]) -> dict:
    """Suggest moving budget from the least to the most efficient campaign.

    `campaigns`: [{id, name, spend, results, result_metric}], one delivery
    window. Pure function: no I/O, same answer for the same numbers.
    """
    usable = [c for c in campaigns
              if (c.get("spend") or 0) >= MIN_SPEND and (c.get("results") or 0) >= MIN_RESULTS]
    metrics = {c.get("result_metric") for c in usable}
    if len(usable) < 2:
        return {"status": "insufficient_data",
                "reason": (f"Needs at least two campaigns with {MIN_RESULTS}+ results and "
                           f"${MIN_SPEND:.0f}+ spend in the window; found {len(usable)}."),
                "campaigns_considered": len(campaigns), "shifts": []}
    if len(metrics) > 1:
        return {"status": "not_comparable",
                "reason": "Campaigns optimise for different results, so cost per result cannot be compared.",
                "campaigns_considered": len(campaigns), "shifts": []}

    for c in usable:
        c["cost_per_result"] = round(c["spend"] / c["results"], 2)
    ranked = sorted(usable, key=lambda c: c["cost_per_result"])
    best, worst = ranked[0], ranked[-1]
    # Only worth acting on when the gap is material.
    if worst["cost_per_result"] < best["cost_per_result"] * 1.25:
        return {"status": "balanced",
                "reason": "Cost per result is within 25% across campaigns; no shift suggested.",
                "campaigns_considered": len(campaigns), "shifts": [],
                "ranking": [_public(c) for c in ranked]}

    amount = round(worst["spend"] * MAX_SHIFT_SHARE, 2)
    return {
        "status": "recommendation",
        "campaigns_considered": len(campaigns),
        "result_metric": best.get("result_metric"),
        "shifts": [{
            "from": _public(worst), "to": _public(best), "amount": amount,
            "basis": (f"{worst['name']} costs ${worst['cost_per_result']:.2f} per result against "
                      f"${best['cost_per_result']:.2f} for {best['name']} over the same window."),
        }],
        "ranking": [_public(c) for c in ranked],
        "applied": False,
        "note": "Suggestion only. Budgets in the ad account are unchanged.",
    }


def _public(c: dict) -> dict:
    return {k: c.get(k) for k in ("id", "name", "spend", "results", "cost_per_result")}


async def _run_budget(user_id: str, campaign_performance, publish_due) -> dict:
    campaigns = await campaign_performance(user_id)
    rec = recommend_budget(campaigns)
    if rec["status"] == "recommendation":
        s = rec["shifts"][0]
        return {"outcome": "success", "result": rec,
                "detail": (f"Suggested moving ${s['amount']:.2f} from {s['from']['name']} "
                           f"to {s['to']['name']}. {s['basis']} Not applied automatically.")}
    return {"outcome": "no_action", "result": rec, "detail": rec["reason"]}


async def _run_content(user_id: str, campaign_performance, publish_due) -> dict:
    counts = await publish_due(user_id)
    if not counts.get("due"):
        return {"outcome": "no_action", "result": counts,
                "detail": "No scheduled posts were due."}
    ok = counts.get("published", 0) + counts.get("partial", 0)
    return {"outcome": "success" if ok else "failed", "result": counts,
            "detail": (f"{counts.get('published', 0)} published, {counts.get('partial', 0)} partly "
                       f"published, {counts.get('failed', 0)} failed of {counts['due']} due.")}


# The one list of rule types that actually run. The automation picker and the
# create route both read it (T07), so adding an executor here is all it takes
# for a type to appear in the picker.
EXECUTORS: dict[str, Callable[..., Awaitable[dict]]] = {
    "budget_optimization": _run_budget,
    "content_distribution": _run_content,
}

# Every rule type the product knows about, with a plain name. Types not in
# EXECUTORS can be listed (so existing saved rules still display) but cannot
# be created.
RULE_TYPE_LABELS: dict[str, str] = {
    "budget_optimization": "Budget optimisation (recommends, never moves money)",
    "content_distribution": "Content distribution (publishes your scheduled posts)",
    "ab_testing": "A/B testing",
    "competitor_monitor": "Competitor monitoring",
    "sentiment_shield": "Sentiment shield",
    "funnel_healing": "Funnel healing",
}


def executable_rule_types() -> list[str]:
    return list(EXECUTORS)


def rule_type_catalogue() -> list[dict]:
    return [{"type": t, "label": label, "executable": t in EXECUTORS}
            for t, label in RULE_TYPE_LABELS.items()]


def refusal_for(rule_type: Optional[str]) -> Optional[str]:
    """None when a rule of this type can be created; otherwise the reason."""
    t = (rule_type or "").strip()
    if t in EXECUTORS:
        return None
    runnable = ", ".join(executable_rule_types())
    return (f"Rules of type '{t or 'unknown'}' cannot be created yet: nothing can run them. "
            f"Rule types that run today: {runnable}.")


async def run_rule(
    rule: dict,
    user_id: str,
    *,
    campaign_performance: Callable[[str], Awaitable[list[dict]]],
    publish_due: Callable[[str], Awaitable[dict]],
) -> dict:
    """Execute one rule. Returns {outcome, detail, result}.

    outcome: success | no_action | not_executed | failed
    """
    rule_type = (rule.get("rule_type") or "").strip()
    executor = EXECUTORS.get(rule_type)
    if executor is None:
        return {"outcome": "not_executed", "result": None,
                "detail": (f"Rules of type '{rule_type or 'unknown'}' are saved but cannot be executed yet. "
                           "Budget optimisation and content distribution rules run today.")}
    try:
        return await executor(user_id, campaign_performance, publish_due)
    except NotConnected as e:
        return {"outcome": "not_executed", "result": None, "detail": str(e)}
    except Exception as e:  # noqa: BLE001
        return {"outcome": "failed", "result": None,
                "detail": f"The rule could not be run: {str(e)[:200]}"}


class NotConnected(Exception):
    """The account the rule needs is not connected."""


def meta_results(actions: Optional[list]) -> tuple[float, Optional[str]]:
    """The campaign's primary result from Meta's `actions` list.

    Meta reports the same conversion under several overlapping action types.
    Summing them double-counts, so take one family, in priority order.
    """
    by_type = {}
    for a in actions or []:
        try:
            by_type[a.get("action_type")] = float(a.get("value") or 0)
        except (TypeError, ValueError):
            continue
    for metric, keys in (
        ("purchases", ("omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase")),
        ("leads", ("lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead")),
        ("link_clicks", ("link_click",)),
    ):
        for k in keys:
            if by_type.get(k):
                return by_type[k], metric
    return 0.0, None
