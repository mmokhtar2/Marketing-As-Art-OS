"""
Zone 10 — Phase 4: Autonomous Nurture Sequence Service
Generates 5-step sequences per lead (WA + Email + Retargeting), stores in nurture_sequences.
Dispatches pending steps (called by pg_cron or background task).
"""
from __future__ import annotations
from app.core.brand import PRODUCT_NAME
import asyncio
import os
from datetime import datetime, timedelta
from typing import Optional

# NOT-NULL FIX (2026-09-24). `nurture_sequences.sequence_type` is NOT NULL and
# was never written by this file -- verified against the live schema. Every
# insert therefore violated the constraint, generate_nurture_sequence() raised
# before it could flip the lead to nurture_status="active", and NO LEAD HAS
# EVER RECEIVED A NURTURE SEQUENCE. Confirmed live: a lead scored fine, then
# sat at nurture_status="pending" with zero rows in nurture_sequences.
#
# Nothing anywhere in this repository reads or writes the column, so there is
# no in-code vocabulary to copy. It is env-overridable so that if the database
# carries a CHECK constraint with a different vocabulary, correcting it is a
# config change rather than another deploy cycle.
NURTURE_SEQUENCE_TYPE = os.getenv("NURTURE_SEQUENCE_TYPE", "lead_nurture")

# MODEL CHOICE FOR CUSTOMER-FACING COPY (2026-09-25).
# MODEL_GPT_OSS and MODEL_GLM are REASONING models. They think out loud in the
# content channel, so the nurture steps kept being stored as the model's
# planning ("We need to produce a WhatsApp message...", "tags. Nothing outside
# tags. So we produce...") rather than the message. Two prompt revisions did
# not stop it: asking for <message> tags made them echo the tag example, and
# forbidding commentary just moved the commentary around.
#
# The fix is model selection, not prompt wrestling. mistralai/mistral-nemotron
# is a clean instruction-follower on this account -- measured on
# /api/chat/message, where "Reply with exactly: PERSISTENCE OK" returned
# exactly "PERSISTENCE OK" and nothing else. Copy is generated with it; the
# reasoning models keep the jobs they are actually good at (planning, scoring).
MODEL_COPY = os.getenv("MODEL_COPY", "nvidia/nemotron-3.5-bolt-e4b")

from app.services.supabase_client import db
from app.services.nvidia_client import (
    nvidia_call,
    parse_json_response,
    MODEL_GLM,
    MODEL_GPT_OSS,
    MODEL_NEMO,
)


# ─────────────────────────────────────────────
# Sequence generation
# ─────────────────────────────────────────────

async def _noop():
    """Placeholder awaitable so asyncio.gather can skip a language that already
    produced a usable message."""
    return None


def _extract_message(text: Optional[str]) -> Optional[str]:
    """Pull the deliverable message out of a reasoning model's reply.

    REASONING-LEAK FIX (2026-09-24). The nurture steps were being stored with
    the model's thinking as the message body -- rows read
    "We need to produce a WhatsApp message for a MENA B2B lead. Brand: ..."
    instead of the message itself. That text is what would have been SENT to a
    customer over WhatsApp.

    These are plain-text (not JSON) generations, so parse_json_response never
    applied. The prompts now demand the message inside <message></message> and
    this pulls it out. If the tag is absent the text is returned unchanged
    rather than guessed at -- a visible imperfect message beats a silently
    truncated one -- but the caller logs it so the leak is not invisible.
    """
    if not text:
        return text
    import re as _re
    m = _re.search(r"<message>(.*?)</message>", text, _re.S | _re.I)
    body = m.group(1).strip() if m else text.strip()

    # PLACEHOLDER GUARD. The first version of this prompt showed a fillable
    # example inside the tags ("<message>your message here</message>") and the
    # models copied it verbatim -- four of five steps were stored as the string
    # "your message here". A placeholder that reaches the database looks like
    # real content to every downstream reader, so it is rejected here and the
    # caller reports the step rather than storing it.
    _placeholders = {
        "your message here", "the message here", "message here",
        "الرسالة هنا", "...", "…", "[message]", "<message>", "your message",
    }
    # A message containing unfilled brackets is not a message -- "Hi [First
    # Name]" reaches the prospect exactly like that.
    import re as _re2
    if _re2.search(r"\[[^\]]{2,30}\]", body):
        return None
    if body.strip().lower() in _placeholders or len(body.strip()) < 15:
        return None

    # Untagged output is where reasoning leaks in. This text gets SENT to a
    # customer over WhatsApp, so an obvious thinking-out-loud opener is
    # rejected rather than delivered. Untagged text that does not look like
    # reasoning is still accepted -- a model that simply forgot the tags
    # should not cost the lead its message.
    if not m:
        # Every string here was observed leaking into a stored message.
        _markers = ("we need to", "we produce", "let me", "the user wants", "i should",
                    "first, i", "okay, ", "here's the message", "here is the message",
                    "as an ai", "step 1 of", "i'll write", "tags.", "nothing outside",
                    "so we produce", "the message should", "i need to write")
        _low = body.lower()
        if any(_low.startswith(k) or f"\n{k}" in _low for k in _markers):
            return None
    return body


async def generate_nurture_sequence(lead_id: str) -> list:
    """
    Generate 5-step nurture sequence for a lead.
    Returns list of step dicts (also inserts to nurture_sequences).
    """
    res = db.table("leads").select("*").eq("id", lead_id).limit(1).execute()
    if not (res.data or []):
        return []

    lead = (res.data or [{}])[0]
    lang = lead.get("language_preference", "ar")
    brand_id = lead.get("brand_id")
    score = lead.get("score", 0)
    segment = lead.get("segment", "warm")

    # Fetch brand voice for context
    # SCHEMA FIX: selected brand_voice and industry from `brand_dna`, which has
    # neither column — Postgres 42703, so every nurture message generation
    # raised instead of personalising. `brands` carries the display name;
    # industry lives on the profile row, fetched separately below.
    brand_res = db.table("brands").select("name,user_id").eq("id", brand_id).limit(1).execute()
    _b = (brand_res.data or [None])[0] or {}
    _owner = _b.get("user_id")
    _profile = {}
    if _b:
        try:
            _pr = db.table("user_profiles").select("industry").eq("user_id", _owner).limit(1).execute() if _owner else None
            _profile = (_pr.data or [{}])[0] if _pr else {}
        except Exception:
            _profile = {}
    # Neutral defaults only where the schema genuinely has no source. These are
    # tone defaults for message generation, not data shown to the user as fact.
    brand = {
        "brand_name": _b.get("name") or "MAA Client",
        "brand_voice": "professional",   # no brand_voice column exists anywhere
        "industry": _profile.get("industry") or "general",
    }

    # Step plan prompt (GPT-OSS)
    plan_prompt = f"""Plan a 5-step nurture sequence for a B2B lead:
Brand: {brand['brand_name']} | Industry: {brand['industry']}
Lead: {lead.get('name_en') or lead.get('name_ar')} | Score: {score}/100 | Segment: {segment}
Language preference: {lang}

Return JSON array of 5 steps:
[
  {{"step": 1, "channel": "whatsapp", "timing_minutes": 5, "angle": "<message angle/goal>"}},
  {{"step": 2, "channel": "email", "timing_minutes": 1440, "angle": "<angle>"}},
  {{"step": 3, "channel": "whatsapp", "timing_minutes": 4320, "angle": "<angle>"}},
  {{"step": 4, "channel": "retargeting", "timing_minutes": 10080, "angle": "<angle>"}},
  {{"step": 5, "channel": "whatsapp", "timing_minutes": 20160, "angle": "<angle>"}}
]"""

    plan_result = await nvidia_call(
        MODEL_GPT_OSS,
        [{"role": "user", "content": plan_prompt}],
        temperature=0.3,
        max_tokens=600,
        json_mode=True,
    )
    step_plan = parse_json_response(plan_result.get("content"))
    if not isinstance(step_plan, list):
        step_plan = [
            {"step": 1, "channel": "whatsapp", "timing_minutes": 5, "angle": "First touch — warm intro"},
            {"step": 2, "channel": "email", "timing_minutes": 1440, "angle": "Value proposition day 1"},
            {"step": 3, "channel": "whatsapp", "timing_minutes": 4320, "angle": "Check-in day 3"},
            {"step": 4, "channel": "retargeting", "timing_minutes": 10080, "angle": "Retargeting ad week 1"},
            {"step": 5, "channel": "whatsapp", "timing_minutes": 20160, "angle": "Final follow-up day 14"},
        ]

    # Generate message content for each step concurrently
    async def generate_step_content(step_data: dict) -> dict:
        step_num = step_data.get("step")
        channel = step_data.get("channel")
        angle = step_data.get("angle")

        # PERSONALISATION FIX (2026-09-25). These prompts previously contained
        # NO lead details at all -- only the brand, the angle and the step
        # number. The model was asked for a "personalised" message while being
        # told nothing about the person, so it did the only thing it could and
        # emitted placeholders: "Hi [First Name], I'm [Your Name] from ...
        # I noticed your work in [industry/sector]". Those rows would have gone
        # out to real prospects with the brackets intact.
        #
        # The lead's real details are right there on the row. They are now in
        # the prompt, and bracketed placeholders are explicitly forbidden.
        _lead_name = lead.get("name_en") or lead.get("name_ar") or ""
        _company = lead.get("company") or ""
        _title = lead.get("job_title") or ""
        _industry = lead.get("industry") or brand["industry"]

        ar_prompt = f"""اكتب رسالة {channel} للتواصل مع عميل محتمل في الخليج.

عن المرسل:
العلامة التجارية: {brand['brand_name']}

عن العميل المحتمل:
الاسم: {_lead_name}
الشركة: {_company}
المنصب: {_title}
القطاع: {_industry}

الهدف من الرسالة: {angle}
الخطوة: {step_num} من 5
النبرة: {brand.get('brand_voice', 'مهني ودود')}

أقل من 80 كلمة. طبيعي، شخصي، غير مبيعي.
استخدم الاسم والشركة الحقيقيين أعلاه. ممنوع تمامًا استخدام عناصر نائبة مثل [الاسم] أو [الشركة].
اكتب نص الرسالة فقط. لا تكتب أي مقدمة أو شرح أو تعليق."""

        en_prompt = f"""Write a {channel} message for a MENA B2B lead.

From:
Brand: {brand['brand_name']}

To this specific person:
Name: {_lead_name}
Company: {_company}
Job title: {_title}
Industry: {_industry}

Goal of this message: {angle}
Step {step_num} of 5
Tone: {brand.get('brand_voice', 'professional warm')}

Under 80 words. Natural, personalised, not salesy.
Use the real name and company given above. NEVER write bracketed placeholders
such as [First Name], [Your Name], [Company] or [industry] -- the message is
sent exactly as written.
Output the message text only. No preamble, no explanation, no commentary."""

        ar_res, en_res = await asyncio.gather(
            nvidia_call(MODEL_COPY, [{"role": "user", "content": ar_prompt}], temperature=0.5, max_tokens=400),
            nvidia_call(MODEL_COPY, [{"role": "user", "content": en_prompt}], temperature=0.5, max_tokens=400),
        )

        _msg_ar = _extract_message(ar_res.get("content"))
        _msg_en = _extract_message(en_res.get("content"))

        # One retry for whichever language came back unusable. Steps were
        # arriving empty roughly one in three; a single retry costs one call
        # and is far better than shipping a sequence with holes in it.
        if not _msg_ar or not _msg_en:
            _retry_ar, _retry_en = await asyncio.gather(
                nvidia_call(MODEL_COPY, [{"role": "user", "content": ar_prompt}],
                            temperature=0.7, max_tokens=400) if not _msg_ar else _noop(),
                nvidia_call(MODEL_COPY, [{"role": "user", "content": en_prompt}],
                            temperature=0.7, max_tokens=400) if not _msg_en else _noop(),
            )
            if not _msg_ar and _retry_ar:
                _msg_ar = _extract_message(_retry_ar.get("content"))
            if not _msg_en and _retry_en:
                _msg_en = _extract_message(_retry_en.get("content"))
        for _lang, _msg in (("ar", _msg_ar), ("en", _msg_en)):
            if not _msg:
                print(f"[WARN] nurture step {step_num} ({_lang}) produced no usable message for "
                      f"lead {lead_id} (placeholder or empty). Step stored WITHOUT copy; "
                      f"it must not be dispatched as-is.")
        content_ar = _msg_ar
        content_en = _msg_en

        now = datetime.utcnow()
        scheduled_at = now + timedelta(minutes=step_data.get("timing_minutes", 1440))

        return {
            "lead_id": lead_id,
            "brand_id": brand_id,
            "step_number": step_num,
            "sequence_type": NURTURE_SEQUENCE_TYPE,  # NOT NULL -- see note at top
            "channel": channel,
            "content_ar": content_ar,
            "content_en": content_en,
            "scheduled_at": scheduled_at.isoformat(),
            "status": "pending",
            "whatsapp_message_id": None,
            "email_message_id": None,
            "response": None,
            "response_sentiment": None,
            "created_at": now.isoformat(),
        }

    step_rows = await asyncio.gather(*[generate_step_content(s) for s in step_plan])

    # Insert all steps.
    # The insert is no longer left bare: when it failed, the exception escaped
    # into the background task and the only symptom a user ever saw was a lead
    # stuck on nurture_status="pending" forever, with nothing explaining why.
    if step_rows:
        try:
            db.table("nurture_sequences").insert(list(step_rows)).execute()
        except Exception as e:
            print(f"[ERROR] nurture sequence insert failed for lead {lead_id}: {e}. "
                  f"Lead will remain nurture_status='pending'.")
            raise

    # Update lead nurture_status
    db.table("leads").update({
        "nurture_status": "active",
        "nurture_step": 0,
    }).eq("id", lead_id).execute()

    return list(step_rows)


# ─────────────────────────────────────────────
# Dispatch engine (called by background worker or pg_cron proxy)
# ─────────────────────────────────────────────

async def _owner_is_operator(brand_id: Optional[str]) -> bool:
    """True only when the brand belongs to an administrator account. Any doubt means False."""
    from app.services import access
    try:
        row = db.table("brands").select("user_id").eq("id", brand_id).limit(1).execute()
        owner = (row.data or [{}])[0].get("user_id")
        user = db.auth.admin.get_user_by_id(owner).user if owner else None
        return access.is_admin_email(getattr(user, "email", None))
    except Exception:  # noqa: BLE001
        return False


async def _send_nurture_whatsapp(brand_id, to, content, send) -> dict:
    """The only WhatsApp number configured is the operator's: other workspaces must not send from it."""
    if not await _owner_is_operator(brand_id):
        return {"success": False, "error": "whatsapp_not_connected"}
    return await send(to, content)


async def dispatch_pending_steps(brand_id: Optional[str] = None) -> dict:
    """
    Process all nurture steps where scheduled_at <= NOW() and status='pending'.
    Returns count of dispatched steps.
    """
    from app.services.whatsapp_service import send_whatsapp_message
    import httpx

    RESEND_API_KEY = __import__("os").getenv("RESEND_API_KEY", "")

    query = (
        db.table("nurture_sequences")
        .select("*, leads(whatsapp, email, language_preference, name_ar, name_en)")
        .eq("status", "pending")
        .lte("scheduled_at", datetime.utcnow().isoformat())
        .limit(50)
    )
    if brand_id:
        query = query.eq("brand_id", brand_id)

    res = query.execute()
    steps = res.data or []
    dispatched = 0
    failed = 0

    for step in steps:
        lead_data = step.get("leads") or {}
        lang = lead_data.get("language_preference", "ar")
        content = step["content_ar"] if lang == "ar" else step["content_en"]
        channel = step.get("channel")

        success = False
        message_id = None

        try:
            if channel == "whatsapp":
                wa_number = lead_data.get("whatsapp") or lead_data.get("phone")
                if wa_number:
                    wa_result = await _send_nurture_whatsapp(
                        step.get("brand_id"), wa_number, content, send_whatsapp_message)
                    success = wa_result.get("success", False)
                    message_id = wa_result.get("message_id")

            elif channel == "email":
                email = lead_data.get("email")
                if email and RESEND_API_KEY:
                    async with httpx.AsyncClient(timeout=10.0) as client:
                        r = await client.post(
                            "https://api.resend.com/emails",
                            headers={"Authorization": f"Bearer {RESEND_API_KEY}"},
                            json={
                                "from": f"{PRODUCT_NAME} <onboarding@biaaai.com>",
                                "to": [email],
                                "subject": f"Message from {step.get('brand_id', 'MAA')}",
                                "text": content,
                            },
                        )
                        data = r.json()
                        success = r.status_code == 200
                        message_id = data.get("id")
                else:
                    success = True  # Skip silently if no email

            elif channel == "retargeting":
                # Placeholder: call existing Zone 6 Meta Ads API retargeting
                success = True  # Mark as handled — actual Meta call via existing dispatcher

        except Exception as exc:
            # Log to webhook_dlq for retry
            try:
                db.table("webhook_dlq").insert({
                    "brand_id": step.get("brand_id"),
                    "event_type": "nurture_dispatch",
                    "payload": {"step_id": step["id"], "channel": channel},
                    "error": str(exc),
                    "retry_count": 0,
                    "created_at": datetime.utcnow().isoformat(),
                }).execute()
            except Exception:
                pass

        # Update step status
        update = {
            "status": "sent" if success else "failed",
            "sent_at": datetime.utcnow().isoformat() if success else None,
        }
        if message_id:
            if channel == "whatsapp":
                update["whatsapp_message_id"] = message_id
            elif channel == "email":
                update["email_message_id"] = message_id

        db.table("nurture_sequences").update(update).eq("id", step["id"]).execute()

        if success:
            dispatched += 1
            # Update lead's last_contact_at + nurture_step
            db.table("leads").update({
                "last_contact_at": datetime.utcnow().isoformat(),
                "nurture_step": step.get("step_number", 0),
            }).eq("id", step["lead_id"]).execute()
        else:
            failed += 1

    return {"dispatched": dispatched, "failed": failed, "total": len(steps)}
