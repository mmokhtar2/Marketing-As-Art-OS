# MAA OS — Architecture Map (derived from code)

Generated: 2026-08-27T08:14:46.216Z
Files scanned: 147

## Summary

| Dimension | Count |
|---|---|
| User-facing pages | 77 |
| API routes | 2 |
| AI call sites | 38 |
| Orchestrator modules | 1 |
| DB tables in migrations | 0 |
| Migrations | 0 |
| Test files | 0 |
| Env vars referenced | 8 |

## Pages

| Path | File |
|---|---|
| `/(dashboard)` | `app/(dashboard)/page.tsx` |
| `/action-table` | `app/(dashboard)/action-table/page.tsx` |
| `/admin` | `app/(dashboard)/admin/page.tsx` |
| `/advanced-competitive-suite` | `app/(dashboard)/advanced-competitive-suite/page.tsx` |
| `/archive` | `app/(dashboard)/archive/page.tsx` |
| `/audience` | `app/audience/page.tsx` |
| `/auth/login` | `app/auth/login/page.tsx` |
| `/auth/signup` | `app/auth/signup/page.tsx` |
| `/auth/signup/audience` | `app/auth/signup/audience/page.tsx` |
| `/auth/signup/brand-dna` | `app/auth/signup/brand-dna/page.tsx` |
| `/auth/signup/ecosystem-connect` | `app/auth/signup/ecosystem-connect/page.tsx` |
| `/auth/signup/payment-confirm` | `app/auth/signup/payment-confirm/page.tsx` |
| `/auth/signup/plan-selection` | `app/auth/signup/plan-selection/page.tsx` |
| `/auth/signup/swot-workspace` | `app/auth/signup/swot-workspace/page.tsx` |
| `/auth/verify-email` | `app/auth/verify-email/page.tsx` |
| `/automation` | `app/(dashboard)/automation/page.tsx` |
| `/baseline-snapshot` | `app/(dashboard)/baseline-snapshot/page.tsx` |
| `/brand-dna` | `app/brand-dna/page.tsx` |
| `/campaigns` | `app/(dashboard)/campaigns/page.tsx` |
| `/chat` | `app/(dashboard)/chat/page.tsx` |
| `/coming-soon` | `app/coming-soon/page.tsx` |
| `/competitor-radar` | `app/(dashboard)/competitor-radar/page.tsx` |
| `/content-calendar` | `app/(dashboard)/content-calendar/page.tsx` |
| `/crm` | `app/(dashboard)/crm/page.tsx` |
| `/customer-intelligence` | `app/(dashboard)/customer-intelligence/page.tsx` |
| `/dashboard` | `app/(dashboard)/dashboard/page.tsx` |
| `/design-system` | `app/(dashboard)/design-system/page.tsx` |
| `/dominance` | `app/(dashboard)/dominance/page.tsx` |
| `/ecosystem-connect` | `app/ecosystem-connect/page.tsx` |
| `/evolution` | `app/(dashboard)/evolution/page.tsx` |
| `/execution` | `app/(dashboard)/execution/page.tsx` |
| `/forecast` | `app/(dashboard)/forecast/page.tsx` |
| `/funnel` | `app/(dashboard)/funnel/page.tsx` |
| `/initialize` | `app/initialize/page.tsx` |
| `/intelligence` | `app/(dashboard)/intelligence/page.tsx` |
| `/kpi-matrix` | `app/(dashboard)/kpi-matrix/page.tsx` |
| `/landing-pages` | `app/(dashboard)/landing-pages/page.tsx` |
| `/leads` | `app/(dashboard)/leads/page.tsx` |
| `/legal/[doc]` | `app/legal/[doc]/page.tsx` |
| `/live-stream` | `app/(dashboard)/live-stream/page.tsx` |
| `/login` | `app/login/page.tsx` |
| `/logs` | `app/(dashboard)/logs/page.tsx` |
| `/market-opportunity` | `app/(dashboard)/market-opportunity/page.tsx` |
| `/market-radar` | `app/(dashboard)/market-radar/page.tsx` |
| `/marketing` | `app/marketing/page.tsx` |
| `/memory-archive/archive` | `app/memory-archive/archive/page.tsx` |
| `/mission-logs` | `app/(dashboard)/mission-logs/page.tsx` |
| `/navigation-hub` | `app/(dashboard)/navigation-hub/page.tsx` |
| `/payment-confirm` | `app/payment-confirm/page.tsx` |
| `/pending-review` | `app/pending-review/page.tsx` |
| `/plan-selection` | `app/plan-selection/page.tsx` |
| `/prediction-sim` | `app/(dashboard)/prediction-sim/page.tsx` |
| `/privacy` | `app/privacy/page.tsx` |
| `/revenue` | `app/(dashboard)/revenue/page.tsx` |
| `/sentiment` | `app/(dashboard)/sentiment/page.tsx` |
| `/settings` | `app/(dashboard)/settings/page.tsx` |
| `/settings/account` | `app/(dashboard)/settings/account/page.tsx` |
| `/settings/activity` | `app/(dashboard)/settings/activity/page.tsx` |
| `/settings/api-health` | `app/(dashboard)/settings/api-health/page.tsx` |
| `/settings/audience` | `app/(dashboard)/settings/audience/page.tsx` |
| `/settings/automation` | `app/(dashboard)/settings/automation/page.tsx` |
| `/settings/brand-dna` | `app/(dashboard)/settings/brand-dna/page.tsx` |
| `/settings/integrations` | `app/(dashboard)/settings/integrations/page.tsx` |
| `/settings/notifications` | `app/(dashboard)/settings/notifications/page.tsx` |
| `/settings/security` | `app/(dashboard)/settings/security/page.tsx` |
| `/simulator` | `app/(dashboard)/simulator/page.tsx` |
| `/strategy-engine` | `app/(dashboard)/strategy-engine/page.tsx` |
| `/swot` | `app/(dashboard)/swot/page.tsx` |
| `/swot-workspace` | `app/swot-workspace/page.tsx` |
| `/terms` | `app/terms/page.tsx` |
| `/the-war-room` | `app/(dashboard)/the-war-room/page.tsx` |
| `/upgrade` | `app/(dashboard)/upgrade/page.tsx` |
| `/vision-lab` | `app/(dashboard)/vision-lab/page.tsx` |
| `/voice-of-customer` | `app/(dashboard)/voice-of-customer/page.tsx` |
| `/war-room` | `app/(dashboard)/war-room/page.tsx` |
| `/what-changed` | `app/(dashboard)/what-changed/page.tsx` |
| `/whatsapp-inbox` | `app/(dashboard)/whatsapp-inbox/page.tsx` |

## API routes

| Path | File |
|---|---|
| `/api/zone/crm/connect/callback` | `app/api/zone/crm/connect/callback/route.ts` |
| `/auth/callback` | `app/auth/callback/route.ts` |

## Database objects

| Table | RLS enabled in same file | Source |
|---|---|---|
| _none found_ | | |

## AI call sites (must route through orchestrator + SKB gate)

- `app/(dashboard)/admin/page.tsx:40`
- `app/(dashboard)/admin/page.tsx:41`
- `app/(dashboard)/automation/page.tsx:192`
- `app/(dashboard)/campaigns/page.tsx:11`
- `app/(dashboard)/campaigns/page.tsx:527`
- `app/(dashboard)/campaigns/page.tsx:547`
- `app/(dashboard)/campaigns/page.tsx:940`
- `app/(dashboard)/campaigns/page.tsx:1078`
- `app/(dashboard)/chat/page.tsx:38`
- `app/(dashboard)/chat/page.tsx:39`
- `app/(dashboard)/chat/page.tsx:45`
- `app/(dashboard)/chat/page.tsx:46`
- `app/(dashboard)/chat/page.tsx:135`
- `app/(dashboard)/crm/page.tsx:643`
- `app/(dashboard)/evolution/page.tsx:143`
- `app/(dashboard)/intelligence/page.tsx:232`
- `app/(dashboard)/intelligence/page.tsx:246`
- `app/(dashboard)/intelligence/page.tsx:316`
- `app/(dashboard)/intelligence/page.tsx:324`
- `app/(dashboard)/intelligence/page.tsx:357`
- `app/(dashboard)/intelligence/page.tsx:446`
- `app/(dashboard)/intelligence/page.tsx:455`
- `app/(dashboard)/intelligence/page.tsx:516`
- `app/(dashboard)/intelligence/page.tsx:771`
- `app/(dashboard)/intelligence/page.tsx:805`
- `app/(dashboard)/intelligence/page.tsx:832`
- `app/(dashboard)/strategy-engine/page.tsx:165`
- `app/(dashboard)/strategy-engine/page.tsx:308`
- `app/(dashboard)/strategy-engine/page.tsx:599`
- `app/(dashboard)/strategy-engine/page.tsx:632`
- `app/(dashboard)/strategy-engine/page.tsx:834`
- `app/(dashboard)/strategy-engine/page.tsx:1015`
- `app/(dashboard)/strategy-engine/page.tsx:1048`
- `app/(dashboard)/the-war-room/page.tsx:6`
- `app/(dashboard)/the-war-room/page.tsx:63`
- `app/(dashboard)/the-war-room/page.tsx:179`
- `app/privacy/page.tsx:41`
- `app/terms/page.tsx:67`

## Environment variables referenced in code

- `NEXT_PUBLIC_APP_URL`
- `NEXT_PUBLIC_BACKEND_URL`
- `NEXT_PUBLIC_FACEBOOK_APP_ID`
- `NEXT_PUBLIC_LINKEDIN_CLIENT_ID`
- `NEXT_PUBLIC_SITE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_SUPABASE_URL`
- `NODE_ENV`
