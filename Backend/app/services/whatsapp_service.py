"""
Zone 10 — Phase 4: WhatsApp Business API Service
Meta Business API sends + opt-out handling + message ID tracking.
"""
from __future__ import annotations
import os
import httpx
from datetime import datetime
from typing import Optional


WA_TOKEN = os.getenv("WHATSAPP_TOKEN", "")          # Meta long-lived token
WA_PHONE_NUMBER_ID = os.getenv("WHATSAPP_PHONE_ID", "")  # Meta phone number ID
WA_API_VERSION = "v20.0"
WA_BASE = f"https://graph.facebook.com/{WA_API_VERSION}"


async def send_whatsapp_message(
    to: str,
    text: str,
    phone_number_id: Optional[str] = None,
) -> dict:
    """
    Send a plain-text WhatsApp message via Meta Business API.
    Returns: {'success': bool, 'message_id': str|None, 'error': str|None}
    """
    pid = phone_number_id or WA_PHONE_NUMBER_ID
    token = WA_TOKEN

    if not pid or not token:
        # Return mock success in dev mode (no WA credentials yet)
        return {
            "success": True,
            "message_id": f"mock_wamid_{datetime.utcnow().timestamp()}",
            "dev_mode": True,
        }

    # Normalise phone number (add + prefix if missing)
    to_number = to.strip().replace(" ", "").replace("-", "")
    if not to_number.startswith("+"):
        to_number = f"+{to_number}"

    payload = {
        "messaging_product": "whatsapp",
        "to": to_number,
        "type": "text",
        "text": {"body": text},
    }

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                f"{WA_BASE}/{pid}/messages",
                headers={
                    "Authorization": f"Bearer {token}",
                    "Content-Type": "application/json",
                },
                json=payload,
            )
            data = resp.json()
            if resp.status_code == 200 and data.get("messages"):
                return {
                    "success": True,
                    "message_id": data["messages"][0].get("id"),
                    "error": None,
                }
            return {"success": False, "message_id": None, "error": str(data)}
    except Exception as exc:
        return {"success": False, "message_id": None, "error": str(exc)}


async def handle_whatsapp_reply(
    lead_id: str,
    message_text: str,
    wa_message_id: str,
    from_number: str,
) -> dict:
    """
    Process incoming WhatsApp reply.
    - Detects opt-out keywords (Arabic + English)
    - Classifies sentiment
    - Updates nurture_sequences status
    - Updates lead score if positive intent detected
    """
    from app.services.supabase_client import db
    from app.services.nvidia_client import nvidia_call, parse_json_response, MODEL_GLM

    OPT_OUT_KEYWORDS = [
        "لا أريد", "لا اريد", "انسحاب", "توقف", "stop", "unsubscribe",
        "opt out", "optout", "no more", "don't contact",
    ]
    text_lower = message_text.lower()

    # Check opt-out
    is_opt_out = any(kw.lower() in text_lower for kw in OPT_OUT_KEYWORDS)
    if is_opt_out:
        # Skip all remaining nurture steps
        db.table("nurture_sequences").update({"status": "skipped"}).eq(
            "lead_id", lead_id
        ).in_("status", ["pending", "scheduled"]).execute()

        # Update lead
        db.table("leads").update({"nurture_status": "opted_out"}).eq("id", lead_id).execute()
        return {"action": "opted_out", "lead_id": lead_id}

    # Sentiment classification via GLM4.7
    prompt = f"""Classify this WhatsApp reply sentiment from a MENA B2B lead:
Message: "{message_text}"

Return JSON:
{{
  "sentiment": "<positive|neutral|negative>",
  "intent_change": <-20 to +20 integer — how much to adjust lead score>,
  "extracted_commitment": "<any concrete commitment or next step mentioned, or null>",
  "extracted_objection": "<any objection raised, or null>",
  "recommended_action": "<what sales rep should do next>"
}}"""

    result = await nvidia_call(
        MODEL_GLM,
        [{"role": "user", "content": prompt}],
        temperature=0.1,
        max_tokens=400,
        json_mode=True,
    )
    analysis = parse_json_response(result.get("content")) or {}

    # Update nurture step status to 'responded'
    db.table("nurture_sequences").update({
        "status": "responded",
        "response": message_text,
        "response_sentiment": analysis.get("sentiment"),
    }).eq("lead_id", lead_id).eq("status", "sent").execute()

    # Adjust lead score if significant positive intent
    intent_change = analysis.get("intent_change", 0)
    if abs(intent_change) >= 5:
        lead_res = db.table("leads").select("score").eq("id", lead_id).limit(1).execute()
        if (lead_res.data or []):
            current_score = (lead_res.data or [{}])[0].get("score", 0)
            new_score = max(0, min(100, current_score + intent_change))
            db.table("leads").update({
                "score": new_score,
                "segment": "hot" if new_score >= 75 else ("warm" if new_score >= 45 else "cold"),
            }).eq("id", lead_id).execute()

    # Log activity — Day 3.5 fix: the real production `activities` table
    # (confirmed via information_schema during Day 3.1) has no `lead_id`
    # column (id, brand_id, user_email, contact_id, deal_id, type, content,
    # content_ar, direction, channel, outcome, ai_extracted, created_at).
    # This insert used to send lead_id as a top-level key, which errored and
    # was silently swallowed by the bare except below — every WhatsApp reply
    # activity has been failing to log. lead_id now travels inside
    # ai_extracted instead, alongside the real columns that do exist.
    try:
        db.table("activities").insert({
            "type": "whatsapp_reply",
            "content": message_text,
            "content_ar": message_text,
            "direction": "inbound",
            "channel": "whatsapp",
            "outcome": analysis.get("recommended_action"),
            "ai_extracted": {
                "lead_id": lead_id,
                "commitment": analysis.get("extracted_commitment"),
                "objection": analysis.get("extracted_objection"),
                "recommended_action": analysis.get("recommended_action"),
                "sentiment": analysis.get("sentiment"),
            },
            "created_at": datetime.utcnow().isoformat(),
        }).execute()
    except Exception as _e:
        import logging as _logging
        _logging.getLogger(__name__).warning(f"[whatsapp] activities log skip: {_e}")

    return {
        "action": "reply_processed",
        "sentiment": analysis.get("sentiment"),
        "intent_change": intent_change,
        "analysis": analysis,
    }
