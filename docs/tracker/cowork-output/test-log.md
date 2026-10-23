# Live test log (CW04)

Status on 11 October 2026: **not started. Needs the founder present and signed in.** Nothing below has been run.

Scripts: `live-test-scripts.md`. Screenshots: `screenshots/`. Defects: `../founder-inputs/defects/D-<name>.md` (T37 format, one file each).

## Before the session (founder)

- [ ] Step 0 items 1 to 7 done: G3, G8, G11, G4, G1, G9, G10
- [ ] Test data items 1 to 10 from `live-test-scripts.md` ready
- [ ] Render shows `DODO_PAYMENTS_ENVIRONMENT` = `test_mode` (A3) before any A2 step
- [ ] Chrome signed in to: the app as admin, Supabase, Render, Dodo (test mode), GitHub
- [ ] Say in the session which scripts to run today and confirm "test accounts only"

## Suggested order

1. G2 (about 30 minutes, phone needed)
2. A5 as admin, then as the G2 user (about 40 minutes)
3. CRM connect x3 (about 30 minutes)
4. A2 (about 40 minutes; step 13 cannot finish the same day)
5. D2 to D12, one platform at a time
6. G2b only after T39 is merged and deployed

## Log

One row per step that was run. Result is PASS, FAIL, BLOCKED or NOT RUN.

| Date | Script | Step | Result | What happened (exact text for any error) | Screenshot | Defect file |
|---|---|---|---|---|---|---|
| | | | | | | |

## Checks already done without the founder (public pages only, 11 October 2026)

| Check | Result | Evidence |
|---|---|---|
| `GET https://marketing-as-art-backend.onrender.com/health` | PASS: `status` ok, `version` 8.2.0 | Closes T09 "deployed version" |
| `https://www.biaaai.com/` landing: removed claims | PASS for "self-improving", "self-learning", "Reallocate" (absent). Enterprise card shows "NeMo fine-tuning (scoped per contract)". Single sign-on is not on the card | T06 section 9 step 3 |
| `https://www.biaaai.com/` landing: numbers | FAIL: "Seventeen models", "17 systems", "12 LANGUAGES", "10 LIVE AT LAUNCH · 4 ON ROADMAP" are on the page; `docs/verified-claims.md` counts 11 model identifiers | Defect `D-landing-unverified-numbers.md` |
| `https://www.biaaai.com/privacy`, `/terms` | Load without sign-in. Effective date 31 August 2026, company "Marketing As Art AI LLC" | Notes for the lawyer in `legal-drafts/README-for-lawyer.md` |
| `https://www.biaaai.com/robots.txt`, `/sitemap.xml` | FAIL: both return the sign-in page instead of the file | Defect `D-robots-sitemap-login-page.md` |
| Footer links | Privacy and Terms present. No refund or cancellation policy link | Needed for Dodo live verification, see `ops-checklists.md` |

No screenshots were taken for these: they were read as text, not in a browser.
