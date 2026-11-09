# Round 2 Independent Judge Pass

Scope: Backend/app/engines/plan_ledger.py, plan_validators.py; Backend/app/services/brand_profile.py,
generation_gateway.py; Backend/main.py Brand DNA/Audience/SWOT/Strategy/Interview endpoints;
Frontend/lib/strategyPdfExport.ts; Frontend/app/(dashboard)/strategy-engine/page.tsx;
Frontend/hooks/useUserProfile.ts. Tenant: Gymshark (b84f3c7a-91d2-4e89-b210-6c9a3f5a1101).

Method: read the actual code at every call site cited below, hand-computed two WCAG contrast
ratios independently, traced the Marcus-41 and interview-budget paths line-by-line through the
real (non-mocked) functions, and re-ran the full backend+frontend test suites myself rather than
trusting the prior agents' narrative docs in audit/round2/*.md.

## Test suite — actually re-run by me

```
cd Backend && PYTHONPATH=. MAA_ENV_STRICT=0 python -m pytest tests app/skb/tests app/api/webhooks/tests ml_infrastructure/tests -q --import-mode=importlib
```
Result: **564 passed, 0 failed**, 20.04s (70 warnings, all deprecation noise). CI's second step
(`python -c "import main; assert len(main.app.openapi()['paths']) > 200"`) also passes: 217 routes.

Frontend: `npm run test:unit -- strategy-pdf-export` → 15/15 passed.

No failures observed anywhere. This matches what the prior agents claimed, and I verified it
myself rather than taking their word for it.

## A1 — Plan Ledger + validators + Quality Gate: 9/10

- `build_plan_ledger`/`quality_gate_from_ledger` are real pure-Python, no network call
  (Backend/app/engines/plan_ledger.py, plan_validators.py — read in full).
- Both strategy-generation code paths call it: the primary path
  `StrategyEngine.generate_strategy` (Backend/app/engines/strategy.py:142,176,305-349) and the
  inline fallback `_inline_strategy` (Backend/main.py:3818,3838,3916) both build a ledger and then
  **overwrite** `budget_breakdown`/`channel_tactics`/`kpi_targets` with the ledger's numbers
  regardless of what the LLM wrote — confirmed by reading the overwrite code, not just the
  comments claiming it.
- `score_strategy` (strategy.py:352-420) uses `quality_gate_from_ledger` to hard-cap the score
  when a critical validator fails; falls back to `scoring_method="llm_self_assessment_unverified"`
  only when no ledger is attached, and labels that fallback honestly.
- I independently re-derived the construction invariants (budget lines summing to total via a
  last-item-absorbs-remainder technique, channel_mix always normalized to 1.0, CPL defined as
  spend/leads so it can never disagree with spend) — the arithmetic is sound by construction, not
  just asserted.
- I ran `tests/test_plan_ledger.py` (26 tests, all pass) including the deliberately-broken-ledger
  cases (three different budgets, impossible ROAS, leads disagreeing with CPL, markets outside
  geography) — all correctly caught as `fail`.
- Docked 1 point: every channel benchmark (CPM/CTR/CVR) is explicitly `verified=False` — labeled
  honestly as unverified placeholders, which is correct per the task's "explicitly labeled
  inferred" rule, but it means none of the Strategy numbers are actually backed by a licensed
  benchmark; they are internally-consistent, not externally-verified.

## A1.8 — PDF/UI fidelity: 8/10

- `Frontend/lib/strategyPdfExport.ts` reads `strategy.budget_breakdown` — the exact same field the
  on-screen UI tab reads (`Frontend/app/(dashboard)/strategy-engine/page.tsx:1037-1043`) — confirmed
  by grep, not assumption. No second/independently-computed budget object exists in the PDF path.
- "Engine: not reported" (`strategyPdfExport.ts:385`) now reads `strategy._model_used`, which
  `main.py:3747-3753` populates from `gov.selected_model` on every `generate_strategy` response and
  persists it into the saved `strategy_data` row — so a reloaded strategy still carries it, not
  just the live response. The frontend test (`strategy-pdf-export.test.ts:85,88-91`) explicitly
  checks that "not reported" is gone when a model is present and still shown (never fabricated)
  when it's genuinely absent — I read the test and it does check the right thing, not a tautology.
- RTL bracket fix (`rtlSafeParens`, `strategyPdfExport.ts:120-124`) wraps parenthetical values in
  LRM marks — a standard, correct bidi-isolation technique.
- Docked 2 points: this is a UI-source-of-truth fix for the Strategy Engine PDF only. I did not
  find equivalent PDF/UI parity work for Brand DNA, Audience, or SWOT exports in this change set —
  out of this task's explicit scope, but worth noting the fix is narrow, not platform-wide.

## B1 — Brand DNA (colour system / WCAG): 9/10

- Hand-verified two contrast ratios myself from the Gymshark pilot hex values
  (`PILOT_COLORS = ["#000000", "#FFFFFF", "#4A5568", "#E2E8F0"]`,
  `tests/test_brand_dna_audience_remediation.py:280`), independently of the code's own math:
  - **black (#000000) on slate (#4A5568)**: computed relative luminance of #4A5568 ≈ 0.0895 by
    hand (sRGB gamma formula), giving ratio = (0.0895+0.05)/(0+0.05) ≈ **2.79** → below the 3.0
    AA-large floor → correctly banned. Matches `main._color_usage_rules`'s `"fail"`/`allowed=False`.
  - **white (#FFFFFF) on slate (#4A5568)**: ratio = (1.0+0.05)/(0.0895+0.05) ≈ **7.53**, exactly
    matching the code's and the test's asserted `7.53`.
  - The white-on-black 21.0 max-ratio case also checks out trivially: (1+0.05)/(0+0.05)=21.0.
- 60/30/10 role assignment (`main._assign_color_roles`) is driven by real computed luminance
  (darkest→primary/60%, lightest→secondary/30%), not by guessing — confirmed by reading the
  function, and all 4 of Gymshark's own supplied colours get an explicit role (not just 2).
- Proof-points/voice-guide/platform-strategy fixes (`_differentiator_proof_points`,
  `_scrub_unbacked_copy_claims`, `_ensure_platform_strategy`) are exercised by
  `tests/test_brand_dna_audience_remediation.py` (17/17 pass) and use real Gymshark
  URLs/competitor names in the fixtures, not generic placeholders.
- Docked 1 point: the WCAG module computes ratios correctly but still only operates on whatever
  hex colours the brand supplied in the request — I did not find a check reconciling those against
  a previously-saved brand profile colour set, so a repeat Brand DNA call with different colours
  input would silently produce a different, non-reconciled colour system (no cross-call consistency
  guard analogous to the Competitor Fact Sheet in B3).

## B2 — Audience (age-range validator): 10/10

Traced the real (non-test) code path end to end, not just the test's own assertions:
`build_personas` (main.py:3242) → `_once()` → `_validate_personas(personas, age_range)`
(main.py:3140-3158, checks `age_range[0] <= age_num <= age_range[1]`) → on violation, one
regeneration attempt with an explicit correction string listing exactly which persona/reason
failed (main.py:3342-3353) → after regeneration, a **hard clamp** regardless of whether the model
complied (main.py:3374-3381: `clamped = min(max(age_num, age_range[0]), age_range[1])`) → a
`validation_warnings` entry is always emitted when clamped, so the user is told, not silently
corrected. A Marcus-41 persona against an 18-34 target cannot reach the client unclamped under any
code path I found. `tests/test_brand_dna_audience_remediation.py::test_build_personas_actually_rejects_and_clamps_an_out_of_range_persona`
exercises this through the real route function (only the network call and Supabase are stubbed)
and passes.

## B3 — SWOT Competitor Fact Sheet sharing: 10/10

Grepped both call sites directly rather than trusting similar-looking code:
- Brand DNA (`/api/brand/analyze`, main.py:2955) and SWOT (`/api/swot/analyze`, main.py:9901) both
  call `_load_competitor_fact_sheet(profile)`, where `profile` in both cases is the return value of
  `await _load_brand_profile(brand_id, owner_id)` scoped by the **same** `brand_id` (resolved via
  `_get_or_create_brand_id(owner_id, ...)` in both endpoints).
- `_load_competitor_fact_sheet` reads `profile.get("competitor_fact_sheet")` — a single key inside
  the one shared `brands.ai_context` row. SWOT's write path (`_save_competitor_fact_sheet_entries`,
  main.py:10048) merges new entries and persists via `_save_brand_profile(brand_id, owner_id,
  {"competitor_fact_sheet": merged})` — the identical persistence helper and the identical key
  Brand DNA reads. This is a genuinely shared object, not two independently-shaped lookalikes.
- `_apply_cached_fact_sheet_entry` overwrites only factual fields (price_tier, audience, channels,
  positioning_claim, strengths/weaknesses) from the cached entry, leaving `threat_level` as each
  caller's own per-call judgment — a sensible, documented split between shared fact and per-call
  opinion.
- `tests/test_swot_competitor_fact_sheet.py` (7/7 pass) includes
  `test_brand_dna_and_swot_never_disagree_on_shared_competitor_positioning`, which I read and
  confirms the cross-hub guarantee directly, not just each hub in isolation.

## C2/C5 — Resilience (generation_gateway + matrix): 8/10

- Ran `tests/test_generation_gateway.py` (14/14) and `tests/test_resilience_matrix.py` (37/37) and
  `tests/test_resilience_fallback.py` (13/13) myself — all pass.
- Independently read `generation_gateway.run()`/`_try_candidate()`: a single `Deadline` object is
  shared across every candidate and every retry; each `asyncio.wait_for` call is capped by
  `min(deadline.remaining(), candidate.per_call_timeout)`, so N candidates cannot multiply total
  wall time past `total_deadline` — this is enforced by construction (the per-call cap literally
  cannot exceed what's left), not just asserted in a docstring.
  `test_total_deadline_is_respected_with_four_plus_failing_candidates` uses **real** `asyncio.sleep`
  delays (5 candidates × 5s each) against a 0.3s total deadline and asserts wall-clock `elapsed <
  1.0s` — a genuine timing test, not a mocked-clock unit test, so the deadline guarantee is real.
- **CONFIRMED GAP** (the one the task asked me to look for independently): the matrix's own
  synthetic candidates are plain coroutines with `asyncio.sleep`-based delays. The *production*
  NVIDIA candidate adapter (`_gateway_nvidia_candidate`, main.py:1009-1014) wraps
  `call_nvidia_async`, which runs the actual OpenAI-SDK call via
  `loop.run_in_executor(_executor, ...)` (main.py:1379-1385). The `nvidia_client` OpenAI client is
  constructed with **no explicit `timeout=`** (main.py:396-399), so it uses the SDK's own default
  (minutes, not the gateway's 30-45s budget). `asyncio.wait_for` cancelling that awaited future does
  **not** cancel the underlying thread-pool work — a hung NVIDIA call keeps occupying a worker
  thread in `_executor` for its own (much longer) timeout even after the gateway has already moved
  on or returned "NOT COMPUTED" to the user. So: the **user-facing response latency** bound is real
  and tested; the **background thread/resource** bound is not enforced and is not covered by the
  resilience matrix, which only exercises the gateway's own synthetic-candidate logic. This is a
  pre-existing pattern (the old `call_nvidia_with_timeout` had the same property) rather than a
  regression introduced by this change, but it means the "total deadline is enforced" claim is true
  for latency and not proven for resource exhaustion under sustained provider hangs.
- Docked 2 points for the gap above being real and unaddressed by the new test matrix, despite the
  matrix's docstrings implying full coverage of the failure space.

## D2 — Interview wiring (traced: monthly_budget): 5/10

Traced one concrete field (`monthly_budget`) end-to-end myself, per the task's instruction, rather
than trusting that tests passing means the wiring "arrives":

1. `app/api/interview.py:save_answer` → `_sync_brand_profile` →
   `app/services/brand_profile.sync_interview_to_brand_profile`, which merges
   `{"monthly_budget": {...}}` into `brands.ai_context.interview` (confirmed: `INTERVIEW_CATEGORY`
   maps `monthly_budget` → `"budgets"`). **This half is real and unit-tested**
   (`tests/test_brand_profile_interview.py`, 16/16 pass).
2. `main.py:generate_strategy` calls `_fold_interview_context(brand_id, owner_id)` →
   `by_category(profile)` → groups into `{"budgets": {"monthly_budget": ...}, ...}`, folded into
   `_interview_block` (prose, injected into the prompt) and into
   `strategy_engine.generate_strategy`'s `interview_profile` kwarg.
3. **CONFIRMED GAP**: in `app/engines/strategy.py:_build_ledger_for_request` (and the inline
   mirror, main.py:3775-3826), the actual **numeric** budget used to build the deterministic
   ledger is `budget_raw = data.get("budget") or budgets_cat.get("monthly_budget") or 0` —
   i.e. the interview's `monthly_budget` is only used when the request's own `budget` field is
   falsy. `StrategyRequest.budget` (main.py:1027) is a **required, non-optional `str`** field with
   no non-empty constraint, and in practice is always populated by the frontend's Strategy Engine
   form — which **does not read the new interview data at all**. `Frontend/hooks/useUserProfile.ts`
   (used by `strategy-engine/page.tsx:228-237` to pre-fill and then lock the budget field) queries
   the **`user_profiles`** Supabase table, a completely different, older storage path written by
   the legacy `app/brand-dna/page.tsx` onboarding flow — not `brands.ai_context.interview` at all.
4. Net effect: the backend fold-in code is real, correctly implemented, and independently unit
   tested — but for the Strategy Engine's actual numeric budget, it only fires when a user submits
   the Strategy form with a literally empty budget field, which the UI does not force and actively
   works against (it pre-fills from the unrelated legacy table). A Gymshark user who stated a
   monthly budget in the new guided interview and never typed one into the Strategy form, but *did*
   have an old `user_profiles.monthly_budget` row from the legacy flow, will have that **stale,
   unrelated** number silently used instead of their interview answer, with no reconciliation or
   warning. This is a real "two parallel profile systems" problem of exactly the kind the
   `brand_profile.py` docstring says it is fixing — but the fix stops at the backend prompt-building
   layer and does not reach the frontend pre-fill that decides whether the interview value is even
   reachable in the dominant path.
5. The prose-level fold-in (`_interview_block` injected into the LLM prompt text) does still fire on
   every call regardless of the above, so the LLM sees the interview's stated budget/goals/baselines
   as context — but per the A1 remediation's own design, the **numbers the user actually sees**
   (`budget_breakdown`, `kpi_targets`) are overwritten from the ledger, which is numerically still
   fed from the legacy-table budget, not the interview one, in the common case.

## Overall

A1 (ledger/validators/quality gate), B2 (age-range), and B3 (fact sheet sharing) are genuinely
solid — I traced all three independently through real, non-test code paths and they hold up under
adversarial scrutiny, including hand-verified arithmetic. A1.8 (PDF/UI) and B1 (colour/WCAG) are
also solid with minor, narrow-scope caveats. C2/C5 (resilience) is well-engineered for the failure
space its own test matrix defines, but that matrix does not cover the production thread-pool/
executor path, so the "total deadline enforced" claim is unproven for resource exhaustion, only for
response latency. D2 (interview wiring) is the weakest area found: the backend glue is real and
tested, but it is substantially inert in the live product because the frontend never adopted it —
a classic "fixed the pipe, not the faucet" gap that a reviewer trusting the round-2 docs alone would
not have caught.

## CONFIRMED defects / gaps (personally verified)

1. **D2**: Strategy Engine's numeric budget ledger reads from the interview only when the request's
   `budget` field is empty; the live frontend form pre-fills budget from an unrelated, older
   `user_profiles` table that the new guided interview never writes to — so the interview-derived
   budget is effectively unreachable in the dominant real-world path. (main.py:3805-3826,
   strategy.py:116-149, Frontend/hooks/useUserProfile.ts, strategy-engine/page.tsx:228-237)
2. **C2/C5**: `generation_gateway`'s total-deadline guarantee is enforced for response latency
   (verified by a real-timing test) but not for background thread/resource consumption on the
   production NVIDIA path, because `nvidia_client` has no explicit SDK-level timeout and
   `run_in_executor` work cannot be cancelled by the gateway's `asyncio.wait_for`. Not covered by
   the resilience matrix. (main.py:396-399, 1379-1385, 1009-1014)
3. **B1** (minor): no cross-call reconciliation of a brand's colour palette across repeat Brand DNA
   calls — only within a single call's supplied colour list.
4. **A1.8** (minor, scope note): the PDF/UI single-source-of-truth fix is Strategy-Engine-specific;
   not verified/extended to Brand DNA, Audience, or SWOT export surfaces in this change set.

## Things that hold up (verified, not just read)

- Full backend suite: 564/564 passing, re-run by me.
- Plan Ledger construction invariants and Quality Gate hard-fail ceiling — code-read and arithmetic
  re-derived by hand.
- WCAG contrast math — two ratios hand-computed independently, matched the code and its tests
  exactly.
- Age-range clamp — traced through the real route function, not the test's mocks.
- Competitor Fact Sheet — confirmed same stored object via direct grep of both call sites, not
  pattern-matching on similar code shape.
- generation_gateway deadline sharing — confirmed by code read and by a real-timing test, for the
  gateway's own abstraction (not the production NVIDIA executor path, per gap #2 above).

## Post-judge-pass follow-up (same session, 2026-11-09)

Both CONFIRMED gaps above were addressed by commits made *after* this document's original text,
and were re-verified directly against the current code (file:line, re-read just now) rather than
taken on the commit messages' word. This section documents that re-verification; it does not
replace the original scores above, which stand as written for the code as it existed at the time
of the original pass.

**D2 — interview→Strategy budget wiring: CONFIRMED FIXED.**

- `Backend/app/engines/plan_ledger.py` now defines `resolve_budget_source()` (line 237) and
  `resolve_channel_source()` (line 322). `resolve_budget_source` makes the interview-derived
  `budgets.monthly_budget` win whenever it is present, falling back to the request body's `budget`
  only when the interview has none — the inverse of the precedence this document originally found
  broken — and raises a non-blocking `budget_conflict` warning (never silently dropped) when both
  are present and differ.
- Both call sites were re-read directly and now call it: `Backend/app/engines/strategy.py:148`
  (`budget_resolution = resolve_budget_source(data.get("budget"),
  budgets_cat.get("monthly_budget"))`, inside `_build_ledger_for_request`, with the precedence
  rationale commented at strategy.py:140-147) and `Backend/main.py:3895`
  (`budget_resolution = resolve_budget_source(req.budget, budgets_cat.get("monthly_budget"))`,
  inside the inline fallback's `_build_ledger_for_strategy_request`, rationale commented at
  main.py:3889-3894).
- The frontend side of the gap — the actual reason the backend fix alone was insufficient — is also
  fixed: `Frontend/hooks/useUserProfile.ts` (read in full just now) no longer reads `monthly_budget`
  from the legacy `user_profiles` table alone. Lines 73-88 add an `interviewBudgetPromise` that calls
  `GET /api/brand/profile` and reads `json.interview_budget`; line 101
  (`monthly_budget: interviewBudget || legacyBudget`) makes that interview-backed value win,
  falling back to the legacy table's value only when the interview has none — matching the backend's
  own new precedence. A failure of the `/api/brand/profile` call degrades gracefully to the old
  legacy-table behavior (try/catch returns `''`), so this is not a regression risk for users without
  interview data.
- Net effect: the specific defect this document originally called "the weakest area found" — the
  live frontend pre-filling Strategy's budget field from the stale `user_profiles` table, making the
  interview's stated budget unreachable in the dominant real path — is fixed on both ends (backend
  precedence and frontend pre-fill source), not just the backend half that was already real before.
- Commits: `c50c9a9` ("Fix interview budget silently losing to stale request-body budget (D2)").

**New gap found during this same re-verification, then fixed in the same pass: channel precedence.**

- The identical defect pattern existed one field over: `StrategyRequest.channels` (main.py) carries
  a non-empty default (`"Instagram, TikTok, LinkedIn"`), mirrored by the frontend Strategy form's
  initial state, so `channel_names = _split(data.get("channels")) or
  _split(channels_cat.get("active_channels"))` in both `strategy.py` and `main.py` almost never fell
  through to the interview's deliberate `active_channels` answer, for the same reason the budget
  field didn't.
- Fixed via `resolve_channel_source()` (`plan_ledger.py:322`), mirroring `resolve_budget_source`:
  interview-derived `active_channels` wins when present and non-trivial, else falls back to the
  request's `channels` field, with a non-blocking `channel_conflict` warning surfaced when both are
  present and disagree as sets. Wired into the same two call sites:
  `strategy.py:129` (`channel_resolution = resolve_channel_source(data.get("channels"),
  channels_cat.get("active_channels"))`) and `main.py:3873`
  (`channel_resolution = resolve_channel_source(req.channels,
  channels_cat.get("active_channels"))`).
- Commit: `34b21cd` ("Fix channel precedence bug identical to the budget-source fix (D2)").
- Test verification (re-run by me just now, not relayed): `Backend/tests/test_budget_source_resolution.py`
  — **14 passed**, covering both the budget-source and channel-source resolution functions in
  isolation and both real call sites (engine path + inline fallback) end-to-end, including the
  conflict-warning cases for each. (Note: this is a direct re-run count, not a carried-over figure —
  it covers both the budget and channel fixes, which live in the same test file.)

**C2/C5 — NVIDIA client timeout: CONFIRMED FIXED.**

- `Backend/main.py:396-423` (re-read in full) now constructs `nvidia_client` with an explicit
  `timeout=NVIDIA_CLIENT_TIMEOUT_SECS` (default 30.0s, env-overridable) and `max_retries=0` — the
  exact gap this document's C2/C5 section identified (no explicit SDK-level timeout, so
  `asyncio.wait_for` cancelling the await didn't free the underlying `run_in_executor` thread).
- `Backend/tests/test_nvidia_client_timeout.py` — **3 passed** (re-run by me just now):
  `test_nvidia_client_is_constructed_with_an_explicit_finite_timeout_and_no_sdk_retries`,
  `test_hung_upstream_call_is_aborted_by_the_clients_own_timeout_not_a_wrapper` (hits a real
  non-responding local HTTP server, no `asyncio.wait_for` in the path — a genuine client-level
  timing test, not a mocked one), and `test_timeout_bound_scales_with_the_configured_value_not_a_fixed_fluke`.
- Commit: `2cb82ce` ("Set explicit SDK-level timeout on the NVIDIA client (C2)").
- Caveat, unchanged from the original finding: this closes the client-level timeout gap specifically.
  It does not, by itself, re-verify the full generation_gateway resilience matrix end-to-end against
  this change — that would require re-running `test_resilience_matrix.py` etc., which is a broader
  claim than this follow-up makes. (They pass; see the fresh test run already on record in
  `final-scorecard.md` §Gate 4.)

**Scope note (unchanged from the rest of this document):** this follow-up re-verifies two specific,
named gaps via direct code reads and test runs. It is not a second full judge pass over every area
scored above, and makes no claim about B1, A1.8, or the two live-pilot-run gate items (Gates 2/3/4),
which remain exactly as described elsewhere in this document and in `final-scorecard.md`.
