"""Store connections (Shopify, WooCommerce) and their sales summary."""
from __future__ import annotations

import hashlib
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from app.core.auth import get_current_user
from app.services import access, commerce
from app.services.supabase_rest import sb_rest

router = APIRouter(tags=["commerce"])
PROVIDERS = ("shopify", "woocommerce")


class ConnectStore(BaseModel):
    provider: str
    shop_domain: Optional[str] = Field(default=None, max_length=200)
    access_token: Optional[str] = Field(default=None, max_length=400)
    site_url: Optional[str] = Field(default=None, max_length=300)
    consumer_key: Optional[str] = Field(default=None, max_length=200)
    consumer_secret: Optional[str] = Field(default=None, max_length=200)


def _http(e: commerce.CommerceError) -> HTTPException:
    return HTTPException(status_code=e.status, detail={"error": "store_error", "message": e.message})


@router.post("/api/integrations/commerce/connect")
async def connect_store(body: ConnectStore, user: dict = Depends(get_current_user)):
    provider = body.provider.lower().strip()
    if provider not in PROVIDERS:
        raise HTTPException(400, "provider must be shopify or woocommerce")
    try:
        if provider == "shopify":
            if not body.shop_domain or not body.access_token:
                raise HTTPException(400, "shop_domain and access_token are required")
            creds = {"shop_domain": commerce.normalise_shop_domain(body.shop_domain),
                     "access_token": body.access_token.strip()}
            label = creds["shop_domain"]
        else:
            if not (body.site_url and body.consumer_key and body.consumer_secret):
                raise HTTPException(400, "site_url, consumer_key and consumer_secret are required")
            creds = {"site_url": commerce.normalise_site_url(body.site_url),
                     "consumer_key": body.consumer_key.strip(),
                     "consumer_secret": body.consumer_secret.strip()}
            label = creds["site_url"]
        await access.integration_gate(user, provider)
        ciphertext = commerce.encrypt(creds)            # refuses if no key is configured
        # Proves the credentials work before anything is saved.
        probe = await commerce.summary_for(provider, creds, days=1)
    except commerce.CommerceError as e:
        raise _http(e)

    now = datetime.now(timezone.utc).isoformat()
    await sb_rest("POST", "integration_credentials", params={"on_conflict": "user_id,provider"},
                  json={"user_id": user["id"], "provider": provider, "ciphertext": ciphertext,
                        "label": label, "updated_at": now},
                  prefer="resolution=merge-duplicates,return=minimal")
    # Keeps the store in the connected-integrations list the rest of the app reads.
    secret = creds.get("access_token") or creds.get("consumer_secret") or ""
    try:
        await sb_rest("POST", "integration_keys", params={"on_conflict": "user_id,provider"},
                      json={"user_id": user["id"], "provider": provider,
                            "api_key_hash": hashlib.sha256(secret.encode()).hexdigest(),
                            "api_key_preview": "****" + secret[-4:], "validated": True,
                            "updated_at": now},
                      prefer="resolution=merge-duplicates,return=minimal")
    except Exception:  # noqa: BLE001
        pass
    return {"status": "connected", "provider": provider, "store": label, "currency": probe.get("currency")}


async def _credentials(user_id: str, provider: str) -> Optional[dict]:
    rows = await sb_rest("GET", "integration_credentials", params={
        "user_id": f"eq.{user_id}", "provider": f"eq.{provider}",
        "select": "ciphertext,label", "limit": "1"})
    return rows[0] if rows else None


@router.get("/api/integrations/commerce/summary")
async def store_summary(days: int = Query(30, ge=1, le=90), user: dict = Depends(get_current_user)):
    """Orders and revenue for each connected store. A store that is not
    connected is reported as such; no figure is filled in for it."""
    stores = []
    for provider in PROVIDERS:
        try:
            row = await _credentials(str(user["id"]), provider)
        except Exception as exc:  # noqa: BLE001
            raise HTTPException(503, "Store connections could not be read.") from exc
        if not row:
            continue
        try:
            data = await commerce.summary_for(provider, commerce.decrypt(row["ciphertext"]), days)
            stores.append({**data, "store": row.get("label"), "status": "ok"})
        except commerce.CommerceError as e:
            stores.append({"provider": provider, "store": row.get("label"),
                           "status": "needs_reconnect" if e.status == 409 else "error",
                           "message": e.message})
    return {"connected": bool(stores), "days": days, "stores": stores}


@router.delete("/api/integrations/commerce/{provider}")
async def disconnect_store(provider: str, user: dict = Depends(get_current_user)):
    if provider not in PROVIDERS:
        raise HTTPException(400, "provider must be shopify or woocommerce")
    for table in ("integration_credentials", "integration_keys"):
        try:
            await sb_rest("DELETE", table, params={"user_id": f"eq.{user['id']}",
                                                   "provider": f"eq.{provider}"},
                          prefer="return=minimal")
        except Exception:  # noqa: BLE001
            if table == "integration_credentials":
                raise HTTPException(503, "The store could not be disconnected.")
    return {"status": "disconnected", "provider": provider}
