"""
Day 4 (Sprint 4.2) grep-level tests — analytics completeness.
"""
import os

BACKEND = os.path.join(os.path.dirname(__file__), "..")


def _read_main():
    with open(os.path.join(BACKEND, "main.py"), encoding="utf-8") as f:
        return f.read()


def _read_frontend(relpath):
    fp = os.path.join(BACKEND, "..", "Frontend", relpath)
    with open(fp, encoding="utf-8") as f:
        return f.read()


def test_forecast_scenario_endpoint_exists():
    src = _read_main()
    assert '@app.post("/api/forecast/scenario")' in src
    assert "async def forecast_scenario(" in src
    assert '"projections": projections, "confidenceScore": confidence, "variables": variables' in src


def test_forecast_accuracy_trend_endpoint_exists():
    src = _read_main()
    assert '@app.get("/api/forecast/accuracy-trend")' in src
    assert "forecast_accuracy_history" in src


def test_forecast_cron_writes_history():
    src = _read_main()
    start = src.index("async def _cron_forecast_vs_actuals():")
    end = src.index("\nasync def _cron_winner_refresh", start)
    body = src[start:end]
    assert 'supabase.table("forecast_accuracy_history").insert(' in body


def test_roi_cards_endpoint_exists():
    src = _read_main()
    assert '@app.get("/api/analytics/roi-cards")' in src
    assert '.order("rank"' in src


def test_funnel_endpoint_exists():
    src = _read_main()
    assert '@app.get("/api/analytics/funnel")' in src
    assert "source_platform" in src


def test_evolution_corpus_stats_endpoint_exists():
    src = _read_main()
    assert '@app.get("/api/evolution/corpus-stats")' in src
    assert "LORA_TARGET" in src
    assert "lora_progress" in src


def test_forecast_page_wired_to_scenario_sliders():
    src = _read_frontend("app/(dashboard)/forecast/page.tsx")
    assert "/api/forecast/scenario" in src
    assert "/api/forecast/accuracy-trend" in src
    assert 'type="range"' in src


def test_kpi_matrix_page_wired_to_roi_and_funnel():
    src = _read_frontend("app/(dashboard)/kpi-matrix/page.tsx")
    assert "/api/analytics/roi-cards" in src
    assert "/api/analytics/funnel" in src


def test_evolution_page_wired_to_corpus_stats():
    src = _read_frontend("app/(dashboard)/evolution/page.tsx")
    assert "/api/evolution/corpus-stats" in src
    assert "lora_progress" in src
