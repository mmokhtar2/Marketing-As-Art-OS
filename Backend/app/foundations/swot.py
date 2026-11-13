"""Intelligence and SWOT shaping (PLAN.md W9, W10; checks IN3, SW1-SW3).

Code decides the structure; the model supplies the wording.
"""
from __future__ import annotations

import re
from typing import Any, Optional

from app.engines.plan_ledger import CHANNEL_BENCHMARKS

QUADRANTS = ("strengths", "weaknesses", "opportunities", "threats")
# When the placeholder benchmark figures were last checked against their source (see plan_ledger.py).
BENCHMARKS_CHECKED_ON = "2026-11-01"


def benchmarks(channels: Optional[list[str]] = None) -> list[dict]:
    """IN3: benchmark metrics with a fetch date and URL. Only figures that have
    a source URL on file are listed, each flagged verified or not."""
    wanted = [c.lower() for c in (channels or [])] or ["instagram", "meta"]
    out = []
    for key in dict.fromkeys(wanted + ["instagram", "meta"]):
        b = CHANNEL_BENCHMARKS.get(key)
        if not b or not b.url:
            continue
        for metric, value, unit in ((f"{b.channel} CPM", b.cpm, "USD per 1,000 impressions"),
                                    (f"{b.channel} CTR", b.ctr, "fraction")):
            out.append({"metric": metric, "value": value, "unit": unit, "fetch_date": BENCHMARKS_CHECKED_ON,
                        "url": b.url, "title": b.source_name, "publisher": b.publisher, "year": b.year,
                        "verified": b.verified})
    return out


def _item(raw: Any) -> Optional[dict]:
    if isinstance(raw, str):
        raw = {"text": raw}
    if not isinstance(raw, dict) or not str(raw.get("text") or "").strip():
        return None
    item = dict(raw)
    src = str(item.get("source") or "").strip()
    url = str(item.get("source_url") or "").strip()
    m = re.search(r"https?://\S+", src)
    if not url and m:
        url = m.group(0).rstrip(").,")
    if url:
        item["source_url"] = url
    elif not src or src.lower().startswith("inferred") or item.get("inferred"):
        item["inferred"] = True
        item["source"] = "inferred"
        item.setdefault("reasoning", "Model inference from the brand inputs; no source was read for this point.")
    return item


def pair_counter_strategies(swot: dict) -> None:
    """The model returns one counter-strategy per threat, in threat order.
    Attach each to its threat BEFORE anything re-ranks the threats."""
    threats = [({"text": t} if isinstance(t, str) else t) for t in (swot.get("threats") or [])]
    counters = [c for c in (swot.get("counter_strategies") or []) if isinstance(c, dict)]
    for i, t in enumerate(threats):
        if isinstance(t, dict) and "counter_strategy" not in t:
            t["counter_strategy"] = counters[i] if i < len(counters) else {}
    swot["threats"] = threats


def shape_swot(swot: dict, user_competitor_names: list[str]) -> dict:
    pair_counter_strategies(swot)
    for q in QUADRANTS:
        items = [i for i in (_item(x) for x in (swot.get(q) or [])) if i]
        swot[q] = items[:6]
    # the four quadrants lead the object (competitor entries carry their own strengths/weaknesses lists)
    rest = {k: v for k, v in swot.items() if k not in QUADRANTS}
    lead = {q: swot[q] for q in QUADRANTS}
    swot.clear()
    swot.update(lead)
    swot.update(rest)

    # SW2: ranked risks = threats scored impact x likelihood in code, each with its counter-strategy
    risks = []
    for t in swot.get("threats") or []:
        impact, likelihood = t.get("impact"), t.get("likelihood")
        if not all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in (impact, likelihood)):
            continue
        cs = t.get("counter_strategy") if isinstance(t.get("counter_strategy"), dict) else {}
        risks.append({"text": t.get("text"), "impact": impact, "likelihood": likelihood,
                      "score": round(impact * likelihood, 2), "score_method": "impact x likelihood, each 1 to 5",
                      "counter_strategy": {"text": cs.get("text"), "owner_role": cs.get("owner_role"),
                                           "kpi": cs.get("kpi"), "timeframe": cs.get("timeframe")}})
    risks.sort(key=lambda r: -r["score"])
    swot["risks"] = risks
    swot["ranked_threats"] = [f"#{n + 1}: {r['text']} (impact {r['impact']} x likelihood {r['likelihood']} = {r['score']})"
                              for n, r in enumerate(risks)]

    # SW3: competitor origin
    user = {re.sub(r"[^a-z0-9]", "", n.lower()) for n in user_competitor_names}
    for c in swot.get("competitors") or []:
        if not isinstance(c, dict):
            continue
        if re.sub(r"[^a-z0-9]", "", str(c.get("name", "")).lower()) in user:
            c["origin"] = "user-supplied"
        else:
            c["origin"] = "added by system"
            c.setdefault("reason", f"{c.get('name')} was not named by you; the analysis judged it a relevant competitor.")
    return swot


def swot_checks(swot: dict) -> list[dict]:
    def check(cid: str, name: str, evidence: list) -> dict:
        return {"id": cid, "name": name, "status": "fail" if evidence else "pass", "critical": True,
                "evidence": [str(e)[:200] for e in evidence[:5]]}
    sw1 = [f"{q}: {len(swot.get(q) or [])} items" for q in QUADRANTS if not 4 <= len(swot.get(q) or []) <= 6]
    sw1 += [f"{q} item without source or inferred label" for q in QUADRANTS for i in swot.get(q) or []
            if not (i.get("source_url") or i.get("source") or i.get("inferred"))]
    risks = swot.get("risks") or []
    sw2 = ([] if risks else ["no threat carries a numeric impact and likelihood"]) + [
        f"risk '{str(r['text'])[:50]}' counter-strategy missing "
        f"{[k for k in ('owner_role', 'kpi', 'timeframe') if not r['counter_strategy'].get(k)]}"
        for r in risks if any(not r["counter_strategy"].get(k) for k in ("owner_role", "kpi", "timeframe"))]
    return [check("SW1", "4 to 6 sourced or inferred-labelled items per quadrant", sw1),
            check("SW2", "every ranked risk has impact x likelihood and a counter-strategy with owner, KPI, timeframe", sw2)]
