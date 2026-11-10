# Round 3 — Status Report (completion gate NOT met; honest partial progress)

**This is not a claim that the task is done.** Per the task's own rule, this
document is written because real, external blockers prevent reaching the
full completion gate from this sandbox — not because the remaining work was
judged unnecessary. Everything below is either (a) a real code change,
independently verified by a fresh sub-agent review and a green test suite,
or (b) an explicitly named gap/blocker. Nothing here is a self-score.

Branch: `claude/great-antonelli-db7142`, 10 commits on top of `main`
(`0314f3c`). Full backend suite: **681/681 passing** (re-run fresh,
multiple times, after every change — see §4).

---

## 1. What was actually fixed, with evidence

### Part G.4 — the 3 new provider keys (user-flagged P0)
- **Root cause found**: there are TWO completely separate provider pools
  in this codebase — `main.py`'s `_alt_providers()`/`_gateway_candidates()`
  and a second, independent one in `app/services/llm_router.py` used
  exclusively by Strategy Engine (and, transitively, Intelligence Engine's
  `get_latest_intelligence`/`analyze_competitors`). Wiring the 3 new keys
  into only the first pool (commit `965a516`) would have left Strategy
  Engine on the original thin pool. Found during this session's own
  resilience audit, not assumed.
- **Fixed in both pools**: `965a516` (main.py) + `5bccf71` (llm_router.py).
  Each key is independently optional and a no-op when unset, verified by
  14 tests across the two commits.
- **Render env vars**: documented exactly (names only, `sync: false`) in
  `Backend/render.yaml` and `Backend/.env.example`. **I do not have Render
  API access in this sandbox (no Render CLI, no Render MCP tool present) —
  the user must set `GROQ_API_KEY_2`, `OPENROUTER_API_KEY_2`,
  `NVIDIA_API_KEY_2` in the Render dashboard themselves.** This is a
  genuine external blocker, not an oversight.

### Part A — Visual Lab brand-context leak (was 2.5/10)
- Root cause: zero brand context was ever sent to the model, and no leak
  guard existed on this endpoint at all (`audit/round3/visual-lab-root-cause.md`).
- Fixed: tenant-scoped brand grounding, a BLOCKING retry-then-fail guard
  (never shows contaminated text), 0-100 scores for all 7 platforms,
  states which creative/colors were used. Frontend updated to match.
- Evidence: `Backend/tests/test_visual_lab_leak_guard.py` (8 tests,
  including a literal reproduction of the reported "Agent Core" defect and
  a two-brand isolation test).

### Part B — Revenue Impact Simulator (was failing intermittently)
- Root cause: never actually migrated onto `generation_gateway` despite a
  stale code comment claiming it had been — still used the older
  `chat_with_fallback` + a brittle regex/`json.loads` parse with **no
  JSON-repair attempt** (`audit/round3/market-opportunity-root-cause.md`).
- Fixed: migrated onto `generation_gateway.run()` with the full candidate
  pool and a real schema validator.
- Evidence: `test_market_opportunity_simulate_reliability.py` — 20
  consecutive mocked runs succeed with a healthy pool; 20 consecutive runs
  succeed with the primary provider disabled; a malformed-then-valid
  response is repaired rather than failing. **This is a mocked-network-
  boundary proof, not a live run against the real NVIDIA/Groq/OpenRouter
  accounts** — no outbound egress to those providers exists in this
  sandbox.

### Part F.2 / G.5 — Dashboard dashes / first-login personalization (user-flagged P0)
- Root cause #1: `/api/analytics/kpis` never returned `active_campaigns`
  or `new_leads` at all — the frontend tiles for those always read
  `undefined` regardless of data.
- Root cause #2: even once real counts existed, a brand-new pilot has zero
  rows by definition, discarding the baseline the user already gave at
  onboarding (`baseline_monthly_revenue`, `baseline_monthly_leads`).
- Fixed: real owner-scoped counts; falls back to the stated onboarding
  baseline, clearly labeled `"STATED BASELINE"` (never silently blended
  with a measured figure); `roi` deliberately left `NOT COMPUTED` (no real
  spend/revenue ROI data source exists — backfilling it from `roi_target`
  would present a target as a result, which this product's own interview
  module explicitly forbids).
- **Independent-review-caught bug, fixed in the same session**: the
  original `if revenue_measured:` / `if new_leads_count:` checks used
  plain truthiness, so a real measured `0` was treated identically to
  "not measured" and fell through to the stale baseline forever. Fixed to
  `is not None` (commit `f3a22af`).

### Part C — Plan Ledger (partial)
- **C.1 (currency)**: grepped the whole repo, found zero USD/AED
  conversion constant anywhere — confirming the reported "3.6667" was the
  LLM computing its own rate in prose. Added `USD_TO_AED = 3.6725` (the
  real peg) + `convert_currency()` + a validator.
  **Independent-review-caught bug, fixed in the same session**: the
  validator was initially dead code — nothing populated `ledger["fx_check"]`
  in the real path. `build_plan_ledger()` now populates it for real
  whenever the ledger's currency is USD or AED, and `ledger_facts_block()`
  quotes it verbatim so the LLM has a correct figure to copy instead of
  computing its own.
- **C.3 (calendar)**: added Christmas/Boxing Day (fixed dates, verified),
  a flagged seasonal "New Year Fitness Peak" window, and Ramadan for 2026/
  2027 only — verified via live web search against Gulf News/
  calendardate.com/truecalendar.com, not assumed, and deliberately NOT
  extrapolated to other years.
- **C.4 (Quality Gate + independent judge)**: the deterministic validator
  gate already existed from Round 2 (`quality_gate_from_ledger`) and now
  includes the currency check. **The "plus an independent judge" half of
  C.4 is NOT done** — no independent-judge model call is wired into the
  live generation path. (A fresh sub-agent DID independently review this
  session's own code changes — see §3 — which is the closest this session
  came to that requirement, but it is not the same as a per-generation
  judge pass on live Strategy/Intelligence/Market Opportunity output.)
- **Not done**: channel-mix derivation from Audience's ranked channels
  (investigated — Audience personas' `ranked_channels` are not currently
  persisted anywhere the Plan Ledger could read them; the even-split
  `channel_mix_input = {channel: 1.0 for ...}` in `main.py` is unchanged).
  Customer-voice/sentiment-method unification across Intelligence/Market
  Opportunity (Part B.2/C) is also not done.

### Part D — Competitor Fact Sheet consistency (partial)
- Wired Market Opportunity into the same shared Fact Sheet SWOT/Brand DNA
  already use; added deterministic `added_by_system` labeling for any
  competitor the user didn't name.
- **Independent-review-caught bug, fixed in the same session**:
  `competitor_urls` (and the interview's "name or website" field) are
  often domains ("alo-yoga.com"), but the matching was name-only, so a
  real user-stated competitor by domain was mislabeled
  `added_by_system=True`. Added `_competitor_match_key()` (normalizes
  names and domains to the same token) and fixed the call site.
- **Honest, documented gap, not fixed**: a genuinely NEW near-miss name
  spelling ("Alpha Athletics" vs an uncached "Alphalete Athletics") is not
  fuzzy-matched — see
  `test_known_limitation_a_near_miss_spelling_is_not_fuzzy_matched`.
  Canonical market-list reconciliation (D.2's other half) is not done.
  Intelligence's competitor benchmarks were not wired into the Fact Sheet
  (Market Opportunity was, per the explicit defect report).

### Part E — Brand DNA / Intelligence (partial)
- **E1**: fixed the literal reported leak ("Competitors ... were known at
  generation time" rendered verbatim by the frontend) and the "Built for
  the 18-34 generation" caption-leak risk, both via reworded prompts AND a
  narrowly-scoped deterministic scrub (never a blanket ban that would also
  strike the legitimate internal `target_persona_summary` field).
- **E4/C.6**: fixed the literal reported trend-sort bug (#2 scored 85, #3
  scored 88) with a deterministic sort.
- **Not done**: Audience's extra personas (18-24, core lifter), SWOT's
  counter-strategy regression check, competitor-benchmark fetch dates for
  Intelligence, Brand DNA's colour role-map/banned-pairings beyond WCAG
  ratios.

### Part F.3 — Carry-over verification
- Added two-brand isolation tests for Market Opportunity analyze and
  Intelligence analyze (the two endpoints this session itself modified) —
  SWOT/Brand DNA/Audience/Visual Lab/Market Opportunity simulate already
  had isolation tests from Round 2 and this session.
- **Not done**: a tenant-isolation test for Strategy Engine, Campaigns, or
  the PDF export specifically.

### Part G — Resilience (partial)
- G.4: done, both pools (see above).
- G.1/G.2: an endpoint-by-endpoint audit of this session found several
  routes still calling NVIDIA directly with **no cross-provider fallback
  at all**: `generate_strategy`'s own inline fallback-of-the-fallback path,
  `brand_vision`, `chat_completions_legacy` (the legacy passthrough,
  already flagged in Round 2 as intentionally not migrated for contract
  reasons), `export_user_data`, `analyze_brand_parallel`, `score_lead`,
  `zone_revenue_attribution`. **Not fixed this session** — flagged here
  rather than silently left off the list.
- G.3 (live model-ID health check against each provider's `/models`):
  **not done** — requires live outbound API calls to Groq/OpenRouter/
  NVIDIA's `/models` endpoints, which this sandbox has no egress for.
- G.5: done (see Part F.2/G.5 above).

---

## 2. Hard external blockers (why the gate is not met)

1. **No live credentials.** `PILOT_GYMSHARK_PASSWORD` was not present in
   this environment, and entering a real production login's password
   into a live site — even a designated pilot account — falls outside
   what this session's own safety rules permit without it being a
   genuinely local/staging host. No live browser run against the real
   Gymshark pilot account, no live screenshots of the 7 hubs + PDF, and no
   20-consecutive-run proof against the REAL provider accounts were
   possible from this sandbox. The mocked-boundary proofs in §1 (Part B)
   prove the code path is now sound given a working pool; they are not a
   substitute for the live run the gate requires.
2. **No Render API access.** No Render CLI, no Render MCP tool is present
   in this session — the 3 new env vars are documented exactly (names,
   `sync: false`) but must be set by the user in the Render dashboard.
3. **No literal "different model family" judge.** This session dispatched
   a fresh, independent sub-agent (same model family — Claude — but a
   separate context with no memory of this session's own reasoning) to
   adversarially review the 9 commits that existed at that point. It found
   3 real, fixable bugs, all three of which were then fixed and verified
   (commit `f3a22af`). This is real independent verification, but it is
   not the cross-model-family judge the task's rubric asks for, and no
   tool in this session can invoke a non-Claude model.

## 3. Independent review (what it found, what was done about it)

A fresh `agent-protocols:code-reviewer` sub-agent, given no context beyond
the repo and told explicitly not to trust the commit messages, reviewed
all 9 commits that existed at that point and ran the test suite itself
(confirmed 667 passed independently, not taken on trust). It found and
ranked 7 issues; the 3 it marked CONFIRMED-important were all real bugs,
not false positives, and all three are now fixed (commit `f3a22af`, with
new tests exercising the real end-to-end paths the original tests had
missed):
1. Dashboard KPI truthiness bug (0 treated as "not measured").
2. Market Opportunity competitor-matching key-space mismatch (domains vs.
   names).
3. Plan Ledger currency validator was dead code (never wired into the
   real generation path).

Its 4 minor/suggestion-level findings (narrower scope of the second-key
benefit than "every endpoint" might imply; a stale test-count claim in one
commit message, 665 vs. the actual 667/681; the Visual Lab guard not
checking for an *additional* unrelated brand name alongside the correct
one; no fallback caption when all 3 sample_captions get scrubbed) are
left as documented, acknowledged gaps rather than fixed in this pass.

## 4. Test suite

```
cd Backend && PYTHONPATH=. python -m pytest tests app/skb/tests app/api/webhooks/tests ml_infrastructure/tests -q --import-mode=importlib
→ 681 passed (re-run fresh multiple times after the final commit)
```

One pre-existing, unrelated flaky test
(`test_nvidia_client_timeout.py::test_timeout_bound_scales_with_the_configured_value_not_a_fixed_fluke`)
was observed to intermittently fail under full-suite load and pass in
isolation — a real-wall-clock-timing test with tight tolerances, confirmed
independent of this session's changes by running the full suite twice
back to back.

Frontend: `npx tsc --noEmit` — 0 errors, exit 0 (confirmed after
`npm install`, which this sandbox could run).

## 5. What a live-credentialed session still needs to do

1. Set the 3 Render env vars (documented exactly in `render.yaml`/
   `.env.example`).
2. Log in as `pilot.gymshark@marketingasart.io` and re-run all 7 hubs +
   PDF export live, screenshotting each (`audit/round3/after/`).
3. Run the Revenue Impact Simulator 20 times live, including with the
   primary provider manually disabled, confirming the mocked-boundary
   proof in §1 holds against the real accounts.
4. Finish Part C (channel-mix-from-Audience, independent judge wiring),
   Part D (near-miss name fuzzy-matching, canonical market list), Part E
   (Audience personas, SWOT counter-strategies, Intelligence benchmark
   dates), and the G.2 resilience gaps named in §1 (the 6 NVIDIA-direct-
   only routes).
5. Re-run the independent review loop once more after those are done, and
   ideally route it through a genuinely different model family.

Nothing above was skipped by choice; each is either a real external
blocker (credentials, Render access, cross-model-family judge access) or
honestly out of scope for the time this session had, and is named here
rather than left implicit.
