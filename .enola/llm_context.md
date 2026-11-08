# Architecture Snapshot

## Repository Map

1306 modules, 13873 symbols, grouped by area. Every module is in `facts.jsonl`, or query_facts(kind="module").

| Area | Modules | Symbols | Languages |
|------|---------|---------|-----------|
| `.claude` | 1071 | 11386 | python, typescript |
| `Frontend` | 214 | 1307 | typescript |
| `Backend` | 15 | 1126 | python |
| `.` | 1 | 18 | python |
| `src` | 1 | 16 | typescript |
| `test stack` | 1 | 14 | typescript |
| `perf` | 1 | 4 | typescript |
| `.workspace_tools` | 1 | 1 | python |
| `scripts` | 1 | 1 | python |

Largest modules:
- `.claude/worktrees/maa-os-implementation-1c63fe/Backend` — 413 symbols (python)
- `.claude/worktrees/agent-a26bfb72b92b58c97/Backend` — 400 symbols (python)
- `.claude/worktrees/agent-a76e7ac7f820c3471/Backend` — 400 symbols (python)
- `.claude/worktrees/agent-a8ad34ac9ffe6891d/Backend` — 400 symbols (python)
- `.claude/worktrees/signup-flow-brand-dna-debug-be326f/Backend` — 344 symbols (python)
- `Backend` — 340 symbols (python)
- `.claude/worktrees/maa-os-implementation-1c63fe/Backend/app/services` — 335 symbols (python)
- `.claude/worktrees/signup-flow-brand-dna-debug-be326f/Backend/app/services` — 251 symbols (python)
- `Backend/app/services` — 251 symbols (python)
- `.claude/worktrees/agent-a26bfb72b92b58c97/Backend/app/services` — 213 symbols (python)
- `.claude/worktrees/agent-a76e7ac7f820c3471/Backend/app/services` — 213 symbols (python)
- `.claude/worktrees/agent-a8ad34ac9ffe6891d/Backend/app/services` — 213 symbols (python)
- `.claude/worktrees/agent-a26bfb72b92b58c97/Backend/app/api/v1` — 165 symbols (python)
- `.claude/worktrees/agent-a76e7ac7f820c3471/Backend/app/api/v1` — 165 symbols (python)
- `.claude/worktrees/agent-a8ad34ac9ffe6891d/Backend/app/api/v1` — 165 symbols (python)
- `.claude/worktrees/maa-os-implementation-1c63fe/Backend/app/api/v1` — 165 symbols (python)
- `.claude/worktrees/signup-flow-brand-dna-debug-be326f/Backend/app/api/v1` — 165 symbols (python)
- `Backend/app/api/v1` — 165 symbols (python)
- `.claude/worktrees/agent-a26bfb72b92b58c97/Frontend/.next/dev/server/chunks/ssr` — 114 symbols (typescript)
- `Frontend/.next/dev/server/chunks` — 114 symbols (typescript)

## Extraction Quality

- Files parsed: **2864** / 15398 seen (253 file(s) + 43 directory tree(s) skipped by ignore globs)
- Parse errors: 0

## Architecture Pattern

**Architecture pattern: nextjs** (confidence: 92%)

Recognised nextjs from directory names: 1113 of 1204 typescript modules classified — 92% of this repository's 1306 modules. Of 389 imports between ordered layers, 223 run inward and 166 against it (57% obey the order); the 166 are reported separately below.

Layer mapping:
- module ".claude/worktrees/agent-a26bfb72b92b58c97/Frontend/.next/dev/server/app/auth/confirm" maps to layer "pages"
- module ".claude/worktrees/agent-a26bfb72b92b58c97/Frontend/.next/dev/types" maps to layer "types"
- module ".claude/worktrees/agent-a26bfb72b92b58c97/Frontend/.next/server/app/(dashboard)" maps to layer "pages"
- module ".claude/worktrees/agent-a26bfb72b92b58c97/Frontend/.next/server/app/(dashboard)/Nvidia/campaigns" maps to layer "pages"
- module ".claude/worktrees/agent-a26bfb72b92b58c97/Frontend/.next/server/app/(dashboard)/Nvidia/intelligence" maps to layer "pages"
- module ".claude/worktrees/agent-a26bfb72b92b58c97/Frontend/.next/server/app/(dashboard)/Nvidia/market-opportunity" maps to layer "pages"
- module ".claude/worktrees/agent-a26bfb72b92b58c97/Frontend/.next/server/app/(dashboard)/Nvidia/strategy-engine" maps to layer "pages"
- module ".claude/worktrees/agent-a26bfb72b92b58c97/Frontend/.next/server/app/(dashboard)/Nvidia/the-war-room" maps to layer "pages"
- module ".claude/worktrees/agent-a26bfb72b92b58c97/Frontend/.next/server/app/(dashboard)/Nvidia/vision-lab" maps to layer "pages"
- module ".claude/worktrees/agent-a26bfb72b92b58c97/Frontend/.next/server/app/(dashboard)/[inspectionToken]" maps to layer "pages"
- module ".claude/worktrees/agent-a26bfb72b92b58c97/Frontend/.next/server/app/(dashboard)/action-table" maps to layer "pages"
- module ".claude/worktrees/agent-a26bfb72b92b58c97/Frontend/.next/server/app/(dashboard)/admin" maps to layer "pages"
- … and 1101 more (query_insights(explainer="layers") for all)

## How to Add a Feature

This code is laid out as **nextjs**. A dependency runs from an outer layer to an inner one, so a feature is built inward:

1. **pages** — e.g. `.claude/worktrees/agent-a26bfb72b92b58c97/Frontend/.next/dev/server/app/auth/confirm`
2. **components** — e.g. `.claude/worktrees/agent-a26bfb72b92b58c97/Frontend/components`
3. **hooks** — e.g. `.claude/worktrees/agent-a26bfb72b92b58c97/Frontend/hooks`
4. **lib, types** — e.g. `.claude/worktrees/agent-a26bfb72b92b58c97/Frontend/lib`

## Entry Points

26 handlers, 15 shown:
- **handler**: `.claude/worktrees/agent-a26bfb72b92b58c97/Backend/app/api/v1/zone10_11.handle_whatsapp_reply_endpoint` (.claude/worktrees/agent-a26bfb72b92b58c97/Backend/app/api/v1/zone10_11.py)
- **handler**: `.claude/worktrees/agent-a26bfb72b92b58c97/Backend/app/engines/crm_engine.handle_deal_won` (.claude/worktrees/agent-a26bfb72b92b58c97/Backend/app/engines/crm_engine.py)
- **handler**: `.claude/worktrees/agent-a26bfb72b92b58c97/Backend/app/services/access.reserve_usage` (.claude/worktrees/agent-a26bfb72b92b58c97/Backend/app/services/access.py)
- **handler**: `.claude/worktrees/agent-a26bfb72b92b58c97/Backend/app/services/whatsapp_service.handle_whatsapp_reply` (.claude/worktrees/agent-a26bfb72b92b58c97/Backend/app/services/whatsapp_service.py)
- **handler**: `.claude/worktrees/agent-a76e7ac7f820c3471/Backend/app/api/v1/zone10_11.handle_whatsapp_reply_endpoint` (.claude/worktrees/agent-a76e7ac7f820c3471/Backend/app/api/v1/zone10_11.py)
- **handler**: `.claude/worktrees/agent-a76e7ac7f820c3471/Backend/app/engines/crm_engine.handle_deal_won` (.claude/worktrees/agent-a76e7ac7f820c3471/Backend/app/engines/crm_engine.py)
- **handler**: `.claude/worktrees/agent-a76e7ac7f820c3471/Backend/app/services/access.reserve_usage` (.claude/worktrees/agent-a76e7ac7f820c3471/Backend/app/services/access.py)
- **handler**: `.claude/worktrees/agent-a76e7ac7f820c3471/Backend/app/services/whatsapp_service.handle_whatsapp_reply` (.claude/worktrees/agent-a76e7ac7f820c3471/Backend/app/services/whatsapp_service.py)
- **handler**: `.claude/worktrees/agent-a8ad34ac9ffe6891d/Backend/app/api/v1/zone10_11.handle_whatsapp_reply_endpoint` (.claude/worktrees/agent-a8ad34ac9ffe6891d/Backend/app/api/v1/zone10_11.py)
- **handler**: `.claude/worktrees/agent-a8ad34ac9ffe6891d/Backend/app/engines/crm_engine.handle_deal_won` (.claude/worktrees/agent-a8ad34ac9ffe6891d/Backend/app/engines/crm_engine.py)
- **handler**: `.claude/worktrees/agent-a8ad34ac9ffe6891d/Backend/app/services/access.reserve_usage` (.claude/worktrees/agent-a8ad34ac9ffe6891d/Backend/app/services/access.py)
- **handler**: `.claude/worktrees/agent-a8ad34ac9ffe6891d/Backend/app/services/whatsapp_service.handle_whatsapp_reply` (.claude/worktrees/agent-a8ad34ac9ffe6891d/Backend/app/services/whatsapp_service.py)
- **handler**: `.claude/worktrees/maa-os-implementation-1c63fe/Backend/app/api/v1/zone10_11.handle_whatsapp_reply_endpoint` (.claude/worktrees/maa-os-implementation-1c63fe/Backend/app/api/v1/zone10_11.py)
- **handler**: `.claude/worktrees/maa-os-implementation-1c63fe/Backend/app/engines/crm_engine.handle_deal_won` (.claude/worktrees/maa-os-implementation-1c63fe/Backend/app/engines/crm_engine.py)
- **handler**: `.claude/worktrees/maa-os-implementation-1c63fe/Backend/app/services/access.reserve_usage` (.claude/worktrees/maa-os-implementation-1c63fe/Backend/app/services/access.py)
- … and 11 more (query_facts(kind="route") for all)
- **main**: `.claude/worktrees/agent-a26bfb72b92b58c97/refresh_whatsapp_token.main` (.claude/worktrees/agent-a26bfb72b92b58c97/refresh_whatsapp_token.py)
- **main**: `.claude/worktrees/agent-a76e7ac7f820c3471/refresh_whatsapp_token.main` (.claude/worktrees/agent-a76e7ac7f820c3471/refresh_whatsapp_token.py)
- **main**: `.claude/worktrees/agent-a8ad34ac9ffe6891d/refresh_whatsapp_token.main` (.claude/worktrees/agent-a8ad34ac9ffe6891d/refresh_whatsapp_token.py)
- **main**: `.claude/worktrees/maa-os-implementation-1c63fe/refresh_whatsapp_token.main` (.claude/worktrees/maa-os-implementation-1c63fe/refresh_whatsapp_token.py)
- **main**: `.claude/worktrees/maa-os-implementation-1c63fe/scripts/telegram_setup.main` (.claude/worktrees/maa-os-implementation-1c63fe/scripts/telegram_setup.py)
- **main**: `.claude/worktrees/maa-os-implementation-1c63fe/scripts/verified_claims.main` (.claude/worktrees/maa-os-implementation-1c63fe/scripts/verified_claims.py)
- **main**: `.claude/worktrees/signup-flow-brand-dna-debug-be326f/refresh_whatsapp_token.main` (.claude/worktrees/signup-flow-brand-dna-debug-be326f/refresh_whatsapp_token.py)
- **main**: `refresh_whatsapp_token.main` (refresh_whatsapp_token.py)
2528 routes, 15 shown:
- **route** ALL `/api/webhooks/meta` (.claude/worktrees/agent-a26bfb72b92b58c97/src/app/api/webhooks/meta/route.ts)
- **route** ALL `/api/webhooks/meta` (.claude/worktrees/agent-a76e7ac7f820c3471/src/app/api/webhooks/meta/route.ts)
- **route** ALL `/api/webhooks/meta` (.claude/worktrees/agent-a8ad34ac9ffe6891d/src/app/api/webhooks/meta/route.ts)
- **route** ALL `/api/webhooks/meta` (.claude/worktrees/maa-os-implementation-1c63fe/src/app/api/webhooks/meta/route.ts)
- **route** ALL `/api/webhooks/meta` (.claude/worktrees/signup-flow-brand-dna-debug-be326f/src/app/api/webhooks/meta/route.ts)
- **route** ALL `/api/webhooks/meta` (src/app/api/webhooks/meta/route.ts)
- **route** ALL `/api/zone/crm/connect/callback` (.claude/worktrees/agent-a26bfb72b92b58c97/Frontend/app/api/zone/crm/connect/callback/route.ts)
- **route** ALL `/api/zone/crm/connect/callback` (.claude/worktrees/agent-a76e7ac7f820c3471/Frontend/app/api/zone/crm/connect/callback/route.ts)
- **route** ALL `/api/zone/crm/connect/callback` (.claude/worktrees/agent-a8ad34ac9ffe6891d/Frontend/app/api/zone/crm/connect/callback/route.ts)
- **route** ALL `/api/zone/crm/connect/callback` (.claude/worktrees/maa-os-implementation-1c63fe/Frontend/app/api/zone/crm/connect/callback/route.ts)
- **route** ALL `/api/zone/crm/connect/callback` (.claude/worktrees/signup-flow-brand-dna-debug-be326f/Frontend/app/api/zone/crm/connect/callback/route.ts)
- **route** ALL `/api/zone/crm/connect/callback` (Frontend/app/api/zone/crm/connect/callback/route.ts)
- **route** ALL `/auth/callback` (.claude/worktrees/agent-a26bfb72b92b58c97/Frontend/app/auth/callback/route.ts)
- **route** ALL `/auth/callback` (.claude/worktrees/agent-a76e7ac7f820c3471/Frontend/app/auth/callback/route.ts)
- **route** ALL `/auth/callback` (.claude/worktrees/agent-a8ad34ac9ffe6891d/Frontend/app/auth/callback/route.ts)
- … and 2513 more (query_facts(kind="route") for all)

## Routes

2528 routes, grouped by path prefix. query_facts(kind="route") for all of them.

| Prefix | Routes | Methods | Example |
|--------|--------|---------|----------|
| `/api` | 1618 | ALL, DELETE, GET, PATCH, POST, PUT | `/api/account/bootstrap` |
| `/auth` | 68 | ALL, GET | `/auth` |
| `/settings` | 66 | GET | `/settings` |
| `/leads` | 51 | GET, POST | `/leads` |
| `/webhooks` | 37 | GET, POST | `/webhooks/google/sync` |
| `/Nvidia` | 36 | GET | `/Nvidia/campaigns` |
| `/crm` | 36 | GET, POST | `/crm` |
| `/health` | 29 | GET | `/health` |
| `/landing-pages` | 26 | GET, PATCH, POST | `/landing-pages` |
| `/` | 24 | GET, POST | `/` |
| `/content` | 24 | POST | `/content` |
| `/rlhf` | 20 | GET, POST | `/rlhf/calibrate` |
| `/intelligence` | 18 | GET, POST | `/intelligence` |
| `/receiver` | 12 | GET, POST | `/receiver` |
| `/simulator` | 12 | GET | `/simulator` |
| `/strategy` | 12 | POST | `/strategy` |
| `/vision` | 12 | POST | `/vision` |
| `/revenue` | 11 | GET | `/revenue` |
| `/deals` | 10 | PATCH, POST | `/deals` |
| `/[inspectionToken]` | 6 | GET | `/[inspectionToken]` |
| `/about` | 6 | GET | `/about` |
| `/action-table` | 6 | GET | `/action-table` |
| `/admin` | 6 | GET | `/admin` |
| `/advanced-competitive-suite` | 6 | GET | `/advanced-competitive-suite` |
| `/archive` | 6 | GET | `/archive` |
| `/audience` | 6 | GET | `/audience` |
| `/automation` | 6 | GET | `/automation` |
| `/baseline-snapshot` | 6 | GET | `/baseline-snapshot` |
| `/brand-dna` | 6 | GET | `/brand-dna` |
| `/campaigns` | 6 | GET | `/campaigns` |
| `/chat` | 6 | GET | `/chat` |
| `/coming-soon` | 6 | GET | `/coming-soon` |
| `/competitor-radar` | 6 | GET | `/competitor-radar` |
| `/content-calendar` | 6 | GET | `/content-calendar` |
| `/customer-intelligence` | 6 | GET | `/customer-intelligence` |
| `/dashboard` | 6 | GET | `/dashboard` |
| `/design-system` | 6 | GET | `/design-system` |
| `/dominance` | 6 | GET | `/dominance` |
| `/ecosystem-connect` | 6 | GET | `/ecosystem-connect` |
| `/evolution` | 6 | GET | `/evolution` |
| `/execute` | 6 | POST | `/execute` |
| `/execution` | 6 | GET | `/execution` |
| `/forecast` | 6 | GET | `/forecast` |
| `/forgot-password` | 6 | GET | `/forgot-password` |
| `/funnel` | 6 | GET | `/funnel` |
| `/generate-personas` | 6 | POST | `/generate-personas` |
| `/initialize` | 6 | GET | `/initialize` |
| `/kpi-matrix` | 6 | GET | `/kpi-matrix` |
| `/legal` | 6 | GET | `/legal/[doc]` |
| `/live-stream` | 6 | GET | `/live-stream` |
| `/login` | 6 | GET | `/login` |
| `/logs` | 6 | GET | `/logs` |
| `/market-opportunity` | 6 | GET | `/market-opportunity` |
| `/market-radar` | 6 | GET | `/market-radar` |
| `/marketing` | 6 | GET | `/marketing` |
| `/memory-archive` | 6 | GET | `/memory-archive/archive` |
| `/mission-logs` | 6 | GET | `/mission-logs` |
| `/navigation-hub` | 6 | GET | `/navigation-hub` |
| `/payment-confirm` | 6 | GET | `/payment-confirm` |
| `/pending-review` | 6 | GET | `/pending-review` |

## Dependency Rules

206 internal module dependencies. The modules that reach furthest; traverse() or query_facts(kind="dependency") for the edges themselves.

| Module | Depends on |
|--------|------------|
| `.claude/worktrees/maa-os-implementation-1c63fe/Backend/app` | 8 modules |
| `.claude/worktrees/agent-a26bfb72b92b58c97/Backend/app` | 7 modules |
| `.claude/worktrees/agent-a76e7ac7f820c3471/Backend/app` | 7 modules |
| `.claude/worktrees/agent-a8ad34ac9ffe6891d/Backend/app` | 7 modules |
| `.claude/worktrees/signup-flow-brand-dna-debug-be326f/Backend/app` | 7 modules |
| `Backend/app` | 6 modules |
| `Frontend/app/(dashboard)` | 6 modules |
| `.claude/worktrees/agent-a26bfb72b92b58c97/Backend` | 5 modules |
| `.claude/worktrees/agent-a76e7ac7f820c3471/Backend` | 5 modules |
| `.claude/worktrees/agent-a8ad34ac9ffe6891d/Backend` | 5 modules |
| `.claude/worktrees/maa-os-implementation-1c63fe/Backend` | 5 modules |
| `.claude/worktrees/maa-os-implementation-1c63fe/Backend/app/api` | 5 modules |
| `.` | 4 modules |
| `.claude/worktrees/agent-a26bfb72b92b58c97/Backend/app/api` | 4 modules |
| `.claude/worktrees/agent-a76e7ac7f820c3471/Backend/app/api` | 4 modules |
| `.claude/worktrees/agent-a8ad34ac9ffe6891d/Backend/app/api` | 4 modules |
| `.claude/worktrees/signup-flow-brand-dna-debug-be326f/Backend/app/api` | 4 modules |
| `Backend/app/api` | 4 modules |
| `Frontend/app/(dashboard)/settings` | 4 modules |
| `.claude/worktrees/signup-flow-brand-dna-debug-be326f` | 3 modules |
| `.claude/worktrees/signup-flow-brand-dna-debug-be326f/Backend` | 3 modules |
| `Backend` | 3 modules |
| `Frontend/app` | 3 modules |
| `.claude/worktrees/maa-os-implementation-1c63fe` | 2 modules |
| `Frontend` | 2 modules |
| `Frontend/app/(dashboard)/market-opportunity` | 2 modules |
| `Frontend/components` | 2 modules |
| `.claude/worktrees/agent-a26bfb72b92b58c97` | 1 modules |
| `.claude/worktrees/agent-a26bfb72b92b58c97/Backend/app/api/webhooks` | 1 modules |
| `.claude/worktrees/agent-a26bfb72b92b58c97/Backend/app/core` | 1 modules |
| `.claude/worktrees/agent-a26bfb72b92b58c97/Backend/app/services` | 1 modules |
| `.claude/worktrees/agent-a26bfb72b92b58c97/Backend/app/skb` | 1 modules |
| `.claude/worktrees/agent-a26bfb72b92b58c97/Frontend` | 1 modules |
| `.claude/worktrees/agent-a26bfb72b92b58c97/Frontend/app` | 1 modules |
| `.claude/worktrees/agent-a76e7ac7f820c3471` | 1 modules |
| `.claude/worktrees/agent-a76e7ac7f820c3471/Backend/app/api/webhooks` | 1 modules |
| `.claude/worktrees/agent-a76e7ac7f820c3471/Backend/app/core` | 1 modules |
| `.claude/worktrees/agent-a76e7ac7f820c3471/Backend/app/services` | 1 modules |
| `.claude/worktrees/agent-a76e7ac7f820c3471/Backend/app/skb` | 1 modules |
| `.claude/worktrees/agent-a76e7ac7f820c3471/Frontend` | 1 modules |
| `.claude/worktrees/agent-a76e7ac7f820c3471/Frontend/app` | 1 modules |
| `.claude/worktrees/agent-a8ad34ac9ffe6891d` | 1 modules |
| `.claude/worktrees/agent-a8ad34ac9ffe6891d/Backend/app/api/webhooks` | 1 modules |
| `.claude/worktrees/agent-a8ad34ac9ffe6891d/Backend/app/core` | 1 modules |
| `.claude/worktrees/agent-a8ad34ac9ffe6891d/Backend/app/services` | 1 modules |
| `.claude/worktrees/agent-a8ad34ac9ffe6891d/Backend/app/skb` | 1 modules |
| `.claude/worktrees/agent-a8ad34ac9ffe6891d/Frontend` | 1 modules |
| `.claude/worktrees/agent-a8ad34ac9ffe6891d/Frontend/app` | 1 modules |
| `.claude/worktrees/maa-os-implementation-1c63fe/Backend/app/api/webhooks` | 1 modules |
| `.claude/worktrees/maa-os-implementation-1c63fe/Backend/app/core` | 1 modules |
| `.claude/worktrees/maa-os-implementation-1c63fe/Backend/app/services` | 1 modules |
| `.claude/worktrees/maa-os-implementation-1c63fe/Backend/app/skb` | 1 modules |
| `.claude/worktrees/maa-os-implementation-1c63fe/Frontend` | 1 modules |
| `.claude/worktrees/maa-os-implementation-1c63fe/Frontend/app` | 1 modules |
| `.claude/worktrees/maa-os-implementation-1c63fe/scripts` | 1 modules |
| `.claude/worktrees/signup-flow-brand-dna-debug-be326f/Backend/app/api/webhooks` | 1 modules |
| `.claude/worktrees/signup-flow-brand-dna-debug-be326f/Backend/app/core` | 1 modules |
| `.claude/worktrees/signup-flow-brand-dna-debug-be326f/Backend/app/services` | 1 modules |
| `.claude/worktrees/signup-flow-brand-dna-debug-be326f/Backend/app/skb` | 1 modules |
| `.claude/worktrees/signup-flow-brand-dna-debug-be326f/Frontend` | 1 modules |

## Critical Modules

| Module | Fan-In | Fan-Out | Criticality |
|--------|--------|---------|-------------|
| `Backend/app/services` | 233 | 8 | high |
| `Frontend/components/maa` | 48 | 0 | high |
| `Frontend/app/(dashboard)` | 0 | 40 | high |
| `Frontend/lib/api` | 40 | 0 | high |
| `.claude/worktrees/maa-os-implementation-1c63fe/Backend` | 0 | 34 | high |
| `Backend/app` | 21 | 6 | high |
| `Backend/app/api` | 11 | 16 | high |
| `.claude/worktrees/agent-a26bfb72b92b58c97/Backend` | 0 | 24 | high |
| `.claude/worktrees/agent-a76e7ac7f820c3471/Backend` | 0 | 24 | high |
| `.claude/worktrees/agent-a8ad34ac9ffe6891d/Backend` | 0 | 24 | high |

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

*Generated at 2026-11-08T11:52:59Z in 8m15.0755505s. 34167 facts, 368 insights.*
