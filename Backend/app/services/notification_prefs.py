"""
MAA OS — Notification preference lookup (Day 4.1).

Small, dependency-light helper so both main.py's endpoints and app/
engines/services (e.g. lead_scoring_engine.trigger_hot_alert) can check a
user's notification_prefs without importing from main.py (which would be
backwards — main.py imports app/*, not the other way around).
"""
from __future__ import annotations

from app.services.supabase_client import db


async def get_notification_pref(user_id: str, key: str) -> bool:
    """Fails open (returns True) on any lookup error or missing row/column,
    so a transient DB issue never silently swallows a real alert."""
    try:
        result = db.table("notification_prefs").select(key).eq("user_id", user_id).limit(1).execute()
        if result.data and result.data[0].get(key) is not None:
            return bool(result.data[0][key])
    except Exception:
        pass
    return True
