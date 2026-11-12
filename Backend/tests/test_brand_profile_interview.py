"""
Round 2 remediation (Part D2): interview answers -> shared BrandProfile ->
downstream generators.

Covers:
  (unit, no I/O)   app/services/brand_profile.py's pure merge/completeness/
                   inputs_used logic.
  (DB glue)        sync_interview_to_brand_profile against a fake sb_rest.
  (a) a baseline answer changing what a downstream generator (Intelligence
      Hub) actually receives in its constructed prompt context.
  (b) a missing/incomplete interview produces a visible "needs completion"
      signal (non-zero missing_fields / score < 1), never a silently
      defaulted value.
  (c) two-tenant isolation: one brand's interview-derived context never
      leaks into another brand's generation call.

Tests that exercise main.py's real route functions follow the same
monkeypatch-the-network-edges pattern as tests/test_tenant_isolation.py and
skip (via importorskip) when main.py's runtime deps are not installed here.
"""
import asyncio
import os

import pytest

from app.services import brand_profile as bp
from app.services import interview as iv


def run(coro):
    return asyncio.get_event_loop_policy().new_event_loop().run_until_complete(coro)


# ── pure logic: build_interview_fields / merge / by_category ──────────────

def test_build_interview_fields_skips_skipped_and_null_and_unknown_keys():
    rows = {
        "baseline_monthly_revenue": {"value": 50000, "skipped": False, "updated_at": "t1"},
        "leads_target": {"value": None, "skipped": False, "updated_at": "t2"},
        "team_size": {"value": None, "skipped": True, "updated_at": "t3"},
        "not_a_real_question": {"value": "x", "skipped": False},
    }
    fields = bp.build_interview_fields(rows)
    assert set(fields) == {"baseline_monthly_revenue"}
    entry = fields["baseline_monthly_revenue"]
    assert entry["value"] == 50000
    assert entry["source"] == "user-stated"
    assert entry["category"] == "baselines"
    assert entry["updated_at"] == "t1"


def test_every_question_key_is_categorized():
    # INTERVIEW_CATEGORY must cover every current question — the module
    # asserts this at import time too; re-check explicitly here so a future
    # new question without a category fails a visible test, not an import.
    assert set(bp.INTERVIEW_CATEGORY) == set(iv.BY_KEY)
    assert set(bp.INTERVIEW_PROFILE_FIELDS) == set(iv.BY_KEY)


def test_merge_is_additive_and_never_touches_generator_fields():
    ai_context = {
        "brand_name": "Gymshark", "slogan": "Be a visionary.", "tone": "Energetic",
        "colors": ["#000"], "competitors": [{"name": "Lululemon"}],
    }
    rows = {"monthly_budget": {"value": 5000, "skipped": False, "updated_at": "t1"}}
    merged = bp.merge_interview_into_ai_context(ai_context, rows)

    # Generator-owned fields pass through byte-for-byte.
    assert merged["brand_name"] == "Gymshark"
    assert merged["slogan"] == "Be a visionary."
    assert merged["tone"] == "Energetic"
    assert merged["colors"] == ["#000"]
    assert merged["competitors"] == [{"name": "Lululemon"}]
    # Interview field landed under its own sub-object.
    assert merged["interview"]["monthly_budget"]["value"] == 5000
    assert merged["interview"]["monthly_budget"]["source"] == "user-stated"


def test_merge_keeps_previously_merged_fields_not_present_in_this_call():
    ctx_after_first_answer = bp.merge_interview_into_ai_context(
        {}, {"monthly_budget": {"value": 5000, "skipped": False}})
    # Second save: `rows` is the FULL current set (per load_rows semantics),
    # now also containing a second answered question but NOT re-including
    # monthly_budget's row content changing — budget must still be there.
    rows_second_call = {
        "monthly_budget": {"value": 5000, "skipped": False},
        "team_size": {"value": "solo", "skipped": False},
    }
    ctx_after_second = bp.merge_interview_into_ai_context(ctx_after_first_answer, rows_second_call)
    assert ctx_after_second["interview"]["monthly_budget"]["value"] == 5000
    assert ctx_after_second["interview"]["team_size"]["value"] == "solo"


def test_merge_updates_an_existing_field_when_the_answer_changes():
    ctx = bp.merge_interview_into_ai_context(
        {}, {"baseline_monthly_revenue": {"value": 10000, "skipped": False}})
    assert ctx["interview"]["baseline_monthly_revenue"]["value"] == 10000
    # The user goes back and changes their answer.
    ctx2 = bp.merge_interview_into_ai_context(
        ctx, {"baseline_monthly_revenue": {"value": 85000, "skipped": False}})
    assert ctx2["interview"]["baseline_monthly_revenue"]["value"] == 85000


def test_by_category_groups_fields_correctly():
    ctx = bp.merge_interview_into_ai_context({}, {
        "baseline_monthly_revenue": {"value": 50000, "skipped": False},
        "monthly_budget": {"value": 5000, "skipped": False},
        "target_markets": {"value": ["UAE", "UK"], "skipped": False},
        "active_channels": {"value": ["instagram"], "skipped": False},
        "primary_goal": {"value": "online_sales", "skipped": False},
    })
    grouped = bp.by_category(ctx)
    assert grouped["baselines"] == {"baseline_monthly_revenue": 50000}
    assert grouped["budgets"] == {"monthly_budget": 5000}
    assert grouped["markets"] == {"target_markets": ["UAE", "UK"]}
    assert grouped["channels"] == {"active_channels": ["instagram"]}
    assert grouped["goals"] == {"primary_goal": "online_sales"}
    # Reserved, currently-uncollected category stays empty rather than
    # being fabricated.
    assert grouped["seasonality"] == {}


def test_inputs_used_reports_only_non_null_fields():
    ctx = bp.merge_interview_into_ai_context({}, {
        "monthly_budget": {"value": 5000, "skipped": False},
        "spend_approver": {"value": None, "skipped": False},
    })
    assert bp.inputs_used(ctx) == ["monthly_budget"]
    assert bp.inputs_used({}) == []
    assert bp.inputs_used(None) == []


def test_format_category_for_prompt_omits_empty_categories():
    grouped = {"baselines": {"baseline_monthly_revenue": 50000}, "goals": {}}
    text = bp.format_category_for_prompt(grouped, ("baselines", "goals", "markets"))
    assert "baselines: baseline_monthly_revenue=50000" in text
    assert "goals:" not in text
    assert "markets:" not in text


# ── (b) completeness: a visible "needs completion" signal, never silent ───

def test_completeness_score_on_empty_profile_reports_everything_missing():
    result = bp.completeness_score({})
    assert result["score"] == 0.0
    assert result["populated_count"] == 0
    assert result["total_fields"] == len(bp.GENERATOR_PROFILE_FIELDS) + len(bp.INTERVIEW_PROFILE_FIELDS)
    assert "interview.baseline_monthly_revenue" in result["missing_fields"]
    assert "brand_name" in result["missing_fields"]


def test_completeness_score_rises_as_fields_are_filled_in():
    empty = bp.completeness_score({})
    ctx = {"brand_name": "Gymshark"}
    ctx = bp.merge_interview_into_ai_context(ctx, {
        "monthly_budget": {"value": 5000, "skipped": False},
        "baseline_monthly_revenue": {"value": 50000, "skipped": False},
    })
    partial = bp.completeness_score(ctx)
    assert partial["score"] > empty["score"]
    assert partial["populated_count"] == 3
    assert "brand_name" not in partial["missing_fields"]
    assert "interview.monthly_budget" not in partial["missing_fields"]
    # Still visibly incomplete — never silently reported as done.
    assert partial["score"] < 1.0
    assert "interview.leads_target" in partial["missing_fields"]


# ── DB glue: sync_interview_to_brand_profile against a fake sb_rest ────────

class _FakeSbRest:
    """Minimal fake of app.services.supabase_rest.sb_rest's call shape,
    scoped to the `brands` table only (what brand_profile.py touches)."""

    def __init__(self, existing_brand=None):
        self.brands = {}
        if existing_brand:
            self.brands[existing_brand["id"]] = existing_brand
        self.patches = []

    async def __call__(self, method, path, params=None, json=None, prefer=None, **kw):
        assert path == "brands", f"unexpected table {path}"
        if method == "GET":
            if params and "id" in params:
                bid = params["id"].removeprefix("eq.")
                row = self.brands.get(bid)
                return [{"ai_context": row.get("ai_context", {})}] if row else []
            if params and "user_id" in params:
                uid = params["user_id"].removeprefix("eq.")
                rows = [b for b in self.brands.values() if b["user_id"] == uid]
                return [{"id": b["id"]} for b in rows]
            return []
        if method == "POST":
            new_id = f"brand-{len(self.brands) + 1}"
            row = {"id": new_id, "user_id": json["user_id"], "ai_context": json.get("ai_context", {})}
            self.brands[new_id] = row
            return [row]
        if method == "PATCH":
            bid = params["id"].removeprefix("eq.")
            self.brands[bid]["ai_context"] = json["ai_context"]
            self.patches.append((bid, json["ai_context"]))
            return []
        raise AssertionError(f"unexpected call {method} {path}")


def test_sync_creates_brand_row_when_none_exists_and_merges():
    sb = _FakeSbRest()
    rows = {"monthly_budget": {"value": 5000, "skipped": False}}
    brand_id = run(bp.sync_interview_to_brand_profile(sb, "user-1", rows))
    assert brand_id is not None
    assert sb.brands[brand_id]["ai_context"]["interview"]["monthly_budget"]["value"] == 5000


def test_sync_preserves_existing_generator_fields():
    sb = _FakeSbRest(existing_brand={
        "id": "brand-1", "user_id": "user-1",
        "ai_context": {"brand_name": "Gymshark", "slogan": "Be a visionary."},
    })
    rows = {"baseline_monthly_revenue": {"value": 50000, "skipped": False}}
    brand_id = run(bp.sync_interview_to_brand_profile(sb, "user-1", rows))
    assert brand_id == "brand-1"
    ctx = sb.brands["brand-1"]["ai_context"]
    assert ctx["brand_name"] == "Gymshark"
    assert ctx["slogan"] == "Be a visionary."
    assert ctx["interview"]["baseline_monthly_revenue"]["value"] == 50000


def test_sync_is_a_noop_write_when_nothing_changed():
    sb = _FakeSbRest(existing_brand={
        "id": "brand-1", "user_id": "user-1",
        "ai_context": {"interview": {"monthly_budget": {
            "value": 5000, "category": "budgets", "source": "user-stated", "updated_at": "t1"}}},
    })
    rows = {"monthly_budget": {"value": 5000, "skipped": False, "updated_at": "t1"}}
    run(bp.sync_interview_to_brand_profile(sb, "user-1", rows))
    assert sb.patches == [], "identical merge result must not trigger a write"


def test_sync_never_cross_tenant_writes():
    """A brand owned by a different user_id must never be resolved or
    patched by sync_interview_to_brand_profile — GET/PATCH are both scoped
    by user_id in app/services/brand_profile.py."""
    sb = _FakeSbRest(existing_brand={
        "id": "brand-other", "user_id": "someone-else",
        "ai_context": {"brand_name": "RivalCo"},
    })
    rows = {"monthly_budget": {"value": 5000, "skipped": False}}
    brand_id = run(bp.sync_interview_to_brand_profile(sb, "user-1", rows))
    # No brands row for user-1 exists, so a NEW one is created, never
    # RivalCo's.
    assert brand_id != "brand-other"
    assert sb.brands["brand-other"]["ai_context"] == {"brand_name": "RivalCo"}


# ── (a) and (c): wiring into a real generator + two-tenant isolation ──────

main = pytest.importorskip(
    "main", reason="main.py runtime deps (fastapi/openai/supabase) not installed here")

os.environ.setdefault("SUPABASE_URL", "https://stub.supabase.co")
os.environ.setdefault("SUPABASE_SECRET_KEY", "stub")
os.environ.setdefault("NVIDIA_API_KEY", "stub")
os.environ.setdefault("NEXT_PUBLIC_SUPABASE_URL", "https://stub.supabase.co")
os.environ.setdefault("NEXT_PUBLIC_SUPABASE_ANON_KEY", "stub")


def _profile_for(brand_ai_contexts):
    """brand_ai_contexts: brand_id -> ai_context. Returns an async
    _load_brand_profile stand-in scoped by brand_id, the same contract the
    real function has (a brand_id not in the map returns {})."""
    async def _load(brand_id, owner_id):
        return brand_ai_contexts.get(brand_id, {})
    return _load


def _brand_id_for(mapping):
    async def _get_or_create(owner_id, name_hint=""):
        return mapping[owner_id]
    return _get_or_create


def test_intelligence_hub_prompt_changes_when_interview_baseline_changes(monkeypatch):
    """(a) An interview answer (a revenue/market baseline) changing must
    change what the downstream generator actually puts in its prompt
    context — asserted on the constructed prompt text, not LLM output."""
    monkeypatch.setattr(main, "log_event", lambda *a, **k: None)
    monkeypatch.setattr(main, "db_insert_async", lambda *a, **k: asyncio.sleep(0))
    monkeypatch.setattr(main, "_get_or_create_brand_id", _brand_id_for({"owner-1": "brand-1"}))

    captured = {}

    async def _fake_chat(messages, **kwargs):
        captured["prompt"] = messages[-1]["content"]
        import json as _json
        return _json.dumps({"trends": [], "sentiment": {"overall_score": 0, "label": "Neutral",
                            "breakdown": {}, "key_themes": []}, "insights": [],
                            "competitor_gaps": [], "market_opportunities": []})
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)

    req = main.IntelligenceAnalyzeRequest(brand_name="Gymshark", industry="Apparel")

    # First call: no interview data yet.
    monkeypatch.setattr(main, "_load_brand_profile", _profile_for({}))
    result_without = run(main.analyze_intelligence(req, current_user={"id": "owner-1"}))
    prompt_without = captured["prompt"]
    # W1 (G9): the trace now also lists Brand Profile and request fields;
    # what this asserts is unchanged: no interview-derived input was used.
    assert not [i for i in result_without["inputs_used"] if i.startswith("interview.")]
    assert "UAE" not in prompt_without

    # Second call: the user has since answered target_markets="UAE" in the
    # interview, folded into brand-1's ai_context by the (already-tested)
    # merge glue.
    ai_context = bp.merge_interview_into_ai_context(
        {}, {"target_markets": {"value": ["UAE"], "skipped": False}})
    monkeypatch.setattr(main, "_load_brand_profile", _profile_for({"brand-1": ai_context}))
    result_with = run(main.analyze_intelligence(req, current_user={"id": "owner-1"}))
    prompt_with = captured["prompt"]

    assert "UAE" in prompt_with
    assert prompt_with != prompt_without
    assert "target_markets" in result_with["inputs_used"]
    assert "interview.target_markets" in result_with["inputs_used"]


def test_intelligence_hub_two_tenant_isolation(monkeypatch):
    """(c) Gymshark's interview data must never leak into another brand's
    generation context, even when both calls hit the same code path in
    the same process."""
    monkeypatch.setattr(main, "log_event", lambda *a, **k: None)
    monkeypatch.setattr(main, "db_insert_async", lambda *a, **k: asyncio.sleep(0))
    monkeypatch.setattr(main, "_get_or_create_brand_id",
                        _brand_id_for({"owner-gymshark": "brand-gymshark", "owner-rivalco": "brand-rivalco"}))

    gymshark_ctx = bp.merge_interview_into_ai_context(
        {}, {"target_markets": {"value": ["UAE", "UK"], "skipped": False},
             "primary_goal": {"value": "online_sales", "skipped": False}})
    rivalco_ctx = bp.merge_interview_into_ai_context(
        {}, {"target_markets": {"value": ["Germany"], "skipped": False}})
    monkeypatch.setattr(main, "_load_brand_profile",
                        _profile_for({"brand-gymshark": gymshark_ctx, "brand-rivalco": rivalco_ctx}))

    captured = []

    async def _fake_chat(messages, **kwargs):
        captured.append(messages[-1]["content"])
        import json as _json
        return _json.dumps({"trends": [], "sentiment": {"overall_score": 0, "label": "Neutral",
                            "breakdown": {}, "key_themes": []}, "insights": [],
                            "competitor_gaps": [], "market_opportunities": []})
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)

    run(main.analyze_intelligence(main.IntelligenceAnalyzeRequest(brand_name="Gymshark", industry="Apparel"),
                                   current_user={"id": "owner-gymshark"}))
    run(main.analyze_intelligence(main.IntelligenceAnalyzeRequest(brand_name="RivalCo", industry="Software"),
                                   current_user={"id": "owner-rivalco"}))

    gymshark_prompt, rivalco_prompt = captured
    assert "online_sales" in gymshark_prompt
    assert "online_sales" not in rivalco_prompt
    assert "UAE" in gymshark_prompt
    assert "UAE" not in rivalco_prompt
    assert "Germany" in rivalco_prompt
    assert "Germany" not in gymshark_prompt
