# COWORK-HANDOFF — 11 October 2026

Run of the Cowork prompt on the tab "Queue - Cowork". Nothing more can move without the founder. Running the prompt again resumes from the sheet.

## Assumptions made (the prompt's two placeholders were not filled in)

- SHEET = `C:\Users\Momok\Desktop\marketing-as-art\MAA_Execution_Tracker.xlsx`. The path pasted with the prompt (`MAA_Execution_Tracker.bak-20261009.xlsx`) is the backup Claude Code made before its first edit; it was left untouched.
- PROJECT for reading = the Claude Code worktree `C:\Users\Momok\Desktop\marketing-as-art\.claude\worktrees\maa-os-implementation-1c63fe`, because that is the only place `docs/proof/` (with PREFLIGHT and T37) and `docs/tracker/founder-inputs/` exist. The root folder is on `task/T02-founder-notify` and has no tracked `docs/` directory.
- **Outputs could not be written into the worktree**: this session is not allowed to write anywhere under `.claude`. They are in the repository root instead: `C:\Users\Momok\Desktop\marketing-as-art\docs\tracker\cowork-output\` (untracked). The two defect files are in `C:\Users\Momok\Desktop\marketing-as-art\docs\tracker\founder-inputs\defects\`. **Claude Code works in the worktree and will not see them there.** Either copy `docs\tracker\` from the root into the worktree's `docs\tracker\` (merge, do not replace), or give Claude Code the root path. This affects: the two defect files (T37) and `runbook-inputs.md` (T21, T18).
- Backup of the sheet: `MAA_Execution_Tracker.cowork-bak-20261010.xlsx` already existed and was byte-identical to the sheet, so it serves as the one backup.

## 1. Outputs done

All under `C:\Users\Momok\Desktop\marketing-as-art\docs\tracker\cowork-output\` unless stated.

| Row | Status | Output |
|---|---|---|
| CW01 | Done | `not-verified-register.xlsx` (47 not-verified items, 30 founder actions from proof files, 35 open tracker rows) |
| CW02 | Done | `founder-input-guide.md` |
| CW08 | Done | `runbook-inputs.md` |
| CW03 | Done | `live-test-scripts.md` |
| CW04 | Needs founder present | `test-log.md` prepared (pre-session checklist, order, empty log, public checks already done); `screenshots/` to be created in the session |
| CW05 | In progress | `decision-briefs/` 8 briefs. Missing: review of `docs/team-access.md` (T32 not written yet) |
| CW06 | Done | `app-review-packs/` (TikTok, YouTube and Google, Meta note) |
| CW07 | Done | `legal-drafts/` (terms, privacy, refund, cookies, notes for the lawyer). DRAFTS |
| CW09 | Done | `support/` (FAQ, 19 reply templates, channel checklist) |
| CW10 | Done | `ops-checklists.md`. The sweep-monitor item is written but can only be executed after T41 is merged |
| CW11 | Blocked | `closing-review.md` written as INTERIM: no HANDOFF.md, FINAL.md or INTERIM.md from Claude Code yet |

Defects written to `C:\Users\Momok\Desktop\marketing-as-art\docs\tracker\founder-inputs\defects\` (T37 format; copy into the worktree's `defects\` folder for Claude Code to pick up):
- `D-robots-sitemap-login-page.md`
- `D-landing-unverified-numbers.md`

Checked on public pages only, no sign-in: `/health` (version 8.2.0, PASS), landing page, `/privacy`, `/terms`, `/robots.txt`, `/sitemap.xml`. No live system was changed, no button pressed, no secret seen.

## 2. Rows waiting for the founder

| Row | You must be present for |
|---|---|
| CW04 | Step 0 items 1 to 7 done first. Then in the session: typing passwords and the Dodo test card, the phone for G2, admin sign-in, Telegram, signing in at each CRM and social platform, confirming each approve and publish. Test accounts only |
| CW05 (team-access brief) | Nothing from you; waits for Claude Code's T32 |
| CW11 | Nothing from you; waits for Claude Code's HANDOFF.md |

## 3. Every [CONFIRM] question

Each is also tagged in place in the output files (146 tags). Duplicates are merged here.

**Accounts, plans and infrastructure**
1. Which Supabase plan is the project on (decides backups, pausing, SAML)?
2. Render instance type: Free or paid? Is the service Blueprint-managed (does `render.yaml` apply)?
3. Is `ALERT_WEBHOOK_URL` set on Render?
4. Is `OPENROUTER_API_KEY` still set on Render? Is Anthropic or SendGrid used anywhere?
5. Which of Upstash, Apify, SerpApi, DataForSEO, Gemini, Twilio are active in production?
6. Is `META_ENABLE_PAGE_PUBLISHING` on in Render?
7. Does the Groq key have a spending cap?
8. Region of the Supabase project, Render service and Vercel deployment?
9. Do Supabase backups include Storage files?

**Checks reported but not seen**
10. Old `marketingasart.art` entries removed from the Supabase redirect list?
11. Was the "accounts currently held" query run after the 6 October deploy (T03)?
12. Was the `webhook_events.created_at` check run (T38)?
13. Are the lint and e2e jobs green on `main` in GitHub Actions (T10, T12)?
14. Were the three superseded T02 branches meant to stay?

**Product behaviour**
15. How does a customer cancel a subscription (no control found in the app)? What happens after a failed payment (retries, suspension)?
16. Exact label of the early-access choice on `/plan-selection`; where the customer sees remaining early-access time.
17. Which test account has Pro for the CRM tests, or does the admin bypass the plan gate?
18. Do Settings export and delete-account work end to end?
19. Where does a customer turn on two-factor authentication? How is a lost device handled before T21 exists?
20. Which screens use YouTube data, `user.info.profile`, `user.info.stats`, Sheets and Calendar? If none, the scopes should be removed.
21. What should the Google Ads tile promise (no Ads scope is requested)?
22. Are SEMrush, Mailchimp, Klaviyo, Meta Pixel and Hotjar functional?
23. Is WhatsApp one shared number for all accounts (T30 will report)?
24. Can `/admin` extend an account's early access?
25. Is the trial-ending email being sent in production? Does the customer-email reply-to end in `@biaaai.com`?
26. Sign-in providers offered: Google and LinkedIn only, or also Microsoft and Slack as the live policy says?
27. Are lead-form leads and product catalogues from Meta actually read?
28. Is cached platform data deleted on disconnect, or only the token? Is YouTube data refreshed or deleted within 30 days?
29. Are API keys entered in the product stored hashed, as the live policy says?
30. Where will videos for TikTok and YouTube be stored (domain must be verifiable for TikTok pull-from-URL)?

**Platforms and reviews**
31. Status of Google OAuth verification after the domain move; is `biaaai.com` verified in Search Console and on the consent screen?
32. Do the TikTok app and its approved scopes exist, under which name? Which URL to submit as website?
33. Which Meta permissions have Advanced Access? Is business verification done?
34. YouTube: are uploads from this project forced to private? (The reference page and the 2020 revision note disagree.)
35. Dodo: are verification forms submitted? Account type? Which product-id variable is read in production? Event list of the test webhook? Any Dodo value on Vercel?
36. Can Dodo extend a running trial (matters for G7 option C)?
37. Can the Claude connector send a custom header (E3)?

**Legal and company (for the lawyer and accountant)**
38. Legal entity name, registration number and registered address for the legal pages.
39. Governing law and venue.
40. Refund position, response time, and whether an outage refund line is wanted.
41. Retention for early-access accounts that never subscribe (A9).
42. Seller of record on invoices; tax wording.
43. Session lifetime and exact analytics cookie names; no cookie-settings link exists.
44. Languages for support and legal pages (English, Arabic).

**Spec and numbering**
45. The original D1 to D12 list from the completion checklist (only D1 and D11 are anchored by the spec).
46. Names of the T18 and T21 tables and controls, once Claude Code writes them (runbook placeholders).
47. Support address, hours and response target.
48. Has any customer asked for better search, SSO or fine-tuning?

## 4. Five most urgent founder actions

1. **Merge `task/T37-build-brand-dna`** after reading its proof file. The frontend build fails on `main` without it and every other coding task needs a passing build.
2. **G3: replace the Telegram bot token, both webhook secrets and the Salesforce secret**, update Render, re-run the setup script. They were exposed in chat. Steps in `runbook-inputs.md` section 2. Then G4 and G1.
3. **Run the six read-only queries** in `founder-input-guide.md` (15 minutes). Unblocks T14, T17, T18, T31.
4. **Start the Dodo verification forms and get the refund policy to a lawyer.** Both take days and both gate live payments. Checklist in `ops-checklists.md` section 4.
5. **Book the live-test session (G2 first)** after Step 0 items 1 to 7. Scripts and the test-data list are in `live-test-scripts.md`.

Also worth a look this week: the Supabase plan and backups (`ops-checklists.md` section 3), and G8 (GitHub token in the local remote URL).
