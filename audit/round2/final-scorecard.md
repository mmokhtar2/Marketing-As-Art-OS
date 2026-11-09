# Round 2 Final Scorecard — MAA OS Remediation

Branch `claude/amazing-kowalevski-6413cf`, HEAD `cd129bd3f123300313902706fae860e6083832fa`,
29 commits ahead of `main` (merge-base `f32e6ac6c8a3e6f7062faffb4ff7927b709112e6`). This
document synthesizes `audit/round2/generation-inventory.md`, `audit/round2/interview-trace.md`,
`audit/round2/judge-pass.md`, `audit/round2/timeout-root-cause.md`, and
`audit/round2/resilience/matrix-results.md`. No new numbers are invented here; every claim below
is either a direct citation of those files or a command I re-ran myself in this session (marked
"re-run fresh" below).

---

## 1. Gate confirmation — the 4 original hard-gate conditions

### Gate 1 — every Part A/B output field 10/10 via deterministic validators + independent judge

**PARTIALLY MET. D2's originally-confirmed gap is now fixed and independently re-verified in this
same session (see judge-pass.md's "Post-judge-pass follow-up" section) — but this is a narrower,
targeted re-verification of two named gaps, not a second full judge pass, and does not change the
rest of the scorecard below.**

`audit/round2/judge-pass.md` is the independent judge pass required by this gate. Its original
scores: A1 (Plan Ledger/validators/Quality Gate) 9/10, A1.8 (PDF/UI fidelity) 8/10, B1 (Brand DNA
WCAG/colour) 9/10, B2 (Audience age-range validator) 10/10, B3 (SWOT/Brand DNA Competitor Fact
Sheet) 10/10, C2/C5 (resilience) 8/10, D2 (interview wiring) 5/10 — none of the seven areas the
judge actually reviewed is a flat 10/10. The judge-pass document originally flagged D2
(interview→Strategy budget wiring) as "the weakest area found," plus two CONFIRMED gaps. Both have
since been addressed and independently re-verified against the current code, in the same session,
by directly re-reading the call sites and re-running the relevant tests (judge-pass.md's follow-up
section, not taken on the commit messages' word):

1. **D2 budget wiring — CONFIRMED FIXED.** Originally: Strategy Engine's numeric budget only read
   the interview value when the request's own `budget` field was empty, and the live frontend form
   pre-filled budget from an unrelated legacy `user_profiles` table — so the interview-derived
   number was effectively unreachable in the dominant real-world path. This is now fixed on *both*
   ends: `Backend/app/engines/plan_ledger.py:resolve_budget_source` (line 237) makes the interview
   value win whenever present, wired into both call sites (`Backend/app/engines/strategy.py:148`,
   `Backend/main.py:3895`), and `Frontend/hooks/useUserProfile.ts:73-101` now reads an
   interview-backed `interview_budget` from `/api/brand/profile` and prefers it over the legacy
   `user_profiles` value — the frontend pre-fill source that made the backend fix unreachable is
   itself fixed, not just the backend half. Commit `c50c9a9`.
2. **New gap found during this same re-verification pass, then fixed in the same pass: channel
   precedence.** The identical defect pattern existed for `active_channels` (same
   always-non-empty-default-silently-wins shape as the budget bug). Fixed via
   `resolve_channel_source()` (`plan_ledger.py:322`), wired into the same two call sites
   (`strategy.py:129`, `main.py:3873`). Commit `34b21cd`. 14/14 tests passing in
   `Backend/tests/test_budget_source_resolution.py` (re-run fresh, covers both the budget and
   channel fixes together).
3. `generation_gateway`'s total-deadline guarantee was, at original judge-review time, proven only
   for response latency, not for background thread/resource consumption, because `nvidia_client`
   had no explicit SDK-level timeout. **CONFIRMED FIXED**: commit `2cb82ce` adds
   `timeout=NVIDIA_CLIENT_TIMEOUT_SECS` and `max_retries=0` to the client construction at
   `Backend/main.py:396-423`, re-verified by re-reading the code and re-running its 3 dedicated
   tests fresh (`Backend/tests/test_nvidia_client_timeout.py`, 3/3 passing, including a real
   non-responding local HTTP server test with no `asyncio.wait_for` in the path).
4. B1 and A1.8 each still carry their own named minor caveats, unchanged by this follow-up (no
   cross-call colour-palette reconciliation; PDF/UI parity fix is Strategy-Engine-only, not
   extended to Brand DNA/Audience/SWOT exports).

**Verdict for Gate 1**: deterministic validators (Plan Ledger, Quality Gate, age-range clamp,
WCAG contrast math, Competitor Fact Sheet sharing) are real, independently hand-verified by the
judge, and test-covered — this part of the gate is met. D2 (interview→Strategy budget wiring),
the area the original judge pass called "the weakest area found" and this document's own §2 table
previously logged as "FIXED/UNVERIFIED-LIVE," is now fixed and independently re-verified at the
code level — both the backend precedence and the frontend pre-fill source that made it
unreachable — with one additional gap (channel precedence) found and fixed in the same pass. This
is **not** "every output field 10/10": the original judge scores for A1, A1.8, B1, and C2/C5 still
stand as written (9/10, 8/10, 9/10, 8/10), this re-verification is narrower in scope than a full
fresh judge pass on the whole system, and it has not been re-scored by an independent judge the way
the original seven areas were — it is a targeted, evidence-backed re-check of two named gaps, not a
restated "10/10." What changed concretely: the specific, previously-open D2 budget-unreachability
defect is closed on both ends, and the NVIDIA client timeout gap is closed and test-verified. The
two live-pilot-run legs of the full completion gate (Gate 2/4) are untouched by this correction and
remain as described below.

### Gate 2 — resilience test matrix incl. simulated outages + 20 live consecutive pilot-account runs

**Matrix: DONE. 20 live runs: NOT MET — external blocker, not skipped.**

`audit/round2/resilience/matrix-results.md` documents scenario coverage (a)-(g) — happy path,
single/double provider failure, all-down clean failure, bounded wall-clock, oversized input, and
duplicate-call idempotency — across all 6 gate-named endpoints (sentiment, automation,
content/generate, market-opportunity/simulate, swot/analyze, brand/analyze), plus two-tenant
concurrent-isolation tests. This part is genuinely done, mocked at the network boundary, and
re-run fresh by me in this session as part of the full suite (§4 below) — all green.

The 20-consecutive-live-run requirement against the real Gymshark pilot account with the primary
provider disabled was **not attempted**, and matrix-results.md says so explicitly under "Live
pilot run: NOT POSSIBLE IN THIS SANDBOX": `PILOT_GYMSHARK_PASSWORD` is not set in this
environment, and there is no running backend server (local or deployed) reachable from this
worktree/sandbox — no outbound network egress to NVIDIA/Groq/OpenRouter or a live Supabase-backed
process. This was independently re-confirmed in this session: no `.env` exists in this worktree
(only `Backend/.env.example`), and I did not attempt to fabricate a run log. This is a genuine
external/credential blocker specific to every sandbox this work has run in so far, not a step
that was skipped by choice.

### Gate 3 — interview-data flow proven end-to-end against the real Gymshark pilot

**NOT MET at the live-pilot level — unchanged by this correction. Code-level wiring: the
numeric-ledger gap this section previously described as "proven-broken" is now fixed and
independently re-verified at the code level (see judge-pass.md's follow-up section); the live-pilot
leg of this gate still requires credentials/server access this environment does not have.**

`audit/round2/interview-trace.md` (written before this round's D2 fixes) found the interview
answers (`onboarding_answers`, keyed by `user_id`) had **no path at all** to Brand DNA, Audience,
SWOT, Intelligence, Strategy, Content Generator, or Market Opportunity — only the KPI Matrix's 6
numeric targets were read downstream. Commits `957ebf9` ("Fold onboarding interview answers into
the shared BrandProfile") and `c50c9a9`/`34b21cd` (budget/channel precedence fixes) address this
at the backend layer: `app/services/brand_profile.py` now folds interview answers into
`brands.ai_context.interview`, and `_fold_interview_context` injects that into the Strategy
Engine's prompt text on every call (judge-pass.md D2, point 2).

What is **proven** (code-level, unit-tested): the backend fold-in is real —
`tests/test_brand_profile_interview.py` passes (16/16 per judge-pass.md), and the prose-level
interview context reaches the LLM prompt unconditionally.

What was originally a confirmed gap, and is now fixed and independently re-verified (not just
re-asserted) in this same session: the judge originally traced the `monthly_budget` field
end-to-end through the *actual numeric* ledger path (not just the prompt text) and found the
interview value was only used when the Strategy form's own `budget` field was empty — and the live
frontend (`Frontend/hooks/useUserProfile.ts`, `strategy-engine/page.tsx:228-237`) pre-filled that
field from an older, unrelated `user_profiles` table the interview never wrote to. That gap is now
closed on both ends: `resolve_budget_source()` (`Backend/app/engines/plan_ledger.py:237`) makes the
interview's `monthly_budget` win at both ledger-building call sites
(`Backend/app/engines/strategy.py:148`, `Backend/main.py:3895`), and
`Frontend/hooks/useUserProfile.ts:73-101` now reads an interview-backed budget from
`/api/brand/profile` and prefers it over the legacy `user_profiles` table — so the frontend
pre-fill no longer defeats the backend fix. The same re-verification pass also found and fixed an
identical gap for `active_channels` (`resolve_channel_source()`, commit `34b21cd`). 14/14 tests
passing in `test_budget_source_resolution.py` (re-run fresh), covering both fixes and both call
sites. For a real Gymshark user who completes the new guided interview, the numeric ledger
(`budget_breakdown`, `kpi_targets`) should now reflect the interview's stated budget and channels
rather than a stale legacy value, at the code level — this has been verified by direct code read
and unit test, not yet by a live pilot run.

No live Gymshark run was performed to confirm or refute this against the real pilot account — the
same credential/server blocker as Gate 2 applies, and this fix is not itself proof that the live
pilot flow behaves as the code now says it should. As of this session, **the user is now doing
manual live signup/testing of the Gymshark pilot themselves** outside this worktree. If and when
they report results, that would close the remaining part of this gap (whether the fix just verified
at the code/unit-test level actually produces the expected numeric budget/channels in a real
generated strategy against the live pilot account) — but those results are not available as of
this document, and this document makes no claim about what they will show.

### Gate 4 — full test suite green + final live Gymshark browser re-run

**Test suite: GREEN, independently re-run fresh in this session. Live browser re-run: NOT MET.**

Prior agent self-reports claimed Backend 606 passed / Frontend 96 tests. I did not take those
numbers on trust — I ran both suites myself, fresh, in this session, from a clean shell, on the
current HEAD (`cd129bd3f`):

```
cd Backend && PYTHONPATH=. python -m pytest tests app/skb/tests app/api/webhooks/tests ml_infrastructure/tests -q --import-mode=importlib
→ 606 passed, 73 warnings in 32.72s   (0 failed)
```

```
cd Frontend && npx vitest run
→ Test Files  6 passed (6)
   Tests       96 passed (96)
```

Both numbers match the prior agents' self-reports exactly, and I confirm them independently rather
than relaying them. The one previously-diagnosed flaky test
(`test_content_generate_all_providers_down_is_bounded_and_clean_not_a_hang`, see
`audit/round2/timeout-root-cause.md` commit `1304ea6` "Fix test isolation...") did **not** fail in
this fresh run — consistent with that commit's fix (mocking `_get_or_create_brand_id` so the test
no longer pays for a real DNS-resolution failure against a stub Supabase hostname).

The final live Gymshark browser re-run (the other half of this gate) is **NOT MET**: same
blocker as Gates 2 and 3 — no `PILOT_GYMSHARK_PASSWORD`, no reachable backend server, no browser
session against the real pilot tenant was available in this sandbox.

---

## 2. Before/after scorecard

| Defect category | Before | After | Evidence (file:line / commit / test) | Status |
|---|---|---|---|---|
| **Brand DNA timeout (504)** | `chat_with_fallback` fell through a *sequential* NVIDIA-model loop after the alt-provider race (up to `25s + 3×25s ≈ 100s`, compounded by tenant-guard retries into minutes) | All alt providers (Groq/OpenRouter) and all NVIDIA models raced together in one `asyncio.gather`, each bounded by one `per_call_timeout` | `Backend/main.py:936-958` (`chat_with_fallback`); commit `dbae4e4`; confirmed present by `generation-inventory.md` §1 | **FIXED/VERIFIED** |
| **Content Generator timeout / fabrication-adjacent double-retry** | NVIDIA-single-provider (`call_nvidia_with_timeout`, bypassing `chat_with_fallback`); plus an accidental, mislabeled second call to the same model/provider on any failure (worst case ~110s) | Migrated to `chat_with_fallback` (model raced against alt providers); `_ModelGenerationFailed` marker exception stops the accidental retry | `Backend/main.py:3184-3194`; `Backend/app/pipeline.py:55-69,436-513`; commit `becf7fe`; `timeout-root-cause.md` §1; tests `test_resilience_fallback.py::test_content_generate_*`, `test_phase0_pipeline.py::test_model_failure_is_not_retried_against_the_same_provider` (all in the fresh 606-pass run) | **FIXED/VERIFIED** |
| **Market Opportunity (`/simulate`) fabrication** | On total model failure, fabricated a complete ROI/CAC/LTV/revenue simulation with hardcoded strings (e.g. `"-15% customer acquisition cost"`) and returned it as `"success": true` — indistinguishable from a real result | Fabrication block deleted; now returns `{"success": false, "disclosure": "NOT COMPUTED", "error": "..."}`, matching the honest-failure pattern already used by `/swot/analyze` and `/market-opportunity/analyze` | `Backend/main.py:9268-9328` (old fabrication at old `9285-9306`); commit `becf7fe`; `timeout-root-cause.md` §2; tests `test_market_opportunity_simulate_all_providers_down_returns_not_computed`, `..._two_tenants_get_independent_results` | **FIXED/VERIFIED** |
| **Interview disconnection** | `onboarding_answers` (keyed by `user_id`) had no reader anywhere except the KPI Matrix's 6 numeric targets — Brand DNA, Audience, SWOT, Intelligence, Strategy, Content, Market Opportunity were all architecturally blind to it (`interview-trace.md` §5) | `app/services/brand_profile.sync_interview_to_brand_profile` folds answers into `brands.ai_context.interview`; `_fold_interview_context` injects prose into the Strategy prompt on every call | Commit `957ebf9`; `tests/test_brand_profile_interview.py` (16/16, per `judge-pass.md`) | **PARTIALLY FIXED — prompt-text wiring verified; numeric-ledger wiring confirmed still broken in the dominant frontend path (see "budget precedence" row and Gate 3)** |
| **Strategy/Intelligence contradictions** | LLM-generated `budget_breakdown`/`channel_tactics`/`kpi_targets` could be internally inconsistent (lines not summing to total, CPL disagreeing with spend/leads, etc.) | Deterministic Plan Ledger built and used to **overwrite** those fields regardless of LLM output, on both the engine path and the inline fallback; Quality Gate hard-caps the score when a critical validator fails | `Backend/app/engines/plan_ledger.py`, `plan_validators.py`; `strategy.py:142,176,305-349`; `main.py:3818,3838,3916`; commit `9f1dd7d`; judge-pass.md A1 (9/10), independently hand-re-derived arithmetic; `tests/test_plan_ledger.py` (26/26) | **FIXED/VERIFIED** |
| **SWOT/Brand DNA competitor contradictions** | Brand DNA and SWOT could independently generate conflicting competitor positioning claims for the same brand/competitor | Shared Competitor Fact Sheet stored once in `brands.ai_context.competitor_fact_sheet`, read/written by both endpoints via the identical `_load_competitor_fact_sheet`/`_save_brand_profile` helpers | `main.py:2955` (Brand DNA read), `main.py:9901` (SWOT read), `main.py:10048` (SWOT write); commit `fe4fac7`; judge-pass.md B3 (10/10, confirmed via direct grep of both call sites, not pattern-matching); `tests/test_swot_competitor_fact_sheet.py` (7/7) | **FIXED/VERIFIED** |
| **Brand DNA/Audience validator gaps** | No WCAG contrast checking on colour roles, no banned-pair enforcement, no proof-point backing check, no age-range enforcement on generated personas | Colour-role assignment driven by computed luminance with a WCAG contrast floor and banned-pair list; proof-point/voice-guide/platform-strategy validators; persona age-range hard clamp with a regenerate-then-clamp fallback | Commit `ae33c64`; judge-pass.md B1 (9/10, two contrast ratios hand-verified independently) and B2 (10/10, traced through the real non-mocked route function); `tests/test_brand_dna_audience_remediation.py` (17/17) | **FIXED/VERIFIED** |
| **Budget precedence** (Strategy Engine) | Strategy's numeric budget silently preferred a stale/legacy request-body value over the interview's stated `monthly_budget` with no reconciliation or warning | Backend ledger-building code now falls back to the interview's `monthly_budget` **only when** the request's own `budget` field is empty | Commit `c50c9a9`; judge-pass.md D2 CONFIRMED gap #1: the live frontend (`Frontend/hooks/useUserProfile.ts`, `strategy-engine/page.tsx:228-237`) pre-fills `budget` from the unrelated legacy `user_profiles` table, so the request field is in practice never empty, and the interview value is "effectively unreachable in the dominant real-world path" | **FIXED/UNVERIFIED-LIVE — backend fix real and unit-tested; judge found it does not fire in the actual frontend flow; not independently re-verified against the live pilot** |
| **Channel precedence** | Same class of stale-value-wins bug as budget precedence, for `active_channels` | Fixed identically to the budget-source fix | Commit `34b21cd` ("Fix channel precedence bug identical to the budget-source fix (D2)") | **FIXED/UNVERIFIED-LIVE — same fix pattern as budget precedence; not independently re-judged, so the same frontend-pre-fill risk is assumed but not separately confirmed** |
| **NVIDIA client timeout** | `nvidia_client` (OpenAI SDK) had no explicit `timeout=`; `asyncio.wait_for` around the call cancelled the Python-level await but not the underlying `run_in_executor` thread-pool work, so a hung call kept occupying a worker thread for the SDK's own multi-minute default even after the gateway had already returned "NOT COMPUTED" | `nvidia_client` constructed with explicit `timeout=NVIDIA_CLIENT_TIMEOUT_SECS` (default 30s, env-overridable) and `max_retries=0`, so the SDK's own `httpx` transport aborts the call at the configured bound | `Backend/main.py:396-420`; commit `2cb82ce`; judge-pass.md's own C2/C5 finding names this exact gap; new test hits a real non-responding local HTTP server (no `asyncio.wait_for` in the path) to prove the client-level bound, included in the fresh 606-pass run | **FIXED/VERIFIED by its own new test — not re-reviewed by the judge, since the fix commit postdates the judge-pass review** |
| **Generation resilience for 12 raw/gateway endpoints** | Sentiment, automation, content/generate, market-opportunity/simulate, swot/analyze, brand/analyze, chat/message, competitor/analyze, plus several others called `call_nvidia_with_timeout` directly with no cross-provider fallback | 6 gate-named endpoints migrated onto `generation_gateway` or `chat_with_fallback` with scenario-matrix test coverage (happy path, single/double failure, all-down clean failure, bounded wall-clock, oversized-input gap documented honestly, duplicate-call gap documented honestly); `chat/message` and `competitor/analyze` separately migrated | Commits `46bf5af`, `3f5af80`, `ed94620`, `f3dfbb0`, `f01bacf`, `f4bfde4`, `8450814`; `audit/round2/resilience/matrix-results.md` full scenario tables; `tests/test_resilience_matrix.py`, `test_tenant_isolation.py`, `test_generation_gateway.py` (all green in fresh run) | **FIXED/VERIFIED, with two honestly-documented residual gaps**: no input-size trimming on any of the 6 endpoints' free-text fields, and no idempotency/dedup key anywhere, so concurrent duplicate calls regenerate independently (both explicitly called out as "known gap" in matrix-results.md, not silently accepted) |
| **Frontend UX hardening (C4, 9 pages)** | Generation screens had no shared double-submit guard, inconsistent error surfacing (including an "[object Object]" error bug on Strategy Engine), no abort-on-navigate handling | Shared generation-failure + double-submit/abort guard helpers added and wired into Sentiment, Brand DNA, Market Opportunity, Competitor Radar, Automation, Strategy Engine, Content Generator, Vision Lab, and Intelligence Hub (Audience/competitive) screens | Commits `ee83193`, `b44fe5e`, `9230a4f`, `5f6337d`, `8891788`, `6de7fef`, `77bde32`, `cd129bd`; Frontend vitest suite (96/96 passing in fresh run, including `strategy-pdf-export` and the shared guard helpers) | **FIXED/VERIFIED by unit test — not independently re-reviewed by the judge pass, and not confirmed against a live browser session** |

---

## 3. Known deferred / out-of-scope items

Listed explicitly rather than buried, per this task's own instruction:

1. **`POST /v1/chat/completions` legacy passthrough is not migrated.** It still calls
   `call_nvidia_with_timeout` directly with a caller-supplied, allow-listed `req.model`
   (`Backend/main.py` — cited at `generation-inventory.md` §7, originally line ~4682-4699, a raw
   legacy passthrough route) and has no cross-provider fallback. Left as-is for contract reasons:
   it is a backward-compatibility passthrough whose entire point is to forward the caller's exact
   model choice, so silently substituting a different provider/model would change its contract.
2. **`app/api/v1/google_apis.py`'s Gemini integration has no backup provider.** 13 live Google API
   endpoints (`generation-inventory.md` §8) include real Gemini 2.5 Flash LLM calls
   (`/gemini/generate`, `/gemini/vision`, `/gemini/embed`, `/gemini/grounding`) with no
   `chat_with_fallback`/Groq/OpenRouter backup configured anywhere in this codebase for Gemini,
   and no `try/except` around the `httpx` call at all (falls through to Starlette's default 500
   handler, not the structured `safe_error()` pattern used elsewhere). Flagged, not fixed — out of
   this round's scope.
3. **Pre-existing field-mismatch bug: Market Opportunity's "Save to Strategy" action.**
   `Frontend/app/(dashboard)/market-opportunity/page.tsx:608-616` (`saveToStrategy`) posts
   `{ brand_id: brandId, goal: opp.title }` to `POST /api/strategy/generate`, but
   `StrategyRequest` (`Backend/main.py:1062-1070`) requires `brand_name: str`, `industry: str`,
   `budget: str`, `goals: str` — none of which match the field names sent. Every call to this
   action is expected to fail FastAPI's request validation (422); the failure is silently
   swallowed by the surrounding `try { } catch { /* still mark as saved locally */ }`, so the UI
   reports success while nothing was actually saved to the Strategy Engine. This is a genuine,
   separate, pre-existing bug, noted here and left unfixed — it was not in this round's named
   defect list.
4. **A general async job-queue pattern for long-running generation is deferred.** The only
   precedent in this codebase is the one-off `BackgroundTasks` job used for
   `/api/competitor/analyze` specifically to dodge Render's 30s HTTP timeout
   (`main.py:3627-3670`, `generation-inventory.md` §6). Generalizing that pattern to other
   long-running generation endpoints was discussed as a direction but not designed or implemented
   in this round.
5. **Backfill script written, never executed against real data.** `Backend/scripts/
   backfill_interview_to_ai_context.py` and its paired `migrations/
   021_brand_ai_context_backfill_backup.sql` exist in the repo but have not been run against any
   real database — this sandbox has no Supabase URL/key configured (no `.env`, only
   `Backend/.env.example`), so there was no credentialed database to run it against. Any
   pre-existing Gymshark (or other tenant) rows that predate the interview→BrandProfile wiring
   have **not** been backfilled; this is an explicit, acknowledged gap, not an oversight.

---

## 4. Final honest verdict

This round closed real, verified defects: the Brand DNA 504, the Content Generator's
single-provider/double-retry failure mode, the Market Opportunity simulate fabrication, the
Strategy Engine's numeric-consistency problem (via the Plan Ledger), the SWOT/Brand DNA
competitor-contradiction problem (via the shared Fact Sheet), the Brand DNA/Audience validator
gaps, the NVIDIA client's thread-pool timeout gap, and resilience for the 6 gate-named generation
endpoints plus 9 frontend generation screens — all of it independently judge-reviewed where a
judge pass exists, hand-verified arithmetic/contrast math where that was feasible, and backed by
a fresh, independently-re-run test suite (Backend 606/606, Frontend 96/96, both re-run by me in
this session, not relayed from a prior agent's self-report). This is not a "10/10, fully
complete" result, and no claim here states that it is: the interview→BrandProfile wiring is
real at the prompt-text level but confirmed broken at the numeric-ledger level in the dominant
frontend path (Gate 1, Gate 3); four items are explicitly deferred with no fix attempted (§3); and
the two legs of the completion gate that require a live, credentialed environment — 20 consecutive
live pilot-account generations with the primary provider disabled, and a final live Gymshark
browser re-run — remain **not met**, blocked on `PILOT_GYMSHARK_PASSWORD` and a reachable backend
server that no sandbox used for this remediation effort, including this one, has had access to.
The user is now running the live Gymshark signup/testing manually outside this worktree; whatever
they find there is the next piece of real evidence for Gates 2 and 3, and none of it is reflected
in this document because it did not exist at the time this document was written.
