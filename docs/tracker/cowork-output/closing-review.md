# Closing review (CW11) — INTERIM

Written 11 October 2026. **Interim: the Claude Code run has not ended.** `docs/proof/FINAL.md`, `docs/proof/INTERIM.md` and `docs/tracker/HANDOFF.md` do not exist. This review checks what does exist: the tracker sheet, `docs/proof/INDEX.md`, the 17 proof files and `docs/tracker/founder-inputs/`. Run the Cowork prompt again when Claude Code writes HANDOFF.md.

## 1. Consistency check: sheet against proof files

| Check | Result |
|---|---|
| Every task marked Done in "Queue - Claude Code" has a proof file | PASS. PREFLIGHT (`PREFLIGHT.md`, `BASELINE.md`) and T37 (`T37-build-brand-dna.md`) |
| Every proof file is in `INDEX.md` | PASS for T01 to T12, T37, T38. `PREFLIGHT.md` and `BASELINE.md` are not index rows (they are not spec tasks) |
| Index status matches the proof file | PASS. T11 is PARTIAL in both; the spec says it is closed by CI and the proof file needs updating (queue Seq 3, not started) |
| T37 row says "Build now passes" | Consistent with the T37 proof file (local build). Hosted build NOT VERIFIED until the branch is merged |
| T37 defect file moved to `defects/done/` | **Not done.** `D-build-brand-dna.md` is still in `defects/`. The Inputs tab says processed files move to `defects/done/`. A second T37 session could pick it up again |
| Merged / Deployed columns for T37 | Empty. `task/T37-build-brand-dna` is waiting for the founder to merge. Every later task's standard checks need this build fix |
| Baselines | Fresh: backend 473 passed, 267 routes, frontend 135 unit tests, lint 0 errors and 64 warnings, build failing before T37. End-to-end count not measured |
| `docs/verified-claims.md` | Says it was generated from commit `0ec0445`; `main` is at `26b5ed0`. Route count 267 still matches the baseline. `/health` on 11 October lists a model (`z-ai/glm-5.3`) in its retirement chain that is not in the file. Regenerate (T08 founder action 2) |
| Where the work lives | Proof files and `docs/tracker/` are inside the worktree `.claude/worktrees/maa-os-implementation-1c63fe`, on branch `task/T37-build-brand-dna`. The root folder is still on `task/T02-founder-notify` and has no tracked `docs/` directory. Untracked files in a worktree are lost if the worktree is removed. Cowork's outputs are in the root `docs/tracker/` because this session cannot write under `.claude`; so there are now two `docs/tracker/` folders until one is copied into the other |
| Queue progress | 2 of 32 rows Done (PREFLIGHT, T37). 30 Not started, including T39 to T42 which have no gate |

## 2. Things the proof files say that have since changed

| Proof file | Says | Now |
|---|---|---|
| T01, T03, T06, T09 | URLs and senders on `marketingasart.art` | Domain is `biaaai.com` since 9 October (pull requests #3, #4, #5) |
| T01 section 9 | Redirect list must cover the old domain | Updated for `www.biaaai.com`; old entries may still be present |
| T10 | 65 lint warnings | 64 on 9/10 October |
| T02 section 9 | Three superseded T02 branches can be deleted | Still present locally, with five agent worktrees from earlier sessions |

## 3. New findings from this Cowork run

| Finding | Where it is written |
|---|---|
| `/robots.txt` and `/sitemap.xml` return the sign-in page | `founder-inputs/defects/D-robots-sitemap-login-page.md` |
| Landing page still shows "Seventeen models", "17 systems", "12 LANGUAGES", "10 LIVE AT LAUNCH · 4 ON ROADMAP", "self-improve" | `founder-inputs/defects/D-landing-unverified-numbers.md` |
| Live privacy policy names providers the code does not call and omits ones it does; says tokens are encrypted at rest before T13 | `legal-drafts/README-for-lawyer.md` |
| No refund and cancellation policy on the site; Dodo requires one for live payments | `ops-checklists.md` section 4, `legal-drafts/refund.md` |
| T28's task text lacks the on-screen requirements TikTok and YouTube audit for | `app-review-packs/` |
| No way for a customer to cancel was found in the app's screens | `live-test-scripts.md` A2 step 10 |
| Two unused older legal pages remain in the source with removed claims and a phone number | `legal-drafts/README-for-lawyer.md` item 12 |

## 4. Founder's open actions, sorted by what blocks what

### Blocks everything after it

1. **Merge `task/T37-build-brand-dna`** (read `docs/proof/T37-build-brand-dna.md` first). Unblocks: every Claude Code task's standard checks, the e2e baseline.
2. **G3** replace the Telegram bot token, both webhook secrets and the Salesforce secret; update Render; re-run `scripts/telegram_setup.py`. Unblocks: G1, G2, CRM connect. Steps: `runbook-inputs.md` section 2.
3. **G8** rotate the GitHub token in the local remote URL. Unblocks: safe pushes by Claude Code, T19.
4. **Run REQUEST.sql** and save the six outputs (`founder-input-guide.md`). Unblocks: T14, T17, T18, T31.

### Blocks the live tests (CW04)

5. **G4** then **G1** (Supabase database webhook with the new secret). Unblocks: founder alerts in G2.
6. **G9, G10** confirm the HubSpot and Zoho redirects. Unblocks: CRM connect.
7. **G2** real sign-up on a phone to approval. Unblocks: merge of T39 and T41.
8. **CRM connect x3**. Unblocks: merge of T13 and T20.
9. **A3** then **A2** Dodo test mode. Unblocks: G5.

### Blocks taking money

10. **Refund and cancellation policy** approved by the lawyer and published; decide how customers cancel.
11. **Dodo verification forms** submitted (1 to 3 business days).
12. **G7** trial start decision. **G5** switch to live.
13. **A4** always-on backend; Supabase plan with backups.

### Blocks specific coding tasks

| Action | Blocks |
|---|---|
| `T29-choice.txt` (a or b) | T29 implementation |
| `T34-saml-plan.txt` | T34 |
| Review `docs/team-access.md` when T32 writes it | T33, T34 |
| A8 change the leaked test account's password; `T19-approvals.txt` | T19 follow-up |
| G11 push SHOPLINE commit `3469e26` | Must precede any T19 history rewrite |
| Switch the root folder to `main` (Step 0 item 8) | Avoids numbering migrations from a stale folder |

### Blocks platform submissions (T28)

14. Fix the two public-site defects; add the YouTube and TikTok sentences to the legal pages; confirm the Google verification status after the domain move.

### Decisions with no deadline but open

G6 (third inference provider), A9 (after early access), C4 (fine-tuning), E3 (connector secret), T05 (`logs` rows with no user id), T12 (untrack `playwright.json`), T38 (`/mute` covers Telegram only), T06 (14 binary documents; `ML_Implementation_Status.md`), T08 (design-reference figures), A6 (DMARC policy), A7 (other aliases).

## 5. What Cowork will redo on the next run

- CW01 after each new proof file.
- The `docs/team-access.md` review brief once T32 exists.
- CW10's sweep monitor item becomes actionable once T41 is merged.
- CW04 when the founder is present.
- This review, against HANDOFF.md and FINAL.md or INTERIM.md.
