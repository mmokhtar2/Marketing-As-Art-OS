# MAA OS — Full Codebase Review Task for Cline

Paste this entire file into the Cline chat panel (or save it as `.clinerules` in
the repo root so it auto-loads every session). Start in **Plan mode** — do not
let Cline jump to Act mode until you've reviewed its plan.

---

## Role

You are reviewing the Marketing As Art (MAA) OS codebase for correctness,
security, and consistency before a production launch. You are not writing new
features — you are finding what's broken, risky, or inconsistent with the
system's own documented architecture and contracts.

## Scope

Review the entire repository: frontend (Next.js pages/components), backend
API routes, database queries/migrations, integration/webhook handlers, and
any AI-model-calling code. Do not skip files because they look simple —
several of the worst defects in this project so far have been in
small, easy-to-miss places (a single hardcoded fallback object, a missing
`.eq('tenant_id', ...)` clause).

## Phase 1 — Build and static baseline (do this first, cheap and fast)

1. Run the production build. Report exact error/warning count.
   - Expected baseline: **70/70 routes build as static pages, 0 TypeScript
     errors.** Flag ANY error. Flag any route that fails to build.
2. Run the linter. Report exact problem count.
   - Expected baseline: **≤49 problems / ≤39 pre-existing errors.** If the
     count is higher than this, list every new issue individually — do not
     just report the total, since "still under some baseline" isn't good
     enough if new errors crept in while old ones were also fixed.
3. Search the codebase for `bg-black` used outside of modal/scrim components.
   Every dashboard/page surface should resolve to the shared design tokens
   (`--maa-bg`, `--maa-bg-panel`, `--maa-bg-cell`, `--maa-bg-glass`), not a
   literal black. Flag every hardcoded `bg-black/NN` or raw hex background
   value outside the token file.

## Phase 2 — Data-truthfulness contract (P0 — this is the single highest-value check)

The product has an explicit, documented rule: **no screen may show a
specific, plausible-looking number that isn't traceable to a live data
source.** Unsourced values must render an em dash plus exactly one of these
five states — no other wording:

```
NOT CONNECTED · LOCAL DEMO · LOCAL SIMULATION · FORECAST INPUT · NOT COMPUTED
```

1. Search the entire frontend for any hardcoded object literal containing
   plausible numeric fields (things like `revenue:`, `traffic:`,
   `conversions:`, `cac:`, `score:`, satisfaction percentages, funnel
   step numbers) that could render on first paint before a real API
   response arrives. This exact pattern caused a real production incident
   before (a hardcoded `FALLBACK_KPI` object with invented numbers that
   persisted whenever the backend was slow). Flag every match as P0,
   even if it looks like "just a loading placeholder" — if the numbers
   look real, it's the same defect class.
2. Specifically inspect: `/what-changed`, `/customer-intelligence`,
   `/voice-of-customer`, `/competitor-radar` — these four screens are
   frontend-complete but have no connected backend service. Confirm every
   field on them renders one of the five disclosure states above and never
   a populated number, a plotted chart point, or a "real-looking" quote.
3. Specifically inspect `/swot-workspace` for any unconditional
   "success"/"accuracy"/"live" claim that renders regardless of whether the
   underlying service actually responded (a prior real defect here showed a
   fixed "96% accuracy / LIVE" claim even when the analysis was a fallback).

## Phase 3 — Multi-tenant isolation (P0)

For every database query, cache read/write, file storage access, and
background job in the codebase:

1. Confirm every Supabase/database query that touches tenant-owned data
   (brand, personas, campaigns, leads, deals, KPIs, logs, archive) includes
   an explicit tenant/brand scoping clause. Flag any query missing one —
   this is the single most common way multi-tenant SaaS apps leak data
   across customers.
2. Confirm Redis/cache keys are namespaced by tenant/brand ID
   (e.g. `{tenant_id}:{key}`, not a bare key). A cache-key collision here
   would leak one tenant's data to another at cache-read speed.
3. Confirm file storage (Supabase Storage) signed URLs / access checks are
   scoped per tenant and not guessable/reusable across tenants.
4. Confirm any AI-context assembly step (wherever brand memory / few-shot
   examples get injected into a prompt) only ever pulls from the requesting
   tenant's own data — flag any code path where this isn't explicitly
   filtered.

## Phase 4 — AI governance / quality-gate logic (P0)

1. Find the code that scores AI outputs before delivery (the Nemotron
   quality gate). Confirm: outputs scoring below **0.35** trigger exactly
   one auto-regeneration, not zero and not an infinite loop. Flag any path
   where a sub-threshold output could reach the user unscored or unflagged.
2. Find the code that decides whether to call an LLM at all (the
   Authority Validation / KCS gate, if implemented). Confirm a
   below-threshold (KCS < 0.70) case returns an Insufficient-Knowledge-Path
   response WITHOUT the LLM call actually executing — not just hiding the
   output after the fact. If you can't find this gate implemented at all,
   report that as a gap, don't assume it exists.
3. Check for any place a low-confidence/unknown state could get silently
   upgraded to a confident-looking answer anywhere between the model call
   and the rendered UI (a caching layer, a default-value fallback, a
   frontend "assume success" pattern).

## Phase 5 — Real-time / WebSocket contract (`/war-room` specifically)

1. Find the WebSocket client code consuming `/ws/kpis`. Confirm incoming
   frames are validated (a runtime type guard) before being used to update
   dashboard state — flag any code path where an unvalidated frame can
   directly overwrite known-good KPI state.
2. Confirm a `kpi_update` notification frame triggers a REST re-fetch
   rather than being misinterpreted as the KPI payload itself.
3. Confirm there's a REST polling fallback when the socket is closed, and
   exponential-backoff reconnection logic — flag if either is missing or
   hardcoded to retry instantly/indefinitely without backoff.
4. Confirm the connection-status indicator can only show a "connected/live"
   state when the socket is actually open — flag any code path where the
   status could show connected while stale/cached data is silently served.

## Phase 6 — Security surface

1. Search for any endpoint that trusts a client-supplied ID (lead ID, deal
   ID, campaign ID, brand ID) without also verifying it belongs to the
   authenticated user's tenant — this is an IDOR risk.
2. Search for any admin-only or plan-gated feature that is only hidden in
   the UI (a client-side `if (plan === 'pro')` check) without an equivalent
   server-side check — flag every case where gating is UI-only.
3. Search for hardcoded secrets, API keys, or tokens anywhere in source
   files (not `.env`) — flag every match regardless of whether it looks
   like a placeholder or a real value.
4. Check webhook handlers (Meta, WhatsApp, TikTok, DODO, etc.) for
   signature verification — flag any handler that processes a payload
   without first verifying its signature.

## Phase 7 — Report format

Do not just narrate findings in chat. Produce a structured markdown file
`review-findings-{date}.md` with a table per phase:

```
| ID | File/Location | Finding | Severity (P0/P1/P2/P3) | Suggested fix |
```

Severity rules (match the project's own model):
- **P0** — data corruption, cross-tenant data exposure, auth/gate bypass,
  or a fabricated-data contract violation.
- **P1** — degrades a core feature without breaking it entirely.
- **P2** — code quality / maintainability issue, non-critical bug.
- **P3** — cosmetic / minor.

At the end of the report, list every file you reviewed so there's a record
of coverage — not just the files with findings.

## Rules while doing this

- Do not fix anything automatically in this pass. This is a review task —
  propose fixes in the report, implement nothing, unless I explicitly ask
  you to move to a fix pass afterward.
- If you're not sure whether something is a real issue or intentional,
  report it with a note flagging the uncertainty rather than silently
  skipping it or silently assuming it's fine.
- Work through the codebase systematically (directory by directory), not by
  sampling a few files and generalizing.
