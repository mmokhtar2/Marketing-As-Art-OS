"""
Zone 10 — Phase 2: AI Landing Page Builder
Generates bilingual (AR/EN) landing pages with A/B variants, form config, and Nemotron conversion score.
"""
from __future__ import annotations
import re
from datetime import datetime
from typing import Optional

from app.services.supabase_client import db
from app.services.nvidia_client import (
    nvidia_call,
    parse_json_response,
    MODEL_GLM,
    MODEL_NEMO,
    MODEL_GPT_OSS,
    MODEL_MAIN,
)


# ─────────────────────────────────────────────
# Slug generator
# ─────────────────────────────────────────────

def make_slug(brand_name: str, title: str) -> str:
    base = f"{brand_name}-{title}".lower()
    base = re.sub(r"[^a-z0-9]+", "-", base).strip("-")[:60]
    suffix = datetime.utcnow().strftime("%m%d%H%M")
    return f"{base}-{suffix}"


# ─────────────────────────────────────────────
# Step 1 — Generate Arabic content (GLM4.7)
# ─────────────────────────────────────────────

async def generate_arabic_content(
    brand_name: str,
    brand_voice: str,
    campaign_objective: str,
    industry: str,
    target_audience: str,
) -> dict:
    prompt = f"""أنت خبير كتابة إعلانية رقمية للسوق الخليجي.
اكتب محتوى صفحة هبوط باللغة العربية للعلامة التجارية: {brand_name}
القطاع: {industry}
الجمهور المستهدف: {target_audience}
هدف الحملة: {campaign_objective}
صوت العلامة التجارية: {brand_voice}

أعد JSON بهذا الشكل بالضبط:
{{
  "headline": "<عنوان رئيسي قوي — أقل من 12 كلمة>",
  "subheadline": "<عنوان فرعي — جملة واحدة تدعم الرسالة>",
  "body": "<فقرة 30-40 كلمة تشرح القيمة>",
  "cta": "<نص زر الدعوة للعمل — 3-5 كلمات>",
  "meta_title": "<عنوان SEO — أقل من 60 حرف>",
  "meta_description": "<وصف SEO — أقل من 160 حرف>",
  "trust_points": ["<نقطة ثقة 1>", "<نقطة ثقة 2>", "<نقطة ثقة 3>"]
}}"""

    result = await nvidia_call(
        MODEL_GLM,
        [{"role": "user", "content": prompt}],
        temperature=0.4,
        max_tokens=800,
        json_mode=True,
    )
    parsed = parse_json_response(result.get("content"))
    return parsed if parsed else {
        "headline": f"اكتشف حلول {brand_name}",
        "subheadline": "خدمات تسويق رقمي متكاملة للسوق الخليجي",
        "body": "نساعدك على تحقيق أهدافك التسويقية بأحدث الأدوات والاستراتيجيات.",
        "cta": "تواصل معنا الآن",
        "meta_title": f"{brand_name} - حلول التسويق الرقمي",
        "meta_description": f"اكتشف خدمات {brand_name} في التسويق الرقمي للسوق الخليجي",
        "trust_points": ["خبرة 10+ سنوات", "500+ عميل راضٍ", "نتائج مضمونة"],
    }


# ─────────────────────────────────────────────
# Step 2 — Generate English content (GPT-OSS)
# ─────────────────────────────────────────────

async def generate_english_content(
    brand_name: str,
    brand_voice: str,
    campaign_objective: str,
    industry: str,
    target_audience: str,
    arabic_content: dict,
) -> dict:
    prompt = f"""You are an expert digital copywriter for the MENA market.
Write landing page copy in English for brand: {brand_name}
Industry: {industry} | Target audience: {target_audience}
Campaign goal: {campaign_objective} | Brand voice: {brand_voice}

The Arabic version has headline: "{arabic_content.get('headline', '')}"
Mirror the message but adapt naturally for English readers.

Return JSON:
{{
  "headline": "<strong headline — under 12 words>",
  "subheadline": "<one supporting sentence>",
  "body": "<30-40 word value paragraph>",
  "cta": "<CTA button text — 3-5 words>",
  "meta_title": "<SEO title — under 60 chars>",
  "meta_description": "<SEO description — under 160 chars>",
  "trust_points": ["<trust point 1>", "<trust point 2>", "<trust point 3>"]
}}"""

    result = await nvidia_call(
        MODEL_GPT_OSS,
        [{"role": "user", "content": prompt}],
        temperature=0.4,
        max_tokens=800,
        json_mode=True,
    )
    parsed = parse_json_response(result.get("content"))
    return parsed if parsed else {
        "headline": f"Discover {brand_name} Solutions",
        "subheadline": "Complete digital marketing for the GCC market",
        "body": f"We help you achieve your marketing goals with cutting-edge tools and proven strategies.",
        "cta": "Get Started Today",
        "meta_title": f"{brand_name} - Digital Marketing Solutions",
        "meta_description": f"Discover {brand_name}'s digital marketing services for the GCC market",
        "trust_points": ["10+ Years Experience", "500+ Happy Clients", "Proven Results"],
    }


# ─────────────────────────────────────────────
# Step 3 — Generate A/B variant headline (Nemotron)
# ─────────────────────────────────────────────

async def generate_ab_variant(content_ar: dict, content_en: dict) -> dict:
    prompt = f"""Create an A/B test variant for this landing page headline.
Original Arabic: "{content_ar.get('headline')}"
Original English: "{content_en.get('headline')}"

The variant should test a different angle (e.g. urgency vs. benefit, question vs. statement).
Return JSON:
{{
  "headline_ar": "<alternative Arabic headline>",
  "headline_en": "<alternative English headline>",
  "variant_rationale": "<why this tests a different hypothesis>",
  "predicted_advantage": "<what audience segment this may perform better for>"
}}"""

    result = await nvidia_call(
        MODEL_NEMO,
        [{"role": "user", "content": prompt}],
        temperature=0.5,
        max_tokens=400,
        json_mode=True,
    )
    parsed = parse_json_response(result.get("content"))
    return parsed if parsed else {
        "headline_ar": content_ar.get("headline"),
        "headline_en": content_en.get("headline"),
        "variant_rationale": "Same as A",
        "predicted_advantage": "Control",
    }


# ─────────────────────────────────────────────
# Step 4 — Nemotron conversion score
# ─────────────────────────────────────────────

async def score_page_conversion(content_ar: dict, content_en: dict, form_fields: list) -> float:
    prompt = f"""Rate this landing page's predicted conversion potential (0-10.0).
Arabic headline: "{content_ar.get('headline')}"
English headline: "{content_en.get('headline')}"
CTA (AR): "{content_ar.get('cta')}"
CTA (EN): "{content_en.get('cta')}"
Form fields: {[f.get('name') for f in form_fields]}

Evaluate: headline clarity, CTA strength, form friction, trust signals.
Return JSON: {{"score": <0.0-10.0>, "notes": "<brief rationale>"}}"""

    result = await nvidia_call(
        MODEL_NEMO,
        [{"role": "user", "content": prompt}],
        temperature=0.1,
        max_tokens=200,
        json_mode=True,
    )
    parsed = parse_json_response(result.get("content"))
    return float(parsed.get("score", 7.0)) if parsed else 7.0


# ─────────────────────────────────────────────
# MAIN: Build and persist landing page
# ─────────────────────────────────────────────

async def build_landing_page(
    brand_id: str,
    user_email: str,
    brand_name: str,
    brand_voice: str,
    campaign_objective: str,
    industry: str,
    target_audience: str,
    campaign_id: Optional[str] = None,
    pixel_ids: Optional[dict] = None,
    custom_form_fields: Optional[list] = None,
) -> dict:
    """
    Full landing page builder pipeline.
    Creates and persists a landing_pages row with bilingual content + A/B variant.
    """
    # Generate bilingual content
    content_ar = await generate_arabic_content(brand_name, brand_voice, campaign_objective, industry, target_audience)
    content_en = await generate_english_content(brand_name, brand_voice, campaign_objective, industry, target_audience, content_ar)

    # A/B variant
    variant_b = await generate_ab_variant(content_ar, content_en)

    # Default form fields (WhatsApp field required for MENA lead nurture)
    default_fields = [
        {"name": "name_ar", "type": "text", "required": True, "label_ar": "الاسم", "label_en": "Name"},
        {"name": "whatsapp", "type": "tel", "required": True, "label_ar": "واتساب", "label_en": "WhatsApp Number"},
        {"name": "email", "type": "email", "required": False, "label_ar": "البريد الإلكتروني", "label_en": "Email"},
        {"name": "company", "type": "text", "required": False, "label_ar": "الشركة", "label_en": "Company"},
        {"name": "job_title", "type": "text", "required": False, "label_ar": "المسمى الوظيفي", "label_en": "Job Title"},
    ]
    form_fields = custom_form_fields or default_fields

    # Conversion score
    nemotron_score = await score_page_conversion(content_ar, content_en, form_fields)

    slug = make_slug(brand_name, campaign_objective[:20])

    ab_variants = [
        {"variant_id": "B", "headline_ar": variant_b.get("headline_ar"), "headline_en": variant_b.get("headline_en"),
         "rationale": variant_b.get("variant_rationale"), "score": 0},
    ]

    page_row = {
        "brand_id": brand_id,
        "user_email": user_email,
        "campaign_id": campaign_id,
        "slug": slug,
        "status": "draft",
        "content_ar": content_ar,
        "content_en": content_en,
        "visual_url": None,
        "form_fields": form_fields,
        "ab_variants": ab_variants,
        "active_variant": "A",
        "pixel_ids": pixel_ids or {},
        "page_views": 0,
        "leads_count": 0,
        "conversion_rate": 0.0,
        "nemotron_score": nemotron_score,
        "created_at": datetime.utcnow().isoformat(),
        "updated_at": datetime.utcnow().isoformat(),
    }

    res = db.table("landing_pages").insert(page_row).execute()
    # CRASH FIX (2026-09-14). This read `[0][0]["id"]`: res.data[0] is a dict,
    # so the second [0] raised KeyError: 0 on every SUCCESSFUL insert. The
    # route wrapped this in `except Exception -> HTTPException(500)`, so a
    # page that had just been written correctly was reported to the caller as
    # a server error.
    page_id = (res.data or [{}])[0].get("id")

    return {
        "page_id": page_id,
        "slug": slug,
        "nemotron_score": nemotron_score,
        "content_ar": content_ar,
        "content_en": content_en,
        "ab_variant_b": variant_b,
        "form_fields": form_fields,
        "status": "draft",
    }


async def get_landing_pages(brand_id: str, user_email: str) -> list:
    """Fetch all landing pages for a brand."""
    res = (
        db.table("landing_pages")
        .select("*")
        .eq("brand_id", brand_id)
        .eq("user_email", user_email)
        .order("created_at", desc=True)
        .execute()
    )
    return res.data or []


async def update_page_status(page_id: str, status: str) -> dict:
    """Publish or pause a landing page."""
    res = (
        db.table("landing_pages")
        .update({"status": status, "updated_at": datetime.utcnow().isoformat()})
        .eq("id", page_id)
        .execute()
    )
    return (res.data or [{}])[0][0] if (res.data or []) else {}


async def track_page_view(page_id: str) -> None:
    """Increment page_views counter + recalculate conversion_rate."""
    res = db.table("landing_pages").select("page_views, leads_count").eq("id", page_id).limit(1).execute()
    if not (res.data or []):
        return
    views = ((res.data or [{}])[0].get("page_views") or 0) + 1
    leads = (res.data or [{}])[0].get("leads_count") or 0
    rate = round((leads / views) * 100, 2) if views > 0 else 0.0
    db.table("landing_pages").update({
        "page_views": views,
        "conversion_rate": rate,
        "updated_at": datetime.utcnow().isoformat(),
    }).eq("id", page_id).execute()
