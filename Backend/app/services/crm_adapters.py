"""
Zone 11 — Phase 6 & 7: CRM Adapter Interface
HubSpot v3, Zoho CRM v2, Salesforce REST API — one interface, three implementations.
"""
from __future__ import annotations
import abc
import os
import httpx
from datetime import datetime
from typing import Optional

from app.services.supabase_client import db


# ─────────────────────────────────────────────
# Base adapter interface
# ─────────────────────────────────────────────

class CRMAdapter(abc.ABC):
    """Abstract CRM adapter. All implementations must implement these methods."""

    @abc.abstractmethod
    async def push_contact(self, contact: dict, field_map: dict) -> dict:
        """Push a contact/lead to the CRM. Returns {'crm_id': str, 'success': bool}."""

    @abc.abstractmethod
    async def push_lead(self, lead: dict, field_map: dict) -> dict:
        """Push a lead to the CRM. Returns {'crm_id': str, 'success': bool}."""

    @abc.abstractmethod
    async def pull_deal_updates(self, since: datetime, field_map: dict) -> list:
        """Pull deal/opportunity updates since a timestamp. Returns list of deal dicts."""

    @abc.abstractmethod
    async def get_field_list(self) -> list:
        """Return available CRM fields for mapping UI. Returns list of {'name', 'label', 'type'}."""


def map_fields(source: dict, field_map: dict) -> dict:
    """Apply a field mapping dict to transform MAA OS fields → CRM fields."""
    result = {}
    for maa_field, crm_field in field_map.items():
        if maa_field in source and source[maa_field] is not None:
            result[crm_field] = source[maa_field]
    return result


# ─────────────────────────────────────────────
# HubSpot Adapter
# ─────────────────────────────────────────────

DEFAULT_HUBSPOT_MAP = {
    "name_en": "firstname",
    "email": "email",
    "phone": "phone",
    "company": "company",
    "job_title": "jobtitle",
    "country": "country",
    "score": "hs_lead_status",  # custom — mapped to score property
}


class HubSpotAdapter(CRMAdapter):
    def __init__(self, access_token: str):
        self.token = access_token
        self.base = "https://api.hubapi.com/crm/v3"

    def _headers(self):
        return {"Authorization": f"Bearer {self.token}", "Content-Type": "application/json"}

    async def push_contact(self, contact: dict, field_map: dict) -> dict:
        props = map_fields(contact, field_map or DEFAULT_HUBSPOT_MAP)
        # Add AI score and summary as custom properties
        props["maa_os_lead_score"] = str(contact.get("ai_score") or contact.get("score", 0))
        props["maa_os_ai_summary"] = contact.get("ai_summary", "")[:1000]

        # Split full name into first/last
        name = contact.get("name_en") or ""
        parts = name.split(" ", 1)
        props["firstname"] = props.get("firstname") or parts[0]
        props["lastname"] = parts[1] if len(parts) > 1 else ""

        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(
                    f"{self.base}/objects/contacts",
                    headers=self._headers(),
                    json={"properties": props},
                )
                data = resp.json()
                if resp.status_code in (200, 201):
                    return {"success": True, "crm_id": data.get("id"), "error": None}
                # Handle duplicate
                if resp.status_code == 409:
                    existing_id = data.get("message", "").split(" ")[-1]
                    return {"success": True, "crm_id": existing_id, "duplicate": True}
                return {"success": False, "crm_id": None, "error": str(data)}
        except Exception as e:
            return {"success": False, "crm_id": None, "error": str(e)}

    async def push_lead(self, lead: dict, field_map: dict) -> dict:
        return await self.push_contact(lead, field_map)

    async def pull_deal_updates(self, since: datetime, field_map: dict) -> list:
        since_ts = int(since.timestamp() * 1000)
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(
                    f"{self.base}/objects/deals/search",
                    headers=self._headers(),
                    json={
                        "filterGroups": [{"filters": [{"propertyName": "hs_lastmodifieddate", "operator": "GTE", "value": str(since_ts)}]}],
                        "properties": ["dealname", "dealstage", "amount", "hs_deal_stage_probability"],
                        "limit": 100,
                    },
                )
                data = resp.json()
                deals = []
                for item in data.get("results", []):
                    props = item.get("properties", {})
                    deals.append({
                        "crm_id": item.get("id"),
                        "title": props.get("dealname"),
                        "stage_crm": props.get("dealstage"),
                        "value": float(props.get("amount") or 0),
                        "platform": "hubspot",
                    })
                return deals
        except Exception:
            return []

    async def get_field_list(self) -> list:
        return [
            {"name": "firstname", "label": "First Name", "type": "string"},
            {"name": "lastname", "label": "Last Name", "type": "string"},
            {"name": "email", "label": "Email", "type": "string"},
            {"name": "phone", "label": "Phone", "type": "string"},
            {"name": "company", "label": "Company", "type": "string"},
            {"name": "jobtitle", "label": "Job Title", "type": "string"},
            {"name": "country", "label": "Country", "type": "string"},
            {"name": "maa_os_lead_score", "label": "MAA Lead Score", "type": "number"},
            {"name": "maa_os_ai_summary", "label": "MAA AI Summary", "type": "string"},
        ]


# ─────────────────────────────────────────────
# Zoho CRM Adapter
# ─────────────────────────────────────────────

DEFAULT_ZOHO_MAP = {
    "name_en": "Full_Name",
    "email": "Email",
    "phone": "Phone",
    "company": "Company",
    "job_title": "Designation",
    "country": "Country",
}


class ZohoAdapter(CRMAdapter):
    def __init__(self, access_token: str, data_center: str = "com"):
        self.token = access_token
        self.base = f"https://www.zohoapis.{data_center}/crm/v2"

    def _headers(self):
        return {"Authorization": f"Zoho-oauthtoken {self.token}", "Content-Type": "application/json"}

    async def push_contact(self, contact: dict, field_map: dict) -> dict:
        data_map = map_fields(contact, field_map or DEFAULT_ZOHO_MAP)
        # Zoho uses Full_Name or First_Name + Last_Name
        name = contact.get("name_en") or ""
        parts = name.split(" ", 1)
        record = {
            "First_Name": parts[0],
            "Last_Name": parts[1] if len(parts) > 1 else ".",
            "Email": contact.get("email"),
            "Phone": contact.get("phone") or contact.get("whatsapp"),
            "Account_Name": contact.get("company"),
            "Title": contact.get("job_title"),
            "MAA_Lead_Score": contact.get("score") or contact.get("ai_score", 0),
            "MAA_AI_Summary": (contact.get("ai_summary") or "")[:500],
            **data_map,
        }
        record = {k: v for k, v in record.items() if v is not None}

        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(
                    f"{self.base}/Leads",
                    headers=self._headers(),
                    json={"data": [record]},
                )
                data = resp.json()
                if resp.status_code in (200, 201):
                    crm_id = data.get("data", [{}])[0].get("details", {}).get("id")
                    return {"success": True, "crm_id": crm_id, "error": None}
                return {"success": False, "crm_id": None, "error": str(data)}
        except Exception as e:
            return {"success": False, "crm_id": None, "error": str(e)}

    async def push_lead(self, lead: dict, field_map: dict) -> dict:
        return await self.push_contact(lead, field_map)

    async def pull_deal_updates(self, since: datetime, field_map: dict) -> list:
        since_str = since.strftime("%Y-%m-%dT%H:%M:%S+00:00")
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.get(
                    f"{self.base}/Deals",
                    headers=self._headers(),
                    params={"modified_time": since_str, "sort_order": "desc"},
                )
                data = resp.json()
                deals = []
                for item in data.get("data", []):
                    deals.append({
                        "crm_id": item.get("id"),
                        "title": item.get("Deal_Name"),
                        "stage_crm": item.get("Stage"),
                        "value": float(item.get("Amount") or 0),
                        "platform": "zoho",
                    })
                return deals
        except Exception:
            return []

    async def get_field_list(self) -> list:
        return [
            {"name": "First_Name", "label": "First Name", "type": "string"},
            {"name": "Last_Name", "label": "Last Name", "type": "string"},
            {"name": "Email", "label": "Email", "type": "string"},
            {"name": "Phone", "label": "Phone", "type": "string"},
            {"name": "Account_Name", "label": "Company", "type": "string"},
            {"name": "Title", "label": "Job Title", "type": "string"},
            {"name": "Country", "label": "Country", "type": "string"},
            {"name": "MAA_Lead_Score", "label": "MAA Lead Score", "type": "number"},
        ]


# ─────────────────────────────────────────────
# Salesforce Adapter (Phase 7 — enterprise)
# ─────────────────────────────────────────────

class SalesforceAdapter(CRMAdapter):
    def __init__(self, access_token: str, instance_url: str):
        self.token = access_token
        self.instance_url = instance_url.rstrip("/")
        self.api_version = "v59.0"

    def _headers(self):
        return {"Authorization": f"Bearer {self.token}", "Content-Type": "application/json"}

    def _url(self, path: str) -> str:
        return f"{self.instance_url}/services/data/{self.api_version}/{path}"

    async def push_contact(self, contact: dict, field_map: dict) -> dict:
        record = {
            "FirstName": (contact.get("name_en") or "").split(" ")[0],
            "LastName": (" ".join((contact.get("name_en") or "Unknown").split(" ")[1:])) or "Unknown",
            "Email": contact.get("email"),
            "Phone": contact.get("phone") or contact.get("whatsapp"),
            "Company": contact.get("company") or "Unknown",
            "Title": contact.get("job_title"),
            "Country": contact.get("country"),
            "MAA_OS_Score__c": contact.get("score") or contact.get("ai_score", 0),
            "MAA_OS_AI_Summary__c": (contact.get("ai_summary") or "")[:255],
        }
        record = {k: v for k, v in record.items() if v is not None}

        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(self._url("sobjects/Lead"), headers=self._headers(), json=record)
                data = resp.json()
                if resp.status_code in (200, 201):
                    return {"success": True, "crm_id": data.get("id"), "error": None}
                return {"success": False, "crm_id": None, "error": str(data)}
        except Exception as e:
            return {"success": False, "crm_id": None, "error": str(e)}

    async def push_lead(self, lead: dict, field_map: dict) -> dict:
        return await self.push_contact(lead, field_map)

    async def pull_deal_updates(self, since: datetime, field_map: dict) -> list:
        since_str = since.strftime("%Y-%m-%dT%H:%M:%SZ")
        query = f"SELECT Id, Name, StageName, Amount, LastModifiedDate FROM Opportunity WHERE LastModifiedDate >= {since_str} ORDER BY LastModifiedDate DESC LIMIT 200"
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.get(self._url("query"), headers=self._headers(), params={"q": query})
                data = resp.json()
                return [
                    {"crm_id": r.get("Id"), "title": r.get("Name"), "stage_crm": r.get("StageName"),
                     "value": float(r.get("Amount") or 0), "platform": "salesforce"}
                    for r in data.get("records", [])
                ]
        except Exception:
            return []

    async def get_field_list(self) -> list:
        return [
            {"name": "FirstName", "label": "First Name", "type": "string"},
            {"name": "LastName", "label": "Last Name", "type": "string"},
            {"name": "Email", "label": "Email", "type": "string"},
            {"name": "Phone", "label": "Phone", "type": "string"},
            {"name": "Company", "label": "Company", "type": "string"},
            {"name": "Title", "label": "Job Title", "type": "string"},
            {"name": "Country", "label": "Country", "type": "string"},
            {"name": "MAA_OS_Score__c", "label": "MAA Lead Score (Custom)", "type": "number"},
            {"name": "MAA_OS_AI_Summary__c", "label": "MAA AI Summary (Custom)", "type": "string"},
        ]


# ─────────────────────────────────────────────
# Factory + Sync dispatcher
# ─────────────────────────────────────────────

def get_adapter(platform: str, tokens: dict) -> Optional[CRMAdapter]:
    """Factory: returns the right adapter for a platform."""
    if platform == "hubspot":
        return HubSpotAdapter(tokens.get("access_token", ""))
    if platform == "zoho":
        return ZohoAdapter(tokens.get("access_token", ""), tokens.get("data_center", "com"))
    if platform == "salesforce":
        return SalesforceAdapter(tokens.get("access_token", ""), tokens.get("instance_url", ""))
    return None


_ZOHO_DCS = {"com", "eu", "in", "com.au", "jp", "ca", "sa", "com.cn"}


async def fresh_tokens(integration: dict) -> dict:
    """The integration's OAuth tokens, refreshed first if they are about to expire.

    HubSpot access tokens last 30 minutes and Zoho's an hour. Nothing refreshed
    them, so a CRM connection worked for the first sync and then failed on
    every one after it. A refreshed token is written back to the row.
    """
    from app.services import oauth_refresh

    platform = integration.get("platform") or ""
    tokens = dict(integration.get("oauth_tokens") or {})
    if not tokens.get("expires_at") and tokens.get("expires_in"):
        # Rows written before expiry was stamped: count from connection time.
        tokens.setdefault("connected_at", integration.get("created_at"))

    token_url = None
    if platform == "zoho":
        dc = tokens.get("data_center") or "com"
        if dc in _ZOHO_DCS:
            token_url = f"https://accounts.zoho.{dc}/oauth/v2/token"

    async def _save(merged: dict) -> None:
        keep = {k: tokens[k] for k in ("instance_url", "data_center") if tokens.get(k)}
        db.table("crm_integrations").update(
            {"oauth_tokens": {**keep, **merged}}
        ).eq("id", integration["id"]).execute()

    fresh = await oauth_refresh.ensure_fresh(platform, tokens, _save, token_url=token_url)
    return fresh or tokens


async def run_all_crm_pulls() -> dict:
    """Pull deal updates for every brand with a connected CRM (scheduler entry
    point). One brand failing does not stop the rest."""
    try:
        rows = db.table("crm_integrations").select("brand_id").execute().data or []
    except Exception as exc:  # noqa: BLE001
        return {"error": str(exc)[:200], "brands": 0, "updated": 0}
    brands = sorted({r["brand_id"] for r in rows if r.get("brand_id")})
    updated, failed, skipped = 0, 0, 0
    from app.services import access
    for brand_id in brands:
        # CRM sync is a Pro capability; a brand whose owner is no longer on a
        # plan that includes it is left alone.
        try:
            owner = db.table("brands").select("user_id").eq("id", brand_id).limit(1).execute().data or []
            if not owner or not await access.plan_allows(str(owner[0].get("user_id")), "crm_sync"):
                skipped += 1
                continue
        except Exception:  # noqa: BLE001
            skipped += 1
            continue
        try:
            res = await pull_crm_deal_updates(brand_id)
            updated += int(res.get("updated") or 0)
        except Exception:  # noqa: BLE001
            failed += 1
    return {"brands": len(brands), "updated": updated, "failed": failed, "skipped": skipped}


async def sync_lead_to_crm(lead_id: str, brand_id: str) -> dict:
    """Push a lead to all configured CRMs for this brand."""
    # Get lead data
    lead_res = db.table("leads").select("*").eq("id", lead_id).limit(1).execute()
    if not (lead_res.data or []):
        return {"error": "Lead not found"}
    lead = (lead_res.data or [{}])[0]

    # Get CRM integrations for brand
    # SCHEMA FIX: `enabled` is not a column on crm_integrations (42703 -> 500).
    # Presence of a row is what "connected" means here.
    crm_res = db.table("crm_integrations").select("*").eq("brand_id", brand_id).execute()
    integrations = crm_res.data or []
    results = {}

    for integration in integrations:
        platform = integration.get("platform")
        tokens = await fresh_tokens(integration)
        if tokens.get("needs_reconnect"):
            continue
        field_map = integration.get("field_mapping") or {}

        adapter = get_adapter(platform, tokens)
        if not adapter:
            continue

        push_result = await adapter.push_lead(lead, field_map)
        results[platform] = push_result

        # Store CRM ID back on lead
        if push_result.get("success") and push_result.get("crm_id"):
            update = {}
            if platform == "hubspot":
                update["hubspot_contact_id"] = push_result["crm_id"]
            elif platform == "zoho":
                update["zoho_lead_id"] = push_result["crm_id"]
            elif platform == "salesforce":
                update["salesforce_lead_id"] = push_result["crm_id"]
            if update:
                db.table("leads").update(update).eq("id", lead_id).execute()

        # Log to webhook_deliveries
        try:
            db.table("webhook_deliveries").insert({
                "brand_id": brand_id,
                "event_type": f"crm_sync_{platform}",
                "payload": {"lead_id": lead_id, "crm_id": push_result.get("crm_id")},
                "status": "delivered" if push_result.get("success") else "failed",
                "created_at": datetime.utcnow().isoformat(),
            }).execute()
        except Exception:
            pass

    # Update crm_integrations last_sync_at
    for integration in integrations:
        db.table("crm_integrations").update({
            "last_sync_at": datetime.utcnow().isoformat(),
        }).eq("id", integration["id"]).execute()

    return results


async def pull_crm_deal_updates(brand_id: str) -> dict:
    """
    Pull deal stage updates from all CRMs for a brand.
    Called by pg_cron proxy every 15 min.
    """
    # SCHEMA FIX: `enabled` is not a column on crm_integrations (42703 -> 500).
    # Presence of a row is what "connected" means here.
    crm_res = db.table("crm_integrations").select("*").eq("brand_id", brand_id).execute()
    integrations = crm_res.data or []
    total_updated = 0

    for integration in integrations:
        platform = integration.get("platform")
        tokens = await fresh_tokens(integration)
        if tokens.get("needs_reconnect"):
            continue
        field_map = integration.get("field_mapping") or {}
        last_sync = integration.get("last_sync_at")

        since = datetime.fromisoformat(last_sync.replace("Z", "")) if last_sync else datetime.utcnow().replace(hour=0, minute=0)

        adapter = get_adapter(platform, tokens)
        if not adapter:
            continue

        crm_deals = await adapter.pull_deal_updates(since, field_map)

        # Stage name mapping (CRM stage → MAA OS stage)
        stage_map = integration.get("stage_mapping") or {
            "closedwon": "won", "closed won": "won", "closed_won": "won",
            "closedlost": "lost", "closed lost": "lost",
            "proposal": "proposal", "negotiation": "negotiation",
            "qualified": "qualified", "contacted": "contacted",
        }

        for crm_deal in crm_deals:
            crm_stage = (crm_deal.get("stage_crm") or "").lower()
            maa_stage = stage_map.get(crm_stage)
            if not maa_stage:
                continue

            crm_id = crm_deal.get("crm_id")

            # Find matching deal in MAA OS
            field_name = f"{platform}_deal_id" if platform != "hubspot" else "hubspot_contact_id"
            deal_res = db.table("deals").select("*").eq(field_name, crm_id).limit(1).execute()

            if (deal_res.data or []):
                from app.engines.crm_engine import move_deal_stage
                await move_deal_stage((deal_res.data or [{}])[0]["id"], maa_stage, "crm_sync")
                total_updated += 1

        # Update last_sync_at
        db.table("crm_integrations").update({
            "last_sync_at": datetime.utcnow().isoformat(),
        }).eq("id", integration["id"]).execute()

    return {"updated": total_updated}
