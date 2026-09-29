# Architecture Snapshot

## Repository Map

227 modules, 2231 symbols, grouped by area. Every module is in `facts.jsonl`, or query_facts(kind="module").

| Area | Modules | Symbols | Languages |
|------|---------|---------|-----------|
| `Frontend` | 206 | 1254 | typescript |
| `Backend` | 15 | 923 | python |
| `.` | 1 | 18 | python |
| `src` | 1 | 16 | typescript |
| `test stack` | 1 | 14 | typescript |
| `perf` | 1 | 4 | typescript |
| `.workspace_tools` | 1 | 1 | python |
| `scripts` | 1 | 1 | python |

Largest modules:
- `Backend` — 389 symbols (python)
- `Backend/app/api/v1` — 165 symbols (python)
- `Frontend/.next/dev/server/chunks` — 114 symbols (typescript)
- `Frontend/.next/dev/server/chunks/ssr` — 114 symbols (typescript)
- `Backend/ml_infrastructure` — 76 symbols (python)
- `Backend/app/services` — 74 symbols (python)
- `Frontend/.next/server/chunks` — 69 symbols (typescript)
- `Frontend/.next/server/chunks/ssr` — 69 symbols (typescript)
- `Backend/app/engines` — 68 symbols (python)
- `Backend/app/skb` — 63 symbols (python)
- `Frontend/components/maa` — 43 symbols (typescript)
- `Frontend/components` — 36 symbols (typescript)
- `Frontend/app/(dashboard)/market-opportunity` — 34 symbols (typescript)
- `Frontend/lib` — 27 symbols (typescript)
- `Frontend/lib/skb` — 23 symbols (typescript)
- `Backend/app` — 22 symbols (python)
- `Frontend/app/(dashboard)/competitor-radar` — 20 symbols (typescript)
- `Backend/app/api` — 19 symbols (python)
- `Backend/ml_infrastructure/webhook_handlers` — 19 symbols (python)
- `Frontend/app/(dashboard)/campaigns` — 19 symbols (typescript)

## Extraction Quality

- Files parsed: **517** / 2759 seen (22 file(s) + 25 directory tree(s) skipped by ignore globs)
- Parse errors: 0

## Architecture Pattern

**Architecture pattern: nextjs** (confidence: 91%)

Recognised nextjs from directory names: 191 of 210 typescript modules classified — 93% of this repository's 227 modules. Of 352 imports between ordered layers, 186 run inward and 166 against it (53% obey the order); the 166 are reported separately below.

Layer mapping:
- module "Frontend/.next/dev/server/app/auth/callback" maps to layer "pages"
- module "Frontend/.next/dev/server/app/brand-dna" maps to layer "pages"
- module "Frontend/.next/dev/server/app/login" maps to layer "pages"
- module "Frontend/.next/dev/server/app/plan-selection" maps to layer "pages"
- module "Frontend/.next/dev/types" maps to layer "types"
- module "Frontend/.next/server/app/(dashboard)" maps to layer "pages"
- module "Frontend/.next/server/app/(dashboard)/action-table" maps to layer "pages"
- module "Frontend/.next/server/app/(dashboard)/admin" maps to layer "pages"
- module "Frontend/.next/server/app/(dashboard)/advanced-competitive-suite" maps to layer "pages"
- module "Frontend/.next/server/app/(dashboard)/archive" maps to layer "pages"
- module "Frontend/.next/server/app/(dashboard)/automation" maps to layer "pages"
- module "Frontend/.next/server/app/(dashboard)/baseline-snapshot" maps to layer "pages"
- … and 179 more (query_insights(explainer="layers") for all)

## How to Add a Feature

This code is laid out as **nextjs**. A dependency runs from an outer layer to an inner one, so a feature is built inward:

1. **pages** — e.g. `Frontend/.next/dev/server/app/auth/callback`
2. **components** — e.g. `Frontend/components`
3. **hooks** — e.g. `Frontend/hooks`
4. **lib, types** — e.g. `Frontend/lib`

## Entry Points

- **handler**: `Backend/app/api/v1/zone10_11.handle_whatsapp_reply_endpoint` (Backend/app/api/v1/zone10_11.py)
- **handler**: `Backend/app/engines/crm_engine.handle_deal_won` (Backend/app/engines/crm_engine.py)
- **handler**: `Backend/app/services/whatsapp_service.handle_whatsapp_reply` (Backend/app/services/whatsapp_service.py)
- **main**: `refresh_whatsapp_token.main` (refresh_whatsapp_token.py)
409 routes, 15 shown:
- **route** ALL `/api/webhooks/meta` (src/app/api/webhooks/meta/route.ts)
- **route** ALL `/api/zone/crm/connect/callback` (Frontend/app/api/zone/crm/connect/callback/route.ts)
- **route** ALL `/auth/callback` (Frontend/app/auth/callback/route.ts)
- **route** DELETE `/api/cache/clear` (Backend/main.py)
- **route** DELETE `/api/oauth/google/disconnect` (Backend/main.py)
- **route** DELETE `/api/oauth/{provider}/disconnect` (Backend/main.py)
- **route** DELETE `/api/user/delete-account` (Backend/main.py)
- **route** DELETE `/api/zone/landing-pages/{page_id}` (Backend/main.py)
- **route** GET `/Nvidia/campaigns` (Frontend/app/(dashboard)/Nvidia/campaigns/page.tsx)
- **route** GET `/Nvidia/intelligence` (Frontend/app/(dashboard)/Nvidia/intelligence/page.tsx)
- **route** GET `/Nvidia/market-opportunity` (Frontend/app/(dashboard)/Nvidia/market-opportunity/page.tsx)
- **route** GET `/Nvidia/strategy-engine` (Frontend/app/(dashboard)/Nvidia/strategy-engine/page.tsx)
- **route** GET `/Nvidia/the-war-room` (Frontend/app/(dashboard)/Nvidia/the-war-room/page.tsx)
- **route** GET `/Nvidia/vision-lab` (Frontend/app/(dashboard)/Nvidia/vision-lab/page.tsx)
- **route** GET `/[inspectionToken]` (Frontend/app/(dashboard)/[inspectionToken]/page.tsx)
- … and 394 more (query_facts(kind="route") for all)

## Routes

409 routes, grouped by path prefix. query_facts(kind="route") for all of them.

| Prefix | Routes | Methods | Example |
|--------|--------|---------|----------|
| `/api` | 287 | ALL, DELETE, GET, PATCH, POST | `/api/agent/reason` |
| `/auth` | 11 | ALL, GET | `/auth` |
| `/settings` | 11 | GET | `/settings` |
| `/Nvidia` | 6 | GET | `/Nvidia/campaigns` |
| `/webhooks` | 6 | GET, POST | `/webhooks/google/sync` |
| `/` | 4 | GET, POST | `/` |
| `/content` | 4 | POST | `/content` |
| `/health` | 4 | GET | `/health` |
| `/intelligence` | 3 | GET, POST | `/intelligence` |
| `/receiver` | 2 | GET, POST | `/receiver` |
| `/simulator` | 2 | GET | `/simulator` |
| `/strategy` | 2 | POST | `/strategy` |
| `/vision` | 2 | POST | `/vision` |
| `/[inspectionToken]` | 1 | GET | `/[inspectionToken]` |
| `/about` | 1 | GET | `/about` |
| `/action-table` | 1 | GET | `/action-table` |
| `/admin` | 1 | GET | `/admin` |
| `/advanced-competitive-suite` | 1 | GET | `/advanced-competitive-suite` |
| `/archive` | 1 | GET | `/archive` |
| `/audience` | 1 | GET | `/audience` |
| `/automation` | 1 | GET | `/automation` |
| `/baseline-snapshot` | 1 | GET | `/baseline-snapshot` |
| `/brand-dna` | 1 | GET | `/brand-dna` |
| `/campaigns` | 1 | GET | `/campaigns` |
| `/chat` | 1 | GET | `/chat` |
| `/coming-soon` | 1 | GET | `/coming-soon` |
| `/competitor-radar` | 1 | GET | `/competitor-radar` |
| `/content-calendar` | 1 | GET | `/content-calendar` |
| `/crm` | 1 | GET | `/crm` |
| `/customer-intelligence` | 1 | GET | `/customer-intelligence` |
| `/dashboard` | 1 | GET | `/dashboard` |
| `/design-system` | 1 | GET | `/design-system` |
| `/dominance` | 1 | GET | `/dominance` |
| `/ecosystem-connect` | 1 | GET | `/ecosystem-connect` |
| `/evolution` | 1 | GET | `/evolution` |
| `/execute` | 1 | POST | `/execute` |
| `/execution` | 1 | GET | `/execution` |
| `/forecast` | 1 | GET | `/forecast` |
| `/funnel` | 1 | GET | `/funnel` |
| `/generate-personas` | 1 | POST | `/generate-personas` |
| `/initialize` | 1 | GET | `/initialize` |
| `/kpi-matrix` | 1 | GET | `/kpi-matrix` |
| `/landing-pages` | 1 | GET | `/landing-pages` |
| `/leads` | 1 | GET | `/leads` |
| `/legal` | 1 | GET | `/legal/[doc]` |
| `/live-stream` | 1 | GET | `/live-stream` |
| `/login` | 1 | GET | `/login` |
| `/logs` | 1 | GET | `/logs` |
| `/market-opportunity` | 1 | GET | `/market-opportunity` |
| `/market-radar` | 1 | GET | `/market-radar` |
| `/marketing` | 1 | GET | `/marketing` |
| `/memory-archive` | 1 | GET | `/memory-archive/archive` |
| `/mission-logs` | 1 | GET | `/mission-logs` |
| `/navigation-hub` | 1 | GET | `/navigation-hub` |
| `/payment-confirm` | 1 | GET | `/payment-confirm` |
| `/pending-review` | 1 | GET | `/pending-review` |
| `/persona` | 1 | GET | `/persona/{brand_id}` |
| `/plan-selection` | 1 | GET | `/plan-selection` |
| `/predict` | 1 | POST | `/predict` |
| `/prediction-sim` | 1 | GET | `/prediction-sim` |

## Dependency Rules

72 internal module dependencies. The modules that reach furthest; traverse() or query_facts(kind="dependency") for the edges themselves.

| Module | Depends on |
|--------|------------|
| `Frontend/app/(dashboard)` | 6 modules |
| `Backend/app` | 5 modules |
| `Backend` | 4 modules |
| `Backend/app/api` | 3 modules |
| `.` | 2 modules |
| `Frontend/app` | 2 modules |
| `Frontend/app/(dashboard)/market-opportunity` | 2 modules |
| `Frontend/app/(dashboard)/settings` | 2 modules |
| `Backend/app/skb` | 1 modules |
| `Frontend` | 1 modules |
| `Frontend/app/(dashboard)/admin` | 1 modules |
| `Frontend/app/(dashboard)/archive` | 1 modules |
| `Frontend/app/(dashboard)/automation` | 1 modules |
| `Frontend/app/(dashboard)/campaigns` | 1 modules |
| `Frontend/app/(dashboard)/chat` | 1 modules |
| `Frontend/app/(dashboard)/competitor-radar` | 1 modules |
| `Frontend/app/(dashboard)/content-calendar` | 1 modules |
| `Frontend/app/(dashboard)/crm` | 1 modules |
| `Frontend/app/(dashboard)/customer-intelligence` | 1 modules |
| `Frontend/app/(dashboard)/design-system` | 1 modules |
| `Frontend/app/(dashboard)/evolution` | 1 modules |
| `Frontend/app/(dashboard)/forecast` | 1 modules |
| `Frontend/app/(dashboard)/intelligence` | 1 modules |
| `Frontend/app/(dashboard)/kpi-matrix` | 1 modules |
| `Frontend/app/(dashboard)/landing-pages` | 1 modules |
| `Frontend/app/(dashboard)/leads` | 1 modules |
| `Frontend/app/(dashboard)/live-stream` | 1 modules |
| `Frontend/app/(dashboard)/logs` | 1 modules |
| `Frontend/app/(dashboard)/sentiment` | 1 modules |
| `Frontend/app/(dashboard)/settings/activity` | 1 modules |
| `Frontend/app/(dashboard)/settings/automation` | 1 modules |
| `Frontend/app/(dashboard)/settings/security` | 1 modules |
| `Frontend/app/(dashboard)/strategy-engine` | 1 modules |
| `Frontend/app/(dashboard)/swot` | 1 modules |
| `Frontend/app/(dashboard)/the-war-room` | 1 modules |
| `Frontend/app/(dashboard)/upgrade` | 1 modules |
| `Frontend/app/(dashboard)/vision-lab` | 1 modules |
| `Frontend/app/(dashboard)/voice-of-customer` | 1 modules |
| `Frontend/app/(dashboard)/what-changed` | 1 modules |
| `Frontend/app/(dashboard)/whatsapp-inbox` | 1 modules |
| `Frontend/app/api/zone/crm/connect` | 1 modules |
| `Frontend/app/audience` | 1 modules |
| `Frontend/app/brand-dna` | 1 modules |
| `Frontend/app/ecosystem-connect` | 1 modules |
| `Frontend/app/initialize` | 1 modules |
| `Frontend/app/legal/[doc]` | 1 modules |
| `Frontend/app/login` | 1 modules |
| `Frontend/app/memory-archive` | 1 modules |
| `Frontend/app/payment-confirm` | 1 modules |
| `Frontend/app/plan-selection` | 1 modules |
| `Frontend/app/swot-workspace` | 1 modules |
| `Frontend/components` | 1 modules |
| `Frontend/components/brand` | 1 modules |
| `Frontend/lib` | 1 modules |

## Critical Modules

| Module | Fan-In | Fan-Out | Criticality |
|--------|--------|---------|-------------|
| `Frontend/components/maa` | 43 | 0 | high |
| `Frontend/app/(dashboard)` | 0 | 36 | high |
| `Frontend/lib/api` | 34 | 0 | high |
| `Backend/app/services` | 9 | 0 | medium |
| `Backend` | 0 | 8 | medium |
| `Frontend/hooks` | 8 | 0 | medium |
| `Backend/app` | 1 | 6 | medium |
| `Frontend/lib` | 5 | 1 | medium |
| `Frontend/app` | 0 | 5 | medium |
| `Frontend/app/(dashboard)/settings` | 0 | 5 | medium |

## Risk Zones

164 findings, the 25 most confident shown. query_insights() for all.

- **Cyclic dependency detected (2 modules)** (confidence: 100%): The following modules form a dependency cycle: Backend/app/engines -> Backend/app/services -> Backend/app/engines. This can cause initialization issues, make refactoring harder, and indicates tight coupling.
- **Cyclic dependency detected (2 modules)** (confidence: 100%): The following modules form a dependency cycle: Frontend/lib -> Frontend/lib/api -> Frontend/lib. This can cause initialization issues, make refactoring harder, and indicates tight coupling.
- **Layer violation: types -> pages (nextjs)** (confidence: 80%): Module "Frontend/.next/dev/types" (layer: types, level 0) imports module "Frontend/app" (layer: pages, level 3). Inner layers should not depend on outer layers.
- **Layer violation: types -> pages (nextjs)** (confidence: 80%): Module "Frontend/.next/dev/types" (layer: types, level 0) imports module "Frontend/app/(dashboard)" (layer: pages, level 3). Inner layers should not depend on outer layers.
- **Layer violation: types -> pages (nextjs)** (confidence: 80%): Module "Frontend/.next/dev/types" (layer: types, level 0) imports module "Frontend/app/(dashboard)/action-table" (layer: pages, level 3). Inner layers should not depend on outer layers.
- **Layer violation: types -> pages (nextjs)** (confidence: 80%): Module "Frontend/.next/dev/types" (layer: types, level 0) imports module "Frontend/app/(dashboard)/admin" (layer: pages, level 3). Inner layers should not depend on outer layers.
- **Layer violation: types -> pages (nextjs)** (confidence: 80%): Module "Frontend/.next/dev/types" (layer: types, level 0) imports module "Frontend/app/(dashboard)/advanced-competitive-suite" (layer: pages, level 3). Inner layers should not depend on outer layers.
- **Layer violation: types -> pages (nextjs)** (confidence: 80%): Module "Frontend/.next/dev/types" (layer: types, level 0) imports module "Frontend/app/(dashboard)/archive" (layer: pages, level 3). Inner layers should not depend on outer layers.
- **Layer violation: types -> pages (nextjs)** (confidence: 80%): Module "Frontend/.next/dev/types" (layer: types, level 0) imports module "Frontend/app/(dashboard)/automation" (layer: pages, level 3). Inner layers should not depend on outer layers.
- **Layer violation: types -> pages (nextjs)** (confidence: 80%): Module "Frontend/.next/dev/types" (layer: types, level 0) imports module "Frontend/app/(dashboard)/baseline-snapshot" (layer: pages, level 3). Inner layers should not depend on outer layers.
- **Layer violation: types -> pages (nextjs)** (confidence: 80%): Module "Frontend/.next/dev/types" (layer: types, level 0) imports module "Frontend/app/(dashboard)/campaigns" (layer: pages, level 3). Inner layers should not depend on outer layers.
- **Layer violation: types -> pages (nextjs)** (confidence: 80%): Module "Frontend/.next/dev/types" (layer: types, level 0) imports module "Frontend/app/(dashboard)/chat" (layer: pages, level 3). Inner layers should not depend on outer layers.
- **Layer violation: types -> pages (nextjs)** (confidence: 80%): Module "Frontend/.next/dev/types" (layer: types, level 0) imports module "Frontend/app/(dashboard)/competitor-radar" (layer: pages, level 3). Inner layers should not depend on outer layers.
- **Layer violation: types -> pages (nextjs)** (confidence: 80%): Module "Frontend/.next/dev/types" (layer: types, level 0) imports module "Frontend/app/(dashboard)/content-calendar" (layer: pages, level 3). Inner layers should not depend on outer layers.
- **Layer violation: types -> pages (nextjs)** (confidence: 80%): Module "Frontend/.next/dev/types" (layer: types, level 0) imports module "Frontend/app/(dashboard)/crm" (layer: pages, level 3). Inner layers should not depend on outer layers.
- **Layer violation: types -> pages (nextjs)** (confidence: 80%): Module "Frontend/.next/dev/types" (layer: types, level 0) imports module "Frontend/app/(dashboard)/customer-intelligence" (layer: pages, level 3). Inner layers should not depend on outer layers.
- **Layer violation: types -> pages (nextjs)** (confidence: 80%): Module "Frontend/.next/dev/types" (layer: types, level 0) imports module "Frontend/app/(dashboard)/dashboard" (layer: pages, level 3). Inner layers should not depend on outer layers.
- **Layer violation: types -> pages (nextjs)** (confidence: 80%): Module "Frontend/.next/dev/types" (layer: types, level 0) imports module "Frontend/app/(dashboard)/design-system" (layer: pages, level 3). Inner layers should not depend on outer layers.
- **Layer violation: types -> pages (nextjs)** (confidence: 80%): Module "Frontend/.next/dev/types" (layer: types, level 0) imports module "Frontend/app/(dashboard)/dominance" (layer: pages, level 3). Inner layers should not depend on outer layers.
- **Layer violation: types -> pages (nextjs)** (confidence: 80%): Module "Frontend/.next/dev/types" (layer: types, level 0) imports module "Frontend/app/(dashboard)/evolution" (layer: pages, level 3). Inner layers should not depend on outer layers.
- **Layer violation: types -> pages (nextjs)** (confidence: 80%): Module "Frontend/.next/dev/types" (layer: types, level 0) imports module "Frontend/app/(dashboard)/execution" (layer: pages, level 3). Inner layers should not depend on outer layers.
- **Layer violation: types -> pages (nextjs)** (confidence: 80%): Module "Frontend/.next/dev/types" (layer: types, level 0) imports module "Frontend/app/(dashboard)/forecast" (layer: pages, level 3). Inner layers should not depend on outer layers.
- **Layer violation: types -> pages (nextjs)** (confidence: 80%): Module "Frontend/.next/dev/types" (layer: types, level 0) imports module "Frontend/app/(dashboard)/funnel" (layer: pages, level 3). Inner layers should not depend on outer layers.
- **Layer violation: types -> pages (nextjs)** (confidence: 80%): Module "Frontend/.next/dev/types" (layer: types, level 0) imports module "Frontend/app/(dashboard)/intelligence" (layer: pages, level 3). Inner layers should not depend on outer layers.
- **Layer violation: types -> pages (nextjs)** (confidence: 80%): Module "Frontend/.next/dev/types" (layer: types, level 0) imports module "Frontend/app/(dashboard)/kpi-matrix" (layer: pages, level 3). Inner layers should not depend on outer layers.

---

*Generated at 2026-09-27T00:40:56Z in 2m30.5634409s. 5468 facts, 328 insights.*
