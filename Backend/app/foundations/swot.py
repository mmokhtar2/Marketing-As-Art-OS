"""Intelligence and SWOT shaping (PLAN.md W9, W10; checks IN3, SW1-SW3).

Code decides the structure; the model supplies the wording.
"""
from __future__ import annotations

import re
from typing import Any, Optional

from app.engines.plan_ledger import CHANNEL_BENCHMARKS
from . import pilot_guards as _pg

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
    """One quadrant item: no leading bullet, and either a source URL or an
    explicit Inferred label with a one-line reason (never shown bare)."""
    return _pg.label_source(raw)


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


def swot_checks(swot: dict, competitor_names: Optional[list] = None, vocabulary: Optional[str] = None) -> list[dict]:
    def check(cid: str, name: str, evidence: list) -> dict:
        return {"id": cid, "name": name, "status": "fail" if evidence else "pass", "critical": True,
                "evidence": [str(e)[:200] for e in evidence[:5]]}
    sw1 = [f"{q}: {len(swot.get(q) or [])} items" for q in QUADRANTS if not 4 <= len(swot.get(q) or []) <= 6]
    sw1 += [f"{q} item without source or inferred label: {t}" for q in QUADRANTS for t in _pg.unlabelled(swot.get(q) or [])]
    risks = swot.get("risks") or []
    sw2 = ([] if risks else ["no threat carries a numeric impact and likelihood"]) + [
        f"risk '{str(r['text'])[:50]}' counter-strategy missing "
        f"{[k for k in ('owner_role', 'kpi', 'timeframe') if not r['counter_strategy'].get(k)]}"
        for r in risks if any(not r["counter_strategy"].get(k) for k in ("owner_role", "kpi", "timeframe"))]
    sw5 = [f"leading bullet: {h}" for h in _pg.leading_bullets({q: swot.get(q) for q in QUADRANTS})]
    audit = audit_swot(swot, competitor_names or [], vocabulary)
    sw5 += audit["issues"]
    sw5 += [f"system note: {h}" for h in _pg.system_note_hits({q: swot.get(q) for q in QUADRANTS})]
    return [check("SW1", "4 to 6 sourced or inferred-labelled items per quadrant", sw1),
            check("SW5", "no leading bullets, no competitor-IP opportunities, no other-industry wording, no system notes", sw5),
            check("SW2", "every ranked risk has impact x likelihood and a counter-strategy with owner, KPI, timeframe", sw2)]


# ───────────────────────── Sony-pilot guards ─────────────────────────
def audit_swot(swot: dict, competitor_names: list, vocabulary: Optional[str]) -> dict:
    """What is wrong with this SWOT, without changing it.
    issues: human-readable list; bad: {(quadrant, index): [reasons]}."""
    bad: dict = {}
    for q in QUADRANTS:
        for i, it in enumerate(swot.get(q) or []):
            if not isinstance(it, dict):
                continue
            text = " ".join(str(it.get(k) or "") for k in ("text", "reasoning"))
            reasons: list = []
            if q == "opportunities":
                reasons += _pg.competitor_item_problems(it.get("text") or "", competitor_names)
            # strengths, weaknesses and threats DESCRIBE the world (a counterfeit threat is a real threat); only
            # proposals (opportunities, counter-strategies, positioning) can be unlawful or unethical
            if vocabulary is not None:
                reasons += _pg.item_leaks(text, vocabulary)
            if reasons:
                bad[(q, i)] = reasons
    issues = [f"{q}[{i}] '{str((swot.get(q) or [])[i].get('text'))[:70]}': {'; '.join(r)}" for (q, i), r in bad.items()]
    return {"issues": issues, "bad": bad}


def correction_text(audit: dict) -> str:
    return ("CORRECTION REQUIRED. The previous attempt was rejected for these items: " + " | ".join(audit["issues"][:6]) +
            ". Rewrite them. An opportunity that names a competitor must be about winning customers or share FROM that "
            "competitor; it must never use, license or target a competitor's IP, trademarks, characters or products, and "
            "must never be unlawful or unethical. Use only wording that belongs to this brand's own industry and inputs; "
            "never borrow terms from other industries (for example SaaS pricing for a hardware brand).")


def enforce_swot(swot: dict, competitor_names: list, vocabulary: Optional[str]) -> list[str]:
    """Drop every item that still fails the audit and flag it (internal flags only,
    never user copy). The caller tops the quadrant up afterwards."""
    audit = audit_swot(swot, competitor_names, vocabulary)
    flags = []
    for q in QUADRANTS:
        items = swot.get(q) or []
        keep = [it for i, it in enumerate(items) if (q, i) not in audit["bad"]]
        for i, it in enumerate(items):
            if (q, i) in audit["bad"]:
                flags.append(f"dropped {q} item: {'; '.join(audit['bad'][(q, i)])}")
        swot[q] = keep
    return flags


def swot_metrics(swot: dict, fetched_competitor_pages: int = 0) -> dict:
    """Real, computed counts only. Nothing here is a model claim."""
    items = [i for q in QUADRANTS for i in (swot.get(q) or []) if isinstance(i, dict)]
    sourced = [i for i in items if i.get("source_url")]
    urls = {i["source_url"] for i in sourced}
    for ins in swot.get("insights") or []:
        if isinstance(ins, dict):
            m = re.search(r"https?://\S+", str(ins.get("source") or ""))
            if m:
                urls.add(m.group(0).rstrip(").,"))
    total = len(items)
    return {"strategic_points": total, "sourced_points": len(sourced), "inferred_points": total - len(sourced),
            "signals": len(urls) + int(fetched_competitor_pages or 0),
            "sourced_share_pct": round(100 * len(sourced) / total) if total else None}


def item_ok(quadrant: str, item: dict, competitor_names: list, vocabulary: Optional[str]) -> bool:
    """True when one candidate item passes every guard (used to filter top-up items as they arrive)."""
    labelled = _pg.label_source(item)
    if not labelled:
        return False
    return not audit_swot({quadrant: [labelled]}, competitor_names, vocabulary)["bad"]


def previous_provider_label(swot: dict) -> str:
    """The provider/model that produced a saved SWOT (first 'ok' entry of its provider chain)."""
    for entry in swot.get("provider_chain") or []:
        if isinstance(entry, str) and entry.endswith(": ok"):
            return entry[:-4].split("(")[0].strip()
    return ""


KEPT_PREVIOUS_NOTE = "We kept your previous analysis; a fresh one is not available right now. Try again later."

RERUN_ADDENDUM = """
THIS IS A DEEPER SECOND PASS. Do not repeat the earlier analysis. Go deeper:
- Ground more points in sourced signals from the competitor research above (cite the URL).
- Add a competitor deep-dive: for each competitor name concrete product lines, price posture, channel moves and a
  specific way {brand} can win customers from it.
- Every item must say something the earlier analysis did NOT say. Earlier points, do not restate them:
{previous}
"""


def clean_secondary(swot: dict, competitor_names: list, vocabulary: Optional[str]) -> list[str]:
    """Insights, counter-strategies, positioning, market gap and each competitor's strengths/weaknesses are user
    copy too: strip bullets, label insight sources, and drop anything that leaks another industry's wording or
    proposes an unlawful move. Returns internal flags."""
    flags: list[str] = []

    def bad(text: Any, proposal: bool = False) -> bool:
        t = text.get("text") if isinstance(text, dict) else text
        t = str(t or "")
        return bool(_pg.item_leaks(t, vocabulary) if vocabulary is not None else []) or (
            proposal and bool(_pg.competitor_item_problems(t, [])))

    ins = []
    for i in swot.get("insights") or []:
        lab = _pg.label_source(i if not isinstance(i, dict) or "text" in i else {"text": str(i)})
        if not lab:
            continue
        if bad(lab):
            flags.append(f"dropped insight: {lab['text'][:60]}")
            continue
        ins.append(lab)
    if "insights" in swot:
        swot["insights"] = ins
    cs = []
    for c in swot.get("counter_strategies") or []:
        if isinstance(c, dict):
            c["text"] = _pg.strip_bullet(c.get("text") or "")
            if bad(c, True):
                flags.append(f"dropped counter strategy: {c['text'][:60]}")
                continue
        cs.append(c)
    if "counter_strategies" in swot:
        swot["counter_strategies"] = cs
    for f in ("recommended_positioning", "market_gap"):
        v = swot.get(f)
        if isinstance(v, str):
            v = _pg.strip_bullet(v)
            if bad(v, True):
                flags.append(f"dropped {f}")
                v = None
            swot[f] = v
    for comp in swot.get("competitors") or []:
        if not isinstance(comp, dict):
            continue
        for f in ("strengths", "weaknesses"):
            vals = comp.get(f)
            if isinstance(vals, str):
                vals = [vals]
            if isinstance(vals, list):
                comp[f] = [_pg.strip_bullet(v) for v in vals if isinstance(v, str) and v.strip() and not bad(v)]
    return flags
