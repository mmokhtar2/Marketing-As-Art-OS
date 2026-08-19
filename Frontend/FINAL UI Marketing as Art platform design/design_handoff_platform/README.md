# Handoff: Marketing As Art Platform — Production UI Integration

## Overview
This package converts `Marketing As Art Platform.dc.html` — a Claude Design prototype — into a structured spec for implementing the platform UI natively in the target Next.js/React codebase. It documents what actually exists in the file (verified by direct inspection), not assumptions from screen names.

## About the Design Files
The bundled `.dc.html` is a **design reference**, not production code. It uses a prototype runtime (`x-dc` template tags, `data-dc-script`, `data-screen` + `.maa-on` toggling, inline-style-driven DOM) that must NOT be ported into React. Recreate the visual design and interactions using the target app's real component architecture, routing, and state management.

## Fidelity
**High-fidelity.** All colors, typography, spacing, and copy in the prototype are final and should be reproduced pixel-accurately.

---

## 01. Prototype Runtime vs. Real UI (read this first)
Mechanisms below are prototype-only and have no production equivalent — do not copy them:
- `x-dc` / `<helmet data-dc-atomics>` template wrapper
- `data-dc-script` inline logic
- `data-screen="id"` + `.maa-on` class — screen show/hide via CSS `display:none`/`block`. **Replace with real Next.js routing** (one route per screen id).
- `data-goto="screenId"` attributes — anchors for the prototype's in-memory nav. **Replace with real `<Link>`/`router.push`.**
- `data-sidebar-slot` — a placeholder div the prototype injects a shared sidebar into at runtime. **Replace with an actual persistent layout component** (e.g. `app/(dashboard)/layout.tsx`).
- `ref="{{ rootRef }}"` template binding — no equivalent needed; it's a prototype root ref.

## 02. Screen Registry
34 screens confirmed via `data-screen` attributes in the source. Two structural families:

**A. Full-bleed screens** (no sidebar, own hero layout): `login`, `plan`, `payment`, `initialize`.

**B. Sidebar + content-shell screens** (shared `grid-template-columns:248px 1fr` shell, `data-sidebar-slot` + content pane with a mono-caps eyebrow line reading `SYSTEM NAME · /route-slug`, a 22px Sora title, then screen content): `brand-dna`, `audience`, `swot`, `ecosystem`, `intel`, `changed` (What Changed), `customer` (Customer Intelligence), `voc` (Voice of Customer), `competitor` (Competitor Radar), `strategy` (Strategy Engine), `opportunity` (Market Opportunity), `oppdetail` (Opportunity Detail), `vision` (Vision Lab), `campaigns`, `campaigndetail` (Campaign Builder), `landing` (Landing Pages), `automation`, `livestream` (Live Stream), `leads`, `whatsapp`, `crm`, `kpi` (KPI Matrix), `forecast`, `evolution`, `memory` (Archive), `transparency` (Logs/Governance), `settings`, `admin`, `upgrade`, `dashboard`, `chat`.

Per-screen eyebrow labels observed (verbatim, format `SYSTEM · /route`):
- brand-dna → (label present, not yet captured — **DESIGN DECISION REQUIRED**: confirm exact string)
- intel → `INTELLIGENCE SYSTEM · /intelligence`
- changed → `INTELLIGENCE SYSTEM · /what-changed`
- customer → `CUSTOMER INTELLIGENCE · /customer-intelligence`
- voc → `VOICE OF CUSTOMER · /voice-of-customer`
- competitor → `COMPETITIVE INTELLIGENCE · /competitor-radar`
- strategy → `STRATEGY SYSTEM · /strategy-engine`
- opportunity → `MARKET OPPORTUNITY · /market-opportunity`
- oppdetail → `OPPORTUNITY DETAIL · /market-opportunity/01`
- vision → `CREATIVE SYSTEM · /vision-lab`
- campaigns → `EXECUTION SYSTEM · /campaigns`
- campaigndetail → `CAMPAIGN BUILDER · /campaigns/riyadh-committed-date`
- landing → `EXECUTION SYSTEM · /landing-pages`
- automation → `EXECUTION SYSTEM · /automation`
- livestream → `EXECUTION SYSTEM · /live-stream`
- leads → `PIPELINE SYSTEM · /leads`
- whatsapp → `PIPELINE SYSTEM · /whatsapp`
- crm → `PIPELINE SYSTEM · /crm`
- kpi → `ANALYTICS SYSTEM · /kpi-matrix`
- forecast → `ANALYTICS SYSTEM · /forecast`
- evolution → `EVOLUTION SYSTEM · /evolution`
- memory → `MEMORY SYSTEM · /archive`
- transparency → `GOVERNANCE · /logs`
- settings → `CONTROL LAYER · /settings`

These route slugs should be treated as the intended URL structure unless product routing already differs.

### Confirmed screen details

**login** — Full-bleed. Radial gradient background (amber + violet blobs) over a grid-line texture. Left: brand block + "GATEWAY" flow strip (`AUTH → SESSION CLASS → BRAND MEMORY PRELOAD → PERSONAS → CAMPAIGN HISTORY → /WAR-ROOM`) — this is a literal onboarding-sequence label, not live status. 3-column stat/context row. Email + Password fields (`.maa-field`), primary CTA `data-goto="dashboard"`. Has an Arabic (`data-ar`) counterpart string on the subhead — confirms bilingual copy is authored per-string, not machine-translated at runtime.
- Data: none live; all copy is static/demo.
- Interaction: CTA navigates to dashboard (stand-in for real auth submit).

**plan** — Full-bleed pricing screen. 4-tier card grid (`repeat(4,1fr)`): **Creator** $399/mo, **Growth** $799/mo (marked recommended, amber-highlighted border/badge), **Pro** $1,899/mo, **Enterprise** $5,000+/mo. Each card: tier name, price, feature list, CTA (`maa-cta` primary on recommended tier, `maa-ghost` outline on others) → `data-goto="payment"`. Below the grid: a "WHY GROWTH IS RECOMMENDED" rationale panel with a progress/fit bar (78% width shown) — this is demo copy explaining a recommendation, not a live scoring model.
- Mock data: all prices, feature lists, and the recommendation rationale are demonstration content pending real plan/billing data.

**payment** — Full-bleed checkout. Order summary panel (amber-bordered, glass background): plan line item, VAT (5%) line, total due today, card fields (`Card number`, split row for expiry/CVC), submit CTA (`data-pay-run`), status caption "SECURED BY 3D SECURE · CANCEL ANY TIME", and a hidden success state (`data-pay-next`, green-bordered ghost button) that reveals a `data-goto="brand-dna"` continue action — i.e. successful payment currently routes into onboarding, not the dashboard.
- State: idle → (pay-run clicked) → success reveal. No real payment processing; `data-pay-status` is a placeholder text node updated by prototype JS.
- **DESIGN DECISION REQUIRED**: real payment provider integration (Stripe/local PSP), and whether post-payment destination is onboarding (`brand-dna`) or `dashboard`.

**brand-dna** — Sidebar shell. 3-card persona grid (`repeat(3,1fr)`): Persona 01 "The second-home furnisher" (Primary, amber-highlighted), Persona 02 "The interior designer" (Secondary), Persona 03 "The first-apartment buyer" (Emerging). Each card: pill tag row, name, description, trait tags. Footer actions: primary CTA → `data-goto="swot"`, ghost CTA → `data-goto="brand-dna"` (self / regenerate), caption noting personas persist to strategy-engine/campaigns/leads/chat.
- Mock data: all 3 personas are demonstration content.

*(Screens `audience`, `swot`, `ecosystem`, `intel`, `changed`, `customer`, `voc`, `competitor`, `strategy`, `opportunity`, `oppdetail`, `vision`, `campaigns`, `campaigndetail`, `landing`, `automation`, `livestream`, `leads`, `whatsapp`, `crm`, `kpi`, `forecast`, `evolution`, `memory`, `transparency`, `settings`, `admin`, `upgrade`, `dashboard`, `chat`, `initialize` all share the sidebar-shell or full-bleed pattern above with screen-specific card/table/chart content. Full field-by-field extraction for these was not completed in this pass — **DESIGN DECISION REQUIRED**: request a follow-up extraction pass scoped to specific screens before implementation, prioritized by build order.)*

## 03. Shared Components (confirmed)

**App Shell / Sidebar** — `data-sidebar-slot` marks where a shared sidebar mounts across all Family-B screens. 248px fixed sidebar + fluid content column (`grid-template-columns:248px 1fr`). Nav items use `.maa-nav` (hover: `background:rgba(255,255,255,.05)`; active: `background:rgba(232,176,75,.13)`, `color:#f6cd7d`, `box-shadow:inset 2px 0 0 #e8b04b`, mirrored to `inset -2px 0 0` in RTL).

**Mobile Drawer** (`#maa-drawer`) — fixed, `width:min(86vw,320px)`, background `#07080b`, slides in via `transform: translateX(±102%) → none`, `.32s cubic-bezier`. LTR: anchored left, slides from `-102%`. RTL: anchored right, slides from `+102%` — fully mirrored, not just flipped alignment. Paired with `#maa-scrim` (fixed inset overlay, `rgba(3,4,6,.72)`, `backdrop-filter: blur(3px)`, fades in/out via opacity).

**Card lift** (`.maa-lift`) — the universal card hover pattern: `transform: translateY(-3px)` + `border-color: rgba(232,176,75,.42)` on hover, `.3s cubic-bezier(.2,.7,.3,1)`. Disabled on touch (mobile media query sets `transform:none` on hover).

**Buttons**:
- `.maa-cta` (primary) — gradient background `linear-gradient(120deg,#f0c574,#e8b04b)`, dark text (`#1a1204`), hover: `translateY(-2px)` + `box-shadow:0 14px 40px rgba(232,176,75,.28)`.
- `.maa-ghost` (secondary/outline) — transparent, `1px solid rgba(255,255,255,.16)` border, hover: `border-color rgba(232,176,75,.5)`, `color:#f6cd7d`.

**Form field** (`.maa-field`) — `1px solid rgba(255,255,255,.12)` border, hover: `border-color rgba(232,176,75,.35)`.

**Screen enter animation** — `.maa-on` screens animate in: `opacity 0→1, translateY(10px)→0`, `.5s cubic-bezier(.2,.7,.3,1)`. Respect `prefers-reduced-motion: reduce` (source disables all animation/transition globally under this media query — preserve this).

**Card grids** — repeating pattern: `display:grid; grid-template-columns:repeat(N,1fr); gap:14px`, collapsing to `1fr 1fr` under a mobile breakpoint (confirmed for 3-col grids at minimum).

**Screen header pattern** (Family B) — mono-caps 10px eyebrow (`SYSTEM · /route`, `letter-spacing:.18em`, `color:rgba(255,255,255,.4)`) + 22px Sora title directly below.

## 04. Design System

**Colors**
| Token | Value | Use |
|---|---|---|
| Background (primary) | `#06070a` | page/body background |
| Background (secondary/drawer) | `#07080b` | drawer, elevated dark panels |
| Accent | `#e8b04b` | links, active states, primary gradient end |
| Accent light | `#f6cd7d` | link hover, active nav text, gradient start |
| Accent mid (badge text) | `#f0c574` | badges, highlighted labels |
| Text primary | `#fff` | body text |
| Text muted | `rgba(255,255,255,.4–.68)` | secondary copy, varies by hierarchy level — sample opacities: `.4`, `.42`, `.5`, `.55`, `.6`, `.62`, `.68`, `.75` |
| Border default | `rgba(255,255,255,.08–.16)` | card/input borders |
| Border accent | `rgba(232,176,75,.3–.45)` | highlighted card borders |
| Success indicator | `rgba(124,224,160,.4)` (border) | payment success state |
| Violet accent | `rgba(123,107,214,…)` / text `#c3b8f5` | secondary radial glows, Enterprise tier accent |

**Typography**
- Primary: **Sora** (weights 300/400/500 seen; sizes 13–36px depending on role)
- Monospace/label: **IBM Plex Mono** (used for eyebrows, prices, mono data — 10–12px, `letter-spacing:.14em–.18em`, uppercase)
- Arabic: **IBM Plex Sans Arabic** (confirmed loaded; used via `data-ar` attributes carrying the Arabic string per element — not machine-translated at runtime)
- No H1–H6 tags found; hierarchy is done via inline `font` shorthand per element — impose real semantic heading levels during implementation.

**Radius**: 9–10px (buttons/fields), 12–18px (cards/panels).

**Shadows**: `0 14px 40px rgba(232,176,75,.28)` (CTA hover glow) is the only confirmed shadow value; most depth comes from `backdrop-filter: blur(...)` + translucent backgrounds, not box-shadow.

**Motion**: `.2s–.5s`, primarily `ease` or `cubic-bezier(.2,.7,.3,1)`. `prefers-reduced-motion: reduce` globally disables all animation/transition — must be preserved in the real implementation.

**Breakpoints**: mobile-specific rules confirmed (min touch target 44px on `.maa-cta`/`.maa-ghost`, 3-col grids collapse to 2-col, sidebar/drawer swap). Exact px breakpoint values were not captured in this pass — pull directly from the `@media` blocks in the source (`.maa-lift:hover{transform:none}` block and the grid-collapse block) if not re-verified. **DESIGN DECISION REQUIRED**: confirm final breakpoint values with source `@media` queries before build.

## 05. RTL / Arabic
- Root direction is set via `dir` attribute (`dir="ltr"` on the app root observed; drawer and nav have explicit `[dir="rtl"]` overrides).
- Drawer: fully mirrors position and slide direction (see Shared Components above), not just text alignment.
- Nav active-state accent bar: `inset 2px 0 0` (LTR) flips to `inset -2px 0 0` (RTL).
- Per-string Arabic content is embedded as `data-ar="..."` attributes on individual elements (seen on the login subhead) — implies a **string-swap localization pattern**, not a fully separate Arabic DOM tree. This matches the project's existing dictionary-based localization approach — reuse that mechanism rather than inventing a new one.
- **DESIGN DECISION REQUIRED**: confirm whether every `data-ar`-bearing string in the file has been fully audited/reused already (project CLAUDE.md references an authoritative Arabic terminology source — cross-check screen copy against it before shipping).

## 06. Data Requirements — Mock vs Real (critical)
Every screen inspected so far uses **entirely static/demonstration data**: pricing tiers, personas, the "why Growth is recommended" fit score, the login flow-strip, order summary line items. **No screen in this file is wired to live data.** Treat every number, name, and status shown as placeholder content to be replaced by real data contracts — do not carry these values into production as real defaults.

Per-project rule (from CLAUDE.md): no fabricated intelligence, evidence, or performance figures may reach production UI. Any screen not yet re-audited against this rule should be checked before shipping copy verbatim.

## 07. Accessibility
- `prefers-reduced-motion: reduce` support is already authored — preserve it.
- Minimum touch target 44px is enforced on primary/secondary buttons on mobile — preserve as a hard floor.
- No ARIA attributes, roles, or focus-state styling were found in the sampled sections — **DESIGN DECISION REQUIRED**: accessibility semantics (landmarks, focus rings, labels) need to be added during implementation; they are not present in the prototype and must not be treated as "already handled."

## 08. Assets
- Brand logo: use the project's existing brand mark (`brand/logo-mark.png` / Supabase-hosted `logo-mark.jpg`) — do not create a new mark.
- No other custom illustrations/icons were identified in the sampled sections; visuals are CSS gradients, borders, and typography only.

## 09. Engineering Decisions Required (consolidated)
1. Exact eyebrow/route label for `brand-dna` and remaining unlisted screens.
2. Full field-by-field spec for the 26 screens not detailed above (recommend a scoped follow-up pass, screen-by-screen, before implementation).
3. Real payment provider + post-payment routing target (`brand-dna` vs `dashboard`).
4. Confirm mobile breakpoint pixel values from source `@media` blocks.
5. Accessibility semantics (ARIA, focus states) — not present in source, must be designed fresh.
6. Confirm every `data-ar` string against the project's authoritative Arabic terminology source before use.
7. Data contracts (API shapes) for every metric/card currently showing static demo content.

## Files
- `Marketing As Art Platform.dc.html` — full prototype source (reference only, not for direct reuse).
- `SCREEN_EXTRACTION.md` — **complete field-level extraction of all 34 screens** (component inventory, verbatim copy, mock-data audit, interaction/state/navigation maps, master screen matrix, updated open decisions). Read this before implementation — it supersedes the partial screen registry above.
