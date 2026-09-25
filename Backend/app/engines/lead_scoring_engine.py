"""
Zone 10 — Phase 3: Lead Scoring Engine
Pipeline: GLM4.7 (Arabic NLU) → DeepSeek (B2B) → Nemotron 70B (5D score) → GPT-OSS (summary + WA message)
Called async after INSERT on leads table.
"""
from __future__ import annotations
import os as _os
import asyncio
from datetime import datetime
from typing import Optional

from app.services.supabase_client import db
from app.services.nvidia_client import (
    nvidia_call,
    parse_json_response,
    MODEL_GLM,
    MODEL_DEEPSEEK,
    MODEL_NEMO,
    MODEL_GPT_OSS,
)


# ─────────────────────────────────────────────
# STEP 1 — Arabic intent extraction (GLM4.7)
# ─────────────────────────────────────────────

# REASONING-BUDGET FIX (2026-09-24).
# MODEL_NEMO / MODEL_GLM / MODEL_GPT_OSS are all REASONING models: they emit a
# thinking pass before the answer. At max_tokens=512 they spend the whole
# budget thinking and the reply is cut off BEFORE the JSON is written, so
# parse_json_response finds nothing and every caller silently takes its
# fallback.
#
# Measured live: a lead scored exactly 35 twice in a row. 35 is not a judgement
# -- it is score_lead_nemotron's fallback arithmetic,
# urgency_language(0) * 10 * 0.3 + 50 * 0.7, with intent and urgency pinned to
# 0 and the other three dimensions hard-coded to 50. Every lead scored by this
# system has been getting a fabricated constant, not an assessment.
#
# main.py's own model probe already uses 2048 with the note "reasoning-channel
# models burn budget before answering". Same reason, same number.
_REASONING_MAX_TOKENS = int(_os.getenv("SCORING_MAX_TOKENS", "2048"))

async def extract_arabic_intent(lead: dict) -> dict:
    """Extract 5 Arabic intent signals from all text fields."""
    text_fields = " | ".join(filter(None, [
        lead.get("name_ar"), lead.get("name_en"),
        lead.get("company"), lead.get("job_title"), lead.get("industry"),
    ]))

    prompt = f"""You are an Arabic NLU expert for MENA B2B sales.
Analyse this lead text: "{text_fields}"
Country: {lead.get('country', 'AE')}

Return STRICT JSON with exactly these keys (0-10 float each):
{{
  "urgency_language": <score>,
  "decision_maker_indicators": <score>,
  "budget_signals": <score>,
  "timeline_language": <score>,
  "company_size_clues": <score>,
  "notes": "<brief Arabic or English note explaining signals found>"
}}"""

    result = await nvidia_call(
        MODEL_GLM,
        [{"role": "user", "content": prompt}],
        temperature=0.1,
        max_tokens=_REASONING_MAX_TOKENS,
        json_mode=True,
    )
    parsed = parse_json_response(result.get("content"))
    # Test for the EXPECTED KEYS, not mere truthiness. parse_json_response
    # returns {"raw": <text>} when it cannot parse -- a non-empty dict -- so
    # `if parsed` was always True and this fallback never ran. The result was
    # that urgency_language and friends silently read as 0 on every lead,
    # zeroing two of the five scoring dimensions. Measured live 2026-09-24.
    _expected = ("urgency_language", "decision_maker_indicators",
                 "budget_signals", "timeline_language", "company_size_clues")
    if isinstance(parsed, dict) and any(k in parsed for k in _expected):
        return parsed
    print(f"[WARN] arabic intent extraction returned no usable signals for lead "
          f"{lead.get('id')}; scoring will treat intent/urgency as not measured.")
    return {
        "urgency_language": 0, "decision_maker_indicators": 0,
        "budget_signals": 0, "timeline_language": 0, "company_size_clues": 0,
        "notes": "extraction_failed",
    }


# ─────────────────────────────────────────────
# STEP 2 — B2B company analysis (DeepSeek)
# ─────────────────────────────────────────────

async def analyze_company(lead: dict) -> dict:
    """B2B qualification and industry fit analysis."""
    prompt = f"""Analyse this B2B lead for a marketing agency in UAE:
Company: {lead.get('company', 'Unknown')}
Industry: {lead.get('industry', 'Unknown')}
Job title: {lead.get('job_title', 'Unknown')}
Country: {lead.get('country', 'AE')}

Return JSON:
{{
  "company_fit_score": <0-100 int>,
  "is_decision_maker": <true/false>,
  "estimated_company_size": "<SME|Mid-market|Enterprise>",
  "industry_match": "<Low|Medium|High>",
  "notes": "<brief note>"
}}"""

    result = await nvidia_call(
        MODEL_DEEPSEEK,
        [{"role": "user", "content": prompt}],
        temperature=0.1,
        max_tokens=_REASONING_MAX_TOKENS,
        json_mode=True,
    )
    parsed = parse_json_response(result.get("content"))
    return parsed if parsed else {
        "company_fit_score": 50, "is_decision_maker": False,
        "estimated_company_size": "Unknown", "industry_match": "Medium", "notes": "analysis_failed",
    }


# ─────────────────────────────────────────────
# STEP 3 — 5D weighted scoring (Nemotron 70B)
# ─────────────────────────────────────────────

async def score_lead_nemotron(lead: dict, arabic_signals: dict, company_data: dict) -> dict:
    """Calculate 5-dimension weighted score."""
    prompt = f"""You are a B2B lead scoring model for a MENA marketing agency.
Score this lead on 5 dimensions (0-100 each):

Lead data:
- Name: {lead.get('name_en') or lead.get('name_ar')}
- Company: {lead.get('company')}
- Job title: {lead.get('job_title')}
- Industry: {lead.get('industry')}
- Country: {lead.get('country', 'AE')}
- Language preference: {lead.get('language_preference', 'ar')}
- Source platform: {lead.get('source_platform', 'organic')}

Arabic intent signals: {arabic_signals}
Company analysis: {company_data}

Weights: intent 30%, company_fit 25%, urgency 20%, decision_maker 15%, contact_quality 10%

Return JSON:
{{
  "intent": <0-100>,
  "company_fit": <0-100>,
  "urgency": <0-100>,
  "decision_maker": <0-100>,
  "contact_quality": <0-100>,
  "composite_score": <0-100 weighted>,
  "segment": "<hot|warm|cold>"
}}
Where hot=75+, warm=45-74, cold=0-44."""

    result = await nvidia_call(
        MODEL_NEMO,
        [{"role": "user", "content": prompt}],
        temperature=0.1,
        max_tokens=_REASONING_MAX_TOKENS,
        json_mode=True,
    )
    parsed = parse_json_response(result.get("content"))
    if not parsed or "composite_score" not in parsed:
        # Fallback: compute from arabic signals
        base = arabic_signals.get("urgency_language", 0) * 10
        return {
            "intent": int(base), "company_fit": 50, "urgency": int(base),
            "decision_maker": 50, "contact_quality": 50,
            "composite_score": int(base * 0.3 + 50 * 0.7),
            "segment": "warm",
        }
    return parsed


# ─────────────────────────────────────────────
# STEP 4 — AI summary + first WA message (GPT-OSS)
# ─────────────────────────────────────────────

async def generate_ai_summary(lead: dict, score_data: dict, language: str = "ar") -> dict:
    """Generate 3-line summary and suggested first WhatsApp message."""
    lang_instruction = "Respond in Arabic" if language == "ar" else "Respond in English"
    prompt = f"""You are a senior sales consultant at a UAE marketing agency.
{lang_instruction}.

Lead: {lead.get('name_en') or lead.get('name_ar')} from {lead.get('company')} ({lead.get('job_title')})
Score: {score_data.get('composite_score')}/100 — {score_data.get('segment')} lead
Industry: {lead.get('industry')} | Country: {lead.get('country', 'AE')}

Write:
1. A 3-line sales summary of this lead (why they matter, their likely need, urgency)
2. A suggested first WhatsApp message (warm, professional, personalised — NOT generic)

Return JSON:
{{
  "ai_summary": "<3 line summary>",
  "ai_first_message": "<WhatsApp message — conversational, under 100 words>"
}}"""

    result = await nvidia_call(
        MODEL_GPT_OSS,
        [{"role": "user", "content": prompt}],
        temperature=0.4,
        max_tokens=_REASONING_MAX_TOKENS,
        json_mode=True,
    )
    parsed = parse_json_response(result.get("content"))
    return parsed if parsed else {
        "ai_summary": f"Lead from {lead.get('company')} — score {score_data.get('composite_score')}/100.",
        "ai_first_message": f"مرحباً {lead.get('name_ar') or lead.get('name_en')}، شكراً لاهتمامك. نحن هنا لمساعدتك.",
    }


# ─────────────────────────────────────────────
# MAIN SCORING PIPELINE
# ─────────────────────────────────────────────

async def score_lead(lead_id: str) -> dict:
    """
    Full scoring pipeline for a single lead.
    Fetches lead from Supabase, runs all steps, updates the row.
    Returns updated lead data.
    """
    # Fetch lead
    res = db.table("leads").select("*").eq("id", lead_id).limit(1).execute()
    if not (res.data or []):
        return {"error": f"Lead {lead_id} not found"}

    lead = (res.data or [{}])[0]

    # Run all steps in parallel where possible
    arabic_task = extract_arabic_intent(lead)
    company_task = analyze_company(lead)
    arabic_signals, company_data = await asyncio.gather(arabic_task, company_task)

    # Score with Nemotron
    score_data = await score_lead_nemotron(lead, arabic_signals, company_data)

    # Generate summary + WA message
    lang = lead.get("language_preference", "ar")
    summary_data = await generate_ai_summary(lead, score_data, lang)

    # Build update payload
    update = {
        "score": int(score_data.get("composite_score", 0)),
        "segment": score_data.get("segment", "warm"),
        "score_breakdown": {
            "intent": score_data.get("intent"),
            "company_fit": score_data.get("company_fit"),
            "urgency": score_data.get("urgency"),
            "decision_maker": score_data.get("decision_maker"),
            "contact_quality": score_data.get("contact_quality"),
        },
        "ai_summary": summary_data.get("ai_summary"),
        "ai_first_message": summary_data.get("ai_first_message"),
        "arabic_intent_signals": arabic_signals,
        "updated_at": datetime.utcnow().isoformat(),
    }

    # Update lead in Supabase
    db.table("leads").update(update).eq("id", lead_id).execute()

    # Log to neural_logs (existing table)
    try:
        db.table("neural_logs").insert({
            "brand_id": lead.get("brand_id"),
            "log_type": "lead_scoring",
            "content": f"Lead {lead_id} scored {update['score']}/100 — {update['segment']}",
            "metadata": {"lead_id": lead_id, "score": update["score"], "segment": update["segment"]},
            "created_at": datetime.utcnow().isoformat(),
        }).execute()
    except Exception:
        pass  # Non-critical

    return {"lead_id": lead_id, **update}


async def trigger_hot_alert(lead_id: str, brand_owner_whatsapp: str, owner_user_id: str = None) -> dict:
    """
    Fire hot lead WhatsApp alert if score >= 75.
    Logs to webhook_deliveries (existing table).

    Day 4.1: honors notification_prefs.hot_lead_alerts /
    notification_prefs.channel_whatsapp for owner_user_id when provided
    (fails open — a missing/unset pref or lookup error never blocks a hot
    lead alert, since silently dropping a real sales signal is worse than
    an unwanted notification).
    """
    res = db.table("leads").select("*").eq("id", lead_id).limit(1).execute()
    if not (res.data or []):
        return {"error": "Lead not found"}

    lead = (res.data or [{}])[0]
    if lead.get("score", 0) < 75:
        return {"skipped": True, "reason": "score_below_threshold"}
    if lead.get("hot_alert_sent"):
        return {"skipped": True, "reason": "already_sent"}

    if owner_user_id:
        try:
            from app.services.notification_prefs import get_notification_pref
            wants_hot_alert = await get_notification_pref(owner_user_id, "hot_lead_alerts")
            wants_whatsapp = await get_notification_pref(owner_user_id, "channel_whatsapp")
            if not (wants_hot_alert and wants_whatsapp):
                return {"skipped": True, "reason": "notification_prefs_opted_out"}
        except Exception:
            pass  # fail open — never let a pref-lookup error block a hot lead alert

    from app.services.whatsapp_service import send_whatsapp_message

    alert_text = (
        f"🔥 Hot Lead Alert\n"
        f"Name: {lead.get('name_en') or lead.get('name_ar')}\n"
        f"Company: {lead.get('company')}\n"
        f"Score: {lead.get('score')}/100\n"
        f"Summary: {lead.get('ai_summary', '')}\n\n"
        f"💬 Suggested first message:\n{lead.get('ai_first_message', '')}"
    )

    result = await send_whatsapp_message(brand_owner_whatsapp, alert_text)

    # Update hot_alert_sent flag
    db.table("leads").update({"hot_alert_sent": True}).eq("id", lead_id).execute()

    # Log to webhook_deliveries
    try:
        db.table("webhook_deliveries").insert({
            "brand_id": lead.get("brand_id"),
            "event_type": "hot_lead_alert",
            "payload": {"lead_id": lead_id, "score": lead.get("score"), "to": brand_owner_whatsapp},
            "status": "delivered" if result.get("success") else "failed",
            "created_at": datetime.utcnow().isoformat(),
        }).execute()
    except Exception:
        pass

    return result
