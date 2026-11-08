# Root-cause analysis — signup-flow AI output defects (2026-11-08)

## P0-A — SWOT describes Marketing As Art itself, not the target brand

**Exact location:** `Backend/main.py`, `@app.post("/api/swot/analyze")` (pre-fix, the
block starting `if not swot_data:` immediately after the two-model NVIDIA loop).

**The mechanism, step by step:**

1. `/api/swot/analyze` tried exactly two models, both via `call_nvidia_with_cache`
   — i.e. **both go to the NVIDIA hosted endpoint only**. Unlike
   `/api/brand/analyze` and `/api/audience/personas`, this endpoint had **no
   Groq/OpenRouter fallback**.
2. Per this debugging group's earlier session, NVIDIA was the only live AI
   provider and it was down / timing out on every model. So both attempts in
   the `for model in [MODEL_MAIN, MODEL_FAST]:` loop failed to produce
   parseable JSON — not occasionally, **every single time**, for every
   tenant, as long as NVIDIA stayed down.
3. The `if not swot_data:` branch then built a **hardcoded Python dict**
   describing Marketing As Art's own positioning — "Innovative AI-powered
   marketing automation", "Deep MENA market expertise", "Arabic/English
   support", "MENA digital marketing growing 25% YoY", "AI-native approach is
   3x faster than traditional agencies", "The only AI marketing OS built
   natively for the Arab world", "this is a blue ocean" — and returned it
   with **`"success": true"` and a 200 status**, for whatever `brand_name`
   and `competitors` the caller had actually sent.
4. That object was then persisted to `swot_history` and handed back to the
   frontend labelled as a live analysis.

This reproduces every symptom in the audit verbatim: the MENA/Arabic/AI-OS
language, the "blue ocean" framing, the unsourced 25% YoY and "3x faster"
statistics, and — because the fallback's `competitors` comprehension used
the *same two template strings* (`"Strong market presence"` /
`"Limited AI integration"`) for every competitor in the list — **Lululemon
and Alphalete got textually identical entries**, which is exactly what the
audit flagged.

**This was never a `brand_id`/cache/tenant-scoping bug.** Every write in the
endpoint was already correctly keyed off the verified JWT identity
(`current_user["id"]`), confirmed by code inspection. No default/seed/mock
context was being injected from the database, no cache key collision, no
cross-tenant read. The single defect was: *when generation fails, fall back
to a hardcoded description of this product itself and present it as a real
result* — a straightforward instance of the class the task described
("a fallback or mock template is returned when generation fails"), located
exactly where the task's own hint said to look.

### Why Brand DNA and Audience didn't show this symptom

Both already had a Groq/OpenRouter-first fallback chain
(`chat_with_fallback`, added in the branch `claude/signup-flow-brand-dna-
debug-be326f` earlier this session) in front of the NVIDIA loop, so an
NVIDIA outage didn't guarantee total failure for those two. SWOT was the one
endpoint still calling NVIDIA directly with no alternative provider, so it
was the one endpoint where "NVIDIA is down" reliably became "every attempt
fails" became "the hardcoded branch always fires."

### Fix applied

- The hardcoded fallback object is **deleted**, not reworked — commented
  explicitly so a future edit cannot resurrect it "to restore the fallback".
- The endpoint now uses the same `chat_with_fallback` chain
  (Groq → OpenRouter ×2 → NVIDIA ×2) as the other two generators.
- On total failure (every provider down), it raises an explicit `502` —
  matching what the frontend (`Frontend/app/swot-workspace/page.tsx`) already
  does on a non-2xx response: show "Analysis failed — nothing computed",
  never fabricated content.
- A runtime **tenant-bleed guard** (`_validate_tenant_output` /
  `_contains_forbidden_terms` / `_mentions_brand` in `Backend/main.py`) now
  rejects and regenerates (up to 3 attempts) any generated output that
  either (a) never mentions the brand it's supposedly about, or (b) contains
  language from a configurable forbidden-other-tenant list seeded with MAA's
  own marketing copy (MENA, Arabic-first, blue ocean, AI-powered marketing
  automation, 3x faster than, Limited AI integration, UAE government, SME
  segment, GCC/MENA). This is the regression guard: if this bug class
  recurs for any reason, it is caught before reaching the user, not just
  patched at the one call site.
- `Backend/tests/test_tenant_isolation.py::test_all_providers_failing_raises_
  instead_of_hardcoded_fallback` is the literal regression test — it stubs
  `chat_with_fallback` to always fail and asserts the endpoint raises, and
  that "mena"/"arabic"/"blue ocean" appear nowhere in the resulting error.

### Grep confirmation (ran against the pre-fix code before editing)

```
$ grep -rn "Arabic\|MENA\|blue ocean\|AI-powered marketing automation\|3x faster\|Limited AI integration" Backend/main.py
```
All matches were inside the single `swot_data = {...}` fallback literal at
the location above. No other file in the repository (prompts, fixtures,
seeds) contained this language — it was not a shared template reused
elsewhere, confirming the fix only needed to touch this one endpoint.

## P0-B — Modules didn't share one Brand Profile

Confirmed by code inspection, not assumption:

- `BrandDNARequest` (pre-fix) had no `slogan`, `social_media_links`,
  `creator_type`/`platform`, or `brand_id` field. The `/brand-dna` frontend
  page *did* collect slogan, social URLs and platform, and *did* send
  `social_media_links`/`creator_type`/`platform` in the POST body — but
  **never sent `slogan` at all**, and Pydantic silently drops the unknown
  keys it did send that the model didn't declare, so the social links,
  platform and business type were silently dropped server-side too.
- `AudienceRequest` (pre-fix) had only `industry`, `product_service`,
  `target_description`. The `/audience` frontend page already collects all
  10 structured categories (customer type, business type, offer,
  geographic, drivers, pain points, goals, channels, buying behaviour,
  technographics) via chip/dropdown UI — but `handleGenerate` **collapsed
  all 10 into one string**, and worse, built `industry` and
  `product_service` by joining the *audience segment selections themselves*
  (business-type and offer choices), overwriting the real brand industry
  and product description with audience-segment language before the
  request even left the browser.
- `SWOTRequest` had a `brand_id` field that was **accepted but never used**
  for anything — not for scoping, not for profile lookup. It was persisted
  to `swot_history` and otherwise ignored.

### Fix applied

`brands.ai_context` (JSONB, one row per `user_id`, already unique-indexed —
see `migrations/001_repair_policies_and_brands.sql`) is now the shared
BrandProfile. `_load_brand_profile`/`_save_brand_profile` in `Backend/
main.py` read/write it, filtered by **both** `id` and `user_id` on every
call, so a `brand_id` the caller doesn't own matches zero rows. All three
generators merge their own inputs with whatever the others already saved,
so (for example) Audience can see the real industry/product_service set
during Brand DNA, and Brand DNA can see competitors if SWOT already ran.
`GET /api/brand/ensure` and `GET /api/brand/profile` were added so the
frontend can resolve/create and read back this shared id.

## Everything else (P1-A, P1-B, P1-C)

Addressed directly in the generator rewrites — see the two commit messages
on this branch (`8d7ffbe`, `b2a3d9d`) for the itemised list; not repeated
here to avoid duplication.
