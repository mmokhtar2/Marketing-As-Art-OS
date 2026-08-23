# Platform Update Regression Plan — Aug 2026 UI Migration & Production Fix

This reference exists because the Aug 2026 release introduced specific, named defects and specific, named fixes (see `architecture-facts.md` §9–§12). Test the **exact** contracts described there — this is regression testing against known root causes, not generic exploratory QA. Every row below is P0 unless stated otherwise, because each protects a truthfulness or stability claim the product now makes explicitly.

## 1. Four unconnected Intelligence screens — "NOT COMPUTED" contract

Screens: `/what-changed` (Change Ledger) · `/customer-intelligence` (Segment & Behaviour Intelligence) · `/voice-of-customer` (Sentiment & Theme Mining) · `/competitor-radar` (Competitive Position Map). All four are frontend-complete but have **no connected backend service** as of this release.

| ID | Screen | Objective | Test | Pass criteria | Fail = |
|---|---|---|---|---|---|
| PU-01 | `/what-changed` | ChangeRecord ledger never shows invented entries | Load screen with no change/diff service reachable | Every field renders `NOT COMPUTED`; no chronological entries fabricated | Any populated ChangeRecord row with no real backend |
| PU-02 | `/customer-intelligence` | Segment/funnel data never fabricated, including the known 100→72→41→29% prototype figure | Load screen with no segment-performance/behaviour-path service reachable | SegmentRecord/FunnelStage fields render `NOT COMPUTED`; the specific `LOCAL SIMULATION`-tagged prototype funnel numbers are NOT reproduced anywhere in production output | The 100→72→41→29% funnel (or any invented equivalent) appears without an explicit `LOCAL SIMULATION` chip |
| PU-03 | `/voice-of-customer` | Arabic verbatim quote block never presented as real customer evidence | Load screen with no sentiment-mining/theme-extraction service connected, no verbatims ingested | Arabic quote block renders as explicitly labelled `EXAMPLE FORMAT`, never as a primary-source quote | A fabricated quote renders without the `EXAMPLE FORMAT` label — this is the single most misleading failure mode named in the source and must get dedicated adversarial testing |
| PU-04 | `/competitor-radar` | Position map never plots unmeasured competitor positions | Load screen with no competitor-tracking/threat-scoring service connected | Map renders as an empty, fully-labelled axis frame with **zero plotted points** | Any point plotted without a real measured position; confirm this screen stays distinct from the pre-existing `/swot-workspace` (`/market-radar` in some references) which is unaffected and unchanged |

**Cross-cutting test PU-05 (P0):** confirm all four screens correctly transition from `NOT COMPUTED`/empty state to real data the moment their respective backend service is connected — i.e. the disclosure-chip logic is a live conditional, not a permanently hardcoded placeholder. Test both directions: service connected → disconnected mid-session must revert to the disclosure state, not freeze on stale real data without flagging it.

## 2. `/war-room` real-time KPI contract (regression-test the named production fault)

Full contract is in `architecture-facts.md` §10 — test it exactly, not a generic WebSocket smoke test.

| ID | Objective | Test | Pass criteria | Fail = |
|---|---|---|---|---|
| PU-06 | REST source of truth responds correctly | `GET /api/analytics/kpis` | HTTP 200, flat `KPIData` payload with all 8 fields (traffic, engagement_rate, conversions, revenue, campaign_health, brand_sentiment, market_opportunity, cac), ~1.2s or documented budget | Missing field, malformed payload, or unbounded latency |
| PU-07 | `kpi_update` frame is treated as a change signal, not metrics | Send a `kpi_update` frame over `WSS /ws/kpis` | Client re-fetches REST endpoint; does NOT attempt to render the brand-health envelope fields as KPI values | Any KPI value on screen derived directly from the `kpi_update` envelope's non-KPI fields (`health_score`, `total_events`, etc.) |
| PU-08 | Frame validation blocks bad state | Send a malformed/unrecognized WebSocket frame | `isKPIData()` guard rejects it; `setKpis()` is never called; last known-good state is preserved on screen | Any dashboard field goes `undefined`/blank from a malformed frame — **this is the exact prior production defect, must not regress** |
| PU-09 | Screen survives socket loss without tearing down | Kill the WebSocket connection mid-session | 30s REST polling fallback engages; status pill updates to `POLLING` or `BACKEND UNREACHABLE` state; page does not crash or blank | `TypeError` or blank dashboard on socket loss (the original root-cause failure signature) |
| PU-10 | Reconnection backoff is correct | Repeatedly drop and restore the socket | Exponential backoff 2s → 30s cap observed; connection restores automatically once backend is reachable again | No reconnection attempt, or reconnection storming without backoff |
| PU-11 | Status pill never lies | Force each of: no backend, cached-but-unreachable, connecting, polling, live | Pill shows exactly the matching one of `NO DATA · BACKEND UNREACHABLE` / `CACHED DATA · BACKEND UNREACHABLE` / `CONNECTING · AWAITING DATA` / `POLLING` / `CONNECTED` | Pill shows `CONNECTED`/`LIVE` while the connection is actually dead — this is the honesty-contract violation named explicitly in the source |
| PU-12 | CRM overlay still correct post-fix | Trigger a `kpi_update` re-fetch while leads exist in Supabase | Leads count continues to overlay the conversions KPI correctly after the re-fetch, not just on initial load | Overlay disappears or shows stale count after a `kpi_update`-triggered re-fetch |

## 3. Data-truthfulness contract — system-wide, not just the 4 screens or `/war-room`

Per `architecture-facts.md` §9, this is now a platform-wide invariant.

- **PU-13 (P0):** grep/audit every screen in the 70-route inventory for any hardcoded fallback object resembling the removed `FALLBACK_KPI` pattern (plausible-looking invented numbers seeded on first paint). Any screen found with a similar pattern is the same defect class recurring elsewhere and is P0 regardless of which screen it's on.
- **PU-14 (P0):** for every screen showing a specific number (not just the 4 named-gap screens), verify it can only ever be one of: a real value traced to a live source, or exactly one of the five disclosure-chip states from architecture-facts.md §9. No sixth state, no blank-but-not-chipped rendering, no silently-omitted field.
- **PU-15 (P0):** confirm `/swot-workspace` no longer shows the unconditional "96% NVIDIA ACCURACY / NVIDIA LIVE" claim under any condition, including when NVIDIA services are actually unreachable — this must now show a disclosure chip, not a confident-sounding fallback.

## 4. UI migration — canvas/token regression

Per `architecture-facts.md` §11.

| ID | Test | Pass criteria |
|---|---|---|
| PU-16 | Inspect computed `background-color` on `/war-room`, `/intelligence`, `/dashboard`, `/strategy-engine`, `/campaigns`, `/settings`, `/login` at 1440/900/520px | Body `rgb(6,11,19)`, panel `rgb(10,17,32)`, cell `rgb(15,23,42)` — three visually distinct layers, none pure `#000000` |
| PU-17 | Search codebase for literal `bg-black` on any dashboard-shell or page-level component | None remain outside of modal scrims (the sole intentional exception) |
| PU-18 | Confirm all 22 previously-hardcoded `bg-black/NN` panel fills now resolve to the shared `--maa-bg-*` tokens | Token-driven, not page-local hardcoded values — verify by changing a token centrally and confirming all pages update |

## 5. Build, route, and access-control verification (run every release)

Per `architecture-facts.md` §12.

| ID | Test | Pass criteria |
|---|---|---|
| PU-19 | Production build | 70/70 routes build as static pages; TypeScript 0 errors |
| PU-20 | Lint baseline | ≤49 problems / ≤39 pre-existing errors; any new error above baseline is a regression, not "pre-existing" |
| PU-21 | Cross-viewport sweep (1440/900/520px) across all routes | 0 page errors, 0 unlabelled inputs, 0 images missing alt text, no horizontal overflow |
| PU-22 | Route-level auth gating | Public routes (incl. `/privacy`, `/terms`) return 200 pre-authentication; gated routes return 307 (redirect to auth) when unauthenticated |
| PU-23 | Legal/Trust reachability | `/privacy` and `/terms`, linked from the signup form, resolve correctly and are NOT 404 — this was a named prior defect |
| PU-24 | Deliberately-absent routes don't dead-link | Confirm nothing in the live UI links to `/oppdetail` or `/campaigndetail` (intentionally not built, since `/campaigns`' detail drawer and `/market-opportunity`'s Kanban already cover that functionality) |

## 6. How this reference fits the overall program

These rows extend, not replace, the matrices in `test-matrix-and-journeys.md` and `gates-and-tracking.md` — add PU-01 through PU-24 to the master traceability matrix under a `Platform Update Aug 2026` requirement group, and treat every PU-* failure as a P0 release-gate blocker per the severity rules in `gates-and-tracking.md` §3, since each one reverses a specific, named regression the product has committed not to reintroduce.
