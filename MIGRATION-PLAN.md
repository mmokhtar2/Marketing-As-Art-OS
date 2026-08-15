# Frontend migration — new single-file UI → live Next.js/FastAPI stack

Generated 2026-08-15. Source design: `Marketing As Art Platform.dc.html` (35 screens, one file,
browser-only, per its own governance docs `CLAUDE.md` / `baseline/PRE-LAUNCH-RELEASE.md` — no real
backend calls anywhere in that file today). Target: the live `Frontend/app/(dashboard)/*` Next.js routes
already wired to `Backend/main.py` (deployed at `marketing-as-art-backend.onrender.com`) and Supabase.

Approach agreed with the owner: rebuild each screen as a real Next.js page carrying over the new visual
design, wired to the real backend endpoint where one exists, and a minimal new endpoint built where one
doesn't. No screen ships showing fabricated numbers — unavailable data renders as `UNAVAILABLE` /
`NOT CONNECTED`, matching this project's own truthfulness rule, not a placeholder that looks real.

## Status legend
- **DONE** — rebuilt this session, wired, real data confirmed reachable
- **READY** — matching backend endpoint(s) already exist in `Backend/main.py`; port is UI work only
- **PARTIAL** — some data available (e.g. via a generic endpoint) but the screen needs a dedicated route
- **NEEDS BACKEND** — no matching endpoint exists yet; must be built (Supabase table + FastAPI route) before this screen can be more than static UI

## Screen-by-screen map

| New UI screen | Existing Next.js route | Backend endpoint(s) available | Status |
|---|---|---|---|
| dashboard | `/dashboard` | `GET /api/analytics/kpis`, `GET /api/campaign/live` | **DONE** (this session) |
| kpi | `/kpi-matrix` | `GET /api/kpi-matrix` | READY |
| campaigns | `/campaigns` | `POST /api/campaigns/create`, `GET /api/campaigns`, `PATCH /api/campaigns/{id}`, `POST /api/campaigns/{id}/launch` | READY |
| campaigndetail | *(new — no route yet)* | same campaigns endpoints, single-record fetch | READY (needs new Next.js route `/campaigns/[id]`) |
| strategy | `/strategy-engine` | `POST /api/strategy/generate`, `POST /api/strategy/score` | READY |
| plan | *(maps to strategy-engine or a new route)* | `POST /api/strategy/generate` | READY |
| intel | `/intelligence` | `POST /api/intelligence/latest`, `/analyze`, `/predict`, `/score`, `/save` | READY |
| forecast | `/forecast` | `GET/POST /api/forecast/predict` | READY |
| swot | `/swot` | *(none dedicated — closest: `/api/brand/analyze`)* | PARTIAL |
| audience | *(new route needed)* | `POST /api/audience/personas` | READY (needs Next.js route) |
| brand-dna | `/settings/brand-dna` | `POST /api/brand/analyze`, `POST /api/brand/analyze-parallel`, `GET /api/brand/memory`, `POST /api/brand/vision`, `POST /api/brand/upload-logo` | READY |
| competitor | *(maps to market-radar / advanced-competitive-suite)* | `POST /api/competitor/analyze`, `GET /api/competitor/status/{job_id}` | READY |
| ecosystem | *(new — no clear existing route)* | none obviously matching | NEEDS BACKEND |
| opportunity / oppdetail | `/market-opportunity` | none dedicated | NEEDS BACKEND |
| vision | `/vision-lab` | `POST /api/vision/analyze`, `POST /api/image/generate` | READY |
| chat | `/chat` | `POST /api/chat/message`, `POST /api/agent/reason`, `POST /v1/chat/completions` | READY |
| crm | `/crm` | none dedicated in `main.py`; `Backend/app/api/endpoints.py` should be checked for CRM routes | PARTIAL — verify before porting |
| leads | `/leads` | none dedicated — likely sourced from CRM data | NEEDS BACKEND (confirm) |
| customer | *(new route)* | none found | NEEDS BACKEND |
| voc (voice of customer) | *(new route)* | `POST /api/sentiment/score` (partial fit) | PARTIAL |
| whatsapp | `/whatsapp-inbox` | `GET /api/whatsapp/conversations`, `.../{phone}`, `POST /api/whatsapp/send`, `GET /api/whatsapp/stats`, webhook `POST /webhooks/whatsapp` | READY |
| automation | `/automation` | `GET/POST /api/automation/rules`, `PATCH .../{id}`, `POST .../run`, `GET .../logs`, `POST .../create-sequence` | READY |
| evolution | `/evolution` | none dedicated | NEEDS BACKEND |
| memory | `/memory-archive` (Frontend top-level) | `GET /api/brand/memory` | READY |
| livestream | `/live-stream` | none dedicated | NEEDS BACKEND |
| transparency | *(new route)* | none — likely composed from audit/logs data | PARTIAL |
| admin | `/admin` | user/account endpoints (`/api/user/export-data`, `/api/user/delete-account`); no admin-specific route | PARTIAL |
| settings | `/settings/*` (already split by tab) | `oauth/google/*`, various | READY — already the best-covered area |
| payment | `/payment-confirm` | `webhooks/dodo.py`, `Backend/app/api/payments.py` | READY — verify these are live-mode, not test keys, before go-live |
| upgrade | `/upgrade` | payments endpoints above | READY |
| login | `Frontend/app/login`, `Frontend/app/auth` | Supabase auth (`lib/supabase.ts`) | READY — already real, not simulated |
| landing | `Frontend/app/marketing` (public site) | n/a (static/marketing) | READY |
| changed / initialize | onboarding-type states — no direct existing route | n/a | NEEDS BACKEND / UX decision |

## What this session actually did
1. Read the new design's own governance docs (`CLAUDE.md`, `baseline/CONNECT-STATUS.md`,
   `baseline/PRE-CONNECT-READINESS.md`, `baseline/PRE-LAUNCH-RELEASE.md`) — confirmed the file itself has
   zero real backend calls and is explicitly marked pre-connect / not production-ready by its own authors.
2. Inventoried the live backend (`Backend/main.py`, ~70 registered routes) and the live Next.js route tree
   (`Frontend/app/(dashboard)/*`, ~40 pages) — this backend is materially more built out than the new
   design's docs implied, which is good news for how much can be wired quickly.
3. Rebuilt `Frontend/app/(dashboard)/dashboard/page.tsx` in the new visual language, keeping/extending the
   real `/api/analytics/kpis` call and adding a real `/api/campaign/live` call, and replacing every
   fabricated static number that was in the previous version of this page (fake "42% neural load", fake
   "Algorithm Optimization" cards) with honest loading/unavailable states.
4. Produced this screen-by-screen map so the remaining 34 screens can be worked in priority order without
   re-discovering which backend routes already exist.

## Recommended next sequence
1. **READY screens first** (campaigns, strategy, intelligence, forecast, vision, chat, whatsapp,
   automation, memory, settings, payments/upgrade, login/landing) — backend already exists, this is UI
   porting work only. Largest, fastest wins.
2. **PARTIAL screens** (swot, crm, voc, transparency, admin) — confirm exactly what `Backend/app/api/endpoints.py`
   and `Backend/app/api/v1/*.py` already expose before deciding what's missing.
3. **NEEDS BACKEND screens** (ecosystem, opportunity/oppdetail, leads, customer, evolution, livestream,
   changed/initialize) — need a real endpoint + Supabase table defined before they can show anything but
   static UI; these should not ship claiming live data until that exists.
4. Before any deploy: confirm `payments.py` / `webhooks/dodo.py` are pointed at live (not sandbox) DODO
   credentials, and re-run the CRM/leads audit — the new design's frozen copy still claims two-way CRM
   sync that was never verified against real vendor credentials (`baseline/CONNECT-01-CRM.md`).
