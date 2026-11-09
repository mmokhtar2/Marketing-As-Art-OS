# Generation Inventory — Part C1 (Round 2 Audit)

Read-only inventory of every route, page, engine, worker, or background job that
triggers an LLM call, a web search, a scraper, or a third-party API call.
Methodology: enumerated every `@app.`/`@router.` decorator in
`Backend/main.py` and every mounted router under `Backend/app/api/`, cross-checked
against `Backend/app/engines/`, `Backend/app/services/` and `Backend/app/skb/`,
then traced which modules are actually imported/mounted (several are not — see
§5). Frontend was searched for Next.js API routes, PDF-export code and pages
that call the flagged endpoints. All line numbers are current as of this
worktree's HEAD (`dbae4e4`).

**Scope note on architecture**: this backend has exactly one FastAPI app —
`Backend/main.py` (`app = FastAPI(...)`, served via `uvicorn main:app`, confirmed
by `Backend/app/api/connector.py`'s own docstring). Two kinds of code in
`Backend/app/api/v1/` and `Backend/app/api/` are **not reachable over HTTP**
at all because nothing imports them (§5), and 15 of 18 `/api/zone/*` routes
*defined in* `main.py` are dead because an identically-pathed router,
mounted earlier, shadows them (§5.3). Both are called out explicitly below so
"found in the file" is not confused with "actually serving traffic."

---

## 1. `llm_router.py` / `nvidia_client.py` — requested verification

**Finding: the parallel-race fix IS present**, but it lives in a third file the
task description didn't name: **`Backend/main.py`**, not
`app/services/llm_router.py` or `app/services/nvidia_client.py`. There is no
function literally named `chat_with_fallback` in either of those two service
files — `app/services/llm_router.py` exposes `generate()` / `generate_sync()`
/ `nim_chat_with_backup()`, and `app/services/nvidia_client.py` exposes
`nvidia_call()`. The actual `chat_with_fallback()` used by Brand DNA, Audience,
SWOT, Intelligence Hub and Market Opportunity is defined at
**`Backend/main.py:903-969`**.

Current state of `chat_with_fallback` (`main.py:936-969`):

```python
for prov in _alt_providers():
    tasks.append(asyncio.wait_for(..., timeout=per_call_timeout)); labels.append(prov[0])
for model in models:
    tasks.append(asyncio.wait_for(call_nvidia_async(model, ...), timeout=per_call_timeout))
    labels.append(model)
...
results = await asyncio.gather(*tasks, return_exceptions=True)   # <-- all raced together
for label, r in zip(labels, results):
    ...
    if text: return text
raise _FallbackExhausted(last_exc)
```

Every alt provider (Groq/OpenRouter via `_alt_providers()`) **and** every
NVIDIA model is now placed into one `asyncio.gather`, each individually bounded
by `per_call_timeout` — confirmed parallel, not sequential. The function's own
docstring (`main.py:903-935`) documents two prior bugs and fixes:

- **2026-11-08 fix**: alt providers used to run sequentially *before* the NVIDIA
  loop even started (worst case >60s before NVIDIA was tried at all).
- **2026-11-09 fix (the one this audit round was asked to confirm)**: after the
  alt-provider race, it used to fall through to a **sequential** `for model in
  models` loop over NVIDIA models, each with its own `per_call_timeout` —
  e.g. `25s (alt race) + 3*25s (NVIDIA loop) = 100s` for one call, compounded by
  `_generate_with_tenant_guard`'s own retries (`main.py:2365-2381`, up to 3
  attempts) into minutes. This is the literal, cited root cause of the
  reported Brand DNA 504.

**Verdict: FIXED and present at `main.py:936-958`.** One residual nuance: a
caller that passes zero alt providers *and* zero `models` still raises
`_FallbackExhausted` immediately (`main.py:955-956`), which is correct
(nothing configured), not a resilience gap.

`app/services/llm_router.py`'s own `generate()` (used by `nvidia_call()`'s
"UNIVERSAL BACKUP" path, §4, and directly by `nim_chat_with_backup()`, used by
the Strategy/Content engine classes in `app/engines/strategy.py` and
`app/engines/content.py`) implements the equivalent per-provider-capped,
**sequential-by-design** chain (`llm_router.py:278-350`) — sequential there is
intentional and documented (`llm_router.py:89-99`): NVIDIA gets a bounded
window first, then Groq/OpenRouter get the remainder of `total_budget_secs`.
That is a different (also sound) pattern from `main.py`'s race-everything
approach; the two are not literally the same code path, which is a real
duplication of fallback logic across the codebase but not a bug in either.

---

## 2. Primary inventory table — production, reachable, user-facing

All of these are mounted under the single FastAPI app in `Backend/main.py` and
are reachable in production.

| Feature / page | Endpoint | Model / provider | Per-call timeout | Retry | Fallback chain | Caching | Error surface |
|---|---|---|---|---|---|---|---|
| **Brand DNA** (`Frontend/app/brand-dna/page.tsx`) | `POST /api/brand/analyze` (`main.py:2409`) | NVIDIA (`MODEL_FAST`, `MODEL_MAIN`, `MODEL_DEEPSEEK_FAST`) raced with Groq/OpenRouter via `chat_with_fallback` | 25s per candidate (`main.py:2514`) | Tenant-guard regenerate ×2 (`_generate_with_tenant_guard`, `main.py:2538-2539`) | Groq + OpenRouter raced in parallel with 3 NVIDIA models (§1) | None (fresh generation every call) | Clean `504` on timeout, `502` on bad/invalid JSON or failed tenant-guard, `500` otherwise (`main.py:2540-2545,2552-2554`) |
| **Audience Personas** (`/audience`) | `POST /api/audience/personas` (`main.py:2605`) | Same `chat_with_fallback` chain, `(MODEL_MAIN, MODEL_FAST, MODEL_DEEPSEEK_FAST)` | 25s (`main.py:2685`) | One corrective re-prompt if hard validation fails (age range / `inputs_used` <3) (`main.py:2698-2703+`) | Same as above | None | Same pattern (`asyncio.TimeoutError`→504 inferred; verified at 2687-2690) |
| **SWOT** (`/swot`, `/swot-workspace`) | `POST /api/swot/analyze` (`main.py:8862`) | `chat_with_fallback`, `(MODEL_MAIN, MODEL_FAST, MODEL_DEEPSEEK_FAST)` | 25s (`main.py:8968`) | Tenant-guard regenerate ×3 (`main.py:8978-8979`) | Same parallel race | Competitor homepage text cached in-process per-origin for robots.txt only (`_ROBOTS_DISALLOW_CACHE`); no LLM-response caching | `504` on timeout (`8980-8981`); explicit **"no analysis was generated"** `502` on any other failure — **no hardcoded fallback object** (deleted per the comment at `8872-8886`, confirmed absent in this file) |
| **Intelligence Hub — analyze** (`/intelligence`) | `POST /api/intelligence/analyze` (`main.py:3241`) | `chat_with_fallback`, `(MODEL_FAST, MODEL_MAIN, MODEL_DEEPSEEK_FAST)` | 25s (`main.py:3297`) | None beyond the single race | Same parallel race (fixed 2026-11-08 per comment at 3285-3290) | None | `504`/`502`/`500` (`3315-3320`) |
| **Intelligence Hub — predict** | `POST /api/intelligence/predict` (`main.py:3322`) | Same chain | 25s (`3353`) | None | Same | None | `504`/`502`/`500` (`3362-3367`) |
| **Intelligence Hub — score** | `POST /api/intelligence/score` (`main.py:3369`) | Same chain | 20s (`3401`) | None | Same | None | `504`/`502`/`500` (`3413-3418`) |
| **Intelligence Hub — latest** | `POST /api/intelligence/latest` (`main.py:3213`) | None (reads `intelligence_engine` or DB) | n/a | n/a | n/a | n/a | Always 200, degrades to empty payload on any failure (`3229-3239`) — never errors |
| **Strategy Engine** (`/strategy-engine`) | `POST /api/strategy/generate` (`main.py:2996`) | **Engine path** (preferred, `_HAS_STRATEGY_ENGINE`): `app/engines/strategy.py` → `nim_chat_with_backup()` → NVIDIA then `llm_router.generate_sync()` (Groq/OpenRouter), 90s NVIDIA timeout (`app/engines/strategy.py:182`). **Inline fallback** if engine missing/errors: single NVIDIA call only, 60s (`main.py:3095-3100`), no cross-provider fallback | 90s (engine) / 60s (inline) | Engine: none explicit beyond provider chain. Governed pipeline (`run_governed`, §below) does not retry on generator exceptions beyond the one accidental retry described in §3 | Engine path has NVIDIA+Groq+OpenRouter; **inline path does not** | None | `422` if SKB governance blocks (`3050-3056`); otherwise unguarded exceptions from `_inline_strategy`/engine propagate to FastAPI's default handler (no explicit try/except wraps `generate_strategy`/`run_governed` call at `main.py:2996-3070`) |
| **Strategy Score** | `POST /api/strategy/score` (`main.py:3103`) | Engine (`strategy_engine.score_strategy`) or **no model call** | n/a | n/a | n/a | n/a | On engine failure returns `overall_score: null` + `"disclosure": "NOT COMPUTED"` — never fabricates a score (`3116-3136`) |
| **Content Generator** (Campaigns page, `Frontend/app/(dashboard)/campaigns/page.tsx`) | `POST /api/content/generate` (`main.py:3141`) | **Single NVIDIA model only**, chosen by `ModelRouter`/governed pipeline — see §3 deep-dive | 55s (`main.py:3175`) | One accidental retry via exception-swallowing in `pipeline.run` (§3) — not a designed retry | **None** — no Groq/OpenRouter backup; bypasses `chat_with_fallback` entirely | None | `504` on `asyncio.TimeoutError`, `500` otherwise (`3205-3208`); `422` if governance blocks |
| **Market Opportunity — analyze** (`/market-opportunity`) | `POST /api/market-opportunity/analyze` (`main.py:9051`) | `chat_with_fallback` first (`MODEL_DEEPSEEK, MODEL_MAIN, MODEL_FAST`, 25s), **then** a second sequential NVIDIA-only loop over the same 3 models via `call_nvidia_with_cache` (45s default each) if the first fails — see §4 deep-dive | 25s (race) then up to 3×45s (sequential loop) | Sequential NVIDIA retry loop is itself the "retry" | Groq/OpenRouter only in the first attempt; the fallback-of-the-fallback is NVIDIA-only | 1h in-process cache on the sequential-loop calls (`call_nvidia_with_cache`, keyed by model+messages+temperature) — **not** on the `chat_with_fallback` path | Honest `"success": false, "disclosure": "NOT COMPUTED"` on total failure (`9183-9195`) — no fabrication (fixed) |
| **Market Opportunity — simulate** | `POST /api/market-opportunity/simulate` (`main.py:9250`) | **Sequential NVIDIA-only** loop, `[MODEL_MAIN, MODEL_FAST]`, via `call_nvidia_with_cache` | 45s default each (not overridden), so up to 90s | 2 sequential model attempts | **None** — bypasses `chat_with_fallback`/`llm_router` entirely | 1h cache | **FABRICATES DATA ON FAILURE** — see §4, this is the most alarming finding |
| **Market Opportunity — latest** | `GET /api/market-opportunity/latest` (`main.py:9309`) | None (DB read only) | n/a | n/a | n/a | n/a | Always 200, `{"has_analysis": false}` on any failure |
| **Brand Vision** (logo/image upload on Brand DNA page) | `POST /api/brand/vision` (`main.py:4503`) | Vision-capable alt providers raced (`_alt_vision_providers()`), then NVIDIA `meta/llama-3.2-90b-vision-instruct` | 25s (alt race) then 30s (NVIDIA) | None beyond the race | Groq(if vision model set)/OpenRouter raced, then NVIDIA | None | `502 "All vision providers unavailable"` on total failure (`4576-4581`) — clean |
| **Brand DNA (parallel variant)** | `POST /api/brand/analyze-parallel` (`main.py:5517`) | 3 parallel NVIDIA calls via `call_nvidia_with_cache` (voice/competitive/MENA context) | 45s default each | None | **None** — NVIDIA-only | 1h cache | Not fully traced; uses same `call_nvidia_with_cache` primitives as §4 |
| **PDF export** (Strategy Engine page, Campaigns page) | *no backend endpoint* | n/a | n/a | n/a | n/a | n/a | Implemented **entirely client-side** via `window.print()` on a print-styled HTML popup (`Frontend/app/(dashboard)/strategy-engine/page.tsx:382`, `.pdf-footer` CSS at line 286; similar pattern in `campaigns/page.tsx`). No LLM/third-party call, no server round-trip — the actual export is the user's browser "Save as PDF" dialog |

---

## 3. Content Generator — deep-dive (explicitly requested)

Route: `POST /api/content/generate`, `Backend/main.py:3141-3208`.

- **No fallback chain at all for the model call.** `_gen_content` (`main.py:3171-3178`)
  calls `call_nvidia_with_timeout(model=model_id, ..., timeout_secs=55.0)` —
  this is the NVIDIA-direct helper (`main.py:1332-1337`), which wraps
  `call_nvidia_async` → `call_nvidia` (sync, `requests`-based, `main.py:1215`).
  It **never** goes through `chat_with_fallback` or `app/services/llm_router.py`.
  If NVIDIA is down, this endpoint fails outright — exactly the class of bug
  that was fixed for Brand DNA/SWOT/Intelligence but **not** fixed here.
- **`app/engines/content.py` (which DOES have a NVIDIA+Groq+OpenRouter backup
  via `nim_chat_with_backup`, line 100-103 of that file, and a weasyprint/
  reportlab PDF export at lines 464-474) is dead code** — nothing in
  `main.py` imports it; it's only reachable from `app/api/endpoints.py` and
  `app/api/v1/api_gateway.py`, neither of which is mounted (§5.1/5.2). So the
  *better-engineered* content generator in this codebase is not the one
  actually serving `/api/content/generate`.
- **Single model, single attempt per draft.** The call is wrapped by
  `run_governed()` (`main.py:2942-2990`) → `app/pipeline.py:run()`
  (`pipeline.py:382-479`). Tracing the exception path: `_model_coroutine`
  (`pipeline.py:436-439`) calls `generate(model)` once; if it raises
  (timeout, HTTP error), the exception propagates out of
  `skb_runtime.governed_generate()` — there is **no try/except around
  `model_coroutine()` inside `governed_generate`'s GOVERNED/ADVISORY/UNGOVERNED
  branches** (`Backend/app/skb/runtime.py:236-251`) — and is caught by
  `pipeline.run`'s own outer `try/except Exception as e` at `pipeline.py:443-479`,
  which is intended to catch *governance infrastructure* failures (import
  errors, Supabase down) but also silently catches a **model-call failure**
  and logs it as `"[pipeline] SKB governance unavailable, generating
  ungoverned"` (`pipeline.py:475`) — a misleading log line — then calls
  `generate(model)` a **second time** (`pipeline.py:479`) with the same
  single model, same provider, same timeout. Net effect: one NVIDIA call
  failure gets one undocumented retry against the identical failure mode
  (not a different model, not a different provider), mislabeled in logs as a
  governance outage rather than a model outage. Total worst case before the
  user sees anything: ~110s (2×55s) before the endpoint's own
  `except asyncio.TimeoutError` (`main.py:3205`) converts it to a 504.
- **No N+1 model calls** and **no unbounded prompt** were found — `max_tokens=3000`,
  prompt size is bounded by request fields (brand voice, product, goal), not
  by unbounded user-supplied text.
- Quality score is honestly `None`/"NOT COMPUTED" when the Nemotron judge is
  unavailable (`main.py:2908-2920`), consistent with the rest of the codebase's
  data-truthfulness fixes.

**Summary**: Content Generator's actual resilience gap is not "broken" in the
sense of a crash — it degrades to a clean `504`/`500` — but it is the one
headline feature among those explicitly named in this task that was **not**
migrated to the shared `chat_with_fallback` Groq/OpenRouter race, so an NVIDIA
outage breaks it while leaving Brand DNA/Audience/SWOT/Intelligence working.

---

## 4. Market Opportunity — deep-dive (explicitly requested) — MOST ALARMING FINDING

Routes: `Backend/main.py:9051` (`/analyze`), `:9250` (`/simulate`), `:9309` (`/latest`).

### 4a. `/api/market-opportunity/analyze` — mostly fixed, one gap remains

- Primary path uses `chat_with_fallback` (25s, Groq/OpenRouter + NVIDIA raced) —
  resilient, matches the pattern described in §1.
- **But** if `chat_with_fallback` raises, the code does **not** stop there —
  it falls through (`main.py:9154-9171`) to a second, **sequential**,
  **NVIDIA-only** loop over `[MODEL_DEEPSEEK, MODEL_MAIN, MODEL_FAST]` using
  `call_nvidia_with_cache` (45s default timeout each, uncapped by the 25s used
  in the first attempt) — so a full failure can take `25s + 3×45s = 160s`
  before the endpoint gives up. This bypasses `app/services/llm_router.py`
  and the Groq/OpenRouter backup entirely for its "fallback of the fallback."
  It does, however, correctly end in an honest `"success": false, "disclosure":
  "NOT COMPUTED"` (`main.py:9183-9195`) rather than fabricating data — this
  part of the data-truthfulness fix (documented at `9173-9182`) is real and
  verified present.
- The quality-score reward-model call (`main.py:9204-9221`) also correctly
  returns `None` rather than a fabricated/defaulted score when logprobs are
  absent — verified present, matches the comment's claim.

### 4b. `/api/market-opportunity/simulate` — the data-truthfulness fix was NOT applied here

This is the most alarming resilience/integrity gap found in this audit.

- `main.py:9250-9306`. Model call: sequential loop over `[MODEL_MAIN, MODEL_FAST]`
  via `call_nvidia_with_cache` (`main.py:9272`), **NVIDIA-only**, 45s default
  timeout each (not passed explicitly, so the `call_nvidia_with_cache` default
  of `45.0` applies — confirmed at `main.py:5493`), no Groq/OpenRouter fallback,
  no `chat_with_fallback` call at all for this endpoint.
- **On total model failure, `main.py:9285-9306` fabricates a complete financial
  simulation** instead of returning "NOT COMPUTED":
  ```python
  if not simulation:
      base = req.current_revenue_aed or (req.investment_aed * 0.3)
      monthly = [...]   # synthesized revenue/ROI curve, 8%/month compounding, invented
      simulation = {
          "projected_revenue_aed": round(base * (1 + 0.08 * req.timeframe_months)),
          "roi_percentage": ...,
          "cac_impact": "-15% customer acquisition cost via AI automation",       # hardcoded
          "ltv_impact": "+40% lifetime value through personalized retention",     # hardcoded
          "confidence_interval": {"low": round(base * 0.85), "high": round(base * 1.4)},
          "risk_factors": [
              "Market adoption slower than projected",
              "Competitive response from incumbents",
              "Regulatory changes in MENA digital marketing",                     # hardcoded MENA-framed even for non-MENA brands
          ]
      }
  return {"success": True, **simulation}
  ```
  This is returned with **`"success": True`**, i.e., indistinguishable from a
  real model-computed ROI simulation, and nothing in the response marks it as
  synthetic. This is the exact bug class that `/api/swot/analyze` and
  `/api/market-opportunity/analyze` were explicitly fixed for (the deleted
  `_MOA_FALLBACK` object referenced in the comment at `main.py:9046-9049`,
  and the SWOT hardcoded-fallback fix documented at `main.py:8872-8886`) —
  **the same class of defect was not removed from this sibling endpoint.**
  A user relying on this endpoint for an investment decision would receive a
  confident, specific-looking ROI/CAC/LTV projection with no model behind it
  and no "NOT COMPUTED" disclosure field at all (the response shape for this
  endpoint has no `disclosure` key in the success case).
- **File:line of the fabrication**: `Backend/main.py:9285-9306`.

### 4c. Shared helper

`call_nvidia_with_cache` (`main.py:5488-5514`) wraps `call_nvidia_with_timeout`
with a 1-hour in-process TTL cache keyed by `(model, messages, temperature)`
(`_cache_key`, `main.py:120`). Cache is per-process (not Redis/shared), so it
does not survive a restart and does not protect against the fan-out of
multiple backend workers each independently calling the provider. Note this
cache sits in front of the retry/fallback-of-fallback path, not the primary
`chat_with_fallback` path — a cache hit on a previously-failed-then-succeeded
call to one specific model/prompt is plausible but not the common case.

---

## 5. Dead / unreachable code — not actually serving any traffic

Important for this audit because several of the files the task explicitly
asked to check (`Backend/app/api/`, `Backend/app/engines/`) contain better
(or worse) resilience patterns than what's live, and it would be wrong to
report on them as if they execute in production.

### 5.1 `Backend/app/api/v1/` — four of five files are never mounted

`main.py` only imports and mounts **`app/api/v1/zone10_11.py`** (at
`main.py:4731-4732`, prefix `/api/zone`) and **`app/api/v1/google_apis.py`**
(`main.py:4751-4752`). The following all define `router = APIRouter()` but
are **never imported by `main.py` or any mounted module** (confirmed by
repo-wide grep for `api.v1.strategy`, `api.v1.intelligence`, `api.v1.vision`,
`api.v1.api_gateway`, `api.v1.snowflake` — zero hits outside their own files):

- `app/api/v1/strategy.py` — duplicate Strategy Engine implementation, dead.
- `app/api/v1/intelligence.py` — duplicate Intelligence Hub implementation, dead.
- `app/api/v1/vision.py` — duplicate vision-analysis implementation, dead.
- `app/api/v1/api_gateway.py` — imports `app.engines.content.content_engine`
  and its own `nim_chat_with_backup`-based `_nim_chat`; dead.
- `app/api/v1/snowflake.py` — Snowflake SPN-connected-app integration router
  (`prefix="/api/integrations/snowflake"`); dead, never mounted.

### 5.2 `Backend/app/api/endpoints.py` and `Backend/app/engines/content.py`

`app/api/endpoints.py` imports `from app.engines.content import
generate_maa_content` (line 31) and is itself never imported anywhere
(confirmed: no `api.endpoints` or `from app.api.endpoints` reference exists
outside the file itself). This is the only route-level consumer of
`app/engines/content.py`'s `generate_maa_content`, and `app/api/v1/api_gateway.py`
(also dead, §5.1) is the only other consumer. **`app/engines/content.py` is
therefore fully dead code** despite having a better resilience design
(NVIDIA+Groq+OpenRouter backup via `nim_chat_with_backup`) and the only
server-side PDF export (weasyprint/reportlab, lines 464-474) in the codebase.

### 5.3 `main.py`'s own shadowed `/api/zone/*` routes

`main.py:4710-4729` documents, in its own comment, that 15 of 18 `/api/zone/*`
routes it defines later in the same file are shadowed by the `zone10_11`
router (mounted earlier, same prefix, FastAPI resolves first-registered-wins):
`/leads`, `/leads/{id}`, `/leads/{id}/score`, `/leads/{id}/promote`,
`/pipeline`, `/revenue/attribution`, `/deals/{id}/stage`, `/landing-pages`,
`/landing-pages/build`, `/landing-pages/{id}/status`, `/crm/integrations`,
`/crm/connect`, `/crm/connect/initiate`, `/crm/connect/exchange`,
`/crm/pull-deals`. Only `/deals/{deal_id}`, `/landing-pages/{page_id}`, and
`/landing-pages/{page_id}/duplicate` from `main.py`'s own zone block are live.
**Practical effect for this inventory**: `main.py:6125` (`/api/zone/leads/{lead_id}/score`)
and `main.py:6275` (`/api/zone/revenue/attribution`), which both call
`call_nvidia_with_timeout` directly, are **dead code** — the real, live lead
scoring is `app/engines/lead_scoring_engine.py::score_lead`, reached through
`app/api/v1/zone10_11.py:649/753`, which uses `nvidia_call()` (with the
NVIDIA+Groq/OpenRouter universal backup from `nvidia_client.py`, §1) instead.

### 5.4 Root-level scraper files — legacy, unreferenced

`Backend/intel_scraper.py`, `Backend/social_scraper.py`, `Backend/trend_monitor.py`
are standalone classes (`IntelScraper`, `SocialScraper`, `TrendMonitor`) with
no importers anywhere in the codebase (confirmed by repo-wide grep). `
ml_infrastructure/apify_signals.py` — a real, otherwise-unused Apify-based
scraper for market signals/Google reviews/App Store reviews — says in its own
docstring that it is "confirmed dead code: not imported anywhere in main.py."
None of these four files execute in production.

### 5.5 `Backend/generate_pdfs.py`

Root-level standalone script using `weasyprint` to render PDFs from local
files. Not imported by `main.py`, not triggered by any HTTP route — a local
dev/ops tool, not a user-facing feature.

---

## 6. Live background job: Competitor analysis (distinct from `/api/swot/analyze`)

`POST /api/competitor/analyze` enqueues `_run_swot_job` (`main.py:3627-3670+`)
as a FastAPI `BackgroundTasks` job specifically so Render's 30s HTTP timeout
can't kill it (comment at `main.py:3628`), polled via
`GET /api/competitor/status/{job_id}` (`main.py:3706`). Inside the job:

- **Web search**: `fetch_competitor_intel()` (`main.py:1437-1450`) calls
  SerpAPI (`https://serpapi.com/search`, Google engine) with a 10s `httpx`
  timeout; on any failure or missing `SERPAPI_KEY` it degrades to `""` and is
  never allowed to raise — clean.
- **LLM call**: single NVIDIA model (`MODEL_COMPETITOR`), 60s timeout
  (`main.py:3647-3662`), **no Groq/OpenRouter fallback** — same gap class as
  Content Generator (§3).

---

## 7. Other LLM-calling endpoints in `main.py` with no cross-provider fallback

All of the following call `call_nvidia_with_timeout` (NVIDIA-direct, no
`chat_with_fallback`, no Groq/OpenRouter) with a per-call timeout and a
generic `except Exception as e: raise safe_error(e, 500)` — i.e. they fail
**cleanly** (structured 500 with a correlation id, never a hang) but have
**zero cross-provider resilience**, so an NVIDIA outage breaks every one of
them:

| Endpoint | Line | Model | Timeout |
|---|---|---|---|
| `POST /api/chat/message` | 3721 (call at 3740) | request-selected, resolved via `resolve_chat_model` | 25s |
| `POST /api/sentiment/score` | 3765 (3776) | `MODEL_MAIN` | 45s |
| `POST /api/vision/analyze` | 3854 (3860) | `MODEL_VISION` | not shown in excerpt (bounded call) |
| `POST /api/automation/rules` | 3918 (3936) | `MODEL_AUTOMATION` | 30s |
| `POST /api/automation/create-sequence` | 4047 (4060) | `MODEL_AUTOMATION` | 45s |
| `POST /api/optimize/score` | 4073 (4076) | `MODEL_REWARD` | 40s |
| `POST /api/research/deep` | 4089 (4092) | `MODEL_RESEARCH` | 60s |
| `POST /api/safety/check` | 4105 (4108) | `MODEL_SAFETY` | 20s |
| `POST /api/quick/task` | 4169 (4172) | `MODEL_FAST` | 25s |
| `POST /api/agent/reason` | 4182 (4185) | `MODEL_REASONING` | 45s |
| `POST /api/insights/briefing` | 4420 (4425) | `MODEL_STRATEGY` | 40s |
| `POST /api/metrics/score` | 4438 (4444) | `MODEL_FAST` | 25s |
| `POST /api/v1/neural/generate` (legacy) | 4663 (4666) | `MODEL_MAIN` | 45s |
| `POST /v1/chat/completions` (raw passthrough) | 4682 (4699) | caller-supplied `req.model`, allow-listed | 45s |

None of these were reported as "broken" by the user, so they were not
deep-dived, but they are the same single-point-of-failure shape that caused
the Brand DNA 504 before the fix in §1, and none of them have received the
same fix.

---

## 8. `app/api/v1/google_apis.py` (mounted, live) — third-party API surface

13 Google API integrations, all with explicit per-call `httpx` timeouts
(15-60s range; `_fetch_remote_bytes` helper at line 131). Includes genuine
LLM calls (**Gemini 2.5 Flash** — `/gemini/generate` line 579, `/gemini/vision`
line 624, `/gemini/embed` line 671, `/gemini/grounding` line 851) and web
search (**Google Custom Search** — `/kg/search` line 1176; **YouTube Search**
line 1057). **Resilience gap**: `gemini_generate` (`google_apis.py:579-620`)
and the other Gemini/NLP endpoints have **no try/except around their `httpx`
call at all** — a timeout or connection error is an unhandled exception that
falls through to Starlette's default `ServerErrorMiddleware` 500 handler
(no `exception_handler` is registered anywhere in `main.py`, confirmed by
grep), rather than the structured `safe_error()` pattern used elsewhere in
the codebase. Still a clean 500 (not a hang), but no correlation id and no
provider fallback (Gemini has no backup provider in this codebase at all).

---

## Summary

- **~30 distinct user-facing generation surfaces** confirmed live and
  reachable (12 in the primary table of §2 that map to named pages/features,
  14 secondary single-provider endpoints in §7, plus the §6 background job and
  the 13-endpoint Google APIs module in §8).
- **At least 9 additional files/routers are dead code** (§5): 4 unmounted
  `api/v1/*` routers, `app/api/endpoints.py`, `app/engines/content.py`,
  2 shadowed `main.py` route handlers, 3 root-level scraper scripts, and
  `ml_infrastructure/apify_signals.py`.
- `chat_with_fallback`'s parallel-race fix (requested verification) is
  **present and correct**, at `Backend/main.py:936-958` — but note it is not
  in the file names the task expected (`llm_router.py`/`nvidia_client.py`);
  those two files have their own, different, independently-sound fallback
  logic that most LLM-calling code in `app/engines/` and `app/services/`
  actually uses instead.
- **Content Generator** (`/api/content/generate`) is NVIDIA-single-provider
  with an accidental, mislabeled retry — not using the shared
  `chat_with_fallback`/`llm_router` resilience at all.
- **Market Opportunity** has two sibling endpoints in opposite states:
  `/analyze` has the data-truthfulness fix (returns honest "NOT COMPUTED");
  `/simulate` does **not** and fabricates a complete, confident-looking
  financial simulation on total model failure, returned as `"success": true`.

**Single most alarming resilience gap**: `Backend/main.py:9285-9306`
(`/api/market-opportunity/simulate`) fabricates ROI/CAC/LTV/revenue figures
and ships them as a successful result when every model call fails — the same
bug class that was explicitly identified and fixed for `/api/swot/analyze`
and `/api/market-opportunity/analyze` elsewhere in this very file, but left
in place on this sibling endpoint.
