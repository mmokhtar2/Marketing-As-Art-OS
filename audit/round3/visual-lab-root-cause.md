# Visual Lab brand-context leak — root cause (Round 3, Part A)

## The reported defect

Live run against prod: Brand Alignment output read

> "Strong alignment for AI tech, or cybersecurity brands, specifically for
> a product named 'Agent Core' (Flagged as Brand Context Leak)"

for a Gymshark creative. The system appeared to "detect" the leak (the
phrase "Flagged as Brand Context Leak" itself) but still rendered it to the
user.

## Search performed

`grep -ri "agent core"` across the entire working tree (code, prompts,
fixtures, seeds, caches, docs) returned **zero matches**. The string is not
hardcoded anywhere in this repository. It is also not present in the one
other, already-unmounted vision-analysis code path
(`Backend/app/api/endpoints.py::analyze_vision_creative`, confirmed dead —
see its own file-header comment: "SUPERSEDED — NOT MOUNTED IN main.py", and
it imports engine modules that do not exist in this repo, so it cannot even
be imported, let alone served).

## The real, live endpoint

The frontend (`Frontend/app/(dashboard)/vision-lab/page.tsx`) calls
`POST /api/vision/analyze`, implemented in `Backend/main.py`
(`analyze_vision`, pre-fix ~line 5288). Before this fix:

1. **The request carried no brand identity at all.** `VisionRequest` had
   only `image_base64`, `context` (free text, default `"marketing
   creative"`), `media_type`, `user_id` — no `brand_id`, so the endpoint
   never loaded the brand's name, colors, or platform from the Brand
   Profile (`_load_brand_profile`, already used by Brand DNA/Audience/SWOT
   for exactly this purpose). The frontend's own call body was
   `{ image_base64, context: 'marketing creative' }` — confirmed by
   reading the fetch call directly.
2. **The prompt gave the model nothing to ground itself in.** It read
   literally `"Analyze this marketing creative for: {req.context}"` — i.e.
   "Analyze this marketing creative for: marketing creative" on every
   single call, regardless of which tenant or brand was asking.
3. **No leak-detection guard was wired into this endpoint at all.**
   `_generate_with_tenant_guard` / `_validate_tenant_output` — the shared
   tenant-bleed guard Brand DNA (`analyze_brand`) and SWOT (`swot_analyze`)
   already use — was never called from `analyze_vision`. A grep for
   `_generate_with_tenant_guard` before this fix showed exactly two call
   sites, neither of them Visual Lab.

## Conclusion

Given an ungrounded prompt with zero brand context, the model free-
associated a plausible-sounding creative-review scenario for a generic
"tech/cybersecurity product" and invented the name "Agent Core" for it —
this is a vision-language model hallucinating in the absence of any real
grounding, not a cached/hardcoded contamination from another tenant's row
or from this codebase's own fixtures. The model's own text apparently
included a self-aware aside ("Flagged as Brand Context Leak") — that phrase
is not produced by any code in this repository, so it must have come from
the model's own generated text, which the endpoint returned completely
unfiltered because no validation existed for this endpoint's output.

## Fix applied (this session)

1. `VisionRequest` gained `brand_id` and `creative_name` (both optional,
   backward compatible).
2. `analyze_vision` now loads the tenant-scoped Brand Profile via the
   existing `_load_brand_profile(brand_id, owner_id)` — filtered by id AND
   owner, so a brand_id the caller does not own resolves to `{}`, never
   another tenant's data — and builds a prompt that explicitly states the
   real brand name, its stored hex colors, and its primary platform, with
   an explicit instruction never to name any other company/product/brand.
3. A new BLOCKING guard, `_validate_visual_lab_output`, runs after every
   generation attempt: it requires the real brand name to appear when one
   is linked, rejects the existing cross-tenant forbidden-term list, and
   requires a complete, numeric, 0-100-bounded `platform_fit` object for
   all 7 platforms. On a violation the request is retried up to 2 more
   times (3 attempts total); if every attempt still violates, the endpoint
   fails with a clean, honest 502 `"NOT COMPUTED"` — the contaminated text
   is never included in the response at any point.
4. The response now states which creative was analyzed
   (`creative_reference`) and which brand colors were used as the
   reference (`brand_colors_used`), plus `brand_profile_linked` so the
   frontend can render an honest "no brand linked" state instead of
   pretending every analysis is brand-grounded.
5. Per-platform fit is now `platform_fit: {platform: {score: 0-100,
   reason}}` for exactly instagram/tiktok/facebook/linkedin/x/snapchat/
   youtube (`VISUAL_LAB_PLATFORMS`), replacing the old 4-platform boolean
   `platform_suitability`.

See `Backend/tests/test_visual_lab_leak_guard.py` for the regression suite,
including a reproduction of the literal reported defect shape and a
two-brand isolation test.
