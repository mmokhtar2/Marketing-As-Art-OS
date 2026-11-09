# Resilience test matrix results — Part C5 (Round 2 audit)

Scope: the six already-gateway-backed endpoints named in the completion
gate — `/api/sentiment/score`, `/api/automation/create-sequence`,
`/api/content/generate`, `/api/market-opportunity/simulate`,
`/api/swot/analyze`, and Brand DNA's `/api/brand/analyze`. All tests run
with every external network call mocked (no real API keys, no live
providers). Test files:

- `Backend/tests/test_resilience_matrix.py` — the per-endpoint scenario
  matrix (a)–(g) below.
- `Backend/tests/test_tenant_isolation.py` — two new tests at the bottom
  (`test_two_brands_concurrent_one_swot_call_fails_over_one_succeeds_no_leak`,
  `test_two_tenants_concurrent_through_generation_gateway_no_breaker_or_ring_buffer_leak`)
  for the concurrent two-tenant isolation requirement.
- `Backend/tests/test_resilience_fallback.py` — pre-existing coverage this
  report cites rather than duplicates (Content Generator's and Market
  Opportunity Simulate's all-down/bounded/two-tenant tests were already
  there and are good).

Two different resilience architectures exist in this codebase, and the
"covered" claims below are honest about which one each endpoint uses:

- **`app/services/generation_gateway.py`** (sentiment, automation): tries
  candidates **sequentially**, with a per-provider:model circuit breaker,
  bounded retries, and one JSON-repair attempt per candidate before moving
  on. "primary / backup 1 / backup 2" maps directly onto configured
  candidate order.
- **`chat_with_fallback()`** in `main.py` (content, market-opportunity/
  simulate, swot, brand/analyze): **races** every alt provider + every
  listed NVIDIA model in one `asyncio.gather` and returns the first
  candidate, **in list order**, whose result is a non-empty string. It has
  **no schema/JSON awareness** — see the "malformed JSON" finding below.

---

## Scenario legend

- (a) happy path, primary succeeds
- (b) primary fails one way (500 / timeout / 429 / malformed JSON / empty
  text / auth-error) → a backup succeeds
- (c) primary **and** first backup fail → second backup succeeds
- (d) all providers down → clean typed failure (never a crash, never a
  fabricated success), and a later call succeeds once "restored"
- (e) wall-clock for an all-down sequence stays bounded, not N timeouts
  stacked
- (f) oversized input handled without an unbounded prompt blowing past the
  timeout (trim/chunk, or an honest check of what actually happens today)
- (g) repeated/duplicate rapid calls don't double-fire side effects
  (idempotency)

---

## `/api/sentiment/score` (generation_gateway, 3 candidates: MODEL_MAIN →
MODEL_FAST → MODEL_DEEPSEEK_FAST)

| Scenario | Status | Test |
|---|---|---|
| (a) | **Covered** | `test_sentiment_happy_path_primary_succeeds` |
| (b) 500/timeout/429/malformed/empty/auth | **Covered** (parametrized, all 6 kinds) | `test_sentiment_primary_failure_kind_fails_over_to_backup[*]` |
| (c) | **Covered** | `test_sentiment_primary_and_first_backup_fail_second_backup_succeeds` |
| (d) | **Covered** | `test_sentiment_all_providers_down_is_clean_typed_failure_and_then_recovers` |
| (e) | **Covered** | `test_sentiment_all_down_wall_clock_is_bounded_not_hanging` |
| (f) | **Covered, as a gap** | `test_sentiment_oversized_input_is_sent_unmodified_no_trimming_exists` — `SentimentRequest.recent_mentions` has no `max_length` and `score_sentiment` performs no truncation/chunking; a 500KB string is forwarded to the provider verbatim. This is a **real gap**, not a feature to pretend exists. The one genuine resilience property that does hold is that a provider-side context-window rejection would surface as an ordinary failure kind, which (b) already proves fails over correctly. |
| (g) | **Not covered — known gap** | `test_sentiment_duplicate_rapid_calls_each_trigger_their_own_generation_known_gap` proves two concurrent, identical calls make two independent provider calls. There is no idempotency key on `SentimentRequest` and no dedup/coalescing logic anywhere in `score_sentiment` or `generation_gateway.run()`. Sentiment scoring has no side effect beyond the LLM call itself (no DB write), so "double-charge" in the literal sense doesn't apply, but duplicate concurrent calls do mean duplicate (billable) provider calls. |

## `/api/automation/create-sequence` (generation_gateway, 2 candidates:
MODEL_AUTOMATION → MODEL_FAST)

| Scenario | Status | Test |
|---|---|---|
| (a) | **Covered** | `test_automation_happy_path_primary_succeeds` |
| (b) | **Covered** (parametrized, all 6 kinds) | `test_automation_primary_failure_kind_fails_over_to_only_backup[*]` |
| (c) | **N/A** | This endpoint is configured with only 2 NVIDIA candidates (no alt Groq/OpenRouter providers reach it either way in these tests, consistent with its real candidate set) — there is no "second backup" to fail over to. Not faked as covered. |
| (d) | **Covered, with a caveat found by the test itself** | `test_automation_all_providers_down_is_clean_typed_failure_and_then_recovers`. **Finding**: `MODEL_AUTOMATION` and `MODEL_FAST` both default to the identical underlying model string (`"openai/gpt-oss-20b"`), so `generation_gateway`'s circuit breaker — keyed by `"provider:model"` — treats them as **the same key**. A real outage opens one breaker that blocks *both* candidates at once, and recovery requires the breaker's cooldown (30s default) to elapse, not just the provider coming back. The test proves recovery by explicitly resetting the breaker (standing in for the 30s cooldown) rather than sleeping 30s in the suite — the underlying finding (these two "candidates" are not actually diverse providers today) is real and should be looked at separately from this task. |
| (e) | **Covered** | `test_automation_all_down_wall_clock_is_bounded` |
| (f) | **Covered, as a gap** | `test_automation_oversized_input_is_sent_unmodified_no_trimming_exists` — same finding as sentiment: `AutomationRequest.goals` has no size limit. |
| (g) | **Not covered — known gap** | `test_automation_duplicate_rapid_calls_each_trigger_their_own_generation_known_gap` — same absence as sentiment. Automation sequences also have no persistence step in this function (the generated sequence is returned, not written to a table here), so there's no literal "double-write" to guard against, but duplicate concurrent calls still mean duplicate provider calls. |

## `/api/content/generate` (chat_with_fallback inside the governed pipeline:
one router-selected NVIDIA model raced against alt providers)

| Scenario | Status | Test |
|---|---|---|
| (a) | **Covered** | `test_content_generate_happy_path_primary_succeeds` |
| (b)/(c) | **Covered** (one representative failure kind — NVIDIA 500, alt provider backup succeeds) | `test_content_generate_nvidia_fails_alt_provider_backup_succeeds`. Not parametrized across all 6 failure kinds the way sentiment/automation are — `chat_with_fallback` has no schema/retry/repair layer, so from its point of view every failure kind collapses to "this candidate's awaited task raised an exception", already proven once; re-running it 6 times with different exception types would not exercise new code paths the way it does for `generation_gateway`'s classifier. |
| (d) | **Covered** (pre-existing + new recovery half) | `test_content_generate_all_providers_down_is_bounded_and_clean_not_a_hang` (`test_resilience_fallback.py`, pre-existing — also the one flaky test named in the task; see flaky-test verdict below) proves the clean-failure half; `test_content_generate_all_providers_down_then_recovers` (new, this file) proves the "then recovers" half, which the pre-existing test didn't check. |
| (e) | **Covered** (pre-existing) | `test_content_generate_all_providers_down_is_bounded_and_clean_not_a_hang` |
| (f) | **Covered, as a gap** | `test_content_generate_oversized_product_description_is_embedded_unmodified_no_trimming_exists` — `ContentRequest.product_service` has no size limit. |
| (g) | **Not covered — known gap** | `test_content_generate_duplicate_rapid_calls_each_regenerate_known_gap`. Content Generator **does** have a side effect worth flagging beyond the LLM call: it goes through `run_governed`/`app/pipeline.run`, which (per `audit/round2/generation-inventory.md` §3) may itself retry the same model once on a governance-vs-model-failure confusion — that's a pre-existing, separately-documented issue, not something this test re-litigates. No idempotency key exists on `ContentRequest`. |

## `/api/market-opportunity/simulate` (chat_with_fallback, 2 NVIDIA
candidates: MODEL_MAIN, MODEL_FAST — no alt providers configured in the
endpoint's own call)

| Scenario | Status | Test |
|---|---|---|
| (a) | **Covered** | `test_market_opportunity_simulate_happy_path_succeeds` |
| (b)/(c) | **Covered** (one representative kind — NVIDIA 500, other NVIDIA model in the same race succeeds) | `test_market_opportunity_simulate_some_candidates_failing_still_succeeds` |
| (d) | **Covered** (pre-existing) | `test_market_opportunity_simulate_all_providers_down_returns_not_computed` (`test_resilience_fallback.py`) — also the endpoint with the historically worst finding (fabricated ROI/CAC/LTV on total failure), now fixed and regression-guarded. |
| (e) | **Covered** (pre-existing) | `test_market_opportunity_simulate_all_providers_failing_stays_bounded` |
| (f) | **Covered, as a gap** | `test_market_opportunity_simulate_oversized_opportunity_title_is_embedded_unmodified` — `SimulateRequest.opportunity_title` has no size limit. |
| (g) | **Not covered — known gap** | `test_market_opportunity_simulate_duplicate_rapid_calls_each_regenerate_known_gap`. Worth noting precisely: this endpoint was *already* fixed to have **no caching** (`test_market_opportunity_simulate_two_tenants_get_independent_results`, pre-existing — removing the old `call_nvidia_with_cache` was specifically to stop two tenants sharing a cached result). The flip side of "no caching" is confirmed here: even the *same* caller's duplicate rapid call regenerates from scratch rather than being deduped — there was never an idempotency key to begin with, cache or no cache. |

## `/api/swot/analyze` (chat_with_fallback, 3 NVIDIA candidates: MODEL_MAIN,
MODEL_FAST, MODEL_DEEPSEEK_FAST)

| Scenario | Status | Test |
|---|---|---|
| (a) | **Covered** | `test_swot_happy_path_primary_candidate_succeeds` |
| (b)/(c) | **Covered** (two of three candidates fail, third succeeds) | `test_swot_some_candidates_failing_still_succeeds_via_the_race` |
| (d) | **Covered** (pre-existing P0-A regression guard + new recovery half) | `test_all_providers_failing_raises_instead_of_hardcoded_fallback` (`test_tenant_isolation.py`, pre-existing — the literal regression guard for the deleted hardcoded-SWOT-fallback bug) proves the clean-failure half; `test_swot_all_providers_down_is_clean_failure_never_a_crash_and_then_recovers` (new) proves the "then recovers" half. |
| (e) | **Covered** | `test_swot_all_down_wall_clock_is_bounded` |
| (f) | **Covered, mixed** | `test_swot_oversized_competitor_research_is_embedded_unmodified_no_trimming_exists`. SWOT actually has **one real, existing size limit**: fetched competitor homepage text is truncated to 900 chars per competitor (`r["text"][:900]` in `main.py`). But the request's own free-text fields (`brand_name`, `industry`) have no limit at all and are embedded in the prompt unmodified — the test proves the un-limited half honestly rather than claiming the whole endpoint trims input. |
| (g) | **Not covered — known gap** | `test_swot_duplicate_rapid_calls_each_regenerate_known_gap`. SWOT does persist (writes to `swot_history`/BrandProfile via `_save_brand_profile`/the Competitor Fact Sheet), so a genuine duplicate-request race here is a real-world concern (two near-simultaneous SWOT regenerations for the same brand could race on that write) — this is a legitimate finding worth a follow-up, not just a cosmetic gap. |

## Brand DNA — `/api/brand/analyze` (chat_with_fallback, 3 NVIDIA
candidates: MODEL_FAST, MODEL_MAIN, MODEL_DEEPSEEK_FAST)

| Scenario | Status | Test |
|---|---|---|
| (a) | **Covered** | `test_brand_dna_happy_path_primary_succeeds` |
| (b)/(c) | **Covered** (two of three fail, third succeeds) | `test_brand_dna_some_candidates_failing_still_succeeds_via_the_race` |
| (d) | **Covered** (new) | `test_brand_dna_all_providers_down_raises_cleanly_and_then_recovers` — no pre-existing all-down test for this specific endpoint existed before this task (only the "never overrides the slogan" and tenant-isolation tests existed for Brand DNA); this closes that gap. |
| (e) | **Covered** | `test_brand_dna_all_down_wall_clock_is_bounded` |
| (f) | **Covered, as a gap** | `test_brand_dna_oversized_social_links_are_embedded_unmodified_no_trimming_exists` — `slogan`/`social_media_links` have no size limit. |
| (g) | **Not covered — known gap** | `test_brand_dna_duplicate_rapid_calls_each_regenerate_known_gap`. Brand DNA also persists (`db_upsert_async` into `businesses`), so the same race concern as SWOT applies. |

---

## Architectural finding: `chat_with_fallback` has no JSON/schema awareness

Proven directly against `chat_with_fallback` itself (not mocked at a
higher layer) by
`test_chat_with_fallback_accepts_first_listed_malformed_success_over_a_later_valid_one`
in `test_resilience_matrix.py`: when the **first-listed** candidate in a
race returns a non-empty but malformed string, `chat_with_fallback`
returns that malformed text as "the" result — even though a **later**
candidate in the exact same race returned valid JSON. This is because
`chat_with_fallback` only checks `if text:` (truthy/non-empty), never
schema validity, and iterates results in fixed list order after
`asyncio.gather` has already collected everything.

Practical consequence for Content Generator, Market Opportunity Simulate,
SWOT, and Brand DNA: "malformed JSON" from the first-listed candidate does
**not** get the same automatic-failover treatment it gets on
`generation_gateway`-backed endpoints (sentiment, automation), which have
an explicit schema validator plus one JSON-repair attempt before moving to
the next candidate. What these four endpoints DO have, and what is
separately verified, is that the malformed text then fails
`parse_json_response`'s own `isinstance(parsed, dict)` check one layer up,
which raises a clean, typed error (502/500) rather than crashing or
fabricating a result — so the failure mode is honest, just not the same
"backup silently takes over" story as the gateway-backed endpoints. This
is reported as a real architectural gap, not glossed over as equivalent
resilience.

---

## Live pilot run: NOT POSSIBLE IN THIS SANDBOX

The spec also calls for 20 consecutive live generations against the real
pilot (Gymshark) account with the primary provider disabled, requiring 0
errors/timeouts. This was **not attempted**: `PILOT_GYMSHARK_PASSWORD` is
not set in this environment, and there is no running backend server
reachable from this sandbox (no network egress to NVIDIA/Groq/OpenRouter,
no live Supabase-backed server process). Both prerequisites the task
anticipated as "likely missing" are in fact missing. No run log has been
fabricated for this requirement — it needs a real server process with real
provider credentials and the pilot account's actual password, in an
environment with outbound network access, none of which this sandbox has.

---

## Flaky-test verdict — UPGRADED from "intermittent" to a real, diagnosed gap

`test_content_generate_all_providers_down_is_bounded_and_clean_not_a_hang`
(`test_resilience_fallback.py`) was rerun in isolation **4 times** in this
sandbox (once as part of the full-suite run, once standalone with `-v`,
and twice more in a background loop), in addition to its failure inside
the full-suite run reported below:

```
pytest tests/test_resilience_fallback.py::test_content_generate_all_providers_down_is_bounded_and_clean_not_a_hang -q
```

**Result: failed all 5/5 times in this sandbox**, with elapsed times of
2.11s, 1.18s, and three more failures in the 1-2s range — consistently
over its `< 1.0s` threshold, not intermittently. Per this task's own
instruction not to wave off a consistent failure, this is reported as a
real finding rather than re-stamping the prior two agents' "just flaky"
verdict unexamined. However, the diagnosis is **not** a regression in the
`chat_with_fallback`/resilience logic the test is named for — it is a test
isolation gap:

- The test calls `main.generate_content(req, ...)` directly, which before
  ever reaching the mocked `chat_with_fallback`/pipeline path first calls
  `await _get_or_create_brand_id(owner_id, "")` — and that function is
  **not mocked** by this test (unlike every brand-DNA/SWOT test in this
  task's own new suite, which do mock it via `_no_op_profile`/`_brand_dna_
  no_op`).
- In this sandbox, that unmocked call attempts a real DNS lookup against
  the stub Supabase URL (`https://stub.supabase.co`) and fails via
  `[Errno 11001] getaddrinfo failed` (visible in the captured log of every
  failing run), which costs real wall-clock time **inside** the window the
  test measures as `elapsed`, on top of the intentionally-mocked 0.2s
  provider delay.
- A fully network-isolated CI runner (no DNS resolution for an unregistered
  hostname at all, failing near-instantly) would see less of this cost than
  this particular sandbox does, which plausibly explains why two prior
  agents in (presumably) different sandboxes called this "intermittent" —
  the actual variable is each environment's DNS-failure latency, not the
  resilience code's own timing.

**Verdict**: this is a real, reproducible gap in the test's own isolation
(missing a profile/Supabase mock), not a regression in Part C2/C5's
resilience work, and not touched by this task's changes (this test file
was not modified here). It is left as-is per this task's scope (fixing
`test_resilience_fallback.py`'s mocking was not in scope for Part C5), but
is flagged here explicitly rather than silently re-asserting "just flaky."

---

## Backend test suite

Command (from `Backend/`, exactly as `.github/workflows/ci.yml`'s
`backend-tests` job runs it):

```
PYTHONPATH=. python -m pytest tests app/skb/tests app/api/webhooks/tests ml_infrastructure/tests -q --import-mode=importlib
```

Result: **1 failed, 561 passed** (104.21s). The one failure is the known
`test_content_generate_all_providers_down_is_bounded_and_clean_not_a_hang`
timing test, diagnosed in detail in the "Flaky-test verdict" section above
— every other test in the full CI command, including all new tests added
in this task, passed. No other failures occurred, and no test in this
task's own new files failed.
