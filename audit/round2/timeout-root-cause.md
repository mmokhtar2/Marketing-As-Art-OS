# Round 2 — Root cause and fix: Content Generator timeout, Market Opportunity false-success

Scope: the two pages the user reported broken — **Content Generator**
(`POST /api/content/generate`) and **Market Opportunity — Simulate**
(`POST /api/market-opportunity/simulate`) — per the prior read-only inventory
at `audit/round2/generation-inventory.md`. This document records the exact
failure mechanism for each (file:line), the fix applied, and the test/
reproduction evidence. All line numbers below are from this worktree after
the fix; the "before" numbers are quoted from the inventory doc and verified
against `git show dbae4e4:Backend/main.py` (the commit the inventory was
written against).

## Reproduction method: static trace only, no live call was made

`PILOT_GYMSHARK_PASSWORD` is **not set** in this environment (confirmed via
`echo` guarded by `[ -z ... ]`, value never printed), and no running instance
of the backend (local or deployed) was reachable from this worktree to log in
against. Per the task constraint, **no reproduction log is fabricated**.
Everything below is a static code trace (confirmed by reading the exact lines
executed) plus a **behavioral reproduction in the test suite** — new pytest
tests in `Backend/tests/test_resilience_fallback.py` and
`Backend/tests/test_phase0_pipeline.py` exercise the real failure path (all
providers failing) against the real `chat_with_fallback`/`pipeline.run`
machinery, with only the outermost network calls
(`_alt_providers`/`call_nvidia_async`) mocked to fail, and assert on wall-clock
time and response shape. These are a true reproduction of the bug mechanism,
just not an HTTP call through the deployed pilot account.

---

## 1. Content Generator — `POST /api/content/generate`

### 1a. The mechanism (before fix)

Two independent defects compounded:

**Defect A — NVIDIA-single-provider.** `_gen_content` (old
`Backend/main.py:3171-3178`, confirmed at commit `dbae4e4`) called
`call_nvidia_with_timeout(model=model_id, ..., timeout_secs=55.0)` directly —
the bare NVIDIA helper, never `chat_with_fallback` (`main.py:903-969`, the
Groq/OpenRouter+NVIDIA parallel race already used by Brand DNA, Audience,
SWOT, Intelligence Hub and Market Opportunity analyze). An NVIDIA-only outage
therefore broke this endpoint outright while every sibling feature kept
working, because there was no alternate provider to catch the failure.

**Defect B — accidental double-retry against the identical failing
provider.** The call is wrapped by `run_governed()` → `app/pipeline.py`'s
`run()`. Tracing the old exception path (`app/pipeline.py`, pre-fix lines
436-479, same numbering as recorded in the inventory):

- `_model_coroutine()` called `generate(model)` once (`pipeline.py:438`).
- If that raised (timeout, HTTP error, every provider down), the exception
  propagated out of `skb_runtime.governed_generate()` uncaught — confirmed by
  reading `Backend/app/skb/runtime.py:237-251` and `Backend/app/skb/guard.py:142`
  (`return await model_coroutine(*args, **kwargs)`, no try/except around it).
- The exception was then caught by `run()`'s own `except Exception as e` at
  the old `pipeline.py:471-479`, which was written for **governance
  infrastructure** failures (import error, Supabase down) but had no way to
  distinguish those from a **model-call** failure. It logged the misleading
  line `"[pipeline] SKB governance unavailable, generating ungoverned"` and
  then called `generate(model)` a **second time** (old `pipeline.py:479`) —
  same model, same provider, same timeout.

**Net effect**: one NVIDIA call failure produced one undocumented retry
against the identical failure mode, mislabeled in logs as a governance
outage rather than a model outage, doubling the worst-case time to failure
from 55s to ~110s before `generate_content`'s own
`except asyncio.TimeoutError` (old `main.py:3205`) could convert it to a
clean 504.

### 1b. The fix

**`Backend/main.py:3184-3194`** (`_gen_content`): now calls
`chat_with_fallback(..., models=(model_id,), per_call_timeout=30.0)` instead
of `call_nvidia_with_timeout` directly. The router-selected `model_id` is
raced in parallel with Groq/OpenRouter (`_alt_providers()`) inside one
`asyncio.gather`, bounded by one `per_call_timeout` — never the sum of
providers. `_FallbackExhausted` is caught and re-raised as the underlying
exception (`fe.last_exc`), so the existing `except asyncio.TimeoutError` /
`except Exception` handling in `generate_content`
(`Backend/main.py:3222-3224`) is unchanged and still produces a clean typed
error.

**`Backend/app/pipeline.py:55-69`**: new internal marker exception
`_ModelGenerationFailed`, used only inside this module.

**`Backend/app/pipeline.py:436-513`** (`run()`): `_model_coroutine()` now
wraps `generate(model)` in its own try/except and re-raises any failure as
`_ModelGenerationFailed(gen_exc)` (lines 453-461). The outer try/except around
`skb_runtime.governed_generate()` now has **two** except clauses in order:

1. `except _ModelGenerationFailed as e:` (line 494) — re-raises
   `e.cause` unchanged (`raise e.cause from None`, line 503) **without**
   retrying `generate()`. This is the fix for Defect B.
2. `except Exception as e:` (line 504) — unchanged fail-open behavior for
   genuine governance-infrastructure failures: logs
   `"SKB governance unavailable, generating ungoverned"` and calls
   `generate(model)` exactly once.

Because `_ModelGenerationFailed` is caught first and is more specific than
the generic `Exception` handler, a model failure can never fall into the
infrastructure-fallback branch again.

### 1c. Evidence

- `Backend/tests/test_resilience_fallback.py::test_content_generate_uses_chat_with_fallback_not_bare_nvidia_call`
  — asserts the old `await call_nvidia_with_timeout(` invocation is gone and
  `chat_with_fallback` is present.
- `Backend/tests/test_resilience_fallback.py::test_content_generate_all_providers_down_is_bounded_and_clean_not_a_hang`
  — stubs `app.pipeline.run` to invoke `generate()` exactly once (the real
  contract after the fix) and mocks the provider layer
  (`_alt_providers`→`[]`, `call_nvidia_async`→fails after 0.2s). Asserts:
  `app.pipeline.run` is invoked exactly once, the endpoint raises a clean
  `HTTPException` (500/504, never a fabricated `"success"` body), and total
  elapsed time stays under 1s (not the old ~110s / N-times-timeout shape).
- `Backend/tests/test_phase0_pipeline.py::test_model_failure_is_not_retried_against_the_same_provider`
  — direct reproduction of Defect B against the real `pipeline.run()`: a
  `generate()` that always raises is called **exactly once** (previously
  twice), and the original exception type propagates unchanged
  (`test_model_failure_exception_type_and_message_are_preserved`).
- `Backend/tests/test_phase0_pipeline.py::test_non_model_infrastructure_failure_still_falls_open_exactly_once`
  — confirms the unrelated fail-open guarantee (genuine governance/Supabase
  outage) is untouched by the fix: still exactly one ungoverned `generate()`
  call.

---

## 2. Market Opportunity — Simulate — `POST /api/market-opportunity/simulate`

### 2a. The mechanism (before fix)

Confirmed at commit `dbae4e4`, old `Backend/main.py:9250-9306`:

- Model call: `for model in [MODEL_MAIN, MODEL_FAST]:` — a **sequential**
  loop, **NVIDIA-only**, via `call_nvidia_with_cache` (old `main.py:9272`),
  bypassing `chat_with_fallback`/Groq/OpenRouter entirely. Each call used the
  45s default timeout of `call_nvidia_with_cache` (confirmed default at old
  `main.py:5493`), so total worst case before giving up was `2 x 45s = 90s`.
- **On total failure (old `main.py:9285-9306`), the endpoint fabricated a
  complete financial simulation** and returned it as if it were a real
  result:
  ```python
  if not simulation:
      base = req.current_revenue_aed or (req.investment_aed * 0.3)
      monthly = [...]   # synthesized 8%/month compounding curve, invented
      simulation = {
          "projected_revenue_aed": round(base * (1 + 0.08 * req.timeframe_months)),
          "roi_percentage": ...,
          "cac_impact": "-15% customer acquisition cost via AI automation",   # hardcoded
          "ltv_impact": "+40% lifetime value through personalized retention", # hardcoded
          ...
          "risk_factors": [..., "Regulatory changes in MENA digital marketing"],  # hardcoded
      }
  return {"success": True, **simulation}
  ```
  This was returned with `"success": True` — indistinguishable from a real
  model-computed ROI simulation, with no `disclosure` field marking it
  synthetic. This is the exact bug class already identified and fixed for
  `/api/swot/analyze` (the deleted hardcoded SWOT object, documented at
  `main.py:8872-8886`) and for `/api/market-opportunity/analyze` (the deleted
  `_MOA_FALLBACK` object, documented at `main.py:9046-9049` and its honest
  `"NOT COMPUTED"` return at old `main.py:9183-9195`) — but the same class of
  defect had not been removed from this sibling endpoint.

### 2b. The fix

**`Backend/main.py:9268-9328`** (`market_opportunity_simulate`):

1. The sequential NVIDIA-only loop is replaced with a single
   `chat_with_fallback(..., models=(MODEL_MAIN, MODEL_FAST), per_call_timeout=25.0)`
   call (`Backend/main.py:9305-9310`) — Groq/OpenRouter and both NVIDIA
   models are raced together in one `asyncio.gather`, bounded by one
   `per_call_timeout`, matching the pattern already used by
   `/api/swot/analyze` and `/api/market-opportunity/analyze`.
2. The fabrication block is deleted outright (not reworked — matching how
   the SWOT and Market Opportunity analyze fixes deleted their hardcoded
   fallbacks rather than leaving them reachable). On total failure the
   endpoint now returns the exact same shape `/api/market-opportunity/analyze`
   uses for its honest failure case (`Backend/main.py:9321-9327`):
   ```python
   return {
       "success": False,
       "model_used": None,
       "disclosure": "NOT COMPUTED",
       "error": "Market opportunity simulation could not be generated — no model returned "
                "a usable result. Nothing has been saved. Please retry.",
   }
   ```
   Nothing is invented and nothing is persisted (this endpoint never wrote to
   Supabase in either the old or new code — the simulation was only ever
   returned directly to the caller).
3. As a side effect, this endpoint no longer calls `call_nvidia_with_cache`
   at all, so it no longer reads or writes that function's process-wide,
   1-hour TTL cache (`_cache_key`, keyed only by `(model, messages,
   temperature)` — never by tenant/brand_id). Removing it strictly improves
   isolation for this endpoint; see the tenant-isolation test below.

### 2c. Evidence

- `Backend/tests/test_resilience_fallback.py::test_market_opportunity_simulate_uses_fallback_chain_not_nvidia_only`
  — asserts `chat_with_fallback` is used and the old
  `await call_nvidia_with_cache(` / `for model in [MODEL_MAIN, MODEL_FAST]:`
  invocations are gone.
- `Backend/tests/test_resilience_fallback.py::test_market_opportunity_simulate_all_providers_down_returns_not_computed`
  — with `chat_with_fallback` mocked to always raise `_FallbackExhausted`,
  asserts the response is `{"success": False, "disclosure": "NOT COMPUTED", ...}`
  and contains **none** of the old fabricated fields or hardcoded strings
  (`roi_percentage`, `projected_revenue_aed`, `"-15%"`, `"MENA"`).
- `Backend/tests/test_resilience_fallback.py::test_market_opportunity_simulate_all_providers_failing_stays_bounded`
  — mocks `_alt_providers`→`[]` and `call_nvidia_async`→fails after 0.2s per
  call (2 NVIDIA models configured); asserts total wall-clock stays under 1s,
  not the old sequential ~90s (2×45s) shape, and the response is the honest
  `NOT COMPUTED` shape, never a fabricated success.
- `Backend/tests/test_resilience_fallback.py::test_market_opportunity_simulate_two_tenants_get_independent_results`
  — two different simulate calls (different `opportunity_title`/
  `investment_aed`, different `current_user["id"]`) against a
  `chat_with_fallback` stub that returns two distinct JSON payloads in order;
  asserts each caller gets back its own result, confirming no cross-call
  caching/mixing now that `call_nvidia_with_cache` is no longer in the path.
  The full existing `Backend/tests/test_tenant_isolation.py` suite (unrelated
  to this endpoint, but the project's general tenant-isolation regression
  suite) was re-run as part of the full suite run below and remains green.

---

## 3. Test suite result

Full suite run from `Backend/` (command taken from
`.github/workflows/ci.yml`, matches what this task specified):

```
MAA_ENV_STRICT=0 PYTHONPATH=. python -m pytest tests app/skb/tests app/api/webhooks/tests ml_infrastructure/tests -q --import-mode=importlib
```

Result: **416 passed, 0 failed** (34 pre-existing deprecation warnings,
unrelated to this change — `datetime.utcnow()` and Pydantic v1 `.dict()`
deprecations elsewhere in the codebase). The CI sanity check
(`import main; assert len(main.app.openapi()['paths']) > 200`) was also
re-run manually and still reports 216 routes.

9 new tests were added across
`Backend/tests/test_resilience_fallback.py` (6) and
`Backend/tests/test_phase0_pipeline.py` (3); all pass. No existing test was
modified or weakened to make the suite pass.
