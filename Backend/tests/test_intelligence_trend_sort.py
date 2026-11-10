"""
Round 3 audit (Part E4/C.6) — Intelligence trend ranking must be sorted by
score, deterministically, not left to the model's own list order.

THE BUG: a live Intelligence analysis showed trend #2 scored 85 and trend
#3 scored 88 -- a lower-ranked list position outscoring a higher-ranked
one. The model is asked for a score per trend but nothing enforced that
the returned list order actually reflects those scores.
"""
import asyncio
import os

import pytest

os.environ.setdefault("SUPABASE_URL", "https://stub.supabase.co")
os.environ.setdefault("SUPABASE_SECRET_KEY", "stub")
os.environ.setdefault("NVIDIA_API_KEY", "stub")
os.environ.setdefault("NEXT_PUBLIC_SUPABASE_URL", "https://stub.supabase.co")
os.environ.setdefault("NEXT_PUBLIC_SUPABASE_ANON_KEY", "stub")
os.environ.setdefault("DODO_PAYMENTS_API_KEY", "stub")
os.environ.setdefault("DODO_PAYMENTS_WEBHOOK_SECRET", "stub")

main = pytest.importorskip(
    "main", reason="main.py runtime deps (fastapi/openai/supabase) not installed here")


def run(coro):
    return asyncio.get_event_loop_policy().new_event_loop().run_until_complete(coro)


def _intel_req():
    return main.IntelligenceAnalyzeRequest(brand_name="Gymshark", industry="E-Commerce")


def test_trends_are_sorted_descending_by_score_regardless_of_model_list_order(monkeypatch):
    """Reproduces the literal reported defect shape: the model returns
    trend #2 (score 85) BEFORE trend #3 (score 88) in its own list order."""
    import json

    async def _fake_chat(messages, **kwargs):
        return json.dumps({
            "trends": [
                {"name": "Trend A", "score": 72, "direction": "up", "description": "d", "category": "c"},
                {"name": "Trend B (#2 reported)", "score": 85, "direction": "up", "description": "d", "category": "c"},
                {"name": "Trend C (#3 reported, scores HIGHER than #2)", "score": 88, "direction": "up",
                 "description": "d", "category": "c"},
                {"name": "Trend D", "score": 40, "direction": "down", "description": "d", "category": "c"},
            ],
            "sentiment": {"overall_score": 0.4, "label": "Positive", "breakdown": {}, "key_themes": []},
            "insights": ["i1"], "competitor_gaps": [], "market_opportunities": [],
        })
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)
    monkeypatch.setattr(main, "db_insert_async", lambda *a, **k: asyncio.sleep(0))
    monkeypatch.setattr(main, "log_event", lambda *a, **k: None)

    result = run(main.analyze_intelligence(_intel_req(), current_user={"id": "user-gymshark"}))

    scores = [t["score"] for t in result["trends"]]
    assert scores == sorted(scores, reverse=True), f"trends not sorted by score: {scores}"
    assert result["trends"][0]["name"] == "Trend C (#3 reported, scores HIGHER than #2)"
    assert result["trends"][1]["name"] == "Trend B (#2 reported)"


def test_malformed_trend_entries_do_not_crash_the_response(monkeypatch):
    import json

    async def _fake_chat(messages, **kwargs):
        return json.dumps({
            "trends": [{"name": "Trend A", "score": "not-a-number"}, {"name": "Trend B"}],
            "sentiment": {}, "insights": [], "competitor_gaps": [], "market_opportunities": [],
        })
    monkeypatch.setattr(main, "chat_with_fallback", _fake_chat)
    monkeypatch.setattr(main, "db_insert_async", lambda *a, **k: asyncio.sleep(0))
    monkeypatch.setattr(main, "log_event", lambda *a, **k: None)

    result = run(main.analyze_intelligence(_intel_req(), current_user={"id": "user-gymshark"}))
    assert len(result["trends"]) == 2  # survives, not dropped or crashed
