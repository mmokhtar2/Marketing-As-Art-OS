# MAA OS — Architecture Facts (source of truth extract)

Extracted from the MAA "COMPLETE ARCHITECTURE" file and the Aug 2026 `MAA_pagesV5` page-architecture PDF (the current authority — supersedes prior counts). Treat every fact below as authoritative; treat anything not here as an architecture gap unless the user supplies it directly.

**Current scale (Aug 2026, source of truth for all counts):** 114 features · 14 systems · 70 routes (24 core product pages) · 17 AI models.

## 1. System map (14 systems)

Gateway (`/login`) · Acquisition (`/plan-selection`, `/payment-confirm`) · Onboarding Engine (`/brand-dna`, `/audience`, `/swot-workspace`, `/ecosystem-connect`) · Command Hub (`/war-room`, `/chat`) · Intelligence System (`/intelligence`, `/strategy-engine`, `/what-changed`, `/customer-intelligence`, `/voice-of-customer`, `/competitor-radar`) · Creative (`/vision-lab`) · Execution System (`/campaigns`, `/landing-pages`, `/automation`, `/live-stream`) · Pipeline System (`/leads`, `/crm`) · Analytics System (`/kpi-matrix`, `/forecast`, `/evolution`) · Memory System (`/archive`, `/logs`) · Control Layer (`/settings`, `/admin`, `/upgrade`) · Legal/Trust Layer (`/privacy`, `/terms`) · Market Opportunity (`/market-opportunity`, 9-section) · WhatsApp Layer (spans `/leads`, `/crm`, `/automation`) · ML Infrastructure (system-wide).

**Important correction from the Aug 2026 migration:** four Intelligence System screens — `/what-changed`, `/customer-intelligence`, `/voice-of-customer`, `/competitor-radar` — are **structurally live in the frontend but have no connected backend service**. Every figure on them must render `NOT COMPUTED` (or the correct disclosure-chip state per §9) until a real data source exists. **Treat any populated/plausible-looking number on these four screens as a P0 defect** — it is fabricated data by definition, not a rendering bug.

## 2. Pricing tiers (for plan-gating tests, [F99])

Creator $399 · Growth $799 · Pro $1,899 · Enterprise $5,000+. Plan controls AI model access depth, workspace count/isolation, and NeMo fine-tuning eligibility. Upgrades available at any point from `/upgrade`.

## 3. Closed-loop data flow (test every hop)

```
User Input → Brand DNA → Audience Personas → Market Intelligence →
Strategy Engine → Campaign Creation → Execution → Real-time Signals →
RLHF Learning → Strategy Improvement (↺)
```
Stated compounding: ±40% prediction accuracy Day 1 → ±10% post-NeMo fine-tuning.

## 4. Feature ID reference (representative; extend to all 114 during full-program execution)

- **Brand/Audience:** F01 Brand DNA Analysis · F02 Audience Persona Generation (max 5 personas) · F71 Brand Memory Injection (system-wide, always-on).
- **Intelligence/Strategy:** F03 Market Intelligence · F04 Competitor Intelligence (8-dim) · F05 SWOT (confidence-scored) · F06 Sentiment (−1 to +1) · F61–F65 Strategy Generation, Budget Allocation, Channel Planning, Counter-Strategy, Dominance Scoring.
- **Execution:** C01–C08 Campaign Creation/Scoring/Calendar/A-B Testing · LP1–LP6 Landing Pages (incl. LP2 RTL/LTR, LP4 WhatsApp capture mandatory) · AU1–AU5 Automation Rule Engine, Budget Optimization, Cron Jobs.
- **Pipeline:** F36–F41 Lead Capture/Scoring/Arabic Intent/B2B Fit/Hot Lead Alert (≥75)/Summaries · F42–F47 Deal Kanban, Win Probability, Next-Best-Action, Stall Detection, AED Revenue Attribution, CRM Sync.
- **Analytics:** F53–F60 KPI Dashboard, Funnel, GA4, ROAS, Forecasting, Scenario Sim, AI Insights, Briefings.
- **ML/Evolution (RLHF, 5 loops):** F72 Pre-delivery scoring (0–1, <0.35 auto-regen) · F73 Outcome-based RLHF · F74 Prediction-vs-Reality delta = (actual−predicted)/predicted, weighted conversions 50% / engagement 30% / reach 20% · F75 Few-Shot Injection · F76 Performance Corpus + NeMo LoRA fine-tuning at ≥500 examples (rank 16–32).
- **Integrations (17):** F77 Meta · F78 TikTok · F79 X/Twitter · F80 LinkedIn · F81 Pinterest · F82 YouTube · F83 HubSpot · F84 Zoho · F85 Salesforce · F86 Shopify · F87 WooCommerce · F88 GA4 · F89 Google Ads · F90 Resend (email) · F91 DODO Payments · F92 Supabase Storage · F93 Upstash Redis.
- **Auth/Control:** F94–F98 Auth methods (Email, Google/LinkedIn/Slack/Microsoft OAuth) · F99 Plan-based Feature Gating · F100 GDPR Export · F101 Account Deletion · F102 PKCE Session Mgmt · F103 API Key Mgmt · F104 Observability/Logging · F105 Anomaly Detection · F106 Admin Panel · F107 API Health Monitor · F108 Webhook Processing · F109 Neural OS API (`/v1/chat/completions`, OpenAI-compatible) · F110 Security Settings · F111 Notification Settings · F112 Activity Log · F113 Caching (sub-10ms claim) · F114 File Storage/Upload.

## 5. AI model roster (17 models/engines) and routing

gpt-oss-120b (deep reasoning + function-calling JSON) · deepseek-v3.2 (chain-of-thought competitor/market reasoning) · GLM-4.7 (native Arabic/bilingual — not translation) · llama-3.3-70b (conversational memory) · llama3-8b (fast/lightweight) · llama-3.1-70b (automation logic) · llama-3.2-90b-vision (visual analysis) · nemotron-70b-reward (quality/scoring gate, "the system's conscience") · nemotron-super-120b (high-precision evaluation) · nemotron-nano-30b (real-time lightweight scoring) · nemotron-mini-4b (ultra-fast micro-decisions) · llama-nemotron-safety-guard-8b (brand safety/compliance filter) · NVIDIA Riva ASR (12-language voice input) · NVIDIA Magpie TTS (voice output) · NVIDIA Picasso (creative generation) · NVIDIA NeMo/LoRA (brand-specific fine-tuning) · NVIDIA RAPIDS (GPU-accelerated analytics) · NVIDIA AI-Q Blueprint (multi-agent orchestrator, all pages).

## 6. SKB validation-gate architecture (test every threshold at its exact boundary)

```
Objective Classification
  → PHASE 1: Authority Validation (pre-model-call)
       Objective Alignment target 90–95% · Standards Alignment target 90–95%
       Authority Conflict: 100% required pass · Coverage KCS ideal 0.85
       KCS < 0.70 → LLM NEVER RUNS → IKP (Insufficient-Knowledge-Path)
  → Constrained LLM Generation (authorized context + validated standards only)
  → PHASE 2: Decision Validation (on generated output)
       Hard gates (100% / zero-tolerance, automatic block on fail):
         Feasibility/Budget · DBA Presence · Schema Completeness · Factual Fidelity
       CEP/Distinctiveness threshold: ≤ 0.35
       Confidence Calibration: "0 deviation" (ARCHITECTURE GAP — exact numeric
         tolerance not defined; literal zero is untestable for probabilistic output)
       Soft composite score: ≥85 PASS · 70–84 FLAG · 50–69 AUTO-REGENERATE ONCE
         · <50 IKP
  → Validated Output released to user
  → PHASE 3: Runtime Evaluation Loop
       Performance deviation <10% vs prediction
       Freshness: Intelligence ≤90d · Market ≤180d · Pricing ≤365d
       Drift monitoring: ≤15% auto-promote · >15% quarantine
  → Feedback/Recalibration re-enters Phase 1
```

## 7. RLHF — the 5-loop learning system (`/evolution`)

Loop 1 Generate+Quality Gate (Nemotron 70B, <0.35 auto-regen, few-shot injected) · Loop 2 Predict+Pre-Score (confidence intervals before launch) · Loop 3 Measure Reality (webhook data 1–72h post-publish, weighted delta) · Loop 4 Learn+Recalibrate (weekly bias correction, few-shot pool update, model router reallocation) · Loop 5 NeMo Fine-Tuning (≥500 examples → LoRA rank 16–32 → brand-specific checkpoint deployed as primary).

Compounding timeline claim: Day 1–7 baseline · Week 2 +15% · Week 3–4 +30% · Month 2 +50% (forecast ±25%) · Month 3 +65% (forecast ±15%) · Month 4–6 +80% (NeMo active, forecast ±10%, 75%+ no-edit acceptance).

## 8. Multi-tenant boundary — the 11 surfaces (all must be isolation-tested)

Database queries · API endpoints (incl. Neural OS API) · Redis cache (Upstash) · Search/knowledge retrieval (RAG Agent, Knowledge Graph) · Files (Supabase Storage signed URLs) · Logs · Analytics/KPI data · AI context/memory (Always-On Memory Agent) · Embeddings/vector stores (few-shot pool) · Background/cron jobs (F35) · Exports (GDPR) · Notifications.

## 9. Data-truthfulness contract (system-wide, P0 — new in Aug 2026 release)

This is now an explicit product contract, not an inference: **no screen may fabricate revenue, customers, campaign performance, forecasts, conversion rates, AI predictions, market intelligence, or KPIs.** Any value without a live data source must render an em dash (—) plus exactly one of these five disclosure-chip states — no other wording is valid:

```
NOT CONNECTED · LOCAL DEMO · LOCAL SIMULATION · FORECAST INPUT · NOT COMPUTED
```

Two specific fabricated-success defects were removed in this release and must never regress:
1. `/swot-workspace` — an unconditional "96% NVIDIA ACCURACY / NVIDIA LIVE" claim that made a fallback state indistinguishable from a real, computed analysis.
2. `/war-room` — a hardcoded `FALLBACK_KPI` object (revenue 54,800 · traffic 42,300 · conversions 187 · CAC 48) that rendered on first paint and persisted whenever the backend was slow, showing stale/invented numbers even while the live backend reported a different real value (observed live: 87,290 vs. displayed 54,800).

Any screen showing a specific, plausible-looking number with no traceable live source is a **P0 regression of this contract**, regardless of which screen it's on.

## 10. `/war-room` real-time tech contract (production-verified 19 Aug 2026 — test this exact contract, not a generic WebSocket pattern)

- **Data source of truth:** `GET /api/analytics/kpis` → flat `KPIData` payload (traffic, engagement_rate, conversions, revenue, campaign_health, brand_sentiment, market_opportunity, cac).
- **Live channel:** `WSS /ws/kpis` emits `{type:"kpi_update", data:{brand_id, health_score, total_events, success_events, forecast_accuracy, top_campaign_id, updated_at}}` — this is a **brand-health change-signal notification, not a KPI payload**.
- **Correct client behavior:** on a `kpi_update` frame, the client must re-fetch the REST endpoint rather than reinterpreting the notification itself as metrics. A frame that does carry a full valid `KPIData` payload may still be accepted directly.
- **Frame validation:** an `isKPIData()` runtime guard must gate every `setKpis()` call; malformed/unrecognized frames must be ignored and must never overwrite known-good state.
- **Resilience:** 30s REST polling fallback whenever the socket is not open, plus exponential-backoff WebSocket reconnection (2s → 30s cap).
- **CRM overlay:** the Supabase leads count must continue to overlay the conversions KPI.
- **Status-pill honesty contract:** must report exactly one of `NO DATA · BACKEND UNREACHABLE`, `CACHED DATA · BACKEND UNREACHABLE`, `CONNECTING · AWAITING DATA`, `POLLING`, or `CONNECTED` based on real socket/fetch state — **must never claim `CONNECTED`/`LIVE` while the connection is actually dead.**
- **Root cause of the prior "disconnects after a few seconds" production fault** (regression-test this specifically): the client previously cast every WebSocket frame to `KPIData` and called `setKpis()` unconditionally — the brand-health envelope overwrote the good REST payload, every KPI key went `undefined`, and the next render threw `TypeError: Cannot read properties of undefined (reading 'value')`, tearing the screen down. The socket itself was healthy throughout — it was a client contract bug, not a backend issue.

## 11. UI migration — canvas/token verification facts (test these exact values)

Root cause of the prior "too black" UI: `app/(dashboard)/layout.tsx` carried a literal `bg-black` class over every dashboard screen, plus neutral near-black surface tokens sampled from the prototype with no hue. Corrected, single-source tokens in `app/globals.css`: canvas `--maa-bg #060b13` · panel `--maa-bg-panel #0a1120` · cell `--maa-bg-cell #0f172a` · glass `--maa-bg-glass rgba(30,41,59,0.5)` (plus glass-soft/glass-deep depths). All page-level overrides (shell `bg-black`, `/dashboard` inline `#08090d`, `/swot` `#0a0a0a`, 22 `bg-black/NN` panel fills) must resolve to these shared tokens — modal scrims are the sole intentional exception and remain black. Expected computed values at 1440/900/520px viewports across `/war-room`, `/intelligence`, `/dashboard`, `/strategy-engine`, `/campaigns`, `/settings`, `/login`: body `rgb(6,11,19)`, panel `rgb(10,17,32)`, cell `rgb(15,23,42)` — rendering as visually distinct stacked layers, not flat black.

## 12. Build/route verification baseline (re-run every release as a gate)

70/70 routes must build as static pages · TypeScript 0 errors · lint baseline is 49 problems / 39 pre-existing errors (do not silently let this baseline grow) · 0 page errors, 0 unlabelled inputs, 0 images missing alt text, no horizontal overflow at 1440/900/520px · auth gating verified per-route: public routes return 200, gated routes return 307 · `/privacy` and `/terms` (previously dead 404 links from the signup form) must resolve and be publicly reachable pre-authentication. Two routes are deliberately not built — `/oppdetail` and `/campaigndetail` — because they would duplicate the working detail drawer in `/campaigns` and the working Kanban in `/market-opportunity`; do not flag their absence as a defect, but do verify no dead link anywhere still points to them.

## 13. Known architecture gaps (do not invent values for these)

Numeric performance SLAs beyond "sub-10ms cache" and "60s strategy generation" · RTO/RPO · per-integration timeout/retry policy · numeric rate limits per plan tier · browser/device support matrix · exact numeric tolerance for "0 deviation" confidence calibration · data-retention behavior on plan downgrade · block-vs-disclaimer behavior when Brand DNA is incomplete but generation is requested anyway · backend/data-source timeline for the 4 structurally-live-but-unconnected Intelligence screens (§1) · timeline for roadmap-only integrations (TikTok, YouTube, Shopify, WooCommerce, LinkedIn/Slack/Microsoft OAuth — confirm current status before testing each, since some listed as "roadmap" in one part of the source and "live" in feature descriptions elsewhere need reconciliation per release.

**Resolved since the prior architecture version (no longer gaps):** RTL/LTR layout is confirmed correctly implemented per §11 tokens · the 34-screen design registry reference is superseded by this PDF's explicit 70-route/24-core-page inventory · disclosure-chip states are now explicitly enumerated in §9.
