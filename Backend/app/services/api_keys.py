"""
API keys for the Neural OS API (Pro and Enterprise).

A key is shown to the user ONCE, at creation. Only its SHA-256 hash is stored,
so a database read cannot recover a usable key. Keys look like
`maa_sk_<43 url-safe chars>`; the first 12 characters are kept as a prefix so
the user can tell their keys apart.

A key authenticates ONLY the Neural OS API routes (see NEURAL_API_PATHS) — it
is not a general login. The access middleware enforces that scope.
"""
from __future__ import annotations

import hashlib
import hmac
import logging
import os
import secrets
from datetime import datetime, timezone
from typing import Optional

import httpx

logger = logging.getLogger("maa.api_keys")

KEY_PREFIX = "maa_sk_"
NEURAL_API_PATHS = ("/v1/chat/completions", "/api/v1/neural/generate")


def is_api_key(token: Optional[str]) -> bool:
    return bool(token) and token.startswith(KEY_PREFIX)


def generate() -> tuple[str, str, str]:
    """(plaintext key, sha256 hash, display prefix)."""
    key = KEY_PREFIX + secrets.token_urlsafe(32)
    return key, hash_key(key), key[:12]


def hash_key(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


def _rest() -> tuple[str, dict]:
    url = (os.getenv("NEXT_PUBLIC_SUPABASE_URL") or "").rstrip("/")
    service = os.getenv("SUPABASE_SECRET_KEY") or ""
    return url, {"apikey": service, "Authorization": f"Bearer {service}"}


def lookup_sync(key: str) -> Optional[dict]:
    """Resolve a key to its owner. Synchronous because it is called from the
    token verifier, which runs in a worker thread. Returns None for an unknown
    or revoked key."""
    url, headers = _rest()
    if not url:
        return None
    digest = hash_key(key)
    try:
        with httpx.Client(timeout=8.0) as client:
            resp = client.get(f"{url}/rest/v1/api_keys", headers=headers, params={
                "key_hash": f"eq.{digest}", "revoked_at": "is.null",
                "select": "id,user_id,key_hash"})
            resp.raise_for_status()
            rows = resp.json()
            if not rows or not hmac.compare_digest(rows[0].get("key_hash", ""), digest):
                return None
            row = rows[0]
            # Best effort: record use. A failure here must not fail the request.
            try:
                client.patch(f"{url}/rest/v1/api_keys", headers={**headers, "Prefer": "return=minimal"},
                             params={"id": f"eq.{row['id']}"},
                             json={"last_used_at": datetime.now(timezone.utc).isoformat()})
            except Exception:  # noqa: BLE001
                pass
            profile = client.get(f"{url}/rest/v1/user_profiles", headers=headers, params={
                "user_id": f"eq.{row['user_id']}", "select": "email"}).json()
            email = profile[0].get("email") if isinstance(profile, list) and profile else None
            return {"id": row["user_id"], "email": email, "api_key_id": row["id"]}
    except Exception as e:  # noqa: BLE001
        logger.warning("[api_keys] lookup failed: %s", e)
        return None
