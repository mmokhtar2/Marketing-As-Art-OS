import base64, os, sys
from weasyprint import HTML, CSS

# ── Logo ──────────────────────────────────────────────────────────────────────
with open('/tmp/brand_logo.jpg', 'rb') as f:
    logo_b64 = base64.b64encode(f.read()).decode()
logo_src = f"data:image/jpeg;base64,{logo_b64}"

# ══════════════════════════════════════════════════════════════════════════════
#  ENGLISH PDF
# ══════════════════════════════════════════════════════════════════════════════
en_html = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<style>
  @page {{
    size: A4;
    margin: 0;
  }}
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  body {{
    font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
    background: #ffffff;
    color: #1a1a2e;
    font-size: 10pt;
  }}

  /* ── HEADER / LETTERHEAD ── */
  .header {{
    background: linear-gradient(135deg, #0F172A 0%, #1E293B 60%, #0F172A 100%);
    padding: 28px 40px 24px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 3px solid #F59E0B;
  }}
  .header-left {{
    display: flex;
    align-items: center;
    gap: 16px;
  }}
  .header-logo {{
    width: 60px;
    height: 60px;
    border-radius: 14px;
    border: 2px solid #F59E0B;
    object-fit: cover;
  }}
  .header-brand h1 {{
    color: #FFFFFF;
    font-size: 20pt;
    font-weight: 900;
    letter-spacing: -0.5px;
    text-transform: uppercase;
    line-height: 1;
  }}
  .header-brand h1 span {{ color: #F59E0B; }}
  .header-brand p {{
    color: #94A3B8;
    font-size: 7pt;
    letter-spacing: 2px;
    text-transform: uppercase;
    margin-top: 4px;
  }}
  .header-right {{
    text-align: right;
  }}
  .header-right p {{
    color: #94A3B8;
    font-size: 8pt;
    line-height: 1.6;
  }}
  .header-right a {{
    color: #F59E0B;
    text-decoration: none;
    font-weight: 600;
  }}

  /* ── GOLD STRIP ── */
  .gold-strip {{
    background: linear-gradient(90deg, #F59E0B, #FBBF24, #F59E0B);
    height: 3px;
  }}

  /* ── HERO SECTION ── */
  .hero {{
    background: #0F172A;
    padding: 36px 40px 32px;
    text-align: center;
    border-bottom: 1px solid #1E293B;
  }}
  .hero-badge {{
    display: inline-block;
    background: rgba(245,158,11,0.15);
    border: 1px solid #F59E0B;
    color: #F59E0B;
    font-size: 7pt;
    font-weight: 700;
    letter-spacing: 3px;
    text-transform: uppercase;
    padding: 5px 16px;
    border-radius: 20px;
    margin-bottom: 16px;
  }}
  .hero h2 {{
    color: #FFFFFF;
    font-size: 24pt;
    font-weight: 900;
    line-height: 1.15;
    margin-bottom: 10px;
  }}
  .hero h2 span {{ color: #F59E0B; }}
  .hero p {{
    color: #94A3B8;
    font-size: 10pt;
    max-width: 500px;
    margin: 0 auto;
    line-height: 1.6;
  }}

  /* ── BODY ── */
  .body {{
    padding: 28px 40px;
    background: #ffffff;
  }}

  /* Section titles */
  .section-title {{
    font-size: 13pt;
    font-weight: 800;
    color: #0F172A;
    text-transform: uppercase;
    letter-spacing: 1px;
    border-left: 4px solid #F59E0B;
    padding-left: 12px;
    margin: 24px 0 14px;
  }}
  .section-title.first {{ margin-top: 0; }}

  /* Intro text */
  .intro {{
    background: #F8FAFC;
    border: 1px solid #E2E8F0;
    border-left: 4px solid #F59E0B;
    border-radius: 6px;
    padding: 16px 20px;
    margin-bottom: 20px;
    color: #334155;
    font-size: 10pt;
    line-height: 1.7;
  }}

  /* ── BENEFIT CARDS ── */
  .benefit-grid {{
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin-bottom: 20px;
  }}
  .benefit-card {{
    background: #0F172A;
    border-radius: 8px;
    padding: 14px 16px;
    border: 1px solid #1E293B;
    border-top: 3px solid #F59E0B;
  }}
  .benefit-card h4 {{
    color: #F59E0B;
    font-size: 9pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin-bottom: 6px;
  }}
  .benefit-card p {{
    color: #94A3B8;
    font-size: 8.5pt;
    line-height: 1.5;
  }}

  /* ── FEATURE LIST ── */
  .feature-group {{
    margin-bottom: 18px;
    break-inside: avoid;
  }}
  .feature-group-title {{
    font-size: 10pt;
    font-weight: 700;
    color: #1E293B;
    background: #F1F5F9;
    padding: 7px 12px;
    border-radius: 4px;
    margin-bottom: 8px;
    border-left: 3px solid #F59E0B;
  }}
  .feature-list {{
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 3px 20px;
    padding-left: 12px;
  }}
  .feature-item {{
    font-size: 8.5pt;
    color: #475569;
    line-height: 1.5;
    padding: 1px 0;
  }}
  .feature-item::before {{
    content: "▸ ";
    color: #F59E0B;
    font-weight: bold;
  }}

  /* ── TRANSFORMATION SECTION ── */
  .transform-section {{
    background: #0F172A;
    border-radius: 10px;
    padding: 22px 24px;
    margin: 20px 0;
  }}
  .transform-section h3 {{
    color: #FFFFFF;
    font-size: 13pt;
    font-weight: 800;
    margin-bottom: 14px;
    text-align: center;
  }}
  .transform-section h3 span {{ color: #F59E0B; }}
  .transform-grid {{
    display: grid;
    grid-template-columns: 1fr 1fr 1fr;
    gap: 12px;
  }}
  .transform-item {{
    text-align: center;
    padding: 12px 8px;
    background: rgba(245,158,11,0.08);
    border-radius: 8px;
    border: 1px solid rgba(245,158,11,0.2);
  }}
  .transform-icon {{
    font-size: 18pt;
    margin-bottom: 6px;
    display: block;
  }}
  .transform-item h5 {{
    color: #F59E0B;
    font-size: 8.5pt;
    font-weight: 700;
    margin-bottom: 4px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }}
  .transform-item p {{
    color: #94A3B8;
    font-size: 7.5pt;
    line-height: 1.4;
  }}

  /* ── STATS STRIP ── */
  .stats-strip {{
    display: grid;
    grid-template-columns: 1fr 1fr 1fr 1fr;
    gap: 0;
    background: #F59E0B;
    border-radius: 8px;
    overflow: hidden;
    margin: 16px 0;
  }}
  .stat-item {{
    padding: 14px 10px;
    text-align: center;
    border-right: 1px solid rgba(255,255,255,0.3);
  }}
  .stat-item:last-child {{ border-right: none; }}
  .stat-number {{
    font-size: 16pt;
    font-weight: 900;
    color: #0F172A;
    line-height: 1;
  }}
  .stat-label {{
    font-size: 7pt;
    color: #1E293B;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin-top: 3px;
  }}

  /* ── CTA SECTION ── */
  .cta-section {{
    background: linear-gradient(135deg, #0F172A 0%, #1E293B 100%);
    border-radius: 10px;
    padding: 20px 24px;
    text-align: center;
    margin-top: 20px;
    border: 1px solid #F59E0B;
  }}
  .cta-section h3 {{
    color: #FFFFFF;
    font-size: 13pt;
    font-weight: 800;
    margin-bottom: 8px;
  }}
  .cta-section p {{
    color: #94A3B8;
    font-size: 9pt;
    margin-bottom: 14px;
  }}
  .cta-btn {{
    display: inline-block;
    background: #F59E0B;
    color: #0F172A;
    font-weight: 800;
    font-size: 9pt;
    text-transform: uppercase;
    letter-spacing: 1px;
    padding: 10px 28px;
    border-radius: 6px;
    text-decoration: none;
  }}

  /* ── FOOTER ── */
  .footer {{
    background: #0F172A;
    padding: 16px 40px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-top: 2px solid #F59E0B;
    margin-top: 8px;
  }}
  .footer p {{
    color: #475569;
    font-size: 7.5pt;
  }}
  .footer a {{ color: #F59E0B; text-decoration: none; }}
  .confidential {{
    background: rgba(245,158,11,0.1);
    border: 1px solid #F59E0B;
    color: #F59E0B;
    font-size: 7pt;
    font-weight: 700;
    letter-spacing: 2px;
    text-transform: uppercase;
    padding: 3px 10px;
    border-radius: 4px;
  }}
</style>
</head>
<body>

<!-- HEADER LETTERHEAD -->
<div class="header">
  <div class="header-left">
    <img class="header-logo" src="{logo_src}" alt="MAA OS Logo">
    <div class="header-brand">
      <h1>Marketing <span>As Art</span></h1>
      <p>Intelligent Marketing Operating System</p>
    </div>
  </div>
  <div class="header-right">
    <p>contact@marketingasart.online</p>
    <p>+971 58 585 5297</p>
    <p><a href="https://www.marketingasart.art">www.marketingasart.art</a></p>
    <p>Dubai, United Arab Emirates</p>
  </div>
</div>
<div class="gold-strip"></div>

<!-- HERO -->
<div class="hero">
  <div class="hero-badge">Official Product Overview — 2026</div>
  <h2>The AI Operating System<br>That <span>Runs Your Marketing</span></h2>
  <p>MAA OS is a full-stack AI marketing intelligence platform — the first of its kind built for the MENA region — that replaces fragmented tools with one unified intelligent system.</p>
</div>

<!-- BODY -->
<div class="body">

  <!-- STATS -->
  <div class="stats-strip">
    <div class="stat-item">
      <div class="stat-number">114</div>
      <div class="stat-label">Features & Services</div>
    </div>
    <div class="stat-item">
      <div class="stat-number">15</div>
      <div class="stat-label">AI Models</div>
    </div>
    <div class="stat-item">
      <div class="stat-number">14</div>
      <div class="stat-label">Integrated Systems</div>
    </div>
    <div class="stat-item">
      <div class="stat-number">30+</div>
      <div class="stat-label">Platform Integrations</div>
    </div>
  </div>

  <!-- HOW IT BENEFITS ANY BUSINESS -->
  <div class="section-title first">How MAA OS Benefits Any Business</div>
  <div class="intro">
    MAA OS is designed to give any business — from a growing startup to an established enterprise — the marketing intelligence of a full in-house team, powered by AI that works 24/7. Every feature is connected: your brand identity fuels your strategy, your strategy drives your campaigns, your campaigns generate leads, and your leads convert to revenue — all within one platform that learns and improves continuously.
  </div>

  <div class="benefit-grid">
    <div class="benefit-card">
      <h4>🚀 Speed to Market</h4>
      <p>Launch AI-generated campaigns in minutes. From brief to live content across all platforms without a creative agency or large marketing team.</p>
    </div>
    <div class="benefit-card">
      <h4>💡 Intelligent Decision Making</h4>
      <p>Real-time market intelligence, competitor tracking, and predictive analytics give you insight your competitors don't have — before decisions need to be made.</p>
    </div>
    <div class="benefit-card">
      <h4>📈 Measurable ROI</h4>
      <p>Full revenue attribution closes the loop between every dirham spent on marketing and every deal closed. Know exactly what's working and why.</p>
    </div>
    <div class="benefit-card">
      <h4>🎯 Precision Targeting</h4>
      <p>AI-built audience personas with psychographic depth. Arabic intent extraction for MENA customers. 5-dimension lead scoring ensures you focus only on real buyers.</p>
    </div>
    <div class="benefit-card">
      <h4>🤖 24/7 Autonomous Operation</h4>
      <p>Automation rules, lead nurture sequences, and budget optimization run continuously — the system works while you sleep, never missing a hot lead.</p>
    </div>
    <div class="benefit-card">
      <h4>🌍 Built for MENA</h4>
      <p>Arabic content generation, bilingual landing pages, WhatsApp-first lead capture, and AED revenue tracking. Not a generic tool adapted — built from the ground up for this market.</p>
    </div>
  </div>

  <!-- TRANSFORMATION SECTION -->
  <div class="transform-section">
    <h3>How MAA OS <span>Transforms</span> Any Business</h3>
    <div class="transform-grid">
      <div class="transform-item">
        <span class="transform-icon">🧠</span>
        <h5>From Guessing to Knowing</h5>
        <p>Replace gut-feel decisions with real-time market data, competitor intelligence, and AI-predicted outcomes before you spend a single dirham.</p>
      </div>
      <div class="transform-item">
        <span class="transform-icon">⚡</span>
        <h5>From Slow to Autonomous</h5>
        <p>Marketing that used to take weeks now runs in hours. Campaigns create themselves, leads score themselves, follow-ups send themselves.</p>
      </div>
      <div class="transform-item">
        <span class="transform-icon">🎨</span>
        <h5>From Generic to Brand-Native</h5>
        <p>Every AI output is powered by your Brand Brain — your positioning, voice, and identity — making every piece of content authentically yours.</p>
      </div>
      <div class="transform-item">
        <span class="transform-icon">📊</span>
        <h5>From Fragmented to Unified</h5>
        <p>Replace 10+ separate tools (CRM, analytics, design, scheduling, email) with one integrated OS where every system talks to every other.</p>
      </div>
      <div class="transform-item">
        <span class="transform-icon">🔄</span>
        <h5>From Static to Self-Improving</h5>
        <p>The system learns from every campaign result. Real outcomes feed back as training signals — MAA OS gets smarter with every campaign you run.</p>
      </div>
      <div class="transform-item">
        <span class="transform-icon">🏆</span>
        <h5>From Reactive to Dominant</h5>
        <p>With Dominance Scoring, Competitor Counter-Strategy, and Market Opportunity Scanning, your business stops reacting and starts leading its market.</p>
      </div>
    </div>
  </div>

  <!-- FULL FEATURE LIST -->
  <div class="section-title">Complete Feature & Service List</div>

  <div class="feature-group">
    <div class="feature-group-title">🧠 AI & Intelligence (12 Features)</div>
    <div class="feature-list">
      <div class="feature-item">Brand DNA Analysis</div>
      <div class="feature-item">Audience Persona Generation</div>
      <div class="feature-item">Market Intelligence</div>
      <div class="feature-item">Competitor Intelligence</div>
      <div class="feature-item">SWOT Analysis</div>
      <div class="feature-item">Sentiment Analysis</div>
      <div class="feature-item">Market Opportunity Scanning</div>
      <div class="feature-item">Innovation Ideation</div>
      <div class="feature-item">Trend Signal Detection</div>
      <div class="feature-item">Market Forecasting (3-year)</div>
      <div class="feature-item">Deep Research Synthesis</div>
      <div class="feature-item">AI Safety Guard</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">📣 Campaign & Content (8 Features)</div>
    <div class="feature-list">
      <div class="feature-item">AI Campaign Creation</div>
      <div class="feature-item">Multi-Platform Content Generation</div>
      <div class="feature-item">Bilingual Arabic/English Content</div>
      <div class="feature-item">Campaign Scoring & Ranking</div>
      <div class="feature-item">Campaign Scheduling & Calendar</div>
      <div class="feature-item">Post Scheduling</div>
      <div class="feature-item">A/B Testing</div>
      <div class="feature-item">Campaign Performance Tracking</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">🎨 Creative (4 Features)</div>
    <div class="feature-list">
      <div class="feature-item">AI Image Generation (NVIDIA Picasso / FLUX.1)</div>
      <div class="feature-item">Image Analysis & Brand Alignment</div>
      <div class="feature-item">Creative Scoring</div>
      <div class="feature-item">Visual Brand Alignment Check</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">🏗️ Landing Page Builder (6 Features)</div>
    <div class="feature-list">
      <div class="feature-item">AI Landing Page Generation</div>
      <div class="feature-item">Bilingual RTL/LTR Pages</div>
      <div class="feature-item">A/B Variant Builder</div>
      <div class="feature-item">WhatsApp Lead Capture Forms</div>
      <div class="feature-item">Tracking Pixel Setup</div>
      <div class="feature-item">Conversion Optimization</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">🤖 Automation (5 Features)</div>
    <div class="feature-list">
      <div class="feature-item">Automation Rule Engine</div>
      <div class="feature-item">5-Step Lead Nurture Sequences</div>
      <div class="feature-item">Budget Optimization</div>
      <div class="feature-item">Campaign Auto-Adjustment</div>
      <div class="feature-item">Background Cron Jobs</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">💼 Pipeline & CRM (12 Features)</div>
    <div class="feature-list">
      <div class="feature-item">Lead Capture (Multi-channel)</div>
      <div class="feature-item">AI Lead Scoring 0–100</div>
      <div class="feature-item">Arabic Intent Extraction</div>
      <div class="feature-item">B2B Fit Analysis</div>
      <div class="feature-item">Hot Lead WhatsApp Alerts</div>
      <div class="feature-item">AI Lead Summaries</div>
      <div class="feature-item">Deal Pipeline (Kanban)</div>
      <div class="feature-item">Win Probability Scoring</div>
      <div class="feature-item">Next-Best-Action Recommendations</div>
      <div class="feature-item">Stall Detection</div>
      <div class="feature-item">AED Revenue Attribution</div>
      <div class="feature-item">CRM Sync (HubSpot/Zoho/Salesforce)</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">📱 WhatsApp (5 Features)</div>
    <div class="feature-list">
      <div class="feature-item">WhatsApp Business Inbox</div>
      <div class="feature-item">Commitment & Objection Extraction</div>
      <div class="feature-item">Outbound Messaging</div>
      <div class="feature-item">Conversation Stats</div>
      <div class="feature-item">Real-time Webhooks</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">📊 Analytics & Reporting (8 Features)</div>
    <div class="feature-list">
      <div class="feature-item">KPI Dashboard</div>
      <div class="feature-item">Funnel Analysis</div>
      <div class="feature-item">Google Analytics 4 Integration</div>
      <div class="feature-item">Revenue & ROAS Reporting</div>
      <div class="feature-item">Performance Forecasting</div>
      <div class="feature-item">Scenario Simulation</div>
      <div class="feature-item">AI Insights Generation</div>
      <div class="feature-item">Automated Daily/Weekly Briefings</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">🔄 Strategy (5 Features)</div>
    <div class="feature-list">
      <div class="feature-item">Full Marketing Strategy Generation</div>
      <div class="feature-item">Budget Allocation</div>
      <div class="feature-item">Channel Planning</div>
      <div class="feature-item">Competitive Counter-Strategy</div>
      <div class="feature-item">Dominance Scoring</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">💬 AI Chat & Voice (5 Features)</div>
    <div class="feature-list">
      <div class="feature-item">Conversational AI CMO Advisor</div>
      <div class="feature-item">Voice Input — NVIDIA Riva ASR (Multilingual)</div>
      <div class="feature-item">Voice Output — Magpie TTS</div>
      <div class="feature-item">Multi-Model Task Routing</div>
      <div class="feature-item">Cross-session Conversation Memory</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">🧠 Self-Improving ML Infrastructure (6 Features)</div>
    <div class="feature-list">
      <div class="feature-item">Brand Memory Injection</div>
      <div class="feature-item">Pre-delivery Output Scoring</div>
      <div class="feature-item">Outcome-based Learning (RLHF)</div>
      <div class="feature-item">Prediction vs. Reality Feedback Loop</div>
      <div class="feature-item">Few-Shot Prompt Injection</div>
      <div class="feature-item">Performance Corpus (Growing DB)</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">🔌 Integrations (17 Platforms)</div>
    <div class="feature-list">
      <div class="feature-item">Meta (Facebook + Instagram)</div>
      <div class="feature-item">TikTok</div>
      <div class="feature-item">Twitter / X</div>
      <div class="feature-item">LinkedIn</div>
      <div class="feature-item">Pinterest</div>
      <div class="feature-item">YouTube</div>
      <div class="feature-item">HubSpot CRM</div>
      <div class="feature-item">Zoho CRM</div>
      <div class="feature-item">Salesforce</div>
      <div class="feature-item">Shopify</div>
      <div class="feature-item">WooCommerce</div>
      <div class="feature-item">Google Analytics 4</div>
      <div class="feature-item">Google Ads</div>
      <div class="feature-item">Custom Domain Email (Resend)</div>
      <div class="feature-item">DODO Payments</div>
      <div class="feature-item">Supabase Storage</div>
      <div class="feature-item">Redis Cache (Upstash)</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">🔐 Auth & User Management (9 Features)</div>
    <div class="feature-list">
      <div class="feature-item">Email/Password Authentication</div>
      <div class="feature-item">Google OAuth</div>
      <div class="feature-item">LinkedIn OAuth</div>
      <div class="feature-item">Slack OAuth</div>
      <div class="feature-item">Microsoft Azure OAuth</div>
      <div class="feature-item">Plan-based Feature Gating</div>
      <div class="feature-item">GDPR Data Export</div>
      <div class="feature-item">Account Deletion</div>
      <div class="feature-item">PKCE Secure Session Management</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">⚙️ System & Infrastructure (12 Features)</div>
    <div class="feature-list">
      <div class="feature-item">API Key Management</div>
      <div class="feature-item">Observability & System Logging</div>
      <div class="feature-item">Anomaly Detection</div>
      <div class="feature-item">Admin Panel</div>
      <div class="feature-item">API Health Monitor</div>
      <div class="feature-item">Webhook Processing</div>
      <div class="feature-item">OpenAI-compatible Neural OS API</div>
      <div class="feature-item">Security Settings</div>
      <div class="feature-item">Notification Settings</div>
      <div class="feature-item">Activity Log & Audit Trail</div>
      <div class="feature-item">Redis Caching Layer</div>
      <div class="feature-item">File Storage & Upload</div>
    </div>
  </div>

  <!-- CTA -->
  <div class="cta-section">
    <h3>Ready to Transform Your Business?</h3>
    <p>Join the businesses already running their marketing on the most advanced AI OS in the MENA region. Early access is limited.</p>
    <a href="https://www.marketingasart.art" class="cta-btn">Get Early Access → www.marketingasart.art</a>
  </div>

</div>

<!-- FOOTER -->
<div class="footer">
  <p>© 2026 Marketing As Art OS · Dubai, UAE · <a href="mailto:contact@marketingasart.online">contact@marketingasart.online</a></p>
  <div class="confidential">Confidential</div>
  <p><a href="https://www.marketingasart.art">www.marketingasart.art</a> · +971 58 585 5297</p>
</div>

</body>
</html>"""

# ══════════════════════════════════════════════════════════════════════════════
#  ARABIC PDF
# ══════════════════════════════════════════════════════════════════════════════
ar_html = f"""<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<style>
  @page {{
    size: A4;
    margin: 0;
  }}
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  body {{
    font-family: 'Arial', sans-serif;
    background: #ffffff;
    color: #1a1a2e;
    font-size: 10pt;
    direction: rtl;
  }}

  .header {{
    background: linear-gradient(135deg, #0F172A 0%, #1E293B 60%, #0F172A 100%);
    padding: 28px 40px 24px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 3px solid #F59E0B;
    direction: rtl;
  }}
  .header-left {{
    display: flex;
    align-items: center;
    gap: 16px;
    flex-direction: row-reverse;
  }}
  .header-logo {{
    width: 60px;
    height: 60px;
    border-radius: 14px;
    border: 2px solid #F59E0B;
    object-fit: cover;
  }}
  .header-brand h1 {{
    color: #FFFFFF;
    font-size: 18pt;
    font-weight: 900;
    line-height: 1;
    text-align: right;
  }}
  .header-brand h1 span {{ color: #F59E0B; }}
  .header-brand p {{
    color: #94A3B8;
    font-size: 8pt;
    letter-spacing: 1px;
    margin-top: 4px;
    text-align: right;
  }}
  .header-right {{
    text-align: left;
  }}
  .header-right p {{
    color: #94A3B8;
    font-size: 8pt;
    line-height: 1.6;
    text-align: left;
    direction: ltr;
  }}
  .header-right a {{
    color: #F59E0B;
    text-decoration: none;
    font-weight: 600;
  }}

  .gold-strip {{
    background: linear-gradient(90deg, #F59E0B, #FBBF24, #F59E0B);
    height: 3px;
  }}

  .hero {{
    background: #0F172A;
    padding: 36px 40px 32px;
    text-align: center;
    border-bottom: 1px solid #1E293B;
  }}
  .hero-badge {{
    display: inline-block;
    background: rgba(245,158,11,0.15);
    border: 1px solid #F59E0B;
    color: #F59E0B;
    font-size: 8pt;
    font-weight: 700;
    letter-spacing: 1px;
    padding: 5px 16px;
    border-radius: 20px;
    margin-bottom: 16px;
  }}
  .hero h2 {{
    color: #FFFFFF;
    font-size: 22pt;
    font-weight: 900;
    line-height: 1.3;
    margin-bottom: 10px;
  }}
  .hero h2 span {{ color: #F59E0B; }}
  .hero p {{
    color: #94A3B8;
    font-size: 10pt;
    max-width: 520px;
    margin: 0 auto;
    line-height: 1.8;
  }}

  .body {{
    padding: 28px 40px;
    background: #ffffff;
    direction: rtl;
  }}

  .section-title {{
    font-size: 13pt;
    font-weight: 800;
    color: #0F172A;
    border-right: 4px solid #F59E0B;
    border-left: none;
    padding-right: 12px;
    padding-left: 0;
    margin: 24px 0 14px;
  }}
  .section-title.first {{ margin-top: 0; }}

  .intro {{
    background: #F8FAFC;
    border: 1px solid #E2E8F0;
    border-right: 4px solid #F59E0B;
    border-left: 1px solid #E2E8F0;
    border-radius: 6px;
    padding: 16px 20px;
    margin-bottom: 20px;
    color: #334155;
    font-size: 10pt;
    line-height: 1.9;
    text-align: right;
  }}

  .benefit-grid {{
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin-bottom: 20px;
  }}
  .benefit-card {{
    background: #0F172A;
    border-radius: 8px;
    padding: 14px 16px;
    border: 1px solid #1E293B;
    border-top: 3px solid #F59E0B;
    text-align: right;
  }}
  .benefit-card h4 {{
    color: #F59E0B;
    font-size: 9.5pt;
    font-weight: 700;
    margin-bottom: 6px;
  }}
  .benefit-card p {{
    color: #94A3B8;
    font-size: 8.5pt;
    line-height: 1.6;
  }}

  .feature-group {{
    margin-bottom: 18px;
    break-inside: avoid;
  }}
  .feature-group-title {{
    font-size: 10pt;
    font-weight: 700;
    color: #1E293B;
    background: #F1F5F9;
    padding: 7px 12px;
    border-radius: 4px;
    margin-bottom: 8px;
    border-right: 3px solid #F59E0B;
    border-left: none;
    text-align: right;
  }}
  .feature-list {{
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 3px 20px;
    padding-right: 12px;
    padding-left: 0;
    text-align: right;
  }}
  .feature-item {{
    font-size: 8.5pt;
    color: #475569;
    line-height: 1.5;
    padding: 1px 0;
  }}
  .feature-item::before {{
    content: "◂ ";
    color: #F59E0B;
    font-weight: bold;
  }}

  .transform-section {{
    background: #0F172A;
    border-radius: 10px;
    padding: 22px 24px;
    margin: 20px 0;
  }}
  .transform-section h3 {{
    color: #FFFFFF;
    font-size: 13pt;
    font-weight: 800;
    margin-bottom: 14px;
    text-align: center;
  }}
  .transform-section h3 span {{ color: #F59E0B; }}
  .transform-grid {{
    display: grid;
    grid-template-columns: 1fr 1fr 1fr;
    gap: 12px;
  }}
  .transform-item {{
    text-align: center;
    padding: 12px 8px;
    background: rgba(245,158,11,0.08);
    border-radius: 8px;
    border: 1px solid rgba(245,158,11,0.2);
  }}
  .transform-icon {{
    font-size: 18pt;
    margin-bottom: 6px;
    display: block;
  }}
  .transform-item h5 {{
    color: #F59E0B;
    font-size: 8.5pt;
    font-weight: 700;
    margin-bottom: 4px;
  }}
  .transform-item p {{
    color: #94A3B8;
    font-size: 7.5pt;
    line-height: 1.5;
  }}

  .stats-strip {{
    display: grid;
    grid-template-columns: 1fr 1fr 1fr 1fr;
    gap: 0;
    background: #F59E0B;
    border-radius: 8px;
    overflow: hidden;
    margin: 16px 0;
  }}
  .stat-item {{
    padding: 14px 10px;
    text-align: center;
    border-left: 1px solid rgba(255,255,255,0.3);
  }}
  .stat-item:last-child {{ border-left: none; }}
  .stat-number {{
    font-size: 16pt;
    font-weight: 900;
    color: #0F172A;
    line-height: 1;
  }}
  .stat-label {{
    font-size: 7.5pt;
    color: #1E293B;
    font-weight: 600;
    margin-top: 3px;
  }}

  .cta-section {{
    background: linear-gradient(135deg, #0F172A 0%, #1E293B 100%);
    border-radius: 10px;
    padding: 20px 24px;
    text-align: center;
    margin-top: 20px;
    border: 1px solid #F59E0B;
  }}
  .cta-section h3 {{
    color: #FFFFFF;
    font-size: 13pt;
    font-weight: 800;
    margin-bottom: 8px;
  }}
  .cta-section p {{
    color: #94A3B8;
    font-size: 9pt;
    margin-bottom: 14px;
    line-height: 1.7;
  }}
  .cta-btn {{
    display: inline-block;
    background: #F59E0B;
    color: #0F172A;
    font-weight: 800;
    font-size: 9pt;
    padding: 10px 28px;
    border-radius: 6px;
    text-decoration: none;
    direction: ltr;
  }}

  .footer {{
    background: #0F172A;
    padding: 16px 40px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-top: 2px solid #F59E0B;
    margin-top: 8px;
    direction: rtl;
  }}
  .footer p {{
    color: #475569;
    font-size: 7.5pt;
  }}
  .footer a {{ color: #F59E0B; text-decoration: none; }}
  .confidential {{
    background: rgba(245,158,11,0.1);
    border: 1px solid #F59E0B;
    color: #F59E0B;
    font-size: 7pt;
    font-weight: 700;
    letter-spacing: 1px;
    text-transform: uppercase;
    padding: 3px 10px;
    border-radius: 4px;
  }}
</style>
</head>
<body>

<div class="header">
  <div class="header-left">
    <img class="header-logo" src="{logo_src}" alt="MAA OS Logo">
    <div class="header-brand">
      <h1>ماركتنج <span>آز آرت</span></h1>
      <p>نظام تشغيل التسويق الذكي</p>
    </div>
  </div>
  <div class="header-right">
    <p>contact@marketingasart.online</p>
    <p>+971 58 585 5297</p>
    <p><a href="https://www.marketingasart.art">www.marketingasart.art</a></p>
    <p>دبي، الإمارات العربية المتحدة</p>
  </div>
</div>
<div class="gold-strip"></div>

<div class="hero">
  <div class="hero-badge">نظرة عامة رسمية على المنتج — 2026</div>
  <h2>نظام الذكاء الاصطناعي الذي<br><span>يُدير تسويقك بالكامل</span></h2>
  <p>MAA OS هو نظام تشغيل تسويق ذكي متكامل — الأول من نوعه المبني خصيصاً لمنطقة الشرق الأوسط — يستبدل الأدوات المتفرقة بنظام واحد موحد وذكي يعمل على مدار الساعة.</p>
</div>

<div class="body">

  <div class="stats-strip">
    <div class="stat-item">
      <div class="stat-number">114</div>
      <div class="stat-label">ميزة وخدمة</div>
    </div>
    <div class="stat-item">
      <div class="stat-number">15</div>
      <div class="stat-label">نموذج ذكاء اصطناعي</div>
    </div>
    <div class="stat-item">
      <div class="stat-number">14</div>
      <div class="stat-label">نظام متكامل</div>
    </div>
    <div class="stat-item">
      <div class="stat-number">30+</div>
      <div class="stat-label">منصة متصلة</div>
    </div>
  </div>

  <div class="section-title first">كيف يستفيد أي عمل تجاري من MAA OS</div>
  <div class="intro">
    صُمِّم MAA OS ليمنح أي شركة — من الشركات الناشئة إلى المؤسسات الكبرى — قدرات فريق تسويق متكامل بالكامل، مدعوم بذكاء اصطناعي يعمل 24 ساعة في اليوم، 7 أيام في الأسبوع. كل ميزة في النظام متصلة بالأخرى: هويتك التجارية تغذي استراتيجيتك، واستراتيجيتك تحرك حملاتك، وحملاتك تولّد عملاء محتملين، وعملاؤك المحتملون يتحولون إلى إيرادات — كل ذلك داخل منصة واحدة تتعلم وتتحسن باستمرار.
  </div>

  <div class="benefit-grid">
    <div class="benefit-card">
      <h4>🚀 سرعة الوصول إلى السوق</h4>
      <p>أطلق حملات مُنشأة بالذكاء الاصطناعي في دقائق. من الفكرة إلى محتوى حي على جميع المنصات دون الحاجة إلى وكالة إبداعية أو فريق تسويق كبير.</p>
    </div>
    <div class="benefit-card">
      <h4>💡 اتخاذ قرارات ذكية</h4>
      <p>استخبارات السوق الفورية، وتتبع المنافسين، والتحليلات التنبؤية تمنحك رؤى لا يمتلكها منافسوك — قبل أن تحتاج إلى اتخاذ أي قرار.</p>
    </div>
    <div class="benefit-card">
      <h4>📈 عائد استثمار قابل للقياس</h4>
      <p>إسناد الإيرادات الكامل يُغلق الحلقة بين كل درهم تنفقه على التسويق وكل صفقة مُغلقة. اعرف بالضبط ما الذي يعمل ولماذا.</p>
    </div>
    <div class="benefit-card">
      <h4>🎯 استهداف دقيق</h4>
      <p>شخصيات جمهور مبنية بالذكاء الاصطناعي بعمق نفسي-سلوكي. استخراج النية من العربية لعملاء الشرق الأوسط. تسجيل نقاط العملاء المحتملين بـ 5 أبعاد.</p>
    </div>
    <div class="benefit-card">
      <h4>🤖 عمل ذاتي على مدار الساعة</h4>
      <p>قواعد الأتمتة، وتسلسلات رعاية العملاء المحتملين، وتحسين الميزانية تعمل باستمرار — النظام يعمل أثناء نومك، دون أن يفوته أي عميل ساخن.</p>
    </div>
    <div class="benefit-card">
      <h4>🌍 مبني لمنطقة الشرق الأوسط</h4>
      <p>توليد محتوى عربي، صفحات هبوط ثنائية اللغة، التقاط عملاء عبر واتساب أولاً، وتتبع الإيرادات بالدرهم الإماراتي. ليس أداة عامة — بُني من الصفر لهذا السوق.</p>
    </div>
  </div>

  <div class="transform-section">
    <h3>كيف يُحوِّل MAA OS <span>أي شركة</span></h3>
    <div class="transform-grid">
      <div class="transform-item">
        <span class="transform-icon">🧠</span>
        <h5>من التخمين إلى اليقين</h5>
        <p>استبدل القرارات المبنية على الحدس ببيانات السوق الفورية واستخبارات المنافسين والنتائج المتوقعة بالذكاء الاصطناعي.</p>
      </div>
      <div class="transform-item">
        <span class="transform-icon">⚡</span>
        <h5>من البطء إلى الذاتية</h5>
        <p>ما كان يستغرق أسابيع يتم الآن في ساعات. الحملات تُنشئ نفسها، والعملاء يُقيَّمون تلقائياً، والمتابعة ترسل تلقائياً.</p>
      </div>
      <div class="transform-item">
        <span class="transform-icon">🎨</span>
        <h5>من العمومية إلى الهوية</h5>
        <p>كل مخرج للذكاء الاصطناعي مدعوم بـ "الدماغ التجاري" الخاص بك — موضعك وصوتك وهويتك — مما يجعل كل محتوى أصيلاً لعلامتك.</p>
      </div>
      <div class="transform-item">
        <span class="transform-icon">📊</span>
        <h5>من التشتت إلى التوحد</h5>
        <p>استبدل 10+ أدوات منفصلة (CRM، تحليلات، تصميم، جدولة، بريد) بنظام تشغيل واحد متكامل تتحدث فيه جميع الأنظمة مع بعضها.</p>
      </div>
      <div class="transform-item">
        <span class="transform-icon">🔄</span>
        <h5>من الثبات إلى التحسين الذاتي</h5>
        <p>النظام يتعلم من كل نتيجة حملة. النتائج الحقيقية تتغذى مجدداً كإشارات تدريب — MAA OS يزداد ذكاءً مع كل حملة تشغّلها.</p>
      </div>
      <div class="transform-item">
        <span class="transform-icon">🏆</span>
        <h5>من رد الفعل إلى الهيمنة</h5>
        <p>بتسجيل الهيمنة، والاستراتيجية المضادة للمنافسين، ومسح فرص السوق — شركتك تتوقف عن رد الفعل وتبدأ في قيادة سوقها.</p>
      </div>
    </div>
  </div>

  <div class="section-title">القائمة الكاملة للمميزات والخدمات</div>

  <div class="feature-group">
    <div class="feature-group-title">🧠 الذكاء الاصطناعي والتحليل (12 ميزة)</div>
    <div class="feature-list">
      <div class="feature-item">تحليل الهوية التجارية (Brand DNA)</div>
      <div class="feature-item">توليد شخصيات الجمهور المستهدف</div>
      <div class="feature-item">استخبارات السوق الفورية</div>
      <div class="feature-item">استخبارات المنافسين</div>
      <div class="feature-item">تحليل SWOT التلقائي</div>
      <div class="feature-item">تحليل المشاعر عبر المنصات</div>
      <div class="feature-item">مسح الفرص السوقية</div>
      <div class="feature-item">توليد الأفكار الابتكارية</div>
      <div class="feature-item">رصد إشارات الاتجاهات</div>
      <div class="feature-item">التنبؤ بالسوق لـ 3 سنوات</div>
      <div class="feature-item">البحث المعمق متعدد المصادر</div>
      <div class="feature-item">درع الأمان للذكاء الاصطناعي</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">📣 الحملات والمحتوى (8 ميزات)</div>
    <div class="feature-list">
      <div class="feature-item">إنشاء الحملات بالذكاء الاصطناعي</div>
      <div class="feature-item">توليد محتوى متعدد المنصات</div>
      <div class="feature-item">محتوى ثنائي اللغة عربي/إنجليزي</div>
      <div class="feature-item">تسجيل نقاط الحملات وترتيبها</div>
      <div class="feature-item">الجدولة والتقويم التسويقي</div>
      <div class="feature-item">جدولة المنشورات الاجتماعية</div>
      <div class="feature-item">اختبار A/B التلقائي</div>
      <div class="feature-item">تتبع أداء الحملات الفوري</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">🎨 الإبداع البصري (4 ميزات)</div>
    <div class="feature-list">
      <div class="feature-item">توليد الصور بالذكاء الاصطناعي</div>
      <div class="feature-item">تحليل الصور ومطابقة العلامة التجارية</div>
      <div class="feature-item">تقييم الإبداع البصري</div>
      <div class="feature-item">فحص التوافق البصري مع الهوية</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">🏗️ منشئ صفحات الهبوط (6 ميزات)</div>
    <div class="feature-list">
      <div class="feature-item">إنشاء صفحات هبوط بالذكاء الاصطناعي</div>
      <div class="feature-item">صفحات ثنائية اللغة RTL/LTR</div>
      <div class="feature-item">منشئ متغيرات A/B</div>
      <div class="feature-item">نماذج التقاط عملاء عبر واتساب</div>
      <div class="feature-item">إعداد بكسل التتبع</div>
      <div class="feature-item">تحسين معدل التحويل</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">🤖 الأتمتة (5 ميزات)</div>
    <div class="feature-list">
      <div class="feature-item">محرك قواعد الأتمتة</div>
      <div class="feature-item">تسلسلات رعاية العملاء المحتملين</div>
      <div class="feature-item">تحسين الميزانية التلقائي</div>
      <div class="feature-item">الضبط التلقائي للحملات</div>
      <div class="feature-item">المهام الدورية الخلفية</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">💼 خط الأنابيب ونظام إدارة العملاء (12 ميزة)</div>
    <div class="feature-list">
      <div class="feature-item">التقاط العملاء المحتملين متعدد القنوات</div>
      <div class="feature-item">تسجيل نقاط العملاء 0–100</div>
      <div class="feature-item">استخراج النية من المحادثات العربية</div>
      <div class="feature-item">تحليل الملاءمة B2B</div>
      <div class="feature-item">تنبيهات واتساب للعملاء الساخنين</div>
      <div class="feature-item">ملخصات العملاء المحتملين الذكية</div>
      <div class="feature-item">خط أنابيب الصفقات (كانبان)</div>
      <div class="feature-item">تسجيل احتمالية الفوز بالصفقة</div>
      <div class="feature-item">توصيات أفضل إجراء تالٍ</div>
      <div class="feature-item">كشف توقف الصفقات</div>
      <div class="feature-item">إسناد الإيرادات بالدرهم الإماراتي</div>
      <div class="feature-item">مزامنة مع HubSpot وZoho وSalesforce</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">📱 واتساب (5 ميزات)</div>
    <div class="feature-list">
      <div class="feature-item">صندوق الوارد لواتساب الأعمال</div>
      <div class="feature-item">استخراج الالتزامات والاعتراضات</div>
      <div class="feature-item">الرسائل الصادرة البرمجية</div>
      <div class="feature-item">إحصائيات المحادثات</div>
      <div class="feature-item">الويب هوك الفوري</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">📊 التحليلات والتقارير (8 ميزات)</div>
    <div class="feature-list">
      <div class="feature-item">لوحة مؤشرات الأداء الرئيسية</div>
      <div class="feature-item">تحليل مسار التحويل</div>
      <div class="feature-item">تكامل Google Analytics 4</div>
      <div class="feature-item">تقارير الإيرادات والعائد على الإنفاق</div>
      <div class="feature-item">التنبؤ بالأداء المستقبلي</div>
      <div class="feature-item">محاكاة السيناريوهات</div>
      <div class="feature-item">توليد الرؤى التلقائية</div>
      <div class="feature-item">التقارير اليومية/الأسبوعية التلقائية</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">🔄 الاستراتيجية (5 ميزات)</div>
    <div class="feature-list">
      <div class="feature-item">توليد استراتيجية التسويق الكاملة</div>
      <div class="feature-item">توزيع الميزانية الأمثل</div>
      <div class="feature-item">تخطيط القنوات التسويقية</div>
      <div class="feature-item">الاستراتيجية المضادة للمنافسين</div>
      <div class="feature-item">تسجيل الهيمنة التنافسية</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">💬 المحادثة الذكية والصوت (5 ميزات)</div>
    <div class="feature-list">
      <div class="feature-item">مستشار التسويق بالذكاء الاصطناعي</div>
      <div class="feature-item">الإدخال الصوتي متعدد اللغات</div>
      <div class="feature-item">الإخراج الصوتي الطبيعي</div>
      <div class="feature-item">توجيه المهام متعدد النماذج</div>
      <div class="feature-item">ذاكرة المحادثة عبر الجلسات</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">🧠 البنية التحتية للتعلم الذاتي (6 ميزات)</div>
    <div class="feature-list">
      <div class="feature-item">حقن ذاكرة العلامة التجارية</div>
      <div class="feature-item">تسجيل النقاط قبل التسليم</div>
      <div class="feature-item">التعلم القائم على النتائج RLHF</div>
      <div class="feature-item">حلقة التغذية الراجعة التنبؤية</div>
      <div class="feature-item">حقن الأمثلة قليلة الطلقات</div>
      <div class="feature-item">مخزن بيانات الأداء المتنامي</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">🔌 التكاملات (17 منصة)</div>
    <div class="feature-list">
      <div class="feature-item">ميتا (فيسبوك + إنستغرام)</div>
      <div class="feature-item">تيك توك</div>
      <div class="feature-item">تويتر / X</div>
      <div class="feature-item">لينكد إن</div>
      <div class="feature-item">بينتريست</div>
      <div class="feature-item">يوتيوب</div>
      <div class="feature-item">HubSpot CRM</div>
      <div class="feature-item">Zoho CRM</div>
      <div class="feature-item">Salesforce</div>
      <div class="feature-item">Shopify</div>
      <div class="feature-item">WooCommerce</div>
      <div class="feature-item">Google Analytics 4</div>
      <div class="feature-item">Google Ads</div>
      <div class="feature-item">البريد الإلكتروني بدومين مخصص</div>
      <div class="feature-item">DODO Payments</div>
      <div class="feature-item">Supabase Storage</div>
      <div class="feature-item">Redis Cache (Upstash)</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">🔐 المصادقة وإدارة المستخدمين (9 ميزات)</div>
    <div class="feature-list">
      <div class="feature-item">مصادقة البريد الإلكتروني وكلمة المرور</div>
      <div class="feature-item">تسجيل الدخول عبر Google</div>
      <div class="feature-item">تسجيل الدخول عبر LinkedIn</div>
      <div class="feature-item">تسجيل الدخول عبر Slack</div>
      <div class="feature-item">تسجيل الدخول عبر Microsoft</div>
      <div class="feature-item">التحكم في الوصول حسب الخطة</div>
      <div class="feature-item">تصدير البيانات GDPR</div>
      <div class="feature-item">حذف الحساب الكامل</div>
      <div class="feature-item">إدارة الجلسات الآمنة PKCE</div>
    </div>
  </div>

  <div class="feature-group">
    <div class="feature-group-title">⚙️ النظام والبنية التحتية (12 ميزة)</div>
    <div class="feature-list">
      <div class="feature-item">إدارة مفاتيح API</div>
      <div class="feature-item">التسجيل ورصد النظام</div>
      <div class="feature-item">كشف الشذوذات التلقائي</div>
      <div class="feature-item">لوحة الإدارة</div>
      <div class="feature-item">مراقب صحة API</div>
      <div class="feature-item">معالجة الويب هوك</div>
      <div class="feature-item">Neural OS API المتوافق مع OpenAI</div>
      <div class="feature-item">إعدادات الأمان</div>
      <div class="feature-item">إعدادات الإشعارات</div>
      <div class="feature-item">سجل النشاط الكامل</div>
      <div class="feature-item">طبقة التخزين المؤقت Redis</div>
      <div class="feature-item">تخزين الملفات ورفعها</div>
    </div>
  </div>

  <div class="cta-section">
    <h3>هل أنت مستعد لتحويل شركتك؟</h3>
    <p>انضم إلى الشركات التي تُدير تسويقها بالفعل على أكثر أنظمة الذكاء الاصطناعي تقدماً في منطقة الشرق الأوسط. الوصول المبكر محدود.</p>
    <a href="https://www.marketingasart.art" class="cta-btn">احصل على وصول مبكر ← www.marketingasart.art</a>
  </div>

</div>

<div class="footer">
  <p>© 2026 Marketing As Art OS · دبي، الإمارات · <a href="mailto:contact@marketingasart.online">contact@marketingasart.online</a></p>
  <div class="confidential">سري</div>
  <p><a href="https://www.marketingasart.art">www.marketingasart.art</a> · 5297 585 58 971+</p>
</div>

</body>
</html>"""

# ── Generate PDFs ──────────────────────────────────────────────────────────────
print("Generating English PDF...")
HTML(string=en_html).write_pdf('/sessions/modest-clever-thompson/mnt/marketing-as-art/MAA_OS_Product_Overview_EN.pdf')
print("English PDF done.")

print("Generating Arabic PDF...")
HTML(string=ar_html).write_pdf('/sessions/modest-clever-thompson/mnt/marketing-as-art/MAA_OS_Product_Overview_AR.pdf')
print("Arabic PDF done.")

import os
en_size = os.path.getsize('/sessions/modest-clever-thompson/mnt/marketing-as-art/MAA_OS_Product_Overview_EN.pdf')
ar_size = os.path.getsize('/sessions/modest-clever-thompson/mnt/marketing-as-art/MAA_OS_Product_Overview_AR.pdf')
print(f"EN: {en_size/1024:.1f} KB | AR: {ar_size/1024:.1f} KB")
PYEOF