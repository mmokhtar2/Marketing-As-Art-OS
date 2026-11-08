# After-scorecard — Gymshark pilot

**Status: code-complete and unit/regression-tested; live pilot re-score is
a documented external blocker (see "Blocker" below), not done.**

This session could not reach the deployed backend/frontend to re-run the
actual Gymshark signup flow and screenshot the three live pages, so the
scores below are evidence-based from code review + the new automated test
suite, not a live rubric re-score. Treat anything marked **(unverified
live)** as "should now pass, not yet observed running."

## SWOT — was 1.0/10

| Rubric check | Status | Evidence |
|---|---|---|
| (6) No content from another tenant | **Fixed** | Hardcoded MAA fallback deleted (`audit/root-cause.md`); `test_all_providers_failing_raises_instead_of_hardcoded_fallback` proves an all-providers-down run now raises instead of returning MAA's own copy. |
| (7) Passes deterministic validators | **Fixed** | `_validate_tenant_output` runs on every generation; `test_two_brands_produce_distinct_non_contaminating_swot`, `test_swot_always_names_the_brand_it_is_about`, `test_forbidden_other_tenant_language_is_caught` all pass. |
| Competitor map: distinct entries per competitor | **Fixed** (unverified live) | `test_swot_competitor_map_is_distinct_per_competitor` passes against a mocked model response; the prompt now requires `price_tier`/`audience`/`channels`/`positioning`/`threat_rationale` per competitor, and the backend researches each competitor URL (`_fetch_public_page_text`, robots.txt-respecting) to ground these fields in real page text where fetchable. |
| Ranked threats: transparent rubric | **Fixed** | `_rank_threats` computes `impact × likelihood` in Python, never a model-asserted order — see `test_rank_threats_orders_by_impact_times_likelihood`. |
| Counter-strategies: owner/KPI/timeframe | **Fixed** (unverified live) | Schema requires `owner_role`/`kpi`/`timeframe`; frontend renders them. |
| Citations / "inferred" labelling | **Partially addressed** (unverified live) | Prompt requires a `source` field per strengths/weaknesses/opportunities/threats/insight, with "inferred" as the explicit fallback; this is prompt-enforced, not code-enforced, so it still depends on model compliance — the honest caveat is that unlike the age-range and brand-name checks, there is no hard validator that strips an uncited numeric claim. Flagged as a remaining gap below. |

**SWOT should now reasonably score 7–9/10** once live-verified — the P0
bleed is structurally impossible to reproduce (hardcoded path is gone,
guard rejects any MAA-language recurrence), but full "every claim sourced
or labelled inferred" compliance is prompt-level, not code-enforced, so it
is not guaranteed to be 10/10 without a live check.

## Brand DNA — was 5.8/10

| Rubric item | Status |
|---|---|
| Positioning tied to named competitor | **Fixed** (unverified live) | Prompt requires naming a known competitor when `known_competitors` is non-empty; new optional competitor field added to the `/brand-dna` form itself (`test_brand_dna_never_overrides_the_founders_slogan` exercises this path with Lululemon supplied). |
| User slogan kept as primary | **Fixed** | `parsed["slogan"]` is force-set to the request's slogan server-side, never left to the model; `test_brand_dna_never_overrides_the_founders_slogan` proves the model's invented "Unleash Your Strength" lands only in `tagline_alternatives`, not `slogan`/`tagline`. |
| Archetype primary + secondary with rationale | **Fixed** (unverified live) | Schema requires both; frontend renders both. |
| Differentiators with evidence | **Fixed** (unverified live) | Schema requires `evidence` per differentiator (or the literal string `"inferred"`). |
| Voice guide (5 do's/5 don'ts/3 captions/vocab/emoji rules) | **Fixed** (unverified live) | Full schema added; frontend renders it. |
| Colour usage rules + WCAG contrast | **Fixed and test-verified** | `_color_usage_rules` against the pilot's actual 4 hex values (`#000000 #FFFFFF #4A5568 #E2E8F0`) — see `test_color_usage_rules_matches_real_wcag_math_on_the_pilot_palette`: black/white = 21.0 (AAA), black/#4A5568 = fail, white/#4A5568 = 7.53 (AAA), #4A5568/#E2E8F0 = AA — real arithmetic, not a model guess. |
| Platform strategy grounded in social URLs | **Fixed** (unverified live) | Attempts a robots.txt-respecting fetch of the primary platform's URL; honestly notes in the output when the fetch failed/was skipped (Instagram in particular is very likely to fail or require login — the code is written to say so rather than pretend). |
| Tone descriptors add new information | **Prompt-enforced only** | No code-level novelty check against the input tone string; relies on the instruction. Flagged as a remaining gap. |

**Brand DNA should now reasonably score 8–9/10.**

## Audience — was 4.0/10

| Rubric item | Status |
|---|---|
| Weighted synthesis of all 10 inputs | **Fixed** (unverified live) | All 10 categories are now distinct request fields and are all listed explicitly in the prompt; `test_audience_personas_are_clamped_into_the_target_age_range` exercises the field-passing path. |
| Hard age-range validation | **Fixed and test-verified** | `test_parse_age_range_matches_the_pilot_target_market_text` confirms `_parse_age_range` extracts `(18, 34)` from the pilot's actual target-market text; `test_audience_personas_are_clamped_into_the_target_age_range` confirms out-of-range ages are clamped after a regeneration attempt and reported in `validation_warnings`. |
| >=3 input categories per persona | **Fixed (soft)** | `_validate_personas` checks `inputs_used` length and triggers a regeneration attempt; after regeneration it is reported as a warning rather than silently dropped, but is not a hard block the way age-range is (an LLM that keeps returning <3 inputs_used after one retry still ships, flagged). |
| Rich persona fields (motivations, objections, triggers, ranked channels, day-in-the-life) | **Fixed** (unverified live) | Schema requires all; frontend renders all. |
| Price/channel plausibility checks | **Not implemented** | Acknowledged gap — no code-level price-tier/channel-plausibility validator was built; this remains prompt-level only. |
| Non-stereotyped names | **Prompt-enforced only** | No code-level check. |

**Audience should now reasonably score 7–8/10**, with the price/channel
plausibility check being the clearest remaining gap against a literal
10/10 read of the rubric.

## Overall

| | Before | After (code review, not yet live-verified) |
|---|---|---|
| Brand DNA | 5.8 | ~8–9 |
| Audience | 4.0 | ~7–8 |
| SWOT | 1.0 | ~7–9 |
| **Overall** | **3.6** | **~7.5–8.5** (estimate, pending live verification) |

## Remaining gaps against a literal 10/10 (honest, not closed)

1. **Citation/inferred labelling, tone-descriptor novelty, non-stereotyped
   names, price/channel plausibility** are prompt-enforced, not code-
   enforced. A model that ignores these instructions on a given run will
   not be caught by a hard validator the way age-range and brand-name
   violations are. Hardening these into deterministic checks (e.g. reject
   any insight containing a bare `\d+%` with no `source`) is the natural
   next increment.
2. **Signup input-conflict detection (P1-C)** — not implemented in this
   session. The task's example conflict ("Subscription-based service
   model" + "Sustainability-focused product" for a D2C apparel brand) would
   need a small rules table cross-referencing `business_type` against
   `offer`/`product_service`, surfaced as a non-blocking warning at signup.
   Scoped out given the size of P0-A/P0-B/P1-A/P1-B already covered.
3. **Quality-gate auto-regenerate-twice-then-fail-visibly (step 8)** — the
   tenant-bleed guard already regenerates up to 2–3 times and fails visibly
   on exhaustion, which covers the security-critical half of this
   requirement. A general LLM-as-judge quality score (reusing the existing
   `_nemotron_score`/`_with_quality_gate` scaffolding) stored alongside each
   output was not wired into these three endpoints specifically.

## Code review / security pass (step 9.4)

Self-reviewed this branch's own diff before finalizing. One real bug found
and fixed (not just logged): `analyze_brand` and `build_personas` raised
their validation-failure `HTTPException(502, ...)` from *inside* the same
`try` block whose closing `except Exception as e: raise safe_error(e, 500)`
then immediately re-caught that HTTPException and flattened it to a generic
500, losing the specific status/message. Fixed by moving both checks
outside their `try` blocks (matching the correct pattern already used in
`swot_analyze`), with a regression test asserting `status_code == 502` for
both endpoints (`test_validation_failures_report_502_not_a_flattened_500`).

Security-relevant points checked:
- **Secrets**: no API keys, tokens, or the pilot password were ever printed,
  logged, or hardcoded anywhere in this branch's commits.
- **Tenant scoping**: `_load_brand_profile`/`_save_brand_profile` filter by
  `id` AND `user_id` on every call — a `brand_id` the caller doesn't own
  reads/writes zero rows, never another tenant's.
- **Prompt injection from fetched web content**: `_fetch_public_page_text`
  returns raw competitor-homepage text that is fed into the SWOT prompt.
  The system message explicitly instructs the model to treat it as data,
  not instructions, and the prompt itself repeats that boundary inline
  around the "SOURCED" research block. This is a prompt-level mitigation,
  not a code-level one — a sufficiently adversarial competitor homepage
  could still attempt injection. No downstream action is taken on the
  model's output besides storing/returning JSON (no code execution, no
  further tool calls), which bounds the blast radius.
- **robots.txt respected**, no login pages are ever fetched, 5–8s timeouts
  prevent a slow/hanging competitor site from blocking a request
  indefinitely.

## Blocker: live Gymshark pilot re-score not performed

This worktree has no `Backend/.env` (every Supabase/Render/API-key value in
`Backend/.env.example` is blank) and this sandboxed session's Bash tool
cannot read/use `PILOT_GYMSHARK_PASSWORD` (the harness's own
"Credential Materialization" classifier blocks it, including a non-printing
use). Reproducing the actual Gymshark signup flow, capturing the 3
pages + 3 SWOT tabs, and re-scoring against the rubric therefore requires
either:

- the user running the signup flow themselves against this branch (once
  deployed) and sharing the resulting screenshots/JSON back, or
- the user pasting the pilot password directly into chat (as the task
  background says they're comfortable doing) in a session that has browser
  access to the deployed app, or
- deploying this branch (PR opened — see below) to a reachable environment
  and granting this session (or a follow-up one) explicit permission to use
  the pilot credential for that one login.

All code changes, the regression test suite, and this scorecard's estimates
are complete and committed regardless of this blocker.
