# Competitor Radar "Brand not found" (PLAN.md W3 steps 1-2)

## Reproduction
A browser reproduction as the pilot needs `PILOT_GYMSHARK_PASSWORD`, which is not set in this
environment, so the call was traced in code instead. Command to capture it live once the password is set:
`pytest evals/test_competitor_radar.py -q`

Network call made by the page (`Frontend/app/(dashboard)/competitor-radar/page.tsx`, `run()`):

    POST /api/swot/analyze
    {"brand_name": <profile>, "industry": <profile>, "competitors": [{"name": ...}],
     "brand_id": "6872580a-993d-4c3d-986c-2f95c10214a1"}      <- MAA_CONSTANTS.BRAND_ID
    -> 404 {"detail": "Brand not found"}

The panel then printed the backend detail followed by the internal sentence
"No competitor assessment is shown, because a failed analysis is not an analysis with no findings."

## Root cause (candidates from PLAN.md, each checked)
| Candidate | Verdict |
|---|---|
| Looks up by brand NAME or slug instead of `brand_id` | No. `_verify_brand_owner` selects by `id`. |
| **`brand_id` not sent, or sent from stale state** | **Yes.** The page sent a UUID constant baked into the bundle (`Frontend/lib/supabase.ts` `MAA_CONSTANTS.BRAND_ID`). `swot_analyze` calls `_verify_brand_owner(req.brand_id)` whenever an id is present; that row does not exist for the pilot, so it raises 404 "Brand not found" (`Backend/main.py` `_verify_brand_owner`). Five other pages had the same constant removed on 2026-09-14; this page was missed. |
| Tenant scoping filters the row out | Not the cause here, but the same code path would answer 403 for a real id owned by someone else. |
| Reads a different table than Brand DNA wrote | No. Both use `brands.ai_context`. |
| Job id created and then not found | Separate defect on `/api/competitor/analyze`: job state was held only in process memory (`_jobs`), lost on restart or on a second instance. |
| Fact Sheet competitors not loaded | Separate defect: `/api/competitor/analyze` ignored the Fact Sheet and used the first three request names. |

## Fix
- Frontend no longer sends a brand id; the server resolves the caller's own brand.
- `_resolve_brand_for_user` is the one resolver for the radar: no id -> caller's brand; an id not owned by the caller -> 404 with "We couldn't load the competitor assessment. Try again." and a correlation id in the log.
- `/api/competitor/analyze` returns a real radar: six labelled axes, one polygon per competitor plus the brand, each score with a source URL or `inferred: true` and reasoning, competitors from the Fact Sheet (system additions labelled "added by system" with a reason).
- Job state is stored in the shared cache (Redis with in-process fallback), 24 h TTL. Unknown, expired or foreign job ids return a clear `not_found` state with a re-run message.
- A failed analysis ends in an explicit error state and is never stored or shown as "no findings".
