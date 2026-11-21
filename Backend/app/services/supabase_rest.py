"""
MAA OS — minimal async Supabase PostgREST helper (service-role).
Single seam for DB writes/reads used by Day-1 services (ATU ledger,
entitlements, payment-provider webhook). Tests monkeypatch `sb_rest`.
"""
from __future__ import annotations

import os
import logging
from typing import Any, Optional

import httpx

logger = logging.getLogger("maa.sb_rest")

SUPABASE_URL = (os.getenv("NEXT_PUBLIC_SUPABASE_URL") or "").rstrip("/")
_SERVICE_KEY = (
    os.getenv("SUPABASE_SECRET_KEY")
    or os.getenv("NEXT_PUBLIC_SUPABASE_SECRET_KEY")
    or ""
)


def _headers(prefer: Optional[str] = None) -> dict:
    h = {
        "apikey": _SERVICE_KEY,
        "Authorization": f"Bearer {_SERVICE_KEY}",
        "Content-Type": "application/json",
    }
    if prefer:
        h["Prefer"] = prefer
    return h


async def sb_rest(
    method: str,
    path: str,
    json: Any = None,
    params: Optional[dict] = None,
    prefer: Optional[str] = None,
    timeout: float = 10.0,
):
    """
    Call PostgREST: sb_rest("POST", "atu_ledger", json={...}).
    Returns parsed JSON (or [] on 204). Raises httpx.HTTPStatusError on 4xx/5xx.
    """
    if not SUPABASE_URL or not _SERVICE_KEY:
        raise RuntimeError("Supabase REST not configured (URL/secret key missing)")
    url = f"{SUPABASE_URL}/rest/v1/{path.lstrip('/')}"
    async with httpx.AsyncClient(timeout=timeout) as client:
        resp = await client.request(method.upper(), url, json=json, params=params,
                                    headers=_headers(prefer))
        resp.raise_for_status()
        if resp.status_code == 204 or not resp.content:
            return []
        return resp.json()
