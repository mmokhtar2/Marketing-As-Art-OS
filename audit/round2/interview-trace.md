# Interview → Downstream Data Trace (Part D1)

Read-only trace. No files modified except this one. Pilot tenant: Gymshark,
`brand_id = b84f3c7a-91d2-4e89-b210-6c9a3f5a1101`, login
`pilot.gymshark@marketingasart.io`.

All line numbers refer to the worktree at
`C:\Users\Momok\Desktop\marketing-as-art\.claude\worktrees\amazing-kowalevski-6413cf`.

---

## 0. DB access

**No live database access was available or attempted beyond static code
reading.** There is no `.env` file in this worktree (only
`Backend\.env.example`), so no Supabase URL/key is configured in this
environment, and I was blocked from even probing for credential-shaped
environment variables (the harness's own "Credential Materialization"
permission classifier refused the command). I did not fetch or guess at any
live row for Gymshark. Everything below is a **static trace of the code
path**, not a confirmed observation of what is actually sitting in the
Gymshark row today. Any claim about what "is" in the database for Gymshark
specifically is therefore a code-path inference, not a verified fact, and is
flagged as such.

---

## 1. Interview feature — full path

**Frontend**
- `Frontend\app\(dashboard)\interview\page.tsx` — the interview screen.
  Calls the backend via `authedFetch` (confirmed by imports at lines 1-6;
  the component's own comment at lines 8-20 states each question "fills a
  real screen" and is "never stored as free chat").

**Backend API** — `Backend\app\api\interview.py`
- `GET  /api/onboarding/interview` (line 62) — returns questions + the
  caller's answers + completeness.
- `POST /api/onboarding/interview/answer` (line 100) — validates and saves
  one answer.
- `POST /api/onboarding/interview/skip` (line 126) — records a skip.
- `stated_kpi_targets(user_id)` (line 151) — helper, not a route; used
  elsewhere (see §3).

**Backend service (pure logic)** — `Backend\app\services\interview.py`
- `QUESTIONS` (lines 58-113): 18 questions covering goals, business model,
  offers, sales cycle, AOV, budget, spend approver, channels, social links,
  target markets, competitors, baselines (leads/revenue/CPL), targets
  (leads/revenue/CPL/reach/engagement/ROI), team size.
- Each `Question` has an optional `sink` field (line 50-53): `"table.col"`
  meaning the answer is **also** write-through-copied to an existing column;
  `sink=None` means the answer lives **only** in `onboarding_answers`.
- Only 4 of the 18 questions have a sink: `top_offers` → `brand_profiles.product_service`
  (line 65-66), `monthly_budget` → `brand_profiles.monthly_budget` (line 72-74),
  `social_links` → `brand_profiles.social_media_links` (line 80-82),
  `target_markets` → `brand_profiles.target_market` (line 84-86).
  The other 14 — including `primary_goal`, `business_model`, `competitors`,
  all three baselines, all six targets, `active_channels`, `team_size`,
  `spend_approver` — have **no sink** and live only in `onboarding_answers`.

**Storage**
- `onboarding_answers` table, created by `migrations\019_onboarding_interview.sql`
  (lines 5-14): `PRIMARY KEY (user_id, key)`. **No `brand_id` column at
  all.** RLS policy restricts rows to `auth.uid() = user_id` (lines 16-20).
- Write-through target `brand_profiles`, created by
  `migrations\001_repair_policies_and_brands.sql` lines 49-65: its own
  surrogate `id` PK plus a `user_id` column — **it has no FK to
  `brands.id` and no `brand_id` column either.** It is a "one row per
  brand" table in name only; nothing ties a `brand_profiles` row to the
  `brands.id` that the rest of the platform calls "brand_id" (see §2).

**No queue/event/webhook fires on interview submission.** `save_answer`
(interview.py line 100-123) and `skip_question` (line 126-148) do a direct
synchronous Supabase REST write and return; there is no `log_event(...)`
call, no webhook dispatch, and no entry in `migrations` for an
interview-specific trigger beyond the generic `updated_at` touch trigger
(migration 019 lines 22-33). Grep of `Backend\app` for `interview` found no
hits outside `app/api/interview.py`, `app/services/interview.py`,
`tests/test_interview.py`, and the one call site in `main.py:4379-4380`.

---

## 2. Write path — where an answer actually lands, and under which key

- **Key used for storage:** `user_id` (from the verified JWT via
  `get_current_user`, `interview.py` lines 109, 131) — **never `brand_id`.**
  There is no `brand_id` anywhere in `interview.py` or `services/interview.py`.
- **Write-through target resolution** (`_write_through`, interview.py
  lines 81-97): for the 4 sinked questions it does
  `GET brand_profiles WHERE user_id=eq.<user_id> ORDER BY created_at DESC LIMIT 1`
  then `PATCH` that row's `id`. If the user has no `brand_profiles` row yet,
  it silently returns `False` and the value stays only in
  `onboarding_answers` (comment at line 91: "no brand yet: the answer is
  still kept in onboarding_answers").
- **Draft/submitted flag:** there isn't one. Each answer is its own row with
  a `skipped` boolean (migration 019 line 9); there is no interview-level
  "submitted" state, no draft/final distinction, and no explicit
  "complete" transaction — `progress()` (services/interview.py lines
  240-258) just recomputes `percent` from how many required rows exist on
  every read. This matches the complaint's premise ("answered the interview
  fully") — completion is implicit, not a flag anything else can check.
- **Could it be overwritten by a later write?** Yes, by design, for the
  skip path only: `skip_question` checks for an existing non-skipped answer
  before overwriting (lines 133-141) so a skip can't clobber a real answer,
  but a repeat `POST /answer` for the same key always upserts
  (`on_conflict: user_id,key`, `resolution=merge-duplicates`, line 112) —
  there is no versioning or audit trail of prior answers.
- **Feature flag gating:** none found. The route comment (interview.py
  lines 8-9) states the interview is intentionally plan-gate-exempt
  ("costs no ATU and is not plan-gated").
- **Migration applied?** `migrations\019_onboarding_interview.sql` exists
  in the repo and is syntactically idempotent (`CREATE TABLE IF NOT EXISTS`,
  `DROP POLICY IF EXISTS` + `CREATE POLICY`). Whether it has actually been
  run against the live Supabase project **cannot be verified without DB
  access** (§0) — stated explicitly per the task's instructions, not assumed
  either way.
- **`brand_profiles` is itself orphaned.** Grep of all of `Backend\app` for
  `supabase.table("brand_profiles")` / `.table('brand_profiles')` returns
  **zero matches** — nothing in the backend ever reads that table through
  the ORM-style client. Its only readers/writers anywhere in the codebase
  are: the interview's own REST write-through (`_sb` calls in
  `interview.py`), a stray mention in `Backend\docs\onboarding_builds_migration.sql`
  (comment only), and the PDPL anonymisation loop at `main.py:5356-5361`
  which blind-writes `{"brand_name": anonymized_name}` to it on account
  deletion. No generator reads it.

---

## 3. Downstream readers — who actually queries interview data

Grepped `Backend\app\engines\`, `Backend\app\api\`, and `main.py` for
`onboarding_answers`, `stated_kpi_targets`, and `brand_profiles`.

| Module | Queries interview data? | Evidence | Uses the fields? |
|---|---|---|---|
| **KPI Matrix** (`main.py:4359` `/api/kpi-matrix`) | **Yes** | `main.py:4379-4385` imports and calls `stated_kpi_targets(owner_id)`, fills in any of `reach_target, engagement_rate_target, leads_target, cpl_target, roi_target, revenue_target` that the `kpi_matrix` row lacks | Yes, but **only the 6 "Targets" fields** — not baselines, goals, business model, competitors, channels, budget, or team size |
| **Brand DNA** (`main.py:2410` `/api/brand/analyze`) | **No** | No `onboarding_answers`/`stated_kpi_targets` reference anywhere in the function (lines 2409-2563). It merges `req.*` (this call's own body) with `_load_brand_profile(brand_id, owner_id)` (line 2430), which reads `brands.ai_context` (see §4) — a completely different store | N/A — never reaches interview data |
| **Audience** (`main.py:2605`-ish `/api/audience/personas`, uses `_load_brand_profile`/`_save_brand_profile` at lines 2608-2625) | **No** | Same `_load_brand_profile`/`brands.ai_context` mechanism as Brand DNA; no interview reference | N/A |
| **SWOT** (`main.py:8862` `/api/swot/analyze`, `_load_brand_profile` at line 8893, `_save_brand_profile` at line 8895) | **No** | Same mechanism | N/A |
| **Intelligence Hub** (`main.py:3213,3241,3322,3369,3420` `/api/intelligence/*`) | **No** | `analyze_intelligence` (line 3241) and `get_intelligence_latest` (line 3213) build/query purely from `req.*` and the `intelligence` table scoped by `brand_name`+`user_id`; no `onboarding_answers`/`brand_profiles`/`ai_context` reference | N/A |
| **Strategy Engine** (`main.py:2996` `/api/strategy/generate`) | **No** | `strategy_brief` (lines 3016-3019) and the inline prompt (lines 3078-3093) are built entirely from `req.brand_name, req.industry, req.goals, req.channels, req.budget, req.timeframe, req.intelligence_context` — all fields of *this call's* request body, not from any stored profile | N/A |
| **Content Generator** (`main.py:3141` `/api/content/generate`) | **No** | Same pattern — prompt built from `req.*` only (line 3141 onward) | N/A |
| **Market Opportunity** (`main.py:9051,9250,9309` `/api/market-opportunity/*`) | **No** | `market_opportunity_analyze` (line 9051) builds its prompt from `req.brand_name, req.industry, req.target_market, req.competitor_urls` only (lines 9087-9094); no interview/profile store touched | N/A |

**Summary:** of the 7 named downstream modules plus dashboards, exactly
**one data point** — the KPI Matrix's 6 numeric targets — ever reads
anything the interview wrote, and only via the `onboarding_answers` table
directly (never via `brand_profiles`). Every other module is blind to the
interview entirely.

---

## 4. The parallel "shared BrandProfile" mechanism (and why it doesn't help)

There *is* a cross-module profile abstraction in the code, added under a
"Shared BrandProfile (P0-B)" fix dated 2026-11-08 — but it is a **third,
separate** storage location from both `onboarding_answers` and
`brand_profiles`:

- `_get_or_create_brand_id` (`main.py:1466-1486`) resolves/creates a row in
  the `brands` table (`BRAND_TABLE`, env `BRAND_OWNERSHIP_TABLE`, default
  `"brands"`) — one row per `user_id`, and `brands.id` is the actual
  `brand_id` used throughout the rest of the platform (this is presumably
  what `b84f3c7a-91d2-4e89-b210-6c9a3f5a1101` is).
- `_load_brand_profile` / `_save_brand_profile` (`main.py:1489-1534`) read
  and merge a JSONB blob at `brands.ai_context`, scoped by `id` AND
  `user_id`.
- This `ai_context` blob is populated **only** from each generator's own
  request body (`brand_name, industry, tone, colors, product_service,
  target_market, slogan, business_type, primary_platform,
  social_media_links, competitors` — see the `_save_brand_profile` call at
  `main.py:2437-2443`), and is read/written by exactly 3 endpoints: Brand
  DNA (`main.py:2430,2437`), Audience (`main.py:2612,2625`), and SWOT
  (`main.py:8893,8895`). Intelligence, Strategy, Content, and Market
  Opportunity never touch it (confirmed in §3).
- Nothing in `_load_brand_profile`, `_save_brand_profile`,
  `_get_or_create_brand_id`, `analyze_brand`, the audience endpoint, or the
  SWOT endpoint reads `onboarding_answers` or `brand_profiles`. The
  "shared" profile and the interview's answers are two parallel systems
  that never intersect.

So even the 3 modules that *do* have a shared-context mechanism (Brand DNA,
Audience, SWOT) get that context from each screen's own form fields
re-entered at generation time — not from the interview — and the other 4
modules (Intelligence, Strategy, Content, Market Opportunity) have no
shared-context mechanism at all; each is a standalone prompt built from its
own single-call request body.

---

## 5. Where the chain breaks — most likely root cause

**There is no path from `onboarding_answers` (what the interview actually
saves) to any of Brand DNA, Audience, SWOT, Intelligence, Strategy, Content
Generator, or Market Opportunity.** Concretely, three independent breaks
compound:

1. **Keying mismatch at the write.** The interview stores everything under
   `user_id` (`onboarding_answers` PK, migration 019 line 13). The rest of
   the platform (as of the 2026-11-08 "Shared BrandProfile" fix) is
   organized around `brand_id` = `brands.id` (`main.py:1460-1463`,
   explicit comment: "scoped to the caller's own brand_id only"). The 4
   interview answers that do get write-through-copied go to
   `brand_profiles`, a table keyed by its own surrogate `id` + `user_id`
   with **no `brand_id` column** (`migrations\001...sql:49-65`) — so even
   that copy cannot be joined to a specific `brands.id` /
   `brand_id` by any later query.
2. **The write-through target is never read.** `brand_profiles` (the sink
   for `top_offers`, `monthly_budget`, `social_links`, `target_markets`) is
   write-only in this codebase — zero `supabase.table("brand_profiles")`
   reads exist anywhere outside the interview module itself (§2). Even if
   the keying problem above didn't exist, nothing downstream would ever
   look at that table.
3. **Everything else never queries `onboarding_answers` at all.** The only
   production code that reads `onboarding_answers` is
   `stated_kpi_targets()` (`interview.py:151-161`), called from exactly one
   place, `/api/kpi-matrix` (`main.py:4379-4385`), and only for 6 numeric
   target fields. The other 12 interview questions — including
   `primary_goal`, `business_model`, `competitors`, all three baselines
   (leads/revenue/CPL today), `active_channels`, `team_size`, and
   `spend_approver` — are read by **nothing** in the codebase.

**Most confident single root cause:** *there is no shared "Brand Profile"
abstraction that both the interview and the generators read from.* The
interview writes to `onboarding_answers` (keyed by `user_id`), the generators
(Brand DNA/Audience/SWOT) read/write a separate `ai_context` JSONB blob on
`brands` (keyed by `brand_id`) that is populated only from each generator's
own per-call form fields, and the remaining four generators
(Intelligence/Strategy/Content/Market Opportunity) read from neither store —
they take only the literal body of the single HTTP request that invoked
them. Each of the three storage locations (`onboarding_answers`,
`brand_profiles`, `brands.ai_context`) was built independently at a
different point in the project's history (migration 019 vs. migration 001
vs. the 2026-11-08 "P0-B" fix) and none of them was ever wired to feed the
others. For the Gymshark pilot specifically, this means: however completely
and accurately the interview was filled in, it is architecturally
impossible for that data to appear in Brand DNA, Audience, SWOT,
Intelligence, Strategy, Content Generator, Market Opportunity, or any
dashboard built from those outputs, except for the KPI Matrix's 6 numeric
targets — and this is a static-code-path conclusion (§0), not a confirmed
observation of the live Gymshark row, since no DB access was available in
this environment.

---

## Files examined (with relevant line ranges)

- `Backend\app\api\interview.py` (whole file, 162 lines)
- `Backend\app\services\interview.py` (whole file, 283 lines)
- `migrations\019_onboarding_interview.sql` (whole file, 34 lines)
- `migrations\001_repair_policies_and_brands.sql` lines 1-140
- `Backend\main.py` lines 190-250, 840-930, 1460-1534, 2400-2570, 2996-3250,
  3141-3250, 4330-4392, 5300-5390, 8862-8900 (ranges), 9051-9120, 9250-9320
- `Backend\tests\test_interview.py` (grep only, lines referencing
  `onboarding_answers`/`brand_profiles`)
- `Frontend\app\(dashboard)\interview\page.tsx` lines 1-60
- `Backend\app\engines\persona_engine.py`, `ml_infrastructure\brand_memory.py`,
  `ml_infrastructure\webhook_handlers\google_webhooks.py` (grep: these read
  the `brands` table, not `brand_profiles` or `onboarding_answers`)
- `Backend\app\api\v1\zone10_11.py`, `Backend\app\api\v1\api_gateway.py`
  (grep only, confirm `brand_dna`/`brands` usage, not interview data)
