# content.py — BIAA AI OS Content Engine  v2.0
# Task 3: Full content generation + letterhead export
# Generates complete posts (copy, visual prompt, timing, hashtags, slogan)
# Supports: Facebook, Instagram, LinkedIn, Twitter/X, General
# Add-on: generate_letterhead_pdf() for branded PDF export

import os
import json
import base64
import requests
from datetime import datetime
from typing import Optional

import os as _os
# meta/llama-3.3-70b-instruct was retired upstream on 2026-08-26 (HTTP 410).
# Model ids are environment-driven so the next retirement needs no deploy.
_MODEL_MAIN = _os.getenv("MODEL_MAIN", "nvidia/nemotron-3-ultra-550b-a55b")


NVIDIA_API_KEY = os.getenv(
    "NVIDIA_API_KEY",
    "",
)
NIM_BASE  = "https://integrate.api.nvidia.com/v1"
CHAT_URL  = f"{NIM_BASE}/chat/completions"

MODEL_PRIMARY  = _MODEL_MAIN
MODEL_FALLBACK = "nvidia/nemotron-3.5-bolt-e4b"
MODEL_STRATEGY = "nvidia/nemotron-3-ultra-550b-a55b"

# ─── Platform specs ────────────────────────────────────────────────────────────
PLATFORM_SPECS = {
    "facebook": {
        "ratio": "1:1 (1080×1080) or 4:5 (1080×1350)",
        "copy_length": "50–150 words",
        "best_times": "Tue–Thu, 8–9 PM GST",
        "content_types": ["Static Post", "Video Reel", "Carousel", "Story"],
        "hashtag_count": "3–5",
        "tone": "Conversational yet authoritative, bilingual Arabic/English",
    },
    "instagram": {
        "ratio": "1:1 (1080×1080) or 9:16 (1080×1920) for Reels",
        "copy_length": "30–80 words + hashtags",
        "best_times": "Wed–Fri, 9–10 PM GST",
        "content_types": ["Static Post", "Reel", "Carousel", "Story"],
        "hashtag_count": "8–15",
        "tone": "Visual-first, aspirational, Arabic calligraphy motifs",
    },
    "linkedin": {
        "ratio": "1.91:1 (1200×627) or 1:1 (1080×1080)",
        "copy_length": "100–200 words",
        "best_times": "Mon–Wed, 8–10 AM GST",
        "content_types": ["Article", "Static Post", "Carousel", "Document"],
        "hashtag_count": "3–5",
        "tone": "Professional, data-driven, institutional citations, B2B MENA focus",
    },
    "twitter": {
        "ratio": "16:9 (1600×900) or 1:1 (1080×1080)",
        "copy_length": "Under 250 chars + link",
        "best_times": "Mon–Fri, 12–1 PM GST",
        "content_types": ["Thread", "Single Tweet", "Poll", "Quote Tweet"],
        "hashtag_count": "1–3",
        "tone": "Sharp, punchy, thought-leadership, English-first with Arabic phrases",
    },
}

MAA_BRAND_VOICE = """
BIAA AI OS BRAND VOICE & IDENTITY:
- Brand Name: BIAA AI OS
- Tagline: "Grow Like Art. Think Like AI."
- Target: Ambitious Arab/MENA brands and marketers
- Visual aesthetic: Gold (#C8A96E) + deep black, Arabic calligraphy + neural network motifs
- Emotional register: Quiet confidence, intellectual authority, artistic minimalism
- Linguistic style: Bilingual (Arabic + English), never translated — each language carries different meaning
- Key themes: Institutional science, precision marketing, MENA cultural resonance
- Avoid: Buzzwords without substance, generic AI hype, Western-only references
"""

MAA_HASHTAG_BANKS = {
    "base": ["#MAAos", "#MarketingAsArt", "#GrowLikeArt", "#DigitalMarketing"],
    "arabic": ["#التسويق_كفن", "#ذكاء_اصطناعي", "#ريادة_الأعمال"],
    "mena": ["#GCCMarketing", "#MENABusiness", "#ArabicContent"],
    "ai": ["#AIMarketing", "#MarketingAI", "#MarTech"],
}


def _nim_chat(model, messages, temperature=0.7, max_tokens=2048, timeout=60):
    """NVIDIA first; backup providers only if it fails.

    BACKUP COVERAGE FIX (2026-09-16). This module carried its own `requests`
    based NVIDIA call, so it bypassed both call_nvidia_async and nvidia_call —
    the two helpers the universal backup was wired under. It was therefore one
    of the paths a claim of "everything is covered" would have hidden.

    llm_router.nim_chat_with_backup calls NVIDIA exactly as this function did
    and returns the same raw JSON shape, so nothing downstream changes. It only
    reaches a backup provider when NVIDIA fails outright, and skips providers
    with no API key.
    """
    from app.services.llm_router import nim_chat_with_backup
    return nim_chat_with_backup(
        model, messages, temperature=temperature, max_tokens=max_tokens,
        timeout=timeout, chat_url=CHAT_URL,
    )


def _parse_json(text):
    clean = text.strip()
    if "```json" in clean:
        clean = clean.split("```json")[1].split("```")[0]
    elif "```" in clean:
        clean = clean.split("```")[1].split("```")[0]
    clean = clean.strip()
    start, end = clean.find("{"), clean.rfind("}")
    if start != -1 and end != -1 and end > start:
        clean = clean[start : end + 1]
    return json.loads(clean)


class ContentEngine:
    """
    BIAA AI OS Content Engine v2.0
    Generates complete platform-specific posts and branded PDF letterheads.
    """

    def generate_copy(self, platform: str, prompt: str) -> dict:
        """
        Generate a single complete post for the given platform.
        Returns full post object: copy, visual_prompt, timing, hashtags, slogan, type.
        """
        plat = platform.lower().strip()
        spec = PLATFORM_SPECS.get(plat, PLATFORM_SPECS["instagram"])

        system_msg = (
            "You are the BIAA AI OS Content Director — a bilingual (Arabic/English) creative strategist "
            "specializing in MENA digital marketing. You write copy that blends institutional "
            "marketing science with artistic minimalism. Output ONLY valid JSON. No preamble."
        )

        user_msg = "\n".join([
            MAA_BRAND_VOICE,
            "",
            f"PLATFORM: {platform.upper()}",
            f"Platform specs: copy {spec['copy_length']}, best times {spec['best_times']}, {spec['hashtag_count']} hashtags",
            f"Content types available: {', '.join(spec['content_types'])}",
            f"Tone: {spec['tone']}",
            f"Image/Video ratio: {spec['ratio']}",
            "",
            "CAMPAIGN BRIEF:",
            prompt,
            "",
            "Generate a complete post. Return ONLY valid JSON:",
            "{",
            '  "post_type": "e.g. Static Post / Reel / Carousel / Thread",',
            '  "copy": "Full post text exactly as it would appear — bilingual where appropriate, line breaks as \\n",',
            '  "copy_arabic": "Arabic-only version of the core message (3–4 lines)",',
            '  "slogan": "Campaign slogan line for this post",',
            '  "visual_prompt": "Detailed AI image/video generation prompt — cinematic, specific lighting, colors (#C8A96E gold + black), composition, no faces, BIAA AI OS wordmark placement",',
            '  "timing": "Best day and time range GST",',
            '  "hashtags": ["#tag1", "#tag2", "..."],',
            '  "hashtags_arabic": ["#عربي1", "#عربي2"],',
            '  "expected_engagement_rate": "e.g. 3.2–4.8%",',
            '  "call_to_action": "Specific CTA for this post",',
            '  "ab_variant": "Alternative hook/opening line for A/B testing"',
            "}",
        ])

        messages = [
            {"role": "system", "content": system_msg},
            {"role": "user", "content": user_msg},
        ]

        for model in [MODEL_STRATEGY, MODEL_PRIMARY, MODEL_FALLBACK]:
            try:
                raw  = _nim_chat(model, messages, temperature=0.72, max_tokens=2000)
                text = raw["choices"][0]["message"]["content"]
                result = _parse_json(text)
                result["_meta"] = {
                    "platform": platform,
                    "model_used": model,
                    "engine_version": "2.0",
                    "generated_at": datetime.utcnow().isoformat(),
                }
                return result
            except (requests.RequestException, json.JSONDecodeError, ValueError, KeyError) as e:
                print(f"[content.generate_copy] {model} failed: {e}")
                continue

        return {
            "error": "Content generation failed — all models unavailable.",
            "copy": f"[Fallback] {prompt} — BIAA AI OS | Grow Like Art. Think Like AI.",
            "platform": platform,
        }

    def generate_campaign(
        self,
        brand_name: str,
        campaign_brief: str,
        platforms: list = None,
        posts_per_platform: int = 5,
    ) -> dict:
        """
        Generate a full multi-platform content campaign.
        Returns structured campaign with posts for each platform.
        """
        if platforms is None:
            platforms = ["instagram", "linkedin", "facebook", "twitter"]

        platforms = [p.lower() for p in platforms]
        campaign = {
            "brand_name": brand_name,
            "campaign_brief": campaign_brief,
            "generated_at": datetime.utcnow().isoformat(),
            "platforms": {},
        }

        system_msg = (
            "You are the BIAA AI OS Campaign Director. Generate a complete multi-post "
            "campaign in JSON. Output ONLY valid JSON. No preamble or markdown."
        )

        for plat in platforms:
            spec = PLATFORM_SPECS.get(plat, PLATFORM_SPECS["instagram"])

            user_msg = "\n".join([
                MAA_BRAND_VOICE,
                "",
                f"Brand: {brand_name}",
                f"Campaign brief: {campaign_brief}",
                f"Platform: {plat.upper()}",
                f"Tone: {spec['tone']}",
                f"Copy length: {spec['copy_length']}",
                f"Best times: {spec['best_times']}",
                "",
                f"Generate {posts_per_platform} distinct posts for {plat.upper()}.",
                "Each post must have a different content type and theme.",
                "Return ONLY valid JSON:",
                '{',
                f'  "platform": "{plat}",',
                '  "posts": [',
                '    {',
                '      "num": 1,',
                '      "type": "...",',
                '      "slogan": "...",',
                '      "copy": "Full copy with line breaks as \\n",',
                '      "copy_arabic": "Arabic version",',
                '      "visual_prompt": "Detailed visual generation prompt",',
                '      "timing": "Best posting time GST",',
                '      "hashtags": ["#..."],',
                '      "call_to_action": "..."',
                '    }',
                '  ]',
                '}',
            ])

            messages = [
                {"role": "system", "content": system_msg},
                {"role": "user", "content": user_msg},
            ]

            for model in [MODEL_PRIMARY, MODEL_FALLBACK]:
                try:
                    raw  = _nim_chat(model, messages, temperature=0.75, max_tokens=4000, timeout=90)
                    text = raw["choices"][0]["message"]["content"]
                    plat_data = _parse_json(text)
                    campaign["platforms"][plat] = plat_data
                    break
                except (requests.RequestException, json.JSONDecodeError, ValueError, KeyError) as e:
                    print(f"[content.generate_campaign] {plat}/{model} failed: {e}")
                    continue
            else:
                campaign["platforms"][plat] = {"error": f"{plat} generation failed."}

        campaign["summary"] = {
            "total_posts": sum(
                len(v.get("posts", [])) for v in campaign["platforms"].values() if isinstance(v, dict)
            ),
            "platforms_covered": list(campaign["platforms"].keys()),
        }
        return campaign

    def generate_letterhead_pdf(
        self,
        brand_name: str,
        document_title: str,
        content_sections: list,
        output_path: str = None,
    ) -> dict:
        """
        Generate a branded BIAA AI OS letterhead PDF document.
        content_sections: list of {"heading": str, "body": str}
        Returns {"pdf_base64": str, "filename": str} or {"html": str} if PDF lib unavailable.
        """
        date_str = datetime.utcnow().strftime("%B %d, %Y")
        sections_html = ""
        for sec in content_sections:
            sections_html += f"""
            <div class="section">
              <h2>{sec.get('heading', '')}</h2>
              <div class="body-text">{sec.get('body', '').replace(chr(10), '<br>')}</div>
            </div>
            """

        html = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style>
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600&display=swap');
  :root {{
    --gold: #C8A96E;
    --dark: #0A0A0A;
    --gray: #1A1A1A;
    --text: #E8E8E8;
    --muted: #888;
  }}
  * {{ margin: 0; padding: 0; box-sizing: border-box; }}
  body {{
    font-family: 'Inter', sans-serif;
    background: var(--dark);
    color: var(--text);
    font-size: 12pt;
    line-height: 1.7;
  }}
  .page {{
    max-width: 800px;
    margin: 0 auto;
    padding: 60px 80px;
    min-height: 100vh;
  }}
  /* Header / Letterhead */
  .letterhead {{
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    border-bottom: 1.5px solid var(--gold);
    padding-bottom: 24px;
    margin-bottom: 48px;
  }}
  .brand {{
    display: flex;
    flex-direction: column;
  }}
  .brand-name {{
    font-size: 22pt;
    font-weight: 600;
    color: var(--gold);
    letter-spacing: 0.05em;
  }}
  .brand-tagline {{
    font-size: 9pt;
    color: var(--muted);
    letter-spacing: 0.12em;
    text-transform: uppercase;
    margin-top: 3px;
  }}
  .brand-meta {{
    text-align: right;
    font-size: 9pt;
    color: var(--muted);
    line-height: 1.8;
  }}
  /* Document title block */
  .doc-title-block {{
    margin-bottom: 48px;
  }}
  .doc-label {{
    font-size: 8pt;
    letter-spacing: 0.15em;
    text-transform: uppercase;
    color: var(--gold);
    margin-bottom: 8px;
  }}
  .doc-title {{
    font-size: 20pt;
    font-weight: 500;
    color: var(--text);
    line-height: 1.3;
  }}
  .doc-subtitle {{
    font-size: 10pt;
    color: var(--muted);
    margin-top: 6px;
  }}
  /* Section */
  .section {{
    margin-bottom: 40px;
    padding-bottom: 40px;
    border-bottom: 0.5px solid #222;
  }}
  .section:last-child {{
    border-bottom: none;
  }}
  h2 {{
    font-size: 12pt;
    font-weight: 500;
    color: var(--gold);
    letter-spacing: 0.06em;
    margin-bottom: 14px;
    text-transform: uppercase;
  }}
  .body-text {{
    font-size: 10.5pt;
    line-height: 1.85;
    color: #CCCCCC;
  }}
  /* Footer */
  .footer {{
    margin-top: 64px;
    padding-top: 20px;
    border-top: 0.5px solid #222;
    display: flex;
    justify-content: space-between;
    font-size: 8pt;
    color: var(--muted);
  }}
  .gold-rule {{
    height: 2px;
    background: linear-gradient(90deg, var(--gold) 0%, transparent 100%);
    margin: 32px 0;
    width: 80px;
  }}
</style>
</head>
<body>
<div class="page">
  <!-- Letterhead -->
  <div class="letterhead">
    <div class="brand">
      <div class="brand-name">BIAA AI OS</div>
      <div class="brand-tagline">Marketing As Art Operating System</div>
    </div>
    <div class="brand-meta">
      {brand_name}<br>
      {date_str}<br>
      Confidential Document
    </div>
  </div>

  <!-- Document Title -->
  <div class="doc-title-block">
    <div class="doc-label">Document</div>
    <div class="doc-title">{document_title}</div>
    <div class="doc-subtitle">Generated by BIAA AI OS · Powered by Institutional Marketing Science</div>
  </div>

  <div class="gold-rule"></div>

  <!-- Content Sections -->
  {sections_html}

  <!-- Footer -->
  <div class="footer">
    <span>BIAA AI OS · Grow Like Art. Think Like AI.</span>
    <span>Confidential · {date_str}</span>
  </div>
</div>
</body>
</html>"""

        # Try to generate actual PDF
        pdf_b64 = None
        try:
            import weasyprint
            pdf_bytes = weasyprint.HTML(string=html).write_pdf()
            pdf_b64 = base64.b64encode(pdf_bytes).decode()
        except ImportError:
            pass

        if not pdf_b64:
            try:
                from reportlab.pdfgen import canvas
                from reportlab.lib.pagesizes import A4
                from reportlab.lib import colors
                import io
                buf = io.BytesIO()
                c = canvas.Canvas(buf, pagesize=A4)
                c.setFillColor(colors.HexColor("#C8A96E"))
                c.setFont("Helvetica-Bold", 20)
                c.drawString(60, 780, "BIAA AI OS")
                c.setFont("Helvetica", 10)
                c.setFillColor(colors.HexColor("#AAAAAA"))
                c.drawString(60, 762, "Marketing As Art Operating System")
                c.setFillColor(colors.HexColor("#C8A96E"))
                c.setLineWidth(1.5)
                c.line(60, 750, 535, 750)
                c.setFillColor(colors.white)
                c.setFont("Helvetica-Bold", 14)
                c.drawString(60, 720, document_title)
                c.setFont("Helvetica", 10)
                c.setFillColor(colors.HexColor("#AAAAAA"))
                c.drawString(60, 702, f"Brand: {brand_name} | Generated: {date_str}")
                y = 670
                for sec in content_sections:
                    if y < 100:
                        c.showPage()
                        y = 750
                    c.setFillColor(colors.HexColor("#C8A96E"))
                    c.setFont("Helvetica-Bold", 11)
                    c.drawString(60, y, sec.get("heading", ""))
                    y -= 18
                    c.setFillColor(colors.white)
                    c.setFont("Helvetica", 9)
                    body_text = sec.get("body", "")
                    for line in body_text.split("\n"):
                        if y < 80:
                            c.showPage()
                            y = 750
                        for chunk in [line[i:i+90] for i in range(0, max(len(line), 1), 90)]:
                            c.drawString(60, y, chunk)
                            y -= 13
                    y -= 10
                c.setFillColor(colors.HexColor("#C8A96E"))
                c.setLineWidth(0.5)
                c.line(60, 50, 535, 50)
                c.setFont("Helvetica", 8)
                c.setFillColor(colors.HexColor("#888888"))
                c.drawString(60, 38, "BIAA AI OS · Grow Like Art. Think Like AI.")
                c.drawString(400, 38, f"Confidential · {date_str}")
                c.save()
                pdf_b64 = base64.b64encode(buf.getvalue()).decode()
            except ImportError:
                pass

        filename = f"maa_os_{brand_name.lower().replace(' ', '_')}_{datetime.utcnow().strftime('%Y%m%d')}.pdf"

        if output_path:
            if pdf_b64:
                with open(output_path, "wb") as f:
                    f.write(base64.b64decode(pdf_b64))
            else:
                output_path = output_path.replace(".pdf", ".html")
                with open(output_path, "w", encoding="utf-8") as f:
                    f.write(html)

        return {
            "pdf_base64": pdf_b64,
            "html": html,
            "filename": filename,
            "format": "pdf" if pdf_b64 else "html",
            "brand_name": brand_name,
            "document_title": document_title,
            "generated_at": datetime.utcnow().isoformat(),
        }


content_engine = ContentEngine()
