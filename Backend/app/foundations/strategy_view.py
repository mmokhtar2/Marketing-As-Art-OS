"""Strategy plan views built from the Plan Ledger (PLAN.md W8, ST4-ST7).

Everything here is derived, never typed by a model: the channel list (from
the Audience inputs), the reason shown for any channel above 40%, the dated
calendar, the one-value-per-KPI list, the citations, and the PDF. The PDF is
rendered from the same ledger object the UI shows, so the two cannot differ.
"""
from __future__ import annotations

import io
import re
from typing import Any, Optional

from app.engines.plan_ledger import CHANNEL_BENCHMARKS

from .brand import BrandProfile

KNOWN_CHANNELS = ("instagram", "tiktok", "facebook", "youtube", "linkedin", "x", "snapchat", "pinterest",
                  "google search", "email")
B2B_HINT = re.compile(r"b2b|saas|software|legal|consult|professional services|enterprise|agency|recruit", re.I)
RAMADAN_SOURCE = "https://www.calendardate.com/"


def derive_channels(profile: BrandProfile, ai_context: Optional[dict], requested: str = "") -> tuple[list[str], str]:
    """Channel list and where it came from. Order of precedence: channels the
    caller explicitly asked for, the Audience personas' ranked channels, the
    brand's primary platform plus its linked social profiles. LinkedIn is not
    used for a consumer brand unless the brand itself named it."""
    ctx = ai_context or {}
    explicit = [c.strip() for c in (requested or "").split(",") if c.strip()]
    if explicit:
        return explicit, "request"
    ranked: list[str] = []
    for p in ctx.get("personas_index") or []:
        for ch in (p.get("ranked_channels") or []) if isinstance(p, dict) else []:
            ranked.append(str(ch))
    source = "audience personas (ranked channels)"
    if not ranked:
        ranked = ([profile.primary_platform] if profile.primary_platform else []) + list(profile.social_links.keys())
        source = "brand profile (primary platform and linked social profiles)"
    out: list[str] = []
    for raw in ranked:
        name = next((k for k in KNOWN_CHANNELS if k in raw.lower() or (k == "x" and raw.lower() in ("x", "twitter"))), None)
        if name and name not in out:
            out.append(name)
    is_b2b = bool(B2B_HINT.search(f"{profile.industry} {profile.business_type}"))
    if not is_b2b and "linkedin" in out and profile.primary_platform.lower() != "linkedin":
        out.remove("linkedin")
    return [c.title() if c != "x" else "X" for c in out[:4]], source


def channel_reasons(ledger: dict, source: str) -> dict:
    mix = ledger.get("channel_mix") or {}
    n = len(mix)
    return {ch: (f"{n} channel(s) in the plan (from {source}), weighted equally, so each carries "
                 f"a {share:.0%} share.") for ch, share in mix.items() if share > 0.40}


def calendar(ledger: dict) -> list[dict]:
    events, seen = [], set()
    for w in ledger.get("weeks") or []:
        for m in w.get("commercial_moments") or []:
            key = (m.get("name"), m.get("date"))
            if key in seen:
                continue
            seen.add(key)
            ev = {"name": m.get("name"), "date": m.get("date"), "week": w.get("week"),
                  "verified": bool(m.get("verified"))}
            if m.get("end_date"):
                ev["end_date"] = m["end_date"]
            if m.get("notes"):
                ev["notes"] = m["notes"]
            if "ramadan" in str(m.get("name", "")).lower():
                ev["source_url"] = RAMADAN_SOURCE
            events.append(ev)
    return events


def kpis(view: dict) -> list[dict]:
    """Exactly one value per KPI, each naming the ledger field it reads."""
    cur = view.get("base_currency")
    rows = [("Reach", "reach", "people"), ("Engagement rate", "engagement", "fraction"), ("Leads", "leads", "leads"),
            ("Conversions", "conversions", "orders"), ("Revenue", "revenue", cur), ("Paid spend", "paid_spend", cur),
            ("Cost per lead", "cpl", cur), ("ROAS", "roas", "x"), ("ROI (margin based)", "roi", "fraction")]
    return [{"name": n, "value": view.get(f), "unit": u, "ledger_field": f} for n, f, u in rows if view.get(f) is not None]


def citations(ledger: dict) -> list[dict]:
    """Benchmark sources behind the plan's channel assumptions. Only sources
    with a URL are listed; each says plainly whether it has been verified."""
    out, seen = [], set()
    for line in ledger.get("channel_lines") or []:
        b = CHANNEL_BENCHMARKS.get(str(line.get("channel", "")).lower())
        if not b or not b.url or b.url in seen:
            continue
        seen.add(b.url)
        out.append({"title": b.source_name, "year": b.year, "publisher": b.publisher, "url": b.url,
                    "verified": b.verified, "used_for": f"{b.channel} CPM/CTR assumption"})
    return out


def uncited_channels(ledger: dict) -> list[str]:
    return [str(l.get("channel")) for l in ledger.get("channel_lines") or []
            if not getattr(CHANNEL_BENCHMARKS.get(str(l.get("channel", "")).lower()), "url", "")]


def align_weeks(strategy: dict, ledger: dict) -> None:
    """The weekly plan has exactly one entry per ledger week (the timeframe the
    user chose). Extra weeks a model wrote are dropped; a week the model did
    not write is listed with its ledger spend and an explicit note, never with
    invented actions. Each week's spend is the ledger's figure."""
    weeks = ledger.get("weeks") or []
    cur = ledger.get("currency") or ""
    written = {}
    for w in strategy.get("week_by_week_actions") or []:
        if isinstance(w, dict):
            try:
                written.setdefault(int(w.get("week")), w)
            except (TypeError, ValueError):
                continue
    out = []
    for lw in weeks:
        n = lw.get("week")
        w = dict(written.get(n) or {"focus": "No actions were written for this week", "actions": [],
                                    "actions_state": "not generated"})
        w.update(week=n, start_date=lw.get("start_date"), end_date=lw.get("end_date"),
                 budget_this_week=f"{float(lw.get('budget') or 0):,.2f} {cur}")
        out.append(w)
    strategy["week_by_week_actions"] = out
    strategy["plan_weeks"] = len(out)


def attach(strategy: dict, ledger: dict, view: dict) -> None:
    strategy["calendar"] = calendar(ledger)
    strategy["kpis"] = kpis(view)
    strategy["citations"] = citations(ledger)
    missing = uncited_channels(ledger)
    if missing:
        strategy["uncited_assumptions"] = {
            "channels": missing,
            "note": "No citable source is on file for these channels' cost assumptions; they are internal "
                    "placeholders and are labelled as such in the ledger."}


def _money(v: Any, cur: str) -> str:
    return f"{float(v):,.2f} {cur}" if isinstance(v, (int, float)) else "not computed"


def render_pdf(brand_name: str, strategy: dict, view: dict, model_used: Optional[str]) -> bytes:
    """PDF from the ledger view (the same object the UI reads). Latin text
    only: free-text model prose is not printed, so there is no bidirectional
    text to mis-bracket."""
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    def clean(s: Any) -> str:
        s = re.sub(r"[()\[\]]", "", str(s if s is not None else ""))
        return s.encode("latin-1", "ignore").decode("latin-1").replace("&", "&amp;").replace("<", "&lt;")

    cur = view.get("base_currency") or ""
    styles = getSampleStyleSheet()
    doc_buf = io.BytesIO()
    doc = SimpleDocTemplate(doc_buf, pagesize=A4, title=f"{brand_name} strategy plan")
    grid = TableStyle([("GRID", (0, 0), (-1, -1), 0.4, colors.grey), ("FONTSIZE", (0, 0), (-1, -1), 8),
                       ("BACKGROUND", (0, 0), (-1, 0), colors.lightgrey)])

    def table(rows):
        t = Table([[clean(c) for c in r] for r in rows], hAlign="LEFT")
        t.setStyle(grid)
        return t

    win = view.get("plan_window") or {}
    story = [Paragraph(clean(f"{brand_name}: strategy plan"), styles["Title"]),
             Paragraph(clean(strategy.get("strategy_title") or ""), styles["Heading3"]),
             Paragraph(clean(f"Plan window: {win.get('start')} to {win.get('end')}. Ledger: {view.get('ledger_id')}. "
                             f"Engine: {model_used or 'deterministic ledger'}."), styles["Normal"]),
             Spacer(1, 10), Paragraph("Budget", styles["Heading2"]),
             table([["Line", "Amount"]] + [[b["line"], _money(b["amount"], cur)] for b in view.get("budget_lines", [])]
                   + [["Total", _money(view.get("total_budget"), cur)]]),
             Spacer(1, 10), Paragraph("Channel mix, share of paid media", styles["Heading2"]),
             table([["Channel", "Share", "Reason"]] + [[c["channel"], f"{c['share']:.1%}", c.get("reason") or ""]
                                                       for c in view.get("channel_mix", [])]),
             Spacer(1, 10), Paragraph("KPIs, one value each, from the Plan Ledger", styles["Heading2"]),
             table([["KPI", "Value", "Unit"]] + [[k["name"], k["value"], k["unit"]] for k in strategy.get("kpis", [])]),
             Paragraph(clean(f"{view.get('roas_definition')}. {view.get('roi_method')}. COGS rate {view.get('cogs_rate')} "
                             f"from {view.get('cogs_rate_source')}. USD/AED {view.get('usd_aed')}."), styles["Normal"]),
             Spacer(1, 10), Paragraph("Weekly spend", styles["Heading2"]),
             table([["Week", "Start", "End", "Spend"]] + [[w["week"], w["start"], w["end"], _money(w["spend"], cur)]
                                                          for w in view.get("weekly_allocation", [])]),
             Spacer(1, 10), Paragraph("Calendar", styles["Heading2"]),
             table([["Date", "Event", "Week"]] + [[e["date"], e["name"], e["week"]] for e in strategy.get("calendar", [])]
                   or [["Date", "Event", "Week"], ["none in the plan window", "", ""]]),
             Spacer(1, 10), Paragraph("Sources for channel cost assumptions", styles["Heading2"])]
    for c in strategy.get("citations", []):
        story.append(Paragraph(clean(f"{c['title']}, {c['year']}, {c['publisher']}, {c['url']}"
                                     f"{'' if c.get('verified') else ', unverified placeholder'}"), styles["Normal"]))
    doc.build(story)
    return doc_buf.getvalue()
