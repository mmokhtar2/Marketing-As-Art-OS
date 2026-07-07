"""
Day 3 (Sprint 3.6) grep-level tests — realtime KPI feed + scheduled jobs.

Two production Supabase tables that application code has referenced since
earlier sprints (`kpi_matrix`, `oauth_tokens`) did NOT actually exist —
confirmed via information_schema this sprint — meaning the metrics
aggregation cron and Google OAuth token persistence had been silently
failing. Both tables were created this sprint (additive migration, no
data loss risk since neither table pre-existed).
"""
import os

BACKEND = os.path.join(os.path.dirname(__file__), "..")


def _read_main():
    with open(os.path.join(BACKEND, "main.py"), encoding="utf-8") as f:
        return f.read()


def test_ws_kpis_endpoint_exists():
    src = _read_main()
    assert '@app.websocket("/ws/kpis")' in src
    assert "async def ws_kpis(websocket: WebSocket):" in src
    assert "WebSocketDisconnect" in src


def test_websocket_imported():
    src = _read_main()
    assert "WebSocket, WebSocketDisconnect" in src


def test_forecast_vs_actuals_job_registered_and_implemented():
    src = _read_main()
    assert 'id="forecast_vs_actuals_daily"' in src
    assert "async def _cron_forecast_vs_actuals():" in src
    assert '"forecast_accuracy": accuracy' in src


def test_winner_refresh_job_registered_and_implemented():
    src = _read_main()
    assert 'id="winner_refresh"' in src
    assert "async def _cron_winner_refresh():" in src
    assert '"top_campaign_id": top_id' in src


def test_token_refresh_job_registered_and_implemented():
    src = _read_main()
    assert 'id="oauth_token_refresh"' in src
    assert "async def _cron_token_refresh():" in src
    assert 'grant_type": "refresh_token"' in src


def test_critical_alert_escalation_helper_exists():
    src = _read_main()
    assert "async def _send_critical_alert(subject: str, message: str):" in src
    assert "api.resend.com/emails" in src.split("async def _send_critical_alert")[1][:2000]
    assert "send_whatsapp_message" in src.split("async def _send_critical_alert")[1][:2000]


def test_metrics_aggregation_escalates_on_low_health():
    src = _read_main()
    start = src.index("async def _cron_metrics_aggregation():")
    end = src.index("\nasync def _cron_competitor_refresh", start)
    body = src[start:end]
    assert "_send_critical_alert(" in body
    assert "health < 50" in body


def test_lead_nurture_cron_uses_real_leads_columns():
    """Day 3.6 fix: leads has no name/status columns — real columns are
    name_en/name_ar and nurture_status."""
    src = _read_main()
    start = src.index("async def _cron_lead_nurture():")
    end = src.index("\nasync def _cron_metrics_aggregation", start)
    body = src[start:end]
    assert 'select("id,email,name_en,name_ar,nurture_status,updated_at")' in body
    assert 'l.get("nurture_status")' in body


def test_pdpl_soft_delete_uses_real_leads_columns():
    """Day 3.6 fix: PDPL soft-delete was updating leads.name (doesn't
    exist) and filtering on leads.user_id (doesn't exist, real FK is
    user_email)."""
    src = _read_main()
    start = src.index("# Anonymize leads")
    end = src.index("# Remove OAuth tokens", start)
    body = src[start:end]
    assert '"name_en": anonymized_name' in body
    assert '"name_ar": anonymized_name' in body
    assert '.eq("user_email", user_id)' in body
    assert '"name": anonymized_name,' not in body
