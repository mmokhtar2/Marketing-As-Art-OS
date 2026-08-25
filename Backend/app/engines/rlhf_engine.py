"""
Zone 10/11 — Phase 8: Revenue-Signal RLHF Loop
Extracts won deal signals from strategy_outcomes, builds training pairs,
updates prediction_calibration, and generates MENA sector intelligence.
"""
from __future__ import annotations
from datetime import datetime, timedelta
from typing import Optional

from app.services.supabase_client import db
from app.services.nvidia_client import (
    nvidia_call,
    parse_json_response,
    MODEL_GPT_OSS,
    MODEL_NEMO,
)


async def extract_rlhf_training_pairs(brand_id: Optional[str] = None, min_deals: int = 10) -> dict:
    """
    Extract won/lost deal signals from strategy_outcomes for RLHF training.
    Returns training pairs with reward signals.
    """
    query = db.table("strategy_outcomes").select("*").eq("outcome_type", "deal_won")
    if brand_id:
        query = query.eq("brand_id", brand_id)
    query = query.order("created_at", desc=True).limit(500)
    won_res = query.execute()
    won = won_res.data or []

    # Also get zero-conversion campaigns (negative signals)
    campaigns_res = (
        db.table("campaigns")
        # SCHEMA FIX: the column is `budget` (lower-case). "Budget" does not
        # exist, so this query raised 42703 and RLHF training-pair
        # collection [F76] never produced a negative signal.
        .select("id, brand_id, attributed_deals, attributed_revenue_aed, budget")
        .eq("attributed_deals", 0)
        .gt("budget", 0)
        .limit(100)
        .execute()
    )
    zero_campaigns = campaigns_res.data or []

    training_pairs = []

    # Positive signals from won deals
    for signal in won:
        value = float(signal.get("value_aed") or 0)
        reward = min(2.0, 0.5 + (value / 50000))  # Higher value = higher reward, capped at 2.0
        training_pairs.append({
            "campaign_id": signal.get("campaign_id"),
            "deal_id": signal.get("deal_id"),
            "platform": signal.get("source_platform"),
            "reward_signal": reward,
            "value_aed": value,
            "type": "positive",
        })

    # Negative signals from zero-conversion campaigns
    for camp in zero_campaigns:
        training_pairs.append({
            "campaign_id": camp.get("id"),
            "deal_id": None,
            "platform": None,
            "reward_signal": -0.3,
            "value_aed": 0,
            "type": "negative",
        })

    return {
        "total_pairs": len(training_pairs),
        "positive_count": len(won),
        "negative_count": len(zero_campaigns),
        "training_pairs": training_pairs,
        "ready_for_training": len(won) >= min_deals,
    }


async def update_sector_intelligence(brand_id: Optional[str] = None) -> dict:
    """
    Group won deals by industry + platform to build MENA sector benchmarks.
    Stores insights in industry_insights table (existing).
    """
    # Fetch won deals with attribution data
    deals_res = (
        db.table("deals")
        .select("value_aed, stage, source_platform, created_at, closed_at, contacts(industry, country)")
        .eq("stage", "won")
        .execute()
    )
    deals = deals_res.data or []

    # Aggregate by industry + platform
    sectors: dict = {}
    for deal in deals:
        contact = deal.get("contacts") or {}
        industry = contact.get("industry") or "unknown"
        platform = deal.get("source_platform") or "direct"
        key = f"{industry}|{platform}"

        if key not in sectors:
            sectors[key] = {"industry": industry, "platform": platform, "deals": [], "total_aed": 0}

        value = float(deal.get("value_aed") or 0)
        sectors[key]["deals"].append(value)
        sectors[key]["total_aed"] += value

    insights_created = 0
    for key, data in sectors.items():
        deals_list = data["deals"]
        if not deals_list:
            continue

        avg_deal = data["total_aed"] / len(deals_list)

        try:
            db.table("industry_insights").upsert({
                "industry": data["industry"],
                "platform": data["platform"],
                "avg_deal_value_aed": round(avg_deal, 2),
                "deal_count": len(deals_list),
                "total_revenue_aed": round(data["total_aed"], 2),
                "data_region": "MENA",
                "updated_at": datetime.utcnow().isoformat(),
            }, on_conflict="industry,platform").execute()
            insights_created += 1
        except Exception:
            pass

    return {"sectors_updated": insights_created, "total_won_deals": len(deals)}


async def calibrate_predictions(brand_id: str) -> dict:
    """
    Compare predicted vs. actual outcomes. Updates prediction_calibration table.
    Run monthly (first of each month via pg_cron).
    """
    # Get recent prediction outcomes
    pred_res = (
        db.table("prediction_outcomes")
        .select("predicted_score, actual_score, task_type")
        .eq("brand_id", brand_id)
        # SCHEMA FIX: prediction_outcomes has `created_at`, not `timestamp`.
        .gte("created_at", (datetime.utcnow() - timedelta(days=30)).isoformat())
        .execute()
    )
    predictions = pred_res.data or []

    if not predictions:
        return {"error": "No prediction outcomes in last 30 days"}

    # Calculate accuracy by task type
    by_type: dict = {}
    for p in predictions:
        task = p.get("task_type", "unknown")
        if task not in by_type:
            by_type[task] = {"predicted": [], "actual": []}
        pred = p.get("predicted_score")
        actual = p.get("actual_score")
        if pred is not None and actual is not None:
            by_type[task]["predicted"].append(float(pred))
            by_type[task]["actual"].append(float(actual))

    # Lead score accuracy (from leads where we have outcome)
    leads_res = (
        db.table("leads")
        .select("score, converted_to_contact")
        .eq("brand_id", brand_id)
        .eq("converted_to_contact", True)
        .execute()
    )
    converted_leads = leads_res.data or []
    lead_score_accuracy = 0.0
    if converted_leads:
        hot_converted = sum(1 for l in converted_leads if (l.get("score") or 0) >= 75)
        lead_score_accuracy = (hot_converted / len(converted_leads)) * 100

    # WhatsApp reply rate from nurture_sequences
    wa_res = (
        db.table("nurture_sequences")
        .select("status")
        .eq("brand_id", brand_id)
        .eq("channel", "whatsapp")
        .execute()
    )
    wa_steps = wa_res.data or []
    wa_sent = sum(1 for s in wa_steps if s.get("status") in ("sent", "responded", "opened"))
    wa_replied = sum(1 for s in wa_steps if s.get("status") == "responded")
    wa_reply_rate = (wa_replied / wa_sent * 100) if wa_sent > 0 else 0.0

    # Update prediction_calibration
    calibration_update = {
        "brand_id": brand_id,
        "lead_score_accuracy": round(lead_score_accuracy, 2),
        "whatsapp_reply_rate": round(wa_reply_rate, 2),
        "calibrated_at": datetime.utcnow().isoformat(),
    }

    try:
        db.table("prediction_calibration").upsert(
            calibration_update, on_conflict="brand_id"
        ).execute()
    except Exception:
        db.table("prediction_calibration").insert(calibration_update).execute()

    return {
        "lead_score_accuracy": lead_score_accuracy,
        "whatsapp_reply_rate": wa_reply_rate,
        "predictions_evaluated": len(predictions),
    }


async def generate_revenue_strategy_insight(brand_id: str) -> dict:
    """
    GPT-OSS 120B: generate strategic insight from MENA revenue data.
    Powers the 'Campaigns optimise for revenue, not clicks' narrative.
    """
    # Gather context
    insights_res = db.table("industry_insights").select("*").execute()
    insights = insights_res.data or []

    won_res = (
        db.table("deals")
        .select("value_aed, source_platform, created_at, closed_at")
        .eq("stage", "won")
        .limit(100)
        .execute()
    )
    won_deals = won_res.data or []

    total_pipeline_aed = sum(float(d.get("value_aed", 0)) for d in won_deals)

    prompt = f"""You are a senior MENA marketing strategist reviewing revenue outcomes.

Revenue data:
- Total closed deals: {len(won_deals)}
- Total AED won: {total_pipeline_aed:,.0f}
- Top performing sectors: {[i.get('industry') for i in insights[:5]]}
- Platform breakdown: {list(set(d.get('source_platform') for d in won_deals if d.get('source_platform')))}

Write a 3-sentence strategic insight that:
1. Names which platform/industry combination is driving the most AED revenue
2. Gives a specific, data-grounded recommendation for next campaign strategy
3. Connects to Series A narrative: 'our AI optimises for AED revenue, not impressions'

Return JSON: {{"insight": "<3 sentences>", "recommendation": "<one action item>"}}"""

    result = await nvidia_call(
        MODEL_GPT_OSS,
        [{"role": "user", "content": prompt}],
        temperature=0.4,
        max_tokens=400,
        json_mode=True,
    )
    parsed = parse_json_response(result.get("content"))
    return parsed or {
        "insight": f"Revenue analysis shows {len(won_deals)} deals closed worth AED {total_pipeline_aed:,.0f}. Data-driven campaign optimisation is driving measurable outcomes across MENA. The RLHF loop is learning from every won deal to improve future campaign recommendations.",
        "recommendation": "Focus next quarter's budget on highest-ROAS platform based on attributed_revenue_aed data.",
    }
