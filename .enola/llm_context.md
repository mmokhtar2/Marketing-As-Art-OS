# Architecture Snapshot

## Repository Map

1169 modules, 11849 symbols, grouped by area. Every module is in `facts.jsonl`, or query_facts(kind="module").

| Area | Modules | Symbols | Languages |
|------|---------|---------|-----------|
| `.claude` | 934 | 9364 | python, typescript |
| `Frontend` | 214 | 1307 | typescript |
| `Backend` | 15 | 1124 | python |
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
- `Backend` — 338 symbols (python)
- `.claude/worktrees/maa-os-implementation-1c63fe/Backend/app/services` — 335 symbols (python)
- `Backend/app/services` — 251 symbols (python)
- `.claude/worktrees/agent-a26bfb72b92b58c97/Backend/app/services` — 213 symbols (python)
- `.claude/worktrees/agent-a76e7ac7f820c3471/Backend/app/services` — 213 symbols (python)
- `.claude/worktrees/agent-a8ad34ac9ffe6891d/Backend/app/services` — 213 symbols (python)
- `.claude/worktrees/agent-a26bfb72b92b58c97/Backend/app/api/v1` — 165 symbols (python)
- `.claude/worktrees/agent-a76e7ac7f820c3471/Backend/app/api/v1` — 165 symbols (python)
- `.claude/worktrees/agent-a8ad34ac9ffe6891d/Backend/app/api/v1` — 165 symbols (python)
- `.claude/worktrees/maa-os-implementation-1c63fe/Backend/app/api/v1` — 165 symbols (python)
- `Backend/app/api/v1` — 165 symbols (python)
- `.claude/worktrees/agent-a26bfb72b92b58c97/Frontend/.next/dev/server/chunks/ssr` — 114 symbols (typescript)
- `Frontend/.next/dev/server/chunks` — 114 symbols (typescript)
- `Frontend/.next/dev/server/chunks/ssr` — 114 symbols (typescript)
- `.claude/worktrees/maa-os-implementation-1c63fe/Backend/app/api` — 89 symbols (python)
- `Backend/app/api` — 88 symbols (python)

## Extraction Quality

- Files parsed: **2493** / 14718 seen (213 file(s) + 42 directory tree(s) skipped by ignore globs)
- Parse errors: 0

## Architecture Pattern

**Architecture pattern: nextjs** (confidence: 93%)

Recognised nextjs from directory names: 1004 of 1084 typescript modules classified — 93% of this repository's 1169 modules. Of 389 imports between ordered layers, 223 run inward and 166 against it (57% obey the order); the 166 are reported separately below.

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
- … and 992 more (query_insights(explainer="layers") for all)

## How to Add a Feature

This code is laid out as **nextjs**. A dependency runs from an outer layer to an inner one, so a feature is built inward:

1. **pages** — e.g. `.claude/worktrees/agent-a26bfb72b92b58c97/Frontend/.next/dev/server/app/auth/confirm`
2. **components** — e.g. `.claude/worktrees/agent-a26bfb72b92b58c97/Frontend/components`
3. **hooks** — e.g. `.claude/worktrees/agent-a26bfb72b92b58c97/Frontend/hooks`
4. **lib, types** — e.g. `.claude/worktrees/agent-a26bfb72b92b58c97/Frontend/lib`

## Entry Points

22 handlers, 15 shown:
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
- … and 7 more (query_facts(kind="route") for all)
- **main**: `.claude/worktrees/agent-a26bfb72b92b58c97/refresh_whatsapp_token.main` (.claude/worktrees/agent-a26bfb72b92b58c97/refresh_whatsapp_token.py)
- **main**: `.claude/worktrees/agent-a76e7ac7f820c3471/refresh_whatsapp_token.main` (.claude/worktrees/agent-a76e7ac7f820c3471/refresh_whatsapp_token.py)
- **main**: `.claude/worktrees/agent-a8ad34ac9ffe6891d/refresh_whatsapp_token.main` (.claude/worktrees/agent-a8ad34ac9ffe6891d/refresh_whatsapp_token.py)
- **main**: `.claude/worktrees/maa-os-implementation-1c63fe/refresh_whatsapp_token.main` (.claude/worktrees/maa-os-implementation-1c63fe/refresh_whatsapp_token.py)
- **main**: `.claude/worktrees/maa-os-implementation-1c63fe/scripts/telegram_setup.main` (.claude/worktrees/maa-os-implementation-1c63fe/scripts/telegram_setup.py)
- **main**: `.claude/worktrees/maa-os-implementation-1c63fe/scripts/verified_claims.main` (.claude/worktrees/maa-os-implementation-1c63fe/scripts/verified_claims.py)
- **main**: `refresh_whatsapp_token.main` (refresh_whatsapp_token.py)
2120 routes, 15 shown:
- **route** ALL `/api/webhooks/meta` (.claude/worktrees/agent-a26bfb72b92b58c97/src/app/api/webhooks/meta/route.ts)
- **route** ALL `/api/webhooks/meta` (.claude/worktrees/agent-a76e7ac7f820c3471/src/app/api/webhooks/meta/route.ts)
- **route** ALL `/api/webhooks/meta` (.claude/worktrees/agent-a8ad34ac9ffe6891d/src/app/api/webhooks/meta/route.ts)
- **route** ALL `/api/webhooks/meta` (.claude/worktrees/maa-os-implementation-1c63fe/src/app/api/webhooks/meta/route.ts)
- **route** ALL `/api/webhooks/meta` (src/app/api/webhooks/meta/route.ts)
- **route** ALL `/api/zone/crm/connect/callback` (.claude/worktrees/agent-a26bfb72b92b58c97/Frontend/app/api/zone/crm/connect/callback/route.ts)
- **route** ALL `/api/zone/crm/connect/callback` (.claude/worktrees/agent-a76e7ac7f820c3471/Frontend/app/api/zone/crm/connect/callback/route.ts)
- **route** ALL `/api/zone/crm/connect/callback` (.claude/worktrees/agent-a8ad34ac9ffe6891d/Frontend/app/api/zone/crm/connect/callback/route.ts)
- **route** ALL `/api/zone/crm/connect/callback` (.claude/worktrees/maa-os-implementation-1c63fe/Frontend/app/api/zone/crm/connect/callback/route.ts)
- **route** ALL `/api/zone/crm/connect/callback` (Frontend/app/api/zone/crm/connect/callback/route.ts)
- **route** ALL `/auth/callback` (.claude/worktrees/agent-a26bfb72b92b58c97/Frontend/app/auth/callback/route.ts)
- **route** ALL `/auth/callback` (.claude/worktrees/agent-a76e7ac7f820c3471/Frontend/app/auth/callback/route.ts)
- **route** ALL `/auth/callback` (.claude/worktrees/agent-a8ad34ac9ffe6891d/Frontend/app/auth/callback/route.ts)
- **route** ALL `/auth/callback` (.claude/worktrees/maa-os-implementation-1c63fe/Frontend/app/auth/callback/route.ts)
- **route** ALL `/auth/callback` (Frontend/app/auth/callback/route.ts)
- … and 2105 more (query_facts(kind="route") for all)

## Routes

2120 routes, grouped by path prefix. query_facts(kind="route") for all of them.

| Prefix | Routes | Methods | Example |
|--------|--------|---------|----------|
| `/api` | 1370 | ALL, DELETE, GET, PATCH, POST, PUT | `/api/account/bootstrap` |
| `/auth` | 57 | ALL, GET | `/auth` |
| `/settings` | 55 | GET | `/settings` |
| `/leads` | 41 | GET, POST | `/leads` |
| `/webhooks` | 31 | GET, POST | `/webhooks/google/sync` |
| `/Nvidia` | 30 | GET | `/Nvidia/campaigns` |
| `/crm` | 29 | GET, POST | `/crm` |
| `/health` | 24 | GET | `/health` |
| `/landing-pages` | 21 | GET, PATCH, POST | `/landing-pages` |
| `/` | 20 | GET, POST | `/` |
| `/content` | 20 | POST | `/content` |
| `/rlhf` | 16 | GET, POST | `/rlhf/calibrate` |
| `/intelligence` | 15 | GET, POST | `/intelligence` |
| `/receiver` | 10 | GET, POST | `/receiver` |
| `/simulator` | 10 | GET | `/simulator` |
| `/strategy` | 10 | POST | `/strategy` |
| `/vision` | 10 | POST | `/vision` |
| `/revenue` | 9 | GET | `/revenue` |
| `/deals` | 8 | PATCH, POST | `/deals` |
| `/[inspectionToken]` | 5 | GET | `/[inspectionToken]` |
| `/about` | 5 | GET | `/about` |
| `/action-table` | 5 | GET | `/action-table` |
| `/admin` | 5 | GET | `/admin` |
| `/advanced-competitive-suite` | 5 | GET | `/advanced-competitive-suite` |
| `/archive` | 5 | GET | `/archive` |
| `/audience` | 5 | GET | `/audience` |
| `/automation` | 5 | GET | `/automation` |
| `/baseline-snapshot` | 5 | GET | `/baseline-snapshot` |
| `/brand-dna` | 5 | GET | `/brand-dna` |
| `/campaigns` | 5 | GET | `/campaigns` |
| `/chat` | 5 | GET | `/chat` |
| `/coming-soon` | 5 | GET | `/coming-soon` |
| `/competitor-radar` | 5 | GET | `/competitor-radar` |
| `/content-calendar` | 5 | GET | `/content-calendar` |
| `/customer-intelligence` | 5 | GET | `/customer-intelligence` |
| `/dashboard` | 5 | GET | `/dashboard` |
| `/design-system` | 5 | GET | `/design-system` |
| `/dominance` | 5 | GET | `/dominance` |
| `/ecosystem-connect` | 5 | GET | `/ecosystem-connect` |
| `/evolution` | 5 | GET | `/evolution` |
| `/execute` | 5 | POST | `/execute` |
| `/execution` | 5 | GET | `/execution` |
| `/forecast` | 5 | GET | `/forecast` |
| `/forgot-password` | 5 | GET | `/forgot-password` |
| `/funnel` | 5 | GET | `/funnel` |
| `/generate-personas` | 5 | POST | `/generate-personas` |
| `/initialize` | 5 | GET | `/initialize` |
| `/kpi-matrix` | 5 | GET | `/kpi-matrix` |
| `/legal` | 5 | GET | `/legal/[doc]` |
| `/live-stream` | 5 | GET | `/live-stream` |
| `/login` | 5 | GET | `/login` |
| `/logs` | 5 | GET | `/logs` |
| `/market-opportunity` | 5 | GET | `/market-opportunity` |
| `/market-radar` | 5 | GET | `/market-radar` |
| `/marketing` | 5 | GET | `/marketing` |
| `/memory-archive` | 5 | GET | `/memory-archive/archive` |
| `/mission-logs` | 5 | GET | `/mission-logs` |
| `/navigation-hub` | 5 | GET | `/navigation-hub` |
| `/payment-confirm` | 5 | GET | `/payment-confirm` |
| `/pending-review` | 5 | GET | `/pending-review` |

## Dependency Rules

183 internal module dependencies. The modules that reach furthest; traverse() or query_facts(kind="dependency") for the edges themselves.

| Module | Depends on |
|--------|------------|
| `.claude/worktrees/maa-os-implementation-1c63fe/Backend/app` | 8 modules |
| `.claude/worktrees/agent-a26bfb72b92b58c97/Backend/app` | 7 modules |
| `.claude/worktrees/agent-a76e7ac7f820c3471/Backend/app` | 7 modules |
| `.claude/worktrees/agent-a8ad34ac9ffe6891d/Backend/app` | 7 modules |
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
| `Backend/app/api` | 4 modules |
| `Frontend/app/(dashboard)/settings` | 4 modules |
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
| `Backend/app/api/webhooks` | 1 modules |
| `Backend/app/core` | 1 modules |
| `Backend/app/services` | 1 modules |
| `Backend/app/skb` | 1 modules |
| `Frontend/app/(dashboard)/admin` | 1 modules |
| `Frontend/app/(dashboard)/archive` | 1 modules |
| `Frontend/app/(dashboard)/automation` | 1 modules |
| `Frontend/app/(dashboard)/campaigns` | 1 modules |
| `Frontend/app/(dashboard)/chat` | 1 modules |

## Critical Modules

| Module | Fan-In | Fan-Out | Criticality |
|--------|--------|---------|-------------|
| `Backend/app/services` | 207 | 8 | high |
| `Frontend/components/maa` | 48 | 0 | high |
| `Frontend/app/(dashboard)` | 0 | 40 | high |
| `Frontend/lib/api` | 40 | 0 | high |
| `.claude/worktrees/maa-os-implementation-1c63fe/Backend` | 0 | 34 | high |
| `Backend/app/api` | 9 | 16 | high |
| `.claude/worktrees/agent-a26bfb72b92b58c97/Backend` | 0 | 24 | high |
| `.claude/worktrees/agent-a76e7ac7f820c3471/Backend` | 0 | 24 | high |
| `.claude/worktrees/agent-a8ad34ac9ffe6891d/Backend` | 0 | 24 | high |
| `Backend/app` | 18 | 6 | high |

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

*Generated at 2026-11-07T11:04:19Z in 4m26.4129679s. 29027 facts, 364 insights.*
