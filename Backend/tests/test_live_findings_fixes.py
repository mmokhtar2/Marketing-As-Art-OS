"""Fixes for problems found while testing the live app (2026-11-13)."""
import re
from pathlib import Path
from types import SimpleNamespace

import pytest

from tests._route_harness import E, Fakes, USERS, main, run  # adds the repo root to sys.path
from app.engines.plan_ledger import build_plan_ledger, weeks_from_timeframe  # noqa: E402

BACKEND = Path(main.__file__).resolve().parent
RETIRED = ("nvidia/nemotron-3-super-120b-a12b", "openai/gpt-oss-120b")


@pytest.mark.parametrize("tf,weeks", [("30 days", 4), ("60 days", 8), ("90 days", 12), ("6 weeks", 6),
                                      ("3 months", 12), ("", 12), ("abc", 12)])
def test_timeframe_maps_to_weeks(tf, weeks):
    assert weeks_from_timeframe(tf) == weeks


def test_sixty_day_plan_has_eight_weeks_and_spend_still_sums():
    led = build_plan_ledger("50000 USD", weeks=weeks_from_timeframe("60 days")).to_dict()
    assert len(led["weeks"]) == 8 and sum(w["budget"] for w in led["weeks"]) == pytest.approx(50000, abs=0.05)


def test_strategy_route_returns_exactly_the_timeframe_weeks(monkeypatch):
    fakes = Fakes(monkeypatch)
    fakes.reply({"strategy_title": "Gymshark plan", "executive_summary": "Grow Gymshark.", "channels": [],
                 "kpi_targets": {}, "week_by_week_actions": [{"week": n, "focus": f"f{n}", "actions": ["a"]} for n in range(1, 13)]})
    req = main.StrategyRequest(brand_name="Gymshark", industry="x", budget="50000 USD", goals="g", timeframe="60 days",
                               channels="Instagram, TikTok")
    data = run(main.generate_strategy(req, current_user=USERS["gymshark"]))["strategy"]
    assert data["plan_weeks"] == 8 and [w["week"] for w in data["week_by_week_actions"]] == list(range(1, 9))
    assert len(data["ledger"]["weekly_allocation"]) == 8
    assert "8 weeks" in fakes.prompts[0]


def test_no_retired_model_id_is_used_in_code():
    hits = []
    for f in [BACKEND / "main.py", *(BACKEND / "app").rglob("*.py")]:
        for n, line in enumerate(f.read_text(encoding="utf-8", errors="ignore").split("\n"), 1):
            code = line.split("#")[0]
            if any(f'"{m}"' in code or f"'{m}'" in code for m in RETIRED):
                hits.append(f"{f.name}:{n}")
    assert not hits, hits
    assert main.MODEL_MAIN not in RETIRED and main.MODEL_FAST not in RETIRED


def test_groq_requests_are_clamped_to_the_providers_output_limit(monkeypatch):
    seen = {}

    class _Completions:
        def create(self, **kw):
            seen.update(kw)
            return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content="{}"))])

    class _OAI:
        def __init__(self, **kw):
            self.chat = SimpleNamespace(completions=_Completions())

    import openai
    monkeypatch.setattr(openai, "OpenAI", _OAI)
    main._alt_chat(("groq", "https://x", "k", "qwen/qwen3.8-27b"), [{"role": "user", "content": "hi"}], 3000)
    assert seen["max_tokens"] == 900
    main._alt_chat(("groq", "https://x", "k", "openai/gpt-oss-120b"), [{"role": "user", "content": "hi"}], 3000)
    assert seen["max_tokens"] == 2500
    main._alt_chat(("openrouter", "https://x", "k", "m"), [{"role": "user", "content": "hi"}], 3000)
    assert seen["max_tokens"] == 3000


def test_market_opportunity_latest_is_scoped_to_the_callers_brand(monkeypatch):
    Fakes(monkeypatch)
    rows = {"brand-gym": {"id": "r1", "created_at": "2026-11-13T10:00:00", "opportunities": []}}
    queried = []

    def _request(method, path, *a, **k):
        queried.append(path)
        bid = re.search(r"brand_id=eq\.([^&]+)", path)
        return [rows[bid.group(1)]] if bid and bid.group(1) in rows else []

    async def _owned(user):
        return ["brand-gym"] if user["id"] == "owner-gym" else ["brand-law"]

    monkeypatch.setattr(main, "supabase_request", _request)
    monkeypatch.setattr(main, "_owned_brand_ids", _owned)
    mine = run(main.market_opportunity_latest("brand-gym", current_user=USERS["gymshark"]))
    assert mine["has_analysis"] is True and mine["created_at"] == "2026-11-13T10:00:00"
    theirs = run(main.market_opportunity_latest("brand-gym", current_user=USERS["second"]))
    assert theirs == {"has_analysis": False}, "another tenant's brand id returns nothing"
    assert all("brand-gym" not in q for q in queried[1:]), "the foreign id was never queried"
