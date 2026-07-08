"""
Day 4 (Sprint 4.1) grep-level tests — compliance + control.
"""
import os

BACKEND = os.path.join(os.path.dirname(__file__), "..")


def _read(path):
    with open(os.path.join(BACKEND, path), encoding="utf-8") as f:
        return f.read()


def _read_main():
    return _read("main.py")


def test_export_data_covers_all_tables():
    src = _read_main()
    start = src.index("tables_to_export = [")
    end = src.index("]", start)
    body = src[start:end]
    for t in ["conversation_history", "embeddings", "notification_prefs", "atu_ledger", "scheduled_posts", "api_keys"]:
        assert f'"{t}"' in body, f"export missing table: {t}"


def test_hard_delete_uses_7day_grace_period():
    src = _read_main()
    assert "account_deletions" in src
    assert "timedelta(days=7)" in src
    assert '"status": "SCHEDULED"' in src
    assert '@app.post("/api/user/delete-account/cancel")' in src


def test_purge_cron_registered_and_implemented():
    src = _read_main()
    assert 'id="account_deletion_purge_daily"' in src
    assert "async def _cron_purge_expired_deletions():" in src
    assert '"status": "purged"' in src


def test_notification_prefs_endpoints_exist():
    src = _read_main()
    assert '@app.get("/api/user/notification-prefs")' in src
    assert '@app.put("/api/user/notification-prefs")' in src
    assert "from app.services.notification_prefs import get_notification_pref" in src


def test_notification_prefs_service_module_exists():
    src = _read("app/services/notification_prefs.py")
    assert "async def get_notification_pref(user_id: str, key: str) -> bool:" in src


def test_hot_alert_honors_notification_prefs():
    src = _read("app/engines/lead_scoring_engine.py")
    assert "owner_user_id" in src
    assert "get_notification_pref" in src
    assert "notification_prefs_opted_out" in src


def test_admin_endpoints_exist_and_gated():
    src = _read_main()
    assert "def _require_admin(request: Request):" in src
    for ep in [
        '@app.get("/api/admin/system-health")',
        '@app.get("/api/admin/users/search")',
        '@app.post("/api/admin/users/{user_id}/override-plan")',
        '@app.get("/api/admin/users/{user_id}/atu-usage")',
    ]:
        assert ep in src, f"missing admin endpoint: {ep}"


def test_admin_plan_override_invalidates_tier_cache():
    src = _read_main()
    start = src.index("async def admin_override_plan(")
    end = src.index("\n@app.", start)
    body = src[start:end]
    assert "invalidate_user_tier(user_id)" in body


def test_businesses_soft_delete_uses_real_columns():
    """Day 4.1 fix: businesses had no deleted_at/is_deleted columns until
    this sprint's additive migration."""
    src = _read_main()
    assert '"deleted_at": datetime.utcnow().isoformat(), "is_deleted": True' in src


def test_notifications_frontend_wired_to_backend():
    fp = os.path.join(BACKEND, "..", "Frontend", "app", "(dashboard)", "settings", "notifications", "page.tsx")
    with open(fp, encoding="utf-8") as f:
        src = f.read()
    assert "/api/user/notification-prefs" in src
    assert "useEffect" in src
    assert "fetch(" in src
