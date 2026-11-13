"""Market Opportunity rules (PLAN.md W7, checks MO1-MO5).

The simulator is arithmetic on the Plan Ledger: it cannot fail because a
model returned bad JSON, and it cannot disagree with the Strategy plan. The
model contributes qualitative notes only. ROI is margin based, with the COGS
assumption shown.

The analysis is shaped in code: pain points carry a source, the data sources
listed are the sources actually read, urgency follows one visible rule,
model "confidence" numbers are removed, and the board and the action cards
are two views of the same opportunity list.
"""
from __future__ import annotations

import re
from typing import Any, Optional

from app.engines.plan_ledger import build_plan_ledger

from . import ledger_view

URGENCY_RULE = ("Urgency follows the time to act: HIGH when the opportunity can be acted on within 3 months, "
                "MEDIUM within 6 months, LOW beyond that or when no timeline was given.")
IMPACT_METHOD = ("Plan revenue from the Plan Ledger, split across the opportunities in proportion to their "
                 "effort weight (high = 3, medium = 2, low = 1). An allocation of planned revenue, not a forecast "
                 "of each opportunity on its own.")
_WEIGHT = {"high": 3, "medium": 2, "low": 1}


def urgency(timeline_months: Any) -> str:
    try:
        m = float(timeline_months)
    except (TypeError, ValueError):
        return "LOW"
    return "HIGH" if m <= 3 else "MEDIUM" if m <= 6 else "LOW"


def simulate(investment: float, months: int, markets: list[str], ai_context: Optional[dict],
             strategy_ledger: Optional[dict], currency: str = "AED") -> dict:
    """Deterministic revenue simulation. The channel mix and average order
    value come from the brand's saved Strategy ledger when there is one, so
    the simulator's scale reconciles with the plan."""
    months = max(1, min(int(months or 12), 36))
    base = strategy_ledger or {}
    aov = (base.get("kpis") or {}).get("avg_order_value")
    led = build_plan_ledger(
        total_budget_raw=float(investment), currency_hint=currency, requested_markets=markets,
        brand_geography=markets or None, channel_mix_input=base.get("channel_mix") or None,
        avg_order_value=aov, weeks=max(1, round(months * 52 / 12)),
    ).to_dict()
    view = ledger_view.public_ledger(led, ai_context) or {}
    revenue, total = float(view.get("revenue") or 0), float(view.get("total_budget") or 0)
    rate = view.get("cogs_rate")
    monthly_rev = round(revenue / months, 2)
    breakdown, payback = [], None
    for m in range(1, months + 1):
        cum_rev, cum_spend = monthly_rev * m, total * m / months
        cum_roi = ledger_view.margin_roi(cum_rev, rate, cum_spend)
        breakdown.append({"month": m, "revenue": monthly_rev, "cumulative_roi": cum_roi})
        if payback is None and cum_rev * (1 - rate) >= total:
            payback = m
    return {
        "revenue": revenue, "cogs_rate": rate, "cogs_rate_source": view.get("cogs_rate_source"),
        "investment": total, "roi": view.get("roi"), "roi_method": view.get("roi_method"),
        "currency": view.get("base_currency"), "timeframe_months": months,
        "roas": view.get("roas"), "roas_definition": view.get("roas_definition"),
        "payback_months": payback,
        "payback_note": None if payback else "Margin does not cover the investment inside the timeframe.",
        "monthly_breakdown": breakdown,
        "ledger_id": view.get("ledger_id"),
        "ledger_basis": ("channel mix and order value from the saved Strategy plan" if strategy_ledger
                         else "default channel mix (no Strategy plan saved yet)"),
        "ledger": view,
        # names the existing UI reads
        "projected_revenue_aed": revenue,
        "roi_percentage": round(view["roi"] * 100, 1) if view.get("roi") is not None else None,
    }


def _clean_text(s: Any) -> str:
    return re.sub(r"\s+", " ", str(s or "")).strip()


def shape_analysis(analysis: dict, *, ledger_view_obj: Optional[dict], sources_read: list[str],
                   stated_pain_points: list[str], currency: str) -> dict:
    """Mutates and returns `analysis` in the public shape."""
    read = list(dict.fromkeys(sources_read))
    analysis["data_sources"] = read
    analysis["sources_read"] = list(read)
    analysis["currency"] = currency

    # ── pain points: each one carries a source ──
    voice = analysis.get("customer_voice") if isinstance(analysis.get("customer_voice"), dict) else {}
    pains: list[dict] = [{"text": _clean_text(p), "source": "Brand Profile: audience pain points (stated by the brand)"}
                         for p in stated_pain_points if _clean_text(p)]
    for p in (analysis.get("pain_points") or voice.get("pain_points") or []):
        if isinstance(p, dict):
            text, url = _clean_text(p.get("text") or p.get("pain_point")), _clean_text(p.get("source_url"))
        else:
            text, url = _clean_text(p), ""
        if not text or any(text.lower() == x["text"].lower() for x in pains):
            continue
        if url and url in read:
            pains.append({"text": text, "source_url": url, "source": "page read for this analysis"})
        else:
            pains.append({"text": text, "inferred": True,
                          "source": "inferred from general category knowledge (no page was read for this point)"})
    analysis["pain_points"] = pains
    if voice:
        voice.pop("pain_points", None)
        # model-typed percentages with no measurement behind them are removed
        voice.pop("satisfaction_rate", None)
        voice["top_themes"] = [{"theme": _clean_text(t.get("theme") if isinstance(t, dict) else t)}
                               for t in (voice.get("top_themes") or []) if t]
        voice["satisfaction"] = {"status": "not computed", "reason": "No customer survey or review data was read."}
    analysis.pop("market_size_aed", None)
    analysis["market_size"] = {"status": "not computed",
                               "reason": "No sourced market-size figure was read for this brand's markets."}
    gap = analysis.get("gap_analysis")
    if isinstance(gap, dict):
        gap.pop("urgency", None)

    # ── opportunities: urgency by rule, no model confidence, impact from the ledger ──
    opps = [o for o in (analysis.get("opportunities") or []) if isinstance(o, dict) and _clean_text(o.get("title"))]
    weights = [_WEIGHT.get(str(o.get("effort") or o.get("impact_level") or "medium").lower(), 2) for o in opps]
    plan_revenue = float((ledger_view_obj or {}).get("revenue") or 0)
    board = []
    for i, (o, w) in enumerate(zip(opps, weights)):
        item = {
            "id": o.get("id") or f"opp_{i + 1}", "title": _clean_text(o["title"]),
            "description": _clean_text(o.get("description")), "stage": o.get("stage") or "Identified",
            "timeline_months": o.get("timeline_months"), "urgency": urgency(o.get("timeline_months")),
            "effort": str(o.get("effort") or o.get("impact_level") or "medium").lower(),
        }
        if ledger_view_obj and plan_revenue > 0:
            item["impact"] = {"value": round(plan_revenue * w / sum(weights), 2), "currency": ledger_view_obj.get("base_currency"),
                              "method": IMPACT_METHOD, "ledger_id": ledger_view_obj.get("ledger_id")}
        else:
            item["impact"] = {"status": "not computed", "ledger_id": None,
                              "reason": "No Strategy plan is saved for this brand, so there is no Plan Ledger to read."}
        board.append(item)
    analysis["opportunities"] = board
    analysis["board"] = board
    analysis["action_cards"] = [{"id": o["id"], "title": o["title"], "urgency": o["urgency"],
                                 "next_step": o["description"] or f"Scope '{o['title']}' with an owner and a date.",
                                 "impact": o["impact"]} for o in board]
    analysis["urgency_rule"] = URGENCY_RULE
    if ledger_view_obj:
        analysis["ledger_id"] = ledger_view_obj.get("ledger_id")
        analysis["impact_method"] = IMPACT_METHOD

    def strip_confidence(node: Any) -> None:
        if isinstance(node, dict):
            for k in list(node.keys()):
                if k == "confidence" and not (isinstance(node[k], dict) and node[k].get("method")):
                    del node[k]
                else:
                    strip_confidence(node[k])
        elif isinstance(node, list):
            for v in node:
                strip_confidence(v)

    strip_confidence(analysis)
    return analysis


def checks(analysis: dict) -> list[dict]:
    def check(cid: str, name: str, evidence: list) -> dict:
        return {"id": cid, "name": name, "status": "fail" if evidence else "pass", "critical": True,
                "evidence": [str(e)[:200] for e in evidence[:5]]}
    pains = analysis.get("pain_points") or []
    board = {o["title"] for o in analysis.get("board") or []}
    cards = {o["title"] for o in analysis.get("action_cards") or []}
    garbled = re.findall(r"\b(\w+)\s*·\s*\1\b|\b\d+ Months: \d+m\b", str(analysis))
    return [
        check("MO3", "at least 4 pain points, each with a source",
              ([f"{len(pains)} pain points"] if len(pains) < 4 else [])
              + [str(p)[:80] for p in pains if not (p.get("source_url") or p.get("source"))]),
        check("MO4", "board and action cards list the same opportunities",
              [] if board and board == cards else [f"board {len(board)} vs cards {len(cards)}"]),
        check("MO5", "no garbled or duplicated labels", garbled),
    ]
