"""
Zone 11 — Phase 5: CRM Lite Engine
Contacts, deals pipeline, AI win probability (Nemotron), stall detection, on_deal_won trigger.
"""
from __future__ import annotations
from datetime import datetime, timedelta
from typing import Optional

from app.services.supabase_client import db
from app.services.nvidia_client import (
    nvidia_call,
    parse_json_response,
    MODEL_NEMO,
    MODEL_GPT_OSS,
    MODEL_GLM,
)

PIPELINE_STAGES = ["new_lead", "contacted", "qualified", "proposal", "negotiation", "won", "lost"]


# ─────────────────────────────────────────────
# CONTACTS
# ─────────────────────────────────────────────

async def promote_lead_to_contact(lead_id: str, brand_id: str) -> dict:
    """Promote a scored lead to a CRM contact (one-click or auto on score ≥ 75)."""
    lead_res = db.table("leads").select("*").eq("id", lead_id).limit(1).execute()
    if not (lead_res.data or []):
        return {"error": "Lead not found"}

    lead = (lead_res.data or [{}])[0]

    contact_row = {
        "brand_id": brand_id,
        "user_email": lead.get("user_email"),
        "name_en": lead.get("name_en"),
        "name_ar": lead.get("name_ar"),
        "email": lead.get("email"),
        "phone": lead.get("phone"),
        "whatsapp": lead.get("whatsapp"),
        "company": lead.get("company"),
        "job_title": lead.get("job_title"),
        "industry": lead.get("industry"),
        "country": lead.get("country", "AE"),
        "language_preference": lead.get("language_preference", "ar"),
        "source_lead_id": lead_id,
        "source_campaign_id": lead.get("source_campaign_id"),
        "source_platform": lead.get("source_platform"),
        "ai_score": lead.get("score"),
        "ai_summary": lead.get("ai_summary"),
        "hubspot_contact_id": lead.get("hubspot_contact_id"),
        "zoho_lead_id": lead.get("zoho_lead_id"),
        "created_at": datetime.utcnow().isoformat(),
        "updated_at": datetime.utcnow().isoformat(),
    }

    res = db.table("contacts").insert(contact_row).execute()
    contact_id = res.data[0]["id"] if res.data else None

    # Mark lead as converted
    db.table("leads").update({
        "converted_to_contact": True,
        "updated_at": datetime.utcnow().isoformat(),
    }).eq("id", lead_id).execute()

    return {"contact_id": contact_id, "lead_id": lead_id, "promoted": True}


async def get_contacts(brand_id: str, user_email: str, limit: int = 50) -> list:
    res = (
        db.table("contacts")
        .select("*")
        .eq("brand_id", brand_id)
        .eq("user_email", user_email)
        .order("created_at", desc=True)
        .limit(limit)
        .execute()
    )
    return res.data or []


# ─────────────────────────────────────────────
# DEALS
# ─────────────────────────────────────────────

async def create_deal(
    contact_id: str,
    brand_id: str,
    user_email: str,
    title: str,
    value_aed: float,
    source_campaign_id: Optional[str] = None,
    source_platform: Optional[str] = None,
) -> dict:
    """Create a new deal in the pipeline (starts at 'new_lead' stage)."""
    # AI win probability on creation
    win_data = await calculate_win_probability_ai(
        {"contact_id": contact_id, "value_aed": value_aed, "stage": "new_lead", "title": title},
        brand_id,
    )

    deal_row = {
        "brand_id": brand_id,
        "user_email": user_email,
        "contact_id": contact_id,
        "title": title,
        "value_aed": value_aed,
        "stage": "new_lead",
        "win_probability": win_data.get("probability", 10),
        "ai_recommendation": win_data.get("recommendation"),
        "source_campaign_id": source_campaign_id,
        "source_platform": source_platform,
        "stage_updated_at": datetime.utcnow().isoformat(),
        "created_at": datetime.utcnow().isoformat(),
        "updated_at": datetime.utcnow().isoformat(),
    }

    res = db.table("deals").insert(deal_row).execute()
    deal_id = res.data[0]["id"] if res.data else None
    return {"deal_id": deal_id, **deal_row}


async def move_deal_stage(deal_id: str, new_stage: str, user_email: str) -> dict:
    """Move a deal to a new stage. Fires on_deal_won logic if stage='won'."""
    if new_stage not in PIPELINE_STAGES:
        return {"error": f"Invalid stage: {new_stage}"}

    deal_res = db.table("deals").select("*").eq("id", deal_id).limit(1).execute()
    if not (deal_res.data or []):
        return {"error": "Deal not found"}

    deal = (deal_res.data or [{}])[0]
    old_stage = deal.get("stage")

    # Recalculate win probability on stage change
    win_data = await calculate_win_probability_ai(deal, deal.get("brand_id"))

    update = {
        "stage": new_stage,
        "win_probability": win_data.get("probability"),
        "ai_recommendation": win_data.get("recommendation"),
        "stage_updated_at": datetime.utcnow().isoformat(),
        "updated_at": datetime.utcnow().isoformat(),
    }

    if new_stage == "won":
        update["closed_at"] = datetime.utcnow().isoformat()

    db.table("deals").update(update).eq("id", deal_id).execute()

    # Log stage change activity
    try:
        db.table("activities").insert({
            "brand_id": deal.get("brand_id"),
            "deal_id": deal_id,
            "contact_id": deal.get("contact_id"),
            "type": "stage_change",
            "content": f"Stage changed from {old_stage} to {new_stage}",
            "created_by": user_email,
            "created_at": datetime.utcnow().isoformat(),
        }).execute()
    except Exception:
        pass

    result = {"deal_id": deal_id, "old_stage": old_stage, "new_stage": new_stage, **win_data}

    # on_deal_won — fires revenue attribution (matches DB trigger)
    if new_stage == "won":
        await handle_deal_won(deal, deal.get("brand_id"))

    return result


async def calculate_win_probability_ai(deal: dict, brand_id: str) -> dict:
    """Use Nemotron 70B to calculate deal win probability + AI recommendation."""
    stage = deal.get("stage", "new_lead")
    value_aed = deal.get("value_aed", 0)
    days_in_stage = 0

    if deal.get("stage_updated_at"):
        try:
            stage_dt = datetime.fromisoformat(str(deal["stage_updated_at"]).replace("Z", ""))
            days_in_stage = (datetime.utcnow() - stage_dt).days
        except Exception:
            pass

    prompt = f"""You are a B2B sales AI for a UAE marketing agency.
Calculate win probability for this deal:
- Title: {deal.get('title', 'Untitled')}
- Stage: {stage}
- Value: AED {value_aed:,.0f}
- Days in current stage: {days_in_stage}

Stage win probability baselines: new_lead=8%, contacted=20%, qualified=40%, proposal=55%, negotiation=75%

Return JSON:
{{
  "probability": <0-100 integer>,
  "recommendation": "<one actionable next step in English, under 50 words>",
  "stall_risk": <true/false — true if days_in_stage > 7>
}}"""

    result = await nvidia_call(
        MODEL_NEMO,
        [{"role": "user", "content": prompt}],
        temperature=0.1,
        max_tokens=300,
        json_mode=True,
    )
    parsed = parse_json_response(result.get("content"))
    if not parsed:
        base_probs = {"new_lead": 8, "contacted": 20, "qualified": 40, "proposal": 55, "negotiation": 75, "won": 100, "lost": 0}
        return {"probability": base_probs.get(stage, 30), "recommendation": "Follow up with the contact.", "stall_risk": days_in_stage > 7}
    return parsed


async def handle_deal_won(deal: dict, brand_id: str) -> None:
    """
    Revenue attribution when deal is won.
    Updates campaigns.attributed_revenue_aed + inserts to strategy_outcomes.
    (Mirrors the on_deal_won() Supabase trigger for Python-side enforcement.)
    """
    value = float(deal.get("value_aed", 0))
    campaign_id = deal.get("source_campaign_id")

    if campaign_id:
        # Update campaign attribution counters
        try:
            db.rpc("increment_campaign_revenue", {
                "p_campaign_id": campaign_id,
                "p_value": value,
            }).execute()
        except Exception:
            # Fallback: direct update
            camp_res = db.table("campaigns").select("attributed_revenue_aed, attributed_deals").eq("id", campaign_id).limit(1).execute()
            if (camp_res.data or []):
                db.table("campaigns").update({
                    "attributed_revenue_aed": ((camp_res.data or [{}])[0].get("attributed_revenue_aed") or 0) + value,
                    "attributed_deals": ((camp_res.data or [{}])[0].get("attributed_deals") or 0) + 1,
                }).eq("id", campaign_id).execute()

    # Insert RLHF signal to strategy_outcomes
    try:
        db.table("strategy_outcomes").insert({
            "brand_id": brand_id,
            "outcome_type": "deal_won",
            "value_aed": value,
            "deal_id": deal.get("id"),
            "campaign_id": campaign_id,
            "source_platform": deal.get("source_platform"),
            "reward_signal": 1.0,
            "created_at": datetime.utcnow().isoformat(),
        }).execute()
    except Exception:
        pass


async def get_pipeline(brand_id: str, user_email: str) -> dict:
    """Return deals grouped by stage for Kanban board."""
    res = (
        db.table("deals")
        .select("*, contacts(name_en, name_ar, company, whatsapp)")
        .eq("brand_id", brand_id)
        .eq("user_email", user_email)
        .not_.eq("stage", "lost")
        .order("created_at", desc=True)
        .execute()
    )
    deals = res.data or []

    # Group by stage
    pipeline: dict = {stage: [] for stage in PIPELINE_STAGES}
    total_pipeline_aed = 0.0

    for deal in deals:
        stage = deal.get("stage", "new_lead")
        if stage in pipeline:
            # Flag stall (> 7 days in same stage)
            deal["is_stalled"] = False
            if deal.get("stage_updated_at"):
                try:
                    stage_dt = datetime.fromisoformat(str(deal["stage_updated_at"]).replace("Z", ""))
                    deal["days_in_stage"] = (datetime.utcnow() - stage_dt).days
                    deal["is_stalled"] = deal["days_in_stage"] > 7
                except Exception:
                    deal["days_in_stage"] = 0
            pipeline[stage].append(deal)
            if stage not in ("won", "lost"):
                total_pipeline_aed += float(deal.get("value_aed", 0))

    return {
        "pipeline": pipeline,
        "total_open_pipeline_aed": total_pipeline_aed,
        "forecast_aed": sum(
            float(d.get("value_aed", 0)) * float(d.get("win_probability", 0)) / 100
            for stage, deals_list in pipeline.items()
            for d in deals_list
            if stage not in ("won", "lost")
        ),
    }


async def get_revenue_attribution(brand_id: str, user_email: str) -> dict:
    """Revenue attribution dashboard data."""
    # Revenue by campaign
    deals_res = (
        db.table("deals")
        .select("value_aed, stage, source_campaign_id, source_platform, created_at")
        .eq("brand_id", brand_id)
        .eq("user_email", user_email)
        .eq("stage", "won")
        .execute()
    )
    won_deals = deals_res.data or []

    total_won_aed = sum(float(d.get("value_aed", 0)) for d in won_deals)

    # Group by platform
    by_platform: dict = {}
    for d in won_deals:
        platform = d.get("source_platform") or "direct"
        by_platform[platform] = by_platform.get(platform, 0) + float(d.get("value_aed", 0))

    return {
        "total_won_aed": total_won_aed,
        "won_deals_count": len(won_deals),
        "revenue_by_platform": by_platform,
    }
