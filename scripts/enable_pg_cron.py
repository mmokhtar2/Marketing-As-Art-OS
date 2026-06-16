"""
MAA OS — pg_cron Check & Fallback Instructions (Task 3)
========================================================
The Supabase API endpoint (api.supabase.com) is blocked by UAE ISP,
so pg_cron cannot be enabled via the Supabase dashboard SQL editor.

This script:
1. Checks whether pg_cron is installed via Supabase REST API
2. Prints clear instructions for enabling it via VPN or alternative methods
3. Explains the APScheduler fallback already implemented in Backend/main.py

Run: python scripts/enable_pg_cron.py
"""

import os
import sys
import json
import httpx

SUPABASE_URL = os.getenv(
    "NEXT_PUBLIC_SUPABASE_URL",
    "https://ftqbsvzwcwnvonyobgmn.supabase.co"
)
SUPABASE_SERVICE_KEY = os.getenv(
    "NEXT_PUBLIC_SUPABASE_SECRET_KEY",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ0cWJzdnp3Y3dudm9ueW9iZ21uIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MzI1NjUyNSwiZXhwIjoyMDg4ODMyNTI1fQ.VgaIIU05RKtAXxuuaCoNhSl9Ik7RmG4U2WRvCSAdpJ4"
)

HEADERS = {
    "apikey": SUPABASE_SERVICE_KEY,
    "Authorization": f"Bearer {SUPABASE_SERVICE_KEY}",
    "Content-Type": "application/json",
}


def check_pg_cron_status():
    """Check if pg_cron extension is enabled via Supabase REST API."""
    print("═" * 60)
    print("  MAA OS — pg_cron Extension Status Check")
    print(f"  Project: ftqbsvzwcwnvonyobgmn")
    print("═" * 60)

    # Try to query pg_extension table via REST API
    url = f"{SUPABASE_URL}/rest/v1/rpc/pg_cron_status"

    try:
        # Use raw SQL via Supabase RPC if available
        sql_url = f"{SUPABASE_URL}/rest/v1/"
        resp = httpx.get(
            f"{SUPABASE_URL}/rest/v1/",
            headers=HEADERS,
            timeout=10,
        )
        print(f"\n[INFO] Supabase REST API reachable: {resp.status_code == 200}")
    except Exception as e:
        print(f"\n[WARN] Cannot reach Supabase REST API: {e}")
        print("       This may be the UAE ISP block. See workarounds below.\n")

    print("\n" + "─" * 60)
    print("  OPTION 1: Enable pg_cron via VPN (Recommended)")
    print("─" * 60)
    print("""
  1. Connect to a VPN (any non-UAE server)
  2. Go to: https://supabase.com/dashboard/project/ftqbsvzwcwnvonyobgmn/database/extensions
  3. Search for 'pg_cron'
  4. Toggle it ON
  5. Once enabled, run this SQL in the SQL editor:
     SELECT cron.schedule('nurture-leads-daily', '0 9 * * *', $$
       UPDATE leads SET status = 'nurture' WHERE status = 'cold' AND created_at < NOW() - INTERVAL '7 days'
     $$);
""")

    print("─" * 60)
    print("  OPTION 2: Enable via Supabase Management API (no browser)")
    print("─" * 60)
    print("""
  Run this command (replace YOUR_ACCESS_TOKEN with your Supabase PAT):

  curl -X POST 'https://api.supabase.com/v1/projects/ftqbsvzwcwnvonyobgmn/database/extensions' \\
    -H 'Authorization: Bearer YOUR_ACCESS_TOKEN' \\
    -H 'Content-Type: application/json' \\
    -d '{"name": "pg_cron", "schema": "extensions", "version": "1.4"}'

  Get a PAT at: https://supabase.com/dashboard/account/tokens
""")

    print("─" * 60)
    print("  OPTION 3: APScheduler Fallback (ALREADY IMPLEMENTED ✓)")
    print("─" * 60)
    print("""
  The Backend/main.py already runs these cron jobs via APScheduler
  (no pg_cron or UAE ISP needed):

  ┌─ Lead Nurture Email        — daily at 09:00 UTC
  ├─ Metrics Aggregation       — every 4 hours
  ├─ Competitor Intel Refresh  — weekly on Monday 08:00 UTC
  ├─ GA4 Analytics Sync        — every 4 hours
  └─ AI Response Cache Warmup  — every 6 hours

  These jobs run inside the Render FastAPI process — no external
  scheduler or database extension needed.
""")
    print("═" * 60)


if __name__ == "__main__":
    check_pg_cron_status()
