"""
Day 3 (Sprint 3.4) grep-level tests — real data connectors.
"""
import os
import sys

BACKEND = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, BACKEND)


def _read_main():
    with open(os.path.join(BACKEND, "main.py"), encoding="utf-8") as f:
        return f.read()


def _read(path):
    with open(os.path.join(BACKEND, path), encoding="utf-8") as f:
        return f.read()


def test_apify_signals_module_importable():
    from ml_infrastructure import apify_signals
    assert callable(apify_signals.fetch_market_signals)
    assert callable(apify_signals.fetch_google_reviews)
    assert callable(apify_signals.fetch_app_store_reviews)


def test_intelligence_v1_hardcoded_apify_token_removed():
    src = _read("app/api/v1/intelligence.py")
    assert "apify_api_TXc7vL0qBXT503pPbr2a4agetc71Wg44nigG" not in src
    assert 'os.getenv("APIFY_API_TOKEN"' in src


def test_intelligence_analyze_uses_live_apify_signals():
    src = _read_main()
    assert "fetch_market_signals(" in src
    assert "LIVE MARKET SIGNALS" in src


def test_market_opportunity_uses_connectors():
    src = _read_main()
    assert "fetch_google_reviews(" in src
    assert "fetch_app_store_reviews(" in src
    assert "app_store_id: Optional[str] = None" in src
    assert "google_maps_query: Optional[str] = None" in src


def test_meta_publish_endpoint_exists():
    src = _read_main()
    assert '@app.post("/api/meta/publish")' in src
    assert "async def api_meta_publish(" in src
    assert 'db_insert_async("scheduled_posts"' in src


def test_meta_webhook_fixed_to_real_prediction_outcomes_columns():
    src = _read("ml_infrastructure/webhook_handlers/meta_webhooks.py")
    assert '"actual_reach"' not in src
    assert '"actual_engagement"' not in src
    assert '"delta_reach": metrics.get("reach", 0)' in src
    assert '"delta_engagement": metrics.get("engagement_rate", 0)' in src
    assert '"actual_conversions": metrics.get("conversions", 0)' in src


def test_ga4_report_endpoint_already_live():
    """Day 3.4 'Done when: GA4 report live' was already satisfied by Day 1
    work — this just confirms the real (non-mock) code path is present."""
    src = _read_main()
    assert '@app.post("/api/analytics/ga4/report")' in src
    assert "analyticsdata.googleapis.com" in src
