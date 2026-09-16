"""Self-contained HTML landing-page generator.

WHY THIS MODULE EXISTS (2026-09-14)
-----------------------------------
There were two landing-page builders in this codebase:

  * main.py's `_generate_landing_page_html` — produces a single
    self-contained HTML document from the fields the /landing-pages builder
    UI actually collects (headline, subheadline, CTA text, WhatsApp number,
    brand colours, language, page type).

  * app/engines/lead_gen_engine.build_landing_page — produces structured
    bilingual content blocks with A/B variants and a conversion score, from
    a completely different set of inputs (campaign_objective, industry,
    target_audience, brand_voice).

`app.include_router(zone10_11_router, prefix="/api/zone")` runs BEFORE the
main.py route definitions, so FastAPI resolved POST /api/zone/landing-pages/build
to the router — the lead_gen_engine one. The UI sends the main.py shape, so
every build failed validation with HTTP 422 ("campaign_objective: Field
required", "industry: Field required", "target_audience: Field required")
and nothing was ever written. main.py's handler was unreachable dead code.

The decision was to keep the existing builder UI and serve it with the HTML
generator. This module holds that generator so the LIVE router can call it
without importing main.py (which would be a circular import — main.py imports
the router). It depends only on app.services.nvidia_client.

The lead_gen_engine path is untouched and still reachable through its own
functions; nothing here deletes it.
"""

from __future__ import annotations

import urllib.parse
from typing import Optional, Dict

import os as _os

from app.services.nvidia_client import (
    nvidia_call,
    MODEL_NEMO,
    MODEL_DEEPSEEK,
    MODEL_GPT_OSS,
)

# MODEL CHAIN (2026-09-16).
#
# Measured live against production, every one of these observed directly:
#   - openai/gpt-oss-120b -> HTTP 410 Gone (retired upstream)
#   - openai/gpt-oss-20b  -> HTTP 200 after 137s and 93s, with EMPTY content
#                            (spends its token budget reasoning; 8000 tokens
#                             did not help)
#   - nemotron-3-super    -> HTTP 503 Service Unavailable, five times running
#
# The 503 is NVIDIA-side capacity ("service temporarily overloaded"), not an
# account or key problem: changing the API key made no difference, and
# /api/content/generate — untouched code on the same model — failed at the
# same moment.
#
# A single-model call therefore loses the AI copy entirely whenever one model
# is congested. main.py already has a retirement chain for exactly this
# reason; this module now has one too. Each model is tried in order and the
# first that returns a real HTML document wins.
#
# ORDER: nemotron first (main.py uses it as MODEL_CONTENT and it generates a
# full bilingual post in ~35s when healthy), then deepseek as the general
# alternate, then gpt-oss-20b last — it is the weakest of the three for this
# prompt but is a live endpoint and better than falling to the template.
#
# Override without a deploy with a comma-separated list, e.g.
#   LANDING_PAGE_MODELS="deepseek-ai/deepseek-v3.2,nvidia/nemotron-3-super-120b-a12b"
_DEFAULT_CHAIN = [MODEL_NEMO, MODEL_DEEPSEEK, MODEL_GPT_OSS]
LANDING_PAGE_MODELS = [
    m.strip()
    for m in _os.getenv("LANDING_PAGE_MODELS", ",".join(_DEFAULT_CHAIN)).split(",")
    if m.strip()
] or list(_DEFAULT_CHAIN)

DEFAULT_PRIMARY = "#7c3aed"
DEFAULT_SECONDARY = "#0f0f14"

_RTL_NOTE = {
    "ar": (
        'The page must be entirely in Arabic with dir="rtl" and use the '
        "'Cairo' Google Font."
    ),
    "both": (
        "The page must be bilingual (Arabic + English), base direction "
        'dir="rtl", using the \'Cairo\' Google Font for Arabic sections and '
        "'Inter' for English sections."
    ),
    "en": (
        'The page must be entirely in English with dir="ltr" and use the '
        "'Inter' Google Font."
    ),
}


def whatsapp_url(number: Optional[str], campaign_name: str) -> str:
    """wa.me deep link, or "" when no number was supplied.

    Returns an empty string rather than "#" so callers can distinguish
    "no WhatsApp CTA configured" from "a link that goes nowhere".
    """
    if not number:
        return ""
    text = urllib.parse.quote(f"Hi, I'm interested in {campaign_name}")
    return f"https://wa.me/{number}?text={text}"


def fallback_html(
    *,
    brand_name: str,
    campaign_name: str,
    language: str = "en",
    headline: Optional[str] = None,
    subheadline: Optional[str] = None,
    cta_text: Optional[str] = None,
    whatsapp_number: Optional[str] = None,
    brand_colors: Optional[Dict[str, str]] = None,
) -> str:
    """Deterministic page used when model generation fails or times out.

    This is a real, complete page — not a placeholder. It uses exactly the
    values the user typed, so a model outage degrades the page's copy quality
    without ever producing a blank or invented result.
    """
    rtl = language in ("ar", "both")
    colors = brand_colors or {}
    primary = colors.get("primary") or DEFAULT_PRIMARY
    secondary = colors.get("secondary") or DEFAULT_SECONDARY
    head = headline or brand_name
    sub = subheadline or ""
    cta = cta_text or ("ابدأ الآن" if rtl else "Get Started")
    wa = whatsapp_url(whatsapp_number, campaign_name)

    name_label = "الاسم الكامل" if rtl else "Full Name"
    phone_label = "رقم الهاتف" if rtl else "Phone Number"
    email_label = "البريد الإلكتروني" if rtl else "Email Address"
    submit_label = "إرسال" if rtl else "Submit"
    wa_label = "تواصل عبر واتساب" if rtl else "Chat on WhatsApp"
    font = "Cairo" if rtl else "Inter"

    wa_block = (
        f'<a class="wa" href="{wa}" target="_blank" rel="noopener noreferrer">'
        f'<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">'
        f'<path d="M12 2a10 10 0 0 0-8.6 15l-1.3 4.7 4.8-1.3A10 10 0 1 0 12 2zm5.8 14.2c-.2.7-1.2 1.3-1.9 1.4-.5.1-1.1.1-1.8-.1a12 12 0 0 1-5.6-4.9c-.4-.7-.9-1.6-.9-2.5s.5-1.4.7-1.6c.2-.2.4-.3.6-.3h.5c.2 0 .4 0 .6.4l.8 1.9c.1.2 0 .4-.1.5l-.4.5c-.1.2-.3.3-.1.6a9 9 0 0 0 3.7 3.2c.3.2.5.1.6 0l.7-.8c.2-.2.4-.2.6-.1l1.8.9c.2.1.4.2.4.3v.7z"/>'
        f"</svg>{wa_label}</a>"
        if wa
        else ""
    )

    return f"""<!DOCTYPE html>
<html lang="{'ar' if rtl else 'en'}" dir="{'rtl' if rtl else 'ltr'}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{brand_name} — {campaign_name}</title>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;700&family=Inter:wght@400;700&display=swap" rel="stylesheet">
<style>
*{{box-sizing:border-box;margin:0;padding:0}}
body{{font-family:'{font}',system-ui,sans-serif;background:{secondary};color:#fff;line-height:1.6}}
.wrap{{max-width:720px;margin:0 auto;padding:0 20px}}
.brand{{padding:24px 0;font-weight:700;color:{primary};letter-spacing:.04em}}
.hero{{padding:56px 0;text-align:center;background:linear-gradient(135deg,{primary}22,{secondary})}}
h1{{font-size:2rem;margin-bottom:12px;color:{primary}}}
p.sub{{color:#c9c9c9;font-size:1.05rem;margin-bottom:28px}}
.cta{{display:inline-block;background:{primary};color:#fff;padding:14px 28px;border-radius:8px;text-decoration:none;font-weight:700}}
.wa{{display:inline-flex;align-items:center;gap:8px;background:#25D366;color:#fff;padding:14px 24px;border-radius:8px;text-decoration:none;font-weight:700;margin-top:14px}}
form{{background:#ffffff0d;border:1px solid #ffffff1f;border-radius:12px;padding:24px;margin:40px 0}}
label{{display:block;font-size:.85rem;color:#bdbdbd;margin-bottom:6px}}
input{{width:100%;padding:12px;margin-bottom:16px;border-radius:8px;border:1px solid #ffffff26;background:#ffffff0a;color:#fff;font-family:inherit}}
button{{width:100%;padding:14px;border:0;border-radius:8px;background:{primary};color:#fff;font-weight:700;font-size:1rem;cursor:pointer;font-family:inherit}}
footer{{padding:32px 0;text-align:center;color:#8a8a8a;font-size:.8rem}}
@media (max-width:480px){{h1{{font-size:1.5rem}}.hero{{padding:36px 0}}}}
</style>
</head>
<body>
<div class="wrap"><div class="brand">{brand_name}</div></div>
<section class="hero"><div class="wrap">
<h1>{head}</h1>
{f'<p class="sub">{sub}</p>' if sub else ''}
<a class="cta" href="#lead-form">{cta}</a>
{wa_block}
</div></section>
<div class="wrap">
<form id="lead-form">
<label for="f-name">{name_label}</label>
<input id="f-name" name="name" type="text" autocomplete="name" required>
<label for="f-phone">{phone_label}</label>
<input id="f-phone" name="phone" type="tel" autocomplete="tel" required>
<label for="f-email">{email_label}</label>
<input id="f-email" name="email" type="email" autocomplete="email">
<button type="submit">{submit_label}</button>
</form>
</div>
<footer><div class="wrap">&copy; {brand_name}</div></footer>
</body>
</html>"""


async def generate_landing_page(
    *,
    brand_name: str,
    campaign_name: str,
    language: str = "en",
    page_type: str = "lead_capture",
    headline: Optional[str] = None,
    subheadline: Optional[str] = None,
    cta_text: Optional[str] = None,
    whatsapp_number: Optional[str] = None,
    brand_colors: Optional[Dict[str, str]] = None,
    timeout_secs: float = 90.0,
) -> Dict[str, object]:
    """Generate a complete, self-contained HTML landing page.

    Never returns an empty string: on any model failure it returns
    `fallback_html`, which is a real page built from the user's own inputs.
    The caller can therefore treat an empty result as impossible and reject
    it as a bug rather than rendering a blank preview.

    Returns {html, source, model, reason, attempts}. `source` is "model" when
    a model produced the document and "template" when every model in the
    chain failed; `model` names which one succeeded; `attempts` lists each
    failure in order, so a caller can show exactly what happened.

    MODEL CHAIN: see LANDING_PAGE_MODELS at the top of this module.

    TIMEOUT: 90s, not the old 55s. Generating a full HTML document is a
    long completion, and an artificially short budget converted a slow but
    working call into a hard failure on the free-tier instance.
    """
    rtl_note = _RTL_NOTE.get(language, _RTL_NOTE["en"])
    colors = brand_colors or {}
    primary = colors.get("primary") or DEFAULT_PRIMARY
    secondary = colors.get("secondary") or DEFAULT_SECONDARY
    wa = whatsapp_number or ""

    prompt = f"""Generate a COMPLETE, production-ready HTML landing page as a single HTML document. Return ONLY the raw HTML starting with <!DOCTYPE html> — no explanation, no markdown, no code fences.

BRAND: {brand_name}
CAMPAIGN: {campaign_name}
PAGE TYPE: {page_type}
HEADLINE: {headline or brand_name}
SUBHEADLINE: {subheadline or ''}
CTA TEXT: {cta_text or 'Get Started'}
WHATSAPP NUMBER: {wa}
BRAND COLORS: primary={primary}, background={secondary}

REQUIREMENTS:
- {rtl_note}
- Inline CSS only inside a <style> tag in <head>. The only allowed external resource is a Google Fonts <link>.
- A prominent WhatsApp CTA button, green (#25D366), linking to "https://wa.me/{wa}?text=..." (URL-encode a short interest message mentioning {campaign_name}), with an inline WhatsApp SVG icon.
- A lead capture form with fields: name, phone, email — styled to match the brand colors, every input bound to a real <label for="...">.
- Mobile-responsive: viewport meta tag plus CSS media queries for screens under 480px.
- Prominently display the brand name "{brand_name}" near the top.
- Use the brand colors ({primary} / {secondary}) throughout buttons, headings, and accents.
- Use ONLY the headline, subheadline and campaign details given above. Do not invent statistics, testimonials, client names, prices, awards or guarantees.
- The whole document must be under 15KB.
- Return ONLY the raw HTML document, nothing else."""

    messages = [
        {
            "role": "system",
            "content": (
                "You are an expert bilingual (Arabic/English) landing page HTML "
                "generator. You output only complete, valid, self-contained HTML "
                "documents — no explanations, no markdown fences."
            ),
        },
        {"role": "user", "content": prompt},
    ]

    def _clean(raw: str) -> str:
        """Strip markdown fences the model may have added despite instruction."""
        out = (raw or "").strip()
        if "```html" in out:
            out = out.split("```html", 1)[1].split("```", 1)[0].strip()
        elif "```" in out:
            parts = out.split("```")
            if len(parts) >= 3:
                out = parts[1].strip()
        return out

    # MODEL CHAIN. Each entry is tried in order; the first that returns a
    # real HTML document wins. Every failure is recorded so the caller can
    # see the whole sequence rather than just the last error.
    attempts: list = []

    for model in LANDING_PAGE_MODELS:
        result = await nvidia_call(
            model=model,
            messages=messages,
            temperature=0.4,
            # TOKEN BUDGET. 4096 was not enough: openai/gpt-oss emits
            # reasoning tokens before the answer, so a full HTML document
            # consumed the budget and the reply came back empty after 137s.
            # The page itself is ~1,200 tokens; 8000 leaves headroom.
            max_tokens=8000,
            timeout_secs=timeout_secs,
        )

        # nvidia_call never raises — it returns {'content': None, 'error': ...}.
        # An earlier version of this module discarded that error and silently
        # returned the template, so a page built from a dead model call was
        # indistinguishable from one the model wrote.
        err = result.get("error")
        if err:
            attempts.append(f"{model}: {str(err)[:160]}")
            continue

        html = _clean(result.get("content") or "")
        if not html:
            attempts.append(f"{model}: empty response")
            continue
        if "<html" not in html.lower():
            attempts.append(f"{model}: reply was not an HTML document")
            continue

        return {
            "html": html,
            "source": "model",
            "model": model,
            "reason": None if not attempts else "recovered after: " + "; ".join(attempts),
            "attempts": attempts,
        }

    # Every model failed. The template is a real, complete page built from the
    # user's own inputs — never blank, never invented — and the full attempt
    # log travels back so the cause is visible rather than guessed at.
    return {
        "html": fallback_html(
            brand_name=brand_name,
            campaign_name=campaign_name,
            language=language,
            headline=headline,
            subheadline=subheadline,
            cta_text=cta_text,
            whatsapp_number=whatsapp_number,
            brand_colors=brand_colors,
        ),
        "source": "template",
        "model": None,
        "reason": "all models failed — " + "; ".join(attempts) if attempts else "no model configured",
        "attempts": attempts,
    }
