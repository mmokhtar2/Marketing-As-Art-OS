"""
Guided profile interview: the question schema, validation and completeness.

WHY: after sign-up many dashboards are empty because the sign-up flow cannot
collect everything they need (KPI targets, budget, goals, baselines,
competitors, channels). This module defines ONE list of questions. Every
question is tied to a destination field, so an answer is never "just chat".

TRUTHFULNESS RULES (match the rest of the platform)
  * Every stored value carries a source: "stated" (the user typed or chose it)
    or "connected" (read from a connected account). The interview only ever
    writes "stated". Nothing here estimates or invents a figure.
  * Baselines (what the business does today) are kept separate from targets
    (what it wants), because dashboards must not present a target as a result.
  * A skipped question is recorded as skipped, never as an empty answer.

This file is pure (no I/O) so it can be tested without a database.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Optional

# Question kinds
NUMBER, PERCENT, MONEY, SELECT, MULTI, TEXT, LIST, URLS = (
    "number", "percent", "money", "select", "multi", "text", "list", "urls")

CHANNELS = ["instagram", "facebook", "tiktok", "linkedin", "x", "youtube",
            "pinterest", "google_ads", "meta_ads", "whatsapp", "email", "website"]
GOALS = ["leads", "online_sales", "brand_awareness", "retention", "app_installs"]
BUSINESS_MODELS = ["b2b", "b2c", "both", "marketplace", "agency"]
SALES_CYCLES = ["same_day", "under_1_week", "1_4_weeks", "1_3_months", "over_3_months"]
TEAM_SIZES = ["solo", "2_5", "6_20", "21_100", "over_100"]
APPROVERS = ["me", "marketing_lead", "finance", "founder_ceo"]


@dataclass(frozen=True)
class Question:
    key: str
    group: str
    prompt: str
    kind: str
    why: str                       # shown to the user: which screen this feeds
    required: bool = True          # counts toward completeness
    options: tuple[str, ...] = ()
    min: Optional[float] = None
    max: Optional[float] = None
    unit: str = ""
    # Where a validated answer is also written. "brand_profiles.<col>" is a
    # write-through to an existing column; None means it lives only in
    # onboarding_answers (and is read from there by the dashboards).
    sink: Optional[str] = None
    placeholder: str = ""


Q = Question
QUESTIONS: tuple[Question, ...] = (
    # ── Business ─────────────────────────────────────────────
    Q("primary_goal", "Business", "What is the single most important result you want from marketing in the next 90 days?",
      SELECT, "Strategy Engine, War Room, KPI Matrix", options=tuple(GOALS)),
    Q("business_model", "Business", "Who do you sell to?", SELECT,
      "Strategy Engine, Audience", options=tuple(BUSINESS_MODELS)),
    Q("top_offers", "Business", "List your top 1 to 3 products or services (one per line, most important first).",
      LIST, "Campaigns, Landing Pages, Strategy Engine", max=3, sink="brand_profiles.product_service",
      placeholder="e.g. Premium skincare set"),
    Q("sales_cycle", "Business", "How long does it usually take from first contact to a sale?", SELECT,
      "CRM pipeline, Forecast", options=tuple(SALES_CYCLES)),
    Q("avg_order_value", "Business", "What is your average order or deal value?", MONEY,
      "Revenue simulation, Forecast, CRM revenue", min=0, unit="AED", placeholder="e.g. 450"),
    # ── Budget ───────────────────────────────────────────────
    Q("monthly_budget", "Budget", "How much do you plan to spend on marketing each month?", MONEY,
      "Campaigns, Strategy Engine, budget optimisation", min=0, unit="AED", sink="brand_profiles.monthly_budget",
      placeholder="e.g. 5000"),
    Q("spend_approver", "Budget", "Who approves ad spend?", SELECT,
      "Automation (spend always stops for a person)", options=tuple(APPROVERS), required=False),
    # ── Channels ─────────────────────────────────────────────
    Q("active_channels", "Channels", "Which channels do you use or want to use?", MULTI,
      "Content Calendar, Integrations, Campaigns", options=tuple(CHANNELS)),
    Q("social_links", "Channels", "Paste your profile and website links (one per line).", URLS,
      "Intelligence Hub, Competitor Radar", required=False, sink="brand_profiles.social_media_links",
      placeholder="https://instagram.com/yourbrand"),
    # ── Audience ─────────────────────────────────────────────
    Q("target_markets", "Audience", "Which countries or cities do you sell in? (one per line)", LIST,
      "Market Opportunity, Intelligence Hub", max=10, sink="brand_profiles.target_market",
      placeholder="e.g. UAE"),
    # ── Competitors ──────────────────────────────────────────
    Q("competitors", "Competitors", "Name up to 3 competitors you watch most (name or website, one per line).",
      LIST, "Competitor Radar, SWOT, Intelligence Hub", max=3, placeholder="e.g. competitor.com"),
    # ── Today (baselines) ────────────────────────────────────
    Q("baseline_monthly_leads", "Today", "Roughly how many leads or enquiries do you get per month today?", NUMBER,
      "KPI Matrix baseline, Forecast, What Changed", min=0, max=10_000_000, unit="per month"),
    Q("baseline_monthly_revenue", "Today", "Roughly what is your monthly revenue today?", MONEY,
      "KPI Matrix baseline, Forecast, CRM revenue", min=0, unit="AED"),
    Q("baseline_cpl", "Today", "What does one lead cost you today, if you know?", MONEY,
      "KPI Matrix baseline, Campaigns", required=False, min=0, unit="AED"),
    # ── Targets ──────────────────────────────────────────────
    Q("leads_target", "Targets", "How many leads per month do you want to reach?", NUMBER,
      "KPI Matrix, War Room", min=0, max=10_000_000, unit="per month"),
    Q("revenue_target", "Targets", "What monthly revenue do you want to reach?", MONEY,
      "KPI Matrix, Forecast", min=0, unit="AED"),
    Q("cpl_target", "Targets", "What is the most you want to pay for one lead?", MONEY,
      "KPI Matrix, Campaigns", min=0, unit="AED"),
    Q("reach_target", "Targets", "How many people do you want to reach per month?", NUMBER,
      "KPI Matrix, Campaigns", required=False, min=0, max=1_000_000_000, unit="per month"),
    Q("engagement_rate_target", "Targets", "What engagement rate do you want to reach? (percent)", PERCENT,
      "KPI Matrix", required=False, min=0, max=100, unit="%"),
    Q("roi_target", "Targets", "What return on ad spend do you aim for? (percent, e.g. 250)", PERCENT,
      "KPI Matrix, Forecast", required=False, min=0, max=10000, unit="%"),
    # ── Team ─────────────────────────────────────────────────
    Q("team_size", "Team", "How big is your marketing and sales team?", SELECT,
      "Automation, Strategy Engine", options=tuple(TEAM_SIZES), required=False),
)

BY_KEY: dict[str, Question] = {q.key: q for q in QUESTIONS}
assert len(BY_KEY) == len(QUESTIONS), "duplicate question key"

# Targets that /api/kpi-matrix reads (key in onboarding_answers -> field name).
KPI_FIELDS = {
    "reach_target": "reach_target",
    "engagement_rate_target": "engagement_rate_target",
    "leads_target": "leads_target",
    "cpl_target": "cpl_target",
    "roi_target": "roi_target",
    "revenue_target": "revenue_target",
}


class AnswerError(ValueError):
    """The answer is not valid for the question. The message is user-safe."""


_NUM = re.compile(r"[^\d.\-]")


def _to_number(raw: Any) -> float:
    if isinstance(raw, bool):
        raise AnswerError("Please enter a number.")
    if isinstance(raw, (int, float)):
        return float(raw)
    if isinstance(raw, str):
        s = raw.strip().replace(",", "").replace("٫", ".")
        # Arabic-Indic digits
        s = s.translate(str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789"))
        cleaned = _NUM.sub("", s)
        if cleaned in ("", "-", ".", "-."):
            raise AnswerError("Please enter a number.")
        try:
            return float(cleaned)
        except ValueError:
            raise AnswerError("Please enter a number.") from None
    raise AnswerError("Please enter a number.")


def _lines(raw: Any) -> list[str]:
    if isinstance(raw, list):
        items = [str(x).strip() for x in raw]
    elif isinstance(raw, str):
        items = [p.strip() for p in re.split(r"[\n;]+", raw)]
    else:
        raise AnswerError("Please enter at least one item.")
    seen, out = set(), []
    for it in items:
        if it and it.lower() not in seen:
            seen.add(it.lower())
            out.append(it[:200])
    return out


def _clean_url(u: str) -> str:
    u = u.strip()
    if not u:
        raise AnswerError("Empty link.")
    if not re.match(r"^https?://", u, re.I):
        u = "https://" + u
    if not re.match(r"^https?://[^\s/$.?#][^\s]*\.[^\s]{2,}$", u, re.I):
        raise AnswerError(f"'{u[:60]}' does not look like a valid link.")
    return u[:300]


def validate(question: Question, raw: Any) -> Any:
    """Return the cleaned value, or raise AnswerError."""
    k = question.kind
    if k in (NUMBER, MONEY, PERCENT):
        n = _to_number(raw)
        if question.min is not None and n < question.min:
            raise AnswerError(f"Must be at least {question.min:g}.")
        top = question.max
        if top is not None and n > top:
            raise AnswerError(f"Must be at most {top:g}.")
        return int(n) if float(n).is_integer() else round(n, 2)
    if k == SELECT:
        v = str(raw).strip().lower().replace(" ", "_").replace("-", "_")
        if v not in question.options:
            raise AnswerError("Please choose one of the options.")
        return v
    if k == MULTI:
        items = raw if isinstance(raw, list) else _lines(raw)
        vals = []
        for it in items:
            v = str(it).strip().lower().replace(" ", "_")
            if v not in question.options:
                raise AnswerError(f"'{str(it)[:40]}' is not one of the options.")
            if v not in vals:
                vals.append(v)
        if not vals:
            raise AnswerError("Choose at least one.")
        return vals
    if k == TEXT:
        s = str(raw).strip()
        if not s:
            raise AnswerError("Please enter an answer.")
        return s[:500]
    if k == LIST:
        items = _lines(raw)
        if not items:
            raise AnswerError("Please enter at least one item.")
        if question.max and len(items) > question.max:
            raise AnswerError(f"Please give at most {int(question.max)}.")
        return items
    if k == URLS:
        items = _lines(raw)
        if not items:
            raise AnswerError("Please paste at least one link.")
        return [_clean_url(i) for i in items[:12]]
    raise AnswerError("Unsupported question.")  # pragma: no cover


@dataclass
class Progress:
    answered: int
    skipped: int
    required_total: int
    required_answered: int
    percent: int
    next_key: Optional[str]
    missing_required: list[str] = field(default_factory=list)


def progress(rows: dict[str, dict]) -> Progress:
    """rows: question key -> {"value": ..., "skipped": bool}. Unknown keys ignored."""
    answered = skipped = req_total = req_ans = 0
    missing, nxt = [], None
    for q in QUESTIONS:
        r = rows.get(q.key)
        has = bool(r) and not r.get("skipped") and r.get("value") is not None
        sk = bool(r) and bool(r.get("skipped"))
        answered += 1 if has else 0
        skipped += 1 if sk else 0
        if q.required:
            req_total += 1
            req_ans += 1 if has else 0
            if not has:
                missing.append(q.key)
        if nxt is None and not has and not sk:
            nxt = q.key
    pct = int(round(100 * req_ans / req_total)) if req_total else 100
    return Progress(answered, skipped, req_total, req_ans, pct, nxt, missing)


def sink_payload(question: Question, value: Any) -> Optional[tuple[str, str, Any]]:
    """(table, column, db_value) for a write-through, or None."""
    if not question.sink:
        return None
    table, col = question.sink.split(".", 1)
    if col == "social_media_links":
        out: dict[str, str] = {}
        for url in value:
            host = re.sub(r"^https?://(www\.)?", "", url, flags=re.I).split("/")[0].split(".")[0].lower()
            out.setdefault(host or "link", url)
        return table, col, out
    if col in ("product_service", "target_market"):
        return table, col, ", ".join(value) if isinstance(value, list) else str(value)
    if col == "monthly_budget":
        return table, col, str(value)   # existing column is TEXT
    return table, col, value


def public_question(q: Question) -> dict:
    return {"key": q.key, "group": q.group, "prompt": q.prompt, "kind": q.kind,
            "why": q.why, "required": q.required, "options": list(q.options),
            "min": q.min, "max": q.max, "unit": q.unit, "placeholder": q.placeholder}
