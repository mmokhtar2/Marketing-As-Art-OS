# Screen inventory

Generated for T05 on 5 October 2026 from `main` at `61a23e8`. Every `page.tsx` under `Frontend/app` is listed. The data source is what the page itself calls: a backend route (checked against the FastAPI route table of `Backend/main.py`, 256 OpenAPI paths) or a Supabase table read from the browser.

States:
- **Live**: the screen's data comes from a working backend or table. Missing values show "not available", never zero.
- **Partial**: the screen works, but some figures depend on data or connections that may be absent. Those figures show "not available".
- **Roadmap**: no backend exists for it. A Roadmap screen is kept out of the navigation and carries the Roadmap label. A Roadmap section carries the Roadmap label on its screen.

`Section` is `Whole screen` for a row about the entire route. For a Roadmap section, the section text is exactly the `feature` text of its `<RoadmapLabel>`; the test in `Frontend/__tests__/screenInventory.test.ts` relies on that.

"Nav" is whether the route is in the sidebar (`Frontend/lib/navigation.ts`).

## Dashboard screens

| Route | Section | Data source | State | Nav |
|---|---|---|---|---|
| /war-room | Whole screen | Same screen as /the-war-room (re-export) | Partial | yes |
| /the-war-room | Whole screen | `/api/analytics/kpis`, `/api/campaign/live`, `/api/insights/briefing`, `/api/insights/generate`, `/api/metrics/score`, `/api/onboarding/build/latest`; tables `content_posts`, `leads`, `strategies` | Partial | no (reached as /war-room) |
| /the-war-room | Revenue series | `/api/analytics/kpis` revenue trend; "not available" when no analytics source is connected | Partial | |
| /the-war-room | Threshold alerts | KPI values compared with fixed thresholds in the page | Live | |
| /the-war-room | Anomaly detection | none: no anomaly model exists | Roadmap | |
| /the-war-room | Approval workflow | none: "Approve" is a local marker only | Roadmap | |
| /chat | Whole screen | `/api/chat/message`, `/api/chat/history`, `/api/brand/memory`, `/api/safety/check`, `/api/voice/synthesize`, `/api/voice/transcribe`, `/api/telemetry/log` | Live | yes |
| /intelligence | Whole screen | `/api/intelligence/analyze`, `/api/intelligence/predict`, `/api/intelligence/save`, `/api/intelligence/score` | Live | yes |
| /strategy-engine | Whole screen | `/api/strategy/generate`, `/api/strategy/score`, `/api/intelligence/analyze`, `/api/intelligence/latest`, `/api/campaigns/create` | Live | yes |
| /market-opportunity | Whole screen | `/api/market-opportunity/analyze`, `/latest`, `/simulate`, `/api/strategy/generate`; stale analyses show "not available" | Partial | yes |
| /what-changed | Whole screen | `/api/changes`, `/api/changes/snapshot`, `/api/kpi-matrix`, `/api/analytics/kpis`; needs two snapshots before it can compare | Partial | yes |
| /customer-intelligence | Whole screen | `/api/audience/personas`, `/api/zone/pipeline`, `/api/zone/revenue/attribution`; stage-to-stage conversion not available | Partial | yes |
| /voice-of-customer | Whole screen | `/api/whatsapp/conversations`, `/api/whatsapp/stats`, `/api/google/nlp/sentiment`; themes not available | Partial | yes |
| /competitor-radar | Whole screen | `/api/swot/analyze`; results are not stored | Partial | yes |
| /vision-lab | Whole screen | `/api/image/generate`, `/api/vision/analyze` | Live | yes |
| /vision-lab | Send to campaigns | none: local marker only, no endpoint | Roadmap | |
| /campaigns | Whole screen | `/api/campaigns`, `/api/campaigns/create`, `/api/campaigns/{id}`, `/launch`, `/score`, `/api/content/generate`, `/api/kpi-matrix` | Live | yes |
| /campaigns | Budget allocation | none: no allocation or pacing endpoint | Roadmap | |
| /campaigns | Campaign traceability | none: campaign records carry no parent opportunity | Roadmap | |
| /campaigns | A/B testing results | none: variants are generated copy; nothing measures them | Roadmap | |
| /content-calendar | Whole screen | `/api/posts`, `/api/posts/schedule`, `/api/posts/{id}`, `/api/posts/{id}/publish`, `/api/posts/platforms` | Live | yes |
| /landing-pages | Whole screen | `/api/zone/landing-pages` (list, build, status, duplicate), `/api/brands`; page analytics not connected | Partial | yes |
| /automation | Whole screen | `/api/automation/rules`, `/api/automation/run`, `/api/automation/logs` | Live | yes |
| /automation | A/B testing and other rule types without an executor | none: `ab_testing`, `competitor_monitor`, `sentiment_shield`, `funnel_healing` have no executor (`Backend/app/services/automation_engine.py`) | Roadmap | |
| /live-stream | Whole screen | tables `logs`, `content_posts`, `leads`, `strategies` (browser read, realtime) | Live | yes |
| /live-stream | Stream alerts | none: watch conditions only, no alerting backend | Roadmap | |
| /leads | Whole screen | `/api/zone/leads`, `/score`, `/promote`; unscored leads show "not available" | Partial | yes |
| /crm | Whole screen | `/api/zone/crm/*`, `/api/zone/pipeline`, `/api/zone/deals/{id}/stage`, `/api/zone/revenue/attribution`; sync latency not available | Partial | yes |
| /whatsapp-inbox | Whole screen | `/api/whatsapp/conversations`, `/api/whatsapp/send`, `/api/whatsapp/stats` | Partial | yes |
| /kpi-matrix | Whole screen | `/api/kpi-matrix`, `/api/analytics/funnel`, `/api/analytics/roi-cards` | Partial | yes |
| /forecast | Whole screen | `/api/forecast/predict`, `/api/forecast/scenario`, `/api/forecast/accuracy-trend`; scenario figures are labelled local simulation | Partial | yes |
| /evolution | Whole screen | `/api/evolution/corpus-stats`, `/api/optimize/score` | Partial | yes |
| /archive | Whole screen | `/api/archive/search` (keyword matching); tables `campaigns`, `strategies` | Live | yes |
| /logs | Whole screen | table `logs` (browser read) | Live | yes |
| /settings | Whole screen | `/api/user/export-data`, `/api/user/delete-account` | Partial | yes |
| /settings/account | Whole screen | `/api/brands`, `/api/user/export-data` | Live | no |
| /settings/activity | Whole screen | `/api/logs` (server-side scoped to the signed-in account), wired in T05 | Live | no |
| /settings/api-health | Whole screen | `/api/google/status` | Live | no |
| /settings/brand-dna | Whole screen | `/api/brand/analyze` | Live | no |
| /settings/integrations | Whole screen | `/api/integrations/status/{id}`, `/api/oauth/{provider}/status` | Live | no |
| /settings/notifications | Whole screen | `/api/user/notification-prefs` | Live | no |
| /settings/security | Whole screen | `/api/api-keys`, `/api/api-keys/{id}` | Live | no |
| /settings/automation | Whole screen | none: the launch button is a timer; nothing is called | Roadmap | no |
| /settings/audience | Whole screen | none: "Update" waits 1.5 s and redirects; nothing is saved | Roadmap | no |
| /admin | Whole screen | `/api/admin/metrics`, `/api/admin/users`, `/api/admin/errors`, `/api/admin/orphans`; region readback not connected | Partial | yes (admins only) |
| /upgrade | Whole screen | plan catalogue `Frontend/lib/plans.ts`, entitlements, checkout | Live | yes |
| /dashboard | Whole screen | `/api/analytics/kpis`, `/api/campaign/live` | Partial | no |
| /revenue | Whole screen | `/api/zone/revenue/attribution`, `/api/integrations/commerce/summary` | Partial | no |
| /sentiment | Whole screen | `/api/sentiment/score` | Partial | no |
| /sentiment | Trend velocity | none: no trend feed | Roadmap | |
| /sentiment | Recommendation engine | none: no recommendation source | Roadmap | |
| /sentiment | Intelligence stream | none: no feed | Roadmap | |
| /mission-logs | Whole screen | table `logs` (browser read) | Live | no |
| /prediction-sim | Whole screen | `/api/forecast/scenario` (same simulator as /forecast) | Partial | no |
| /simulator | Whole screen | `/api/forecast/scenario` (same simulator as /forecast) | Partial | no |
| /design-system | Whole screen | none: internal component gallery | Live (static) | no |
| /dominance | Whole screen | redirect to /market-opportunity | Live (redirect) | no |
| /[inspectionToken] | Whole screen | renders /strategy-engine, /the-war-room or /market-opportunity for a reviewer link | Live | no |
| /Nvidia/campaigns, /Nvidia/intelligence, /Nvidia/market-opportunity, /Nvidia/strategy-engine, /Nvidia/the-war-room, /Nvidia/vision-lab | Whole screen | `notFound()`: retired routes | Live (404) | no |
| /action-table | Whole screen | none: `ACTION_TABLE_CONNECTED = false` | Roadmap | no |
| /baseline-snapshot | Whole screen | none: `BASELINE_CONNECTED = false` | Roadmap | no |
| /execution | Whole screen | none: placeholder duplicate of /campaigns | Roadmap | no |
| /funnel | Whole screen | none: `FUNNEL_CONNECTED = false` | Roadmap | no |
| /market-radar | Whole screen | none: `MARKET_RADAR_CONNECTED = false` | Roadmap | no |
| /advanced-competitive-suite | Whole screen | none: `COMPETITIVE_SUITE_CONNECTED = false` | Roadmap | no |
| /swot | Whole screen | none: every figure is local demo data | Roadmap | no |
| /navigation-hub | Whole screen | none: static links, one to a route that does not exist (/analysis) | Roadmap | no |
| / (dashboard group root) | Whole screen | layout shell with the sidebar | Live (static) | no |

## Onboarding, account and public screens

| Route | Section | Data source | State | Nav |
|---|---|---|---|---|
| /login | Whole screen | Supabase auth (`signInWithPassword`, `signUp`, `signInWithOAuth`) | Live | no |
| /forgot-password | Whole screen | Supabase `resetPasswordForEmail` | Live | no |
| /reset-password | Whole screen | Supabase `getUser`, `updateUser` | Live | no |
| /auth/verify-email | Whole screen | static "check your inbox" | Live (static) | no |
| /auth/login, /auth/signup, /auth/signup/* | Whole screen | redirects to the canonical routes | Live (redirect) | no |
| /plan-selection | Whole screen | plan catalogue; fit score is labelled not connected | Partial | no |
| /payment-confirm | Whole screen | catalogue price (labelled "not a receipt"), entitlements | Partial | no |
| /brand-dna | Whole screen | `/api/brand/analyze`, `/api/brand/upload-logo`, `/api/brand/vision`; tables `brand_profiles`, `user_profiles` | Partial | no |
| /audience | Whole screen | `/api/audience/personas` | Partial | no |
| /swot-workspace | Whole screen | `/api/swot/analyze`; example output is labelled local demo | Partial | no |
| /ecosystem-connect | Whole screen | `/api/oauth/*`, `/api/integrations/*`, `/api/meta/*`, `/api/tiktok-ads/*`, `/api/analytics/ga4/report` | Partial | no |
| /initialize | Whole screen | `/api/onboarding/build`, `/api/onboarding/build/{job_id}` | Live | no |
| /pending-review | Whole screen | table `user_profiles` | Live | no |
| /memory-archive/archive | Whole screen | `/api/brand/memory` | Live | no |
| /coming-soon, /marketing, /about, /privacy, /terms, /legal/[doc] | Whole screen | static content | Live (static) | no |

## Notes for the founder

- Forecast bands were removed from /the-war-room ("model baseline + confidence band") and /live-stream ("forecast band" and its inside/outside verdict). No forecast model output exists, so there is nothing to label. They return with T31.
- "Semantic search" was renamed to "Search" on /archive: `/api/archive/search` matches keywords, it does not compare meaning (T05 step 4).
- The browser reads of the `logs` table on /logs, /mission-logs and /live-stream go through the row policy `auth.uid() = user_id OR user_id IS NULL` (`migrations/001_repair_policies_and_brands.sql:199-200`). Rows written with no `user_id` are visible to every signed-in account. This is outside T05 and was not changed. /settings/activity uses `/api/logs`, which filters on the caller's id on the server.
- Many routes marked "no" in the Nav column have no inbound link anywhere in the app. They can only be reached by typing the address.
