"""
Shared Brand Profile — interview fold-in (Round 2 remediation, Part D2).

WHY THIS FILE EXISTS
  The guided interview (`app/services/interview.py`, `app/api/interview.py`)
  writes 18 answers to `onboarding_answers`, keyed by `user_id`. The one
  cross-module profile every generator is *supposed* to read —
  `brands.ai_context` (see main.py's "SHARED BRAND PROFILE (P0-B fix)"
  block, keyed by `brand_id`) — was, until this module, populated only from
  each generator's own per-call request body. The interview and the
  generators were two parallel systems that never intersected (see
  `audit/round2/interview-trace.md` §4-5 for the full read-only trace that
  found this).

  This module is the glue. It:
    1. Normalizes interview answers into a typed sub-object with per-field
       provenance (`ai_context["interview"]`).
    2. Merges that sub-object into `ai_context` additively — it NEVER
       touches the generator-owned top-level keys (brand_name, industry,
       tone, colors, slogan, business_type, primary_platform,
       social_media_links, competitors, product_service, target_market;
       see the patch dict in main.py's `analyze_brand`), so a user's own
       slogan/tone/colours/competitors set via Brand DNA/Audience/SWOT is
       never clobbered by an interview answer, and vice versa.
    3. Exposes a completeness score and a per-call "inputs_used" helper so
       every generator can show which interview-derived fields it actually
       folded into a specific generation call.

DESIGN DECISION — write-time merge, not read-time
  `save_answer` (app/api/interview.py) already does a Supabase round-trip
  per answer. Merging into `ai_context` at that point means every
  downstream read (`main.py:_load_brand_profile`) is always current with
  zero extra work at generation time, and a merge bug only needs fixing in
  one place. The tradeoff: a direct SQL edit to `onboarding_answers` that
  bypasses the API is not reflected — acceptable, since nothing else in
  this codebase writes that table directly either.

TENANT ISOLATION
  Every DB read/write here is scoped by `user_id` (to resolve brand_id) and
  then by BOTH `id` AND `user_id` (to touch that brand's `ai_context`) —
  the same double-scoping `_load_brand_profile`/`_save_brand_profile` in
  main.py already rely on. A brand_id that does not belong to the caller
  matches zero rows; it is never guessed or inferred from another tenant.
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable, Optional

from app.services import interview as iv

logger = logging.getLogger("maa.brand_profile")

SbRest = Callable[..., Awaitable[Any]]

# Which onboarding_answers key belongs to which Brand Profile category.
# "seasonality" is a reserved category: no current interview question
# collects seasonality data, so it stays empty until a question is added —
# this is a genuine data gap, not something this module fabricates.
INTERVIEW_CATEGORY: dict[str, str] = {
    "primary_goal": "goals",
    "leads_target": "goals",
    "revenue_target": "goals",
    "cpl_target": "goals",
    "reach_target": "goals",
    "engagement_rate_target": "goals",
    "roi_target": "goals",
    "business_model": "business",
    "sales_cycle": "business",
    "top_offers": "product_lines",
    "avg_order_value": "baselines",
    "baseline_monthly_leads": "baselines",
    "baseline_monthly_revenue": "baselines",
    "baseline_cpl": "baselines",
    "monthly_budget": "budgets",
    "spend_approver": "constraints",
    "active_channels": "channels",
    "social_links": "channels",
    "target_markets": "markets",
    "competitors": "competitors",
    "team_size": "team",
}
assert set(INTERVIEW_CATEGORY) == set(iv.BY_KEY), (
    "every interview question must be categorized in INTERVIEW_CATEGORY")

CATEGORIES = ("goals", "business", "product_lines", "baselines", "budgets",
              "constraints", "channels", "markets", "competitors", "team",
              "seasonality")

# Generator-owned top-level ai_context fields. Mirrors the patch dict
# `analyze_brand` passes to `_save_brand_profile` in main.py — the interview
# merge below never writes to any of these.
GENERATOR_PROFILE_FIELDS = (
    "brand_name", "industry", "tone", "colors", "product_service",
    "target_market", "slogan", "business_type", "primary_platform",
    "social_media_links", "competitors",
)

INTERVIEW_PROFILE_FIELDS = tuple(iv.BY_KEY.keys())


# ─────────────────────────────────────────────────────────────────────────
# Pure functions (no I/O — fully unit-testable without a database)
# ─────────────────────────────────────────────────────────────────────────

def build_interview_fields(rows: dict[str, dict], now: Optional[str] = None) -> dict[str, dict]:
    """rows: question key -> {"value":..., "skipped": bool, ...} — the exact
    shape `app/api/interview.py:load_rows` returns. Returns
    field -> {"value", "category", "source", "updated_at"} for every
    answered, non-skipped row. Unknown keys are ignored rather than guessed.
    """
    now = now or datetime.now(timezone.utc).isoformat()
    out: dict[str, dict] = {}
    for key, row in (rows or {}).items():
        if key not in iv.BY_KEY:
            continue
        if not row or row.get("skipped") or row.get("value") is None:
            continue
        out[key] = {
            "value": row["value"],
            "category": INTERVIEW_CATEGORY.get(key, "other"),
            "source": "user-stated",
            "updated_at": row.get("updated_at") or now,
        }
    return out


def merge_interview_into_ai_context(ai_context: Optional[dict], rows: dict[str, dict]) -> dict:
    """Additive, non-destructive merge: only ever sets/replaces
    `ai_context["interview"]`. Every other top-level key a generator has set
    (brand_name, slogan, tone, colors, competitors, ...) passes through
    completely untouched.

    `rows` is expected to be the FULL current set of this user's interview
    answers (as `load_rows()` returns), not a single delta — so a key
    missing from `rows` means "never answered", and this function correctly
    keeps whatever was merged for it last time rather than deleting it.
    """
    ai_context = dict(ai_context or {})
    existing_interview = dict(ai_context.get("interview") or {})
    new_fields = build_interview_fields(rows)
    merged_interview = {**existing_interview, **new_fields}
    ai_context["interview"] = merged_interview
    return ai_context


def by_category(ai_context: Optional[dict]) -> dict[str, dict[str, Any]]:
    """Group the interview sub-object by category -> {field: value}, for
    generators that want "give me the baselines/goals/budgets/..." rather
    than raw per-field provenance dicts."""
    interview = (ai_context or {}).get("interview") or {}
    grouped: dict[str, dict[str, Any]] = {c: {} for c in CATEGORIES}
    for field, entry in interview.items():
        if not isinstance(entry, dict):
            continue
        cat = entry.get("category", "other")
        grouped.setdefault(cat, {})[field] = entry.get("value")
    return grouped


def inputs_used(ai_context: Optional[dict], fields: Optional[tuple[str, ...]] = None) -> list[str]:
    """Interview question keys whose value is non-null — i.e. what a
    generation call actually had available to fold into its prompt.
    Pass `fields` to restrict to the subset a given generator cares about;
    omit for "every interview field this brand has populated"."""
    interview = (ai_context or {}).get("interview") or {}
    keys = fields if fields is not None else tuple(interview.keys())
    out = []
    for k in keys:
        entry = interview.get(k)
        if isinstance(entry, dict) and entry.get("value") not in (None, "", [], {}):
            out.append(k)
    return sorted(out)


def completeness_score(ai_context: Optional[dict]) -> dict:
    """Fraction of the full Brand Profile (generator fields + interview
    fields) that is populated for this brand. Never raises — an empty/None
    ai_context just reports everything missing."""
    ai_context = ai_context or {}
    interview = ai_context.get("interview") or {}
    populated: list[str] = []
    missing: list[str] = []
    for f in GENERATOR_PROFILE_FIELDS:
        v = ai_context.get(f)
        (populated if v not in (None, "", [], {}) else missing).append(f)
    for f in INTERVIEW_PROFILE_FIELDS:
        entry = interview.get(f)
        v = entry.get("value") if isinstance(entry, dict) else None
        (populated if v not in (None, "", [], {}) else missing).append(f"interview.{f}")
    total = len(GENERATOR_PROFILE_FIELDS) + len(INTERVIEW_PROFILE_FIELDS)
    return {
        "score": round(len(populated) / total, 4) if total else 0.0,
        "populated_count": len(populated),
        "total_fields": total,
        "missing_fields": missing,
    }


def format_category_for_prompt(grouped: dict[str, dict[str, Any]], categories: tuple[str, ...]) -> str:
    """Small helper for generators: render the requested categories as a
    short 'Category: field=value, field=value' block to splice into a
    prompt. Returns "" (not a placeholder sentence) when nothing is set, so
    callers can decide how to phrase "not provided" themselves."""
    lines = []
    for cat in categories:
        fields = {k: v for k, v in (grouped.get(cat) or {}).items() if v not in (None, "", [], {})}
        if fields:
            lines.append(f"{cat}: " + ", ".join(f"{k}={v}" for k, v in fields.items()))
    return "\n".join(lines)


# ─────────────────────────────────────────────────────────────────────────
# DB glue — interview.py only has the async REST helper (sb_rest), not the
# supabase-py client main.py uses, so this mirrors main.py's
# `_get_or_create_brand_id` / `_load_brand_profile` / `_save_brand_profile`
# using that same REST seam (keeps this module testable via a fake sb_rest).
# ─────────────────────────────────────────────────────────────────────────

async def ensure_brand_id(sb_rest: SbRest, user_id: str, name_hint: str = "My brand") -> Optional[str]:
    """REST-based twin of main.py's `_get_or_create_brand_id`: resolve this
    user's single `brands.id` (1 row per user_id, enforced by the
    `brands_user_id_key` unique index — migrations/001:435), creating it if
    the interview is the first thing this user has ever done.

    Returns None (never raises) on any failure. Callers must treat None as
    "profile sync skipped this time" — the interview answer itself is
    already durably saved in `onboarding_answers` regardless of this step.
    """
    try:
        rows = await sb_rest("GET", "brands", params={
            "user_id": f"eq.{user_id}", "select": "id", "limit": "1"})
        if rows:
            return rows[0]["id"]
    except Exception as e:  # noqa: BLE001
        logger.warning("[brand_profile] brand lookup failed: %s", e)
        return None
    try:
        created = await sb_rest("POST", "brands", json={
            "user_id": user_id, "name": name_hint, "ai_context": {}},
            prefer="return=representation")
        if created:
            return created[0]["id"]
    except Exception as e:  # noqa: BLE001
        logger.warning("[brand_profile] brand create failed: %s", e)
    return None


async def load_ai_context(sb_rest: SbRest, brand_id: str, user_id: str) -> dict:
    """Scoped by id AND user_id — a brand_id that is not this user's
    matches zero rows, never another tenant's context."""
    try:
        rows = await sb_rest("GET", "brands", params={
            "id": f"eq.{brand_id}", "user_id": f"eq.{user_id}",
            "select": "ai_context", "limit": "1"})
    except Exception as e:  # noqa: BLE001
        logger.warning("[brand_profile] profile read failed: %s", e)
        return {}
    return (rows[0].get("ai_context") if rows else {}) or {}


async def sync_interview_to_brand_profile(
    sb_rest: SbRest, user_id: str, rows: dict[str, dict],
) -> Optional[str]:
    """Fold this user's full current interview answers into their
    `brands.ai_context`. Best-effort: logs and returns None on any failure
    rather than raising, because this runs inside the interview
    answer/skip request path and must never turn a successful answer save
    into a 500.

    Returns the brand_id on success (or on a no-op "nothing changed"), None
    if the sync could not be completed.
    """
    brand_id = await ensure_brand_id(sb_rest, user_id)
    if not brand_id:
        return None
    current_ctx = await load_ai_context(sb_rest, brand_id, user_id)
    merged_ctx = merge_interview_into_ai_context(current_ctx, rows)
    if merged_ctx == current_ctx:
        return brand_id
    try:
        await sb_rest(
            "PATCH", "brands",
            params={"id": f"eq.{brand_id}", "user_id": f"eq.{user_id}"},
            json={"ai_context": merged_ctx, "updated_at": datetime.now(timezone.utc).isoformat()},
            prefer="return=minimal",
        )
    except Exception as e:  # noqa: BLE001
        logger.warning("[brand_profile] profile sync write failed: %s", e)
        return None
    return brand_id
