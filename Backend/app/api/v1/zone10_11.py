"""
Zone 10 (Lead Gen) + Zone 11 (CRM) -- FastAPI Router
All new endpoints. Does NOT modify any existing routes in main.py.
Include via: app.include_router(zone10_11_router, prefix="/api/zone")
"""
from __future__ import annotations
from typing import Optional, List
from datetime import datetime
import os
import urllib.parse

import httpx
from fastapi import APIRouter, BackgroundTasks, HTTPException
from pydantic import BaseModel

router = APIRouter(tags=["Zone 10/11 -- Lead Gen + CRM"])


# -------------------------------------------------
# REQUEST MODELS
# -------------------------------------------------

class BuildPageRequest(BaseModel):
    brand_id: str
    user_email: str
    brand_name: str
    brand_voice: str = "professional"
    campaign_objective: str
    industry: str
    target_audience: str
    campaign_id: Optional[str] = None
    pixel_ids: Optional[dict] = None

class SubmitLeadRequest(BaseModel):
    brand_id: str
    user_email: str
    name_ar: Optional[str] = None
    name_en: Optional[str] = None
    email: Optional[str] = None
    whatsapp: str
    phone: Optional[str] = None
    company: Optional[str] = None
    job_title: Optional[str] = None
    industry: Optional[str] = None
    language_preference: str = "ar"
    country: str = "AE"
    source_platform: Optional[str] = None
    source_campaign_id: Optional[str] = None
    landing_page_id: Optional[str] = None
    utm_source: Optional[str] = None
    utm_campaign: Optional[str] = None
    utm_medium: Optional[str] = None

class CreateDealRequest(BaseModel):
    contact_id: str
    brand_id: str
    user_email: str
    title: str
    value_aed: float
    source_campaign_id: Optional[str] = None
    source_platform: Optional[str] = None

class MoveDealRequest(BaseModel):
    new_stage: str
    user_email: str

class PromoteLeadRequest(BaseModel):
    brand_id: str

class CRMIntegrationRequest(BaseModel):
    brand_id: str
    platform: str  # hubspot | zoho | salesforce
    access_token: str
    instance_url: Optional[str] = None  # Salesforce only
    data_center: Optional[str] = "com"  # Zoho only
    field_mapping: Optional[dict] = None
    stage_mapping: Optional[dict] = None

class PageViewRequest(BaseModel):
    page_id: str


# -------------------------------------------------
# ZONE 10 -- LANDING PAGES (Phase 2)
# -------------------------------------------------

@router.post("/landing-pages/build")
async def build_landing_page(req: BuildPageRequest, background_tasks: BackgroundTasks):
    """Phase 2: Generate bilingual AI landing page with A/B variants."""
    from app.engines.lead_gen_engine import build_landing_page as _build
    try:
        result = await _build(
            brand_id=req.brand_id,
            user_email=req.user_email,
            brand_name=req.brand_name,
            brand_voice=req.brand_voice,
            campaign_objective=req.campaign_objective,
            industry=req.industry,
            target_audience=req.target_audience,
            campaign_id=req.campaign_id,
            pixel_ids=req.pixel_ids,
        )
        return {"status": "created", **result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/landing-pages")
async def list_landing_pages(brand_id: str, user_email: str):
    """List all landing pages for a brand."""
    from app.engines.lead_gen_engine import get_landing_pages
    pages = await get_landing_pages(brand_id, user_email)
    return {"pages": pages, "count": len(pages)}


@router.patch("/landing-pages/{page_id}/status")
async def update_page_status(page_id: str, status: str):
    """Publish or pause a landing page. status: draft|live|paused"""
    if status not in ("draft", "live", "paused"):
        raise HTTPException(status_code=400, detail="Status must be draft|live|paused")
    from app.engines.lead_gen_engine import update_page_status
    result = await update_page_status(page_id, status)
    return {"status": "updated", "page": result}


@router.post("/landing-pages/view")
async def track_page_view(req: PageViewRequest, background_tasks: BackgroundTasks):
    """Track a landing page view (non-blocking)."""
    from app.engines.lead_gen_engine import track_page_view
    background_tasks.add_task(track_page_view, req.page_id)
    return {"status": "tracked"}


# -------------------------------------------------
# ZONE 10 -- LEADS (Phase 3 + 4)
# -------------------------------------------------

@router.post("/leads/submit")
async def submit_lead(req: SubmitLeadRequest, background_tasks: BackgroundTasks):
    """
    Inbound lead from landing page form submission.
    Inserts to leads table, triggers async scoring + nurture.
    """
    from app.services.supabase_client import db
    from datetime import datetime

    lead_row = req.dict()
    lead_row["score"] = 0
    lead_row["segment"] = "unscored"
    lead_row["nurture_status"] = "pending"
    lead_row["nurture_step"] = 0
    lead_row["created_at"] = datetime.utcnow().isoformat()
    lead_row["updated_at"] = datetime.utcnow().isoformat()

    res = db.table("leads").insert(lead_row).execute()
    if not res.data:
        raise HTTPException(status_code=500, detail="Lead insert failed")

    lead_id = res.data[0]["id"]

    # Async: score the lead + generate nurture + sync to CRM
    background_tasks.add_task(_score_and_nurture_lead, lead_id, req.brand_id)

    return {"status": "received", "lead_id": lead_id}


async def _score_and_nurture_lead(lead_id: str, brand_id: str):
    """Background task: score lead -> fire hot alert if hot -> generate nurture sequence -> CRM sync."""
    from app.engines.lead_scoring_engine import score_lead, trigger_hot_alert
    from app.services.nurture_service import generate_nurture_sequence
    from app.services.crm_adapters import sync_lead_to_crm

    score_result = await score_lead(lead_id)

    # Hot lead alert
    if score_result.get("score", 0) >= 75:
        from app.services.supabase_client import db
        brand_res = db.table("brand_dna").select("owner_whatsapp").eq("id", brand_id).single().execute()
        owner_wa = (brand_res.data or {}).get("owner_whatsapp")
        if owner_wa:
            # Day 4.1: resolve the brand owner's user_id (best-effort, via
            # businesses.id == brand_id) so trigger_hot_alert can honor
            # notification_prefs. Not finding one just means the pref
            # check is skipped (fail-open) -- the alert still sends.
            owner_user_id = None
            try:
                biz_res = db.table("businesses").select("user_id").eq("id", brand_id).single().execute()
                owner_user_id = (biz_res.data or {}).get("user_id")
            except Exception:
                pass
            await trigger_hot_alert(lead_id, owner_wa, owner_user_id=owner_user_id)

    # Generate nurture sequence
    await generate_nurture_sequence(lead_id)

    # Sync to configured CRMs
    await sync_lead_to_crm(lead_id, brand_id)


@router.get("/leads")
async def list_leads(brand_id: str, user_email: str, segment: Optional[str] = None, limit: int = 50):
    """Lead inbox with optional segment filter (hot|warm|cold|unscored)."""
    from app.services.supabase_client import db
    query = (
        db.table("leads")
        .select("*")
        .eq("brand_id", brand_id)
        .eq("user_email", user_email)
        .order("score", desc=True)
        .limit(limit)
    )
    if segment:
        query = query.eq("segment", segment)
    res = query.execute()
    return {"leads": res.data or [], "count": len(res.data or [])}


@router.get("/leads/{lead_id}")
async def get_lead(lead_id: str):
    """Get single lead with full scoring data."""
    from app.services.supabase_client import db
    res = db.table("leads").select("*").eq("id", lead_id).single().execute()
    if not res.data:
        raise HTTPException(status_code=404, detail="Lead not found")
    return res.data


@router.post("/leads/{lead_id}/score")
async def rescore_lead(lead_id: str, background_tasks: BackgroundTasks):
    """Manually trigger rescoring for a lead."""
    from app.engines.lead_scoring_engine import score_lead
    background_tasks.add_task(score_lead, lead_id)
    return {"status": "scoring_queued", "lead_id": lead_id}


@router.get("/leads/{lead_id}/nurture")
async def get_lead_nurture(lead_id: str):
    """Get nurture sequence steps for a lead."""
    from app.services.supabase_client import db
    res = (
        db.table("nurture_sequences")
        .select("*")
        .eq("lead_id", lead_id)
        .order("step_number")
        .execute()
    )
    return {"steps": res.data or []}


@router.post("/leads/pull")
async def pull_external_leads(brand_id: str, user_email: str, background_tasks: BackgroundTasks):
    """Phase 7: Pull leads from LinkedIn + Google Ads (pg_cron proxy)."""
    from app.services.lead_pull_service import pull_all_leads
    background_tasks.add_task(pull_all_leads, brand_id, user_email)
    return {"status": "pull_queued"}


@router.post("/leads/nurture/dispatch")
async def dispatch_nurture(brand_id: Optional[str] = None):
    """Phase 4: Dispatch pending nurture steps (pg_cron calls this every minute)."""
    from app.services.nurture_service import dispatch_pending_steps
    result = await dispatch_pending_steps(brand_id)
    return result


@router.post("/leads/{lead_id}/whatsapp-reply")
async def handle_whatsapp_reply(lead_id: str, message_text: str, wa_message_id: str, from_number: str):
    """Meta WA webhook handler -- process incoming WhatsApp reply from lead."""
    from app.services.whatsapp_service import handle_whatsapp_reply
    result = await handle_whatsapp_reply(lead_id, message_text, wa_message_id, from_number)
    return result


# -------------------------------------------------
# ZONE 11 -- CONTACTS (Phase 5)
# -------------------------------------------------

@router.post("/leads/{lead_id}/promote")
async def promote_to_contact(lead_id: str, req: PromoteLeadRequest):
    """Promote a lead to CRM contact."""
    from app.engines.crm_engine import promote_lead_to_contact
    result = await promote_lead_to_contact(lead_id, req.brand_id)
    return result


@router.get("/contacts")
async def list_contacts(brand_id: str, user_email: str, limit: int = 50):
    """List CRM contacts."""
    from app.engines.crm_engine import get_contacts
    contacts = await get_contacts(brand_id, user_email, limit)
    return {"contacts": contacts, "count": len(contacts)}


# -------------------------------------------------
# ZONE 11 -- DEALS + PIPELINE (Phase 5)
# -------------------------------------------------

@router.post("/deals")
async def create_deal(req: CreateDealRequest):
    """Create a new deal in the pipeline."""
    from app.engines.crm_engine import create_deal
    result = await create_deal(
        contact_id=req.contact_id,
        brand_id=req.brand_id,
        user_email=req.user_email,
        title=req.title,
        value_aed=req.value_aed,
        source_campaign_id=req.source_campaign_id,
        source_platform=req.source_platform,
    )
    return result


@router.patch("/deals/{deal_id}/stage")
async def move_deal_stage(deal_id: str, req: MoveDealRequest):
    """Move deal to a new pipeline stage."""
    from app.engines.crm_engine import move_deal_stage
    result = await move_deal_stage(deal_id, req.new_stage, req.user_email)
    return result


@router.get("/pipeline")
async def get_pipeline(brand_id: str, user_email: str):
    """Kanban pipeline data grouped by stage."""
    from app.engines.crm_engine import get_pipeline
    result = await get_pipeline(brand_id, user_email)
    return result


@router.get("/revenue/attribution")
async def get_revenue_attribution(brand_id: str, user_email: str):
    """Revenue attribution dashboard."""
    from app.engines.crm_engine import get_revenue_attribution
    result = await get_revenue_attribution(brand_id, user_email)
    return result


# -------------------------------------------------
# ZONE 11 -- CRM INTEGRATIONS (Phase 6)
# -------------------------------------------------

@router.post("/crm/connect")
async def connect_crm(req: CRMIntegrationRequest):
    """Save CRM OAuth tokens and field mapping for a brand."""
    from app.services.supabase_client import db
    tokens = {"access_token": req.access_token}
    if req.instance_url:
        tokens["instance_url"] = req.instance_url
    if req.data_center:
        tokens["data_center"] = req.data_center

    row = {
        "brand_id": req.brand_id,
        "platform": req.platform,
        "oauth_tokens": tokens,
        "field_mapping": req.field_mapping or {},
        "stage_mapping": req.stage_mapping or {},
        "enabled": True,
        "last_sync_at": None,
        "created_at": datetime.utcnow().isoformat(),
    }

    res = db.table("crm_integrations").upsert(row, on_conflict="brand_id,platform").execute()
    return {"status": "connected", "platform": req.platform}


@router.get("/crm/fields/{platform}")
async def get_crm_fields(platform: str, brand_id: str):
    """Get available CRM fields for mapping UI."""
    from app.services.supabase_client import db
    from app.services.crm_adapters import get_adapter

    crm_res = db.table("crm_integrations").select("*").eq("brand_id", brand_id).eq("platform", platform).single().execute()
    if not crm_res.data:
        raise HTTPException(status_code=404, detail="CRM integration not found")

    tokens = crm_res.data.get("oauth_tokens") or {}
    adapter = get_adapter(platform, tokens)
    if not adapter:
        raise HTTPException(status_code=400, detail=f"Unsupported platform: {platform}")

    fields = await adapter.get_field_list()
    return {"platform": platform, "fields": fields}


@router.post("/crm/pull-deals")
async def pull_crm_deals(brand_id: str, background_tasks: BackgroundTasks):
    """Phase 6: Pull deal updates from all connected CRMs (pg_cron every 15 min)."""
    from app.services.crm_adapters import pull_crm_deal_updates
    background_tasks.add_task(pull_crm_deal_updates, brand_id)
    return {"status": "pull_queued"}


# -------------------------------------------------
# ZONE 11 -- CRM OAUTH 2.0 FLOW (Phase 6)
# -------------------------------------------------

_OAUTH_CONFIGS = {
    "hubspot": {
        "auth_url":  "https://app.hubspot.com/oauth/authorize",
        "token_url": "https://api.hubapi.com/oauth/v1/token",
        "scopes":    "crm.objects.contacts.write crm.objects.contacts.read crm.objects.deals.read crm.objects.deals.write",
    },
    "zoho": {
        "auth_url":  "https://accounts.zoho.{dc}/oauth/v2/auth",
        "token_url": "https://accounts.zoho.{dc}/oauth/v2/token",
        "scopes":    "ZohoCRM.modules.ALL ZohoCRM.settings.ALL",
    },
    "salesforce": {
        "auth_url":  "https://login.salesforce.com/services/oauth2/authorize",
        "token_url": "https://login.salesforce.com/services/oauth2/token",
        "scopes":    "api refresh_token offline_access",
    },
}


class CRMOAuthInitiateRequest(BaseModel):
    platform: str
    brand_id: str
    data_center: Optional[str] = "com"


class CRMOAuthExchangeRequest(BaseModel):
    platform: str
    code: str
    brand_id: str
    data_center: Optional[str] = "com"
    state: Optional[str] = None


@router.post("/crm/connect/initiate")
async def initiate_crm_oauth(req: CRMOAuthInitiateRequest):
    """
    Step 1 of CRM OAuth.
    HubSpot PAT (pat-eu1-... format): connects instantly without a redirect.
    Zoho / Salesforce: returns OAuth authorization URL for the frontend to redirect to.
    """
    platform = req.platform.lower()
    if platform not in _OAUTH_CONFIGS:
        raise HTTPException(status_code=400, detail=f"Unsupported platform: {platform}")

    if platform == "hubspot":
        pat = os.getenv("HUBSPOT_CLIENT_ID", "")
        if pat.startswith("pat-"):
            # Private App Token -- store directly, no OAuth redirect needed
            from app.services.supabase_client import db
            row = {
                "brand_id": req.brand_id,
                "platform": "hubspot",
                "oauth_tokens": {"access_token": pat},
                "field_mapping": {},
                "stage_mapping": {},
                "enabled": True,
                "last_sync_at": None,
                "created_at": datetime.utcnow().isoformat(),
            }
            db.table("crm_integrations").upsert(row, on_conflict="brand_id,platform").execute()
            return {"status": "connected", "platform": "hubspot", "method": "pat", "redirect_url": None}
        # Standard OAuth app (CLIENT_ID is a real app ID, not a PAT)
        client_id    = pat
        redirect_uri = os.getenv("HUBSPOT_REDIRECT_URI", "")
        state        = f"hubspot:{req.brand_id}"
        params       = {
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "scope": _OAUTH_CONFIGS["hubspot"]["scopes"],
            "state": state,
        }
        auth_url = f"{_OAUTH_CONFIGS['hubspot']['auth_url']}?{urllib.parse.urlencode(params)}"
        return {"status": "oauth_required", "platform": "hubspot", "redirect_url": auth_url}

    elif platform == "zoho":
        dc           = req.data_center or "com"
        client_id    = os.getenv("ZOHO_CLIENT_ID", "")
        redirect_uri = os.getenv("ZOHO_REDIRECT_URI", "")
        state        = f"zoho:{req.brand_id}:{dc}"
        auth_base    = _OAUTH_CONFIGS["zoho"]["auth_url"].replace("{dc}", dc)
        params       = {
            "client_id": client_id,
            "response_type": "code",
            "redirect_uri": redirect_uri,
            "scope": _OAUTH_CONFIGS["zoho"]["scopes"],
            "state": state,
            "access_type": "offline",
        }
        auth_url = f"{auth_base}?{urllib.parse.urlencode(params)}"
        return {"status": "oauth_required", "platform": "zoho", "redirect_url": auth_url}

    elif platform == "salesforce":
        client_id    = os.getenv("SALESFORCE_CLIENT_ID", "")
        redirect_uri = os.getenv("SALESFORCE_REDIRECT_URI", "")
        state        = f"salesforce:{req.brand_id}"
        params       = {
            "client_id": client_id,
            "response_type": "code",
            "redirect_uri": redirect_uri,
            "scope": _OAUTH_CONFIGS["salesforce"]["scopes"],
            "state": state,
        }
        auth_url = f"{_OAUTH_CONFIGS['salesforce']['auth_url']}?{urllib.parse.urlencode(params)}"
        return {"status": "oauth_required", "platform": "salesforce", "redirect_url": auth_url}


@router.post("/crm/connect/exchange")
async def exchange_crm_oauth_code(req: CRMOAuthExchangeRequest):
    """
    Step 2 of CRM OAuth.
    Exchanges the authorization code for access/refresh tokens using .env CLIENT_SECRET,
    then stores tokens in crm_integrations (upsert by brand_id+platform).
    Called by the Next.js callback route: /api/zone/crm/connect/callback
    """
    platform = req.platform.lower()

    if platform == "hubspot":
        token_url = _OAUTH_CONFIGS["hubspot"]["token_url"]
        payload   = {
            "grant_type":    "authorization_code",
            "client_id":     os.getenv("HUBSPOT_CLIENT_ID", ""),
            "client_secret": os.getenv("HUBSPOT_CLIENT_SECRET", ""),
            "redirect_uri":  os.getenv("HUBSPOT_REDIRECT_URI", ""),
            "code":          req.code,
        }
    elif platform == "zoho":
        dc        = req.data_center or "com"
        token_url = _OAUTH_CONFIGS["zoho"]["token_url"].replace("{dc}", dc)
        payload   = {
            "grant_type":    "authorization_code",
            "client_id":     os.getenv("ZOHO_CLIENT_ID", ""),
            "client_secret": os.getenv("ZOHO_CLIENT_SECRET", ""),
            "redirect_uri":  os.getenv("ZOHO_REDIRECT_URI", ""),
            "code":          req.code,
        }
    elif platform == "salesforce":
        token_url = _OAUTH_CONFIGS["salesforce"]["token_url"]
        payload   = {
            "grant_type":    "authorization_code",
            "client_id":     os.getenv("SALESFORCE_CLIENT_ID", ""),
            "client_secret": os.getenv("SALESFORCE_CLIENT_SECRET", ""),
            "redirect_uri":  os.getenv("SALESFORCE_REDIRECT_URI", ""),
            "code":          req.code,
        }
    else:
        raise HTTPException(status_code=400, detail=f"Unsupported platform: {platform}")

    async with httpx.AsyncClient(timeout=20.0) as client:
        resp = await client.post(
            token_url,
            data=payload,
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )
    if resp.status_code not in (200, 201):
        raise HTTPException(
            status_code=400,
            detail=f"Token exchange failed ({resp.status_code}): {resp.text}",
        )

    token_data = resp.json()
    tokens: dict = {
        "access_token":  token_data.get("access_token"),
        "refresh_token": token_data.get("refresh_token"),
        "expires_in":    token_data.get("expires_in"),
    }
    if platform == "salesforce":
        tokens["instance_url"] = token_data.get("instance_url", "")
    if platform == "zoho":
        tokens["data_center"] = req.data_center or "com"

    from app.services.supabase_client import db
    row = {
        "brand_id": req.brand_id,
        "platform": platform,
        "oauth_tokens": tokens,
        "field_mapping": {},
        "stage_mapping": {},
        "enabled": True,
        "last_sync_at": None,
        "created_at": datetime.utcnow().isoformat(),
    }
    db.table("crm_integrations").upsert(row, on_conflict="brand_id,platform").execute()
    return {"status": "connected", "platform": platform}


@router.get("/crm/integrations")
async def get_crm_integrations(brand_id: str):
    """Return which CRMs are currently connected for a brand."""
    from app.services.supabase_client import db
    res = (
        db.table("crm_integrations")
        .select("platform,enabled,last_sync_at,created_at")
        .eq("brand_id", brand_id)
        .eq("enabled", True)
        .execute()
    )
    return {"integrations": res.data or []}


# -------------------------------------------------
# ZONE 10/11 -- RLHF + INTELLIGENCE (Phase 8)
# -------------------------------------------------

@router.post("/rlhf/training-pairs")
async def get_rlhf_training_pairs(brand_id: Optional[str] = None):
    """Phase 8: Extract revenue-signal RLHF training pairs."""
    from app.engines.rlhf_engine import extract_rlhf_training_pairs
    result = await extract_rlhf_training_pairs(brand_id)
    return result


@router.post("/rlhf/sector-intelligence")
async def update_sector_intelligence(brand_id: Optional[str] = None):
    """Phase 8: Update MENA sector benchmarks from won deal data."""
    from app.engines.rlhf_engine import update_sector_intelligence
    result = await update_sector_intelligence(brand_id)
    return result


@router.post("/rlhf/calibrate")
async def calibrate_predictions(brand_id: str):
    """Phase 8: Monthly prediction calibration."""
    from app.engines.rlhf_engine import calibrate_predictions
    result = await calibrate_predictions(brand_id)
    return result


@router.get("/rlhf/strategy-insight")
async def get_strategy_insight(brand_id: str):
    """Phase 8: GPT-OSS revenue-based strategy insight."""
    from app.engines.rlhf_engine import generate_revenue_strategy_insight
    result = await generate_revenue_strategy_insight(brand_id)
    return result


# -------------------------------------------------
# HEALTH
# -------------------------------------------------

@router.get("/health")
async def zone_health():
    """Zone 10/11 health check."""
    return {
        "status": "operational",
        "zones": ["Zone 10 -- Lead Gen", "Zone 11 -- CRM"],
        "phases_implemented": [2, 3, 4, 5, 6, 7, 8],
        "timestamp": datetime.utcnow().isoformat(),
    }
