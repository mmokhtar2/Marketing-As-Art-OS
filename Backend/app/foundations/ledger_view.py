"""Public view of the Plan Ledger (PLAN.md W1.5; checks ST1-ST3, IN2, MO2).

`app/engines/plan_ledger.py` computes every number once. This module turns
that ledger dict into the ONE shape Strategy, Intelligence predictions,
Market Opportunity and the PDF all publish, so the same field means the same
thing everywhere. No number here comes from a model.

Definitions (stated once, here):
  ROAS = revenue / paid spend
  ROI  = (revenue x (1 - COGS rate) - investment) / investment   (margin based)
"""
from __future__ import annotations

import hashlib
import json
import math
import os
from typing import Optional

from app.engines.plan_ledger import USD_TO_AED

ROAS_DEFINITION = "ROAS = revenue / paid spend (paid media budget only)"
ROI_METHOD = "ROI = (revenue x (1 - COGS rate) - investment) / investment (margin based)"
# Assumption, shown wherever ROI is shown. A brand's real COGS replaces it via
# the Brand Profile (`cogs_rate`) or env `DEFAULT_COGS_RATE`.
DEFAULT_COGS_RATE = 0.40


def cogs_rate(ai_context: Optional[dict] = None) -> tuple[float, str]:
    v = (ai_context or {}).get("cogs_rate")
    if isinstance(v, (int, float)) and 0 <= v < 1:
        return float(v), "brand profile"
    try:
        e = float(os.getenv("DEFAULT_COGS_RATE", ""))
        if 0 <= e < 1:
            return e, "env DEFAULT_COGS_RATE"
    except ValueError:
        pass
    return DEFAULT_COGS_RATE, "assumption (no COGS on the Brand Profile yet)"


def margin_roi(revenue: float, rate: float, investment: float) -> Optional[float]:
    if not investment or investment <= 0:
        return None
    return round((revenue * (1 - rate) - investment) / investment, 4)


def _floor2(x: float) -> float:
    return math.floor(x * 100 + 1e-9) / 100


def ledger_id(ledger: dict) -> str:
    core = {k: ledger.get(k) for k in ("currency", "total_budget", "start_date", "end_date", "budget_lines",
                                       "channel_mix", "markets")}
    return "ledger-" + hashlib.sha256(json.dumps(core, sort_keys=True, default=str).encode()).hexdigest()[:12]


def channel_mix_view(ledger: dict, reasons: Optional[dict] = None) -> list[dict]:
    reasons = reasons or {}
    return [{"channel": ch, "share": round(float(share), 4), "reason": reasons.get(ch)}
            for ch, share in (ledger.get("channel_mix") or {}).items()]


def public_ledger(ledger: Optional[dict], ai_context: Optional[dict] = None,
                  channel_reasons: Optional[dict] = None) -> Optional[dict]:
    if not isinstance(ledger, dict) or not ledger.get("kpis"):
        return None
    k = ledger["kpis"]
    currency = str(ledger.get("currency") or "USD").upper()
    total = float(ledger.get("total_budget") or 0)
    paid = float(k.get("spend_total") or 0)
    leads = int(k.get("leads_total") or 0)
    revenue = float(k.get("revenue_total") or 0)
    rate, rate_source = cogs_rate(ai_context)
    fx = ledger.get("fx_check") or {}
    return {
        "ledger_id": ledger_id(ledger),
        "base_currency": currency,
        "usd_aed": USD_TO_AED,
        "total_budget": total,
        "total_budget_usd": fx.get("usd_value"),
        "total_budget_aed": fx.get("aed_value"),
        "plan_window": {"start": ledger.get("start_date"), "end": ledger.get("end_date")},
        "budget_lines": [{"line": name, "amount": amount} for name, amount in (ledger.get("budget_lines") or {}).items()],
        "weekly_allocation": [{"week": w.get("week"), "start": w.get("start_date"), "end": w.get("end_date"),
                               "spend": w.get("spend", w.get("budget", w.get("amount")))}
                              for w in (ledger.get("weeks") or [])],
        "channel_mix": channel_mix_view(ledger, channel_reasons),
        # cost assumptions per channel; their sources are listed under the plan's `citations`
        "benchmark_assumptions": [{"channel": c.get("channel"), "cpm": c.get("cpm"), "ctr": c.get("ctr"),
                        "cpl": c.get("cost_per_lead"), "source": c.get("benchmark_source"),
                        "verified": bool(c.get("benchmark_verified"))}
                       for c in (ledger.get("channel_lines") or [])],
        "impressions": k.get("impressions_total"),
        "reach": k.get("reach_total"),
        "engagement": k.get("engagement_rate"),
        "leads": leads,
        "conversions": k.get("conversions_total"),
        "revenue": revenue,
        "paid_spend": paid,
        # floored to the cent so leads x CPL can never exceed paid spend
        "cpl": _floor2(paid / leads) if leads else None,
        "roas": k.get("roas"),
        "roas_definition": ROAS_DEFINITION,
        "cogs_rate": rate,
        "cogs_rate_source": rate_source,
        # ROI is on the WHOLE budget (media and non-media lines); ROAS is on paid spend only.
        "roi": margin_roi(revenue, rate, total),
        "roi_method": ROI_METHOD,
        "investment": total,
        "markets": list(ledger.get("markets") or []),
        "baseline": ledger.get("baseline"),
        "notes": list(ledger.get("notes") or []),
    }


def predictions(view: dict) -> dict:
    """The four numbers Intelligence predictions and Strategy must agree on."""
    return {k: view.get(k) for k in ("reach", "engagement", "leads", "revenue")}
