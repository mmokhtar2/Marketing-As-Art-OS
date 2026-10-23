# MAA OS — Remaining Coding Tasks for Claude Code

Written 4 October 2026 against `main` at commit `61a23e8`.
Source: "MAA OS — Completion Checklist (A to Z)". Every coding item in that checklist is here as one task. Items that need the founder's accounts, money or decisions are listed at the end and are not tasks.

## How to use this file

Open Claude Code in the repository root and say:

> Read MAA_CLAUDE_CODE_TASKS.md. Follow "Session rules" and "Proof protocol". Execute task T01 only.

Run one task per session, in the order given. Do not start a task whose "Depends on" tasks are not merged.

| Phase | Tasks | When |
|---|---|---|
| 1. Launch blockers | T01 to T04, T38 | Before any customer signs up |
| 2. Truthfulness | T05 to T09 | Before any customer signs up |
| 3. Build health | T10 to T12 | Before launch |
| 4. Security and hygiene | T13 to T20 | Soon after launch |
| 5. Feature completion | T21 to T31 | After launch, one per session |
| 6. Large structural work | T32 to T36 | After launch, design approval first |
| 7. Live-test fixes | T37 | Whenever a live test finds a defect |

## Status on 9 October 2026

The product moved from `marketingasart.art` to `biaaai.com`. No task from T13 onward was started; the coding state below is unchanged since 6 October.

| Task | State |
|---|---|
| T01 to T10, T12, T38 | DONE, merged and deployed. |
| T11 | Closed by CI on Python 3.11.9. Proof file still says PARTIAL: update it to DONE and paste the CI run. |
| T39 to T42 | Not started. Do T39 first. |
| T13 to T36 | Not started. |

Domain move, done on 9 October (pull requests #3, #4, #5, all merged to `main` and deployed):

- Code: every live reference now uses `biaaai.com`; app emails send from `@biaaai.com`; backend CORS allows only the `biaaai.com` origins and the Vercel app address.
- Vercel: `marketingasart.art` and `www.marketingasart.art` redirect to `www.biaaai.com`.
- Supabase: Site URL and redirect allow-list include `https://www.biaaai.com`; SMTP sender is `Onboarding@biaaai.com`.
- Resend: `biaaai.com` is verified in the account whose key is now in Render, Vercel, Supabase SMTP and `Backend/.env`.
- Render: `FRONTEND_URL`, `DODO_PAYMENTS_RETURN_URL`, `HUBSPOT_REDIRECT_URI`, `SALESFORCE_REDIRECT_URI` use `www.biaaai.com`. `ZOHO_REDIRECT_URI` stays on the Render backend address. The Dodo webhook endpoint stays on the Render backend address.
- Provider callbacks for TikTok, Google, Twitter and Pinterest stay on `marketing-as-art-backend.onrender.com`; they were never on the old domain.

Not checked live after the move: a real sign-up from start to approval (G2), an app-triggered email through the new Resend account, and a CRM connect for HubSpot, Salesforce or Zoho.

Founder actions added or changed on 9 October:

| Item | What is needed |
|---|---|
| G3 | Also replace the Salesforce consumer secret, which was pasted in chat on 9 October. |
| G8 | Rotate the GitHub token embedded in the local git remote URL of this folder, and switch the remote to a credential helper. |
| G9 | Confirm the HubSpot app's registered redirect is `https://www.biaaai.com/api/zone/crm/connect/callback`, matching Render. |
| G10 | Confirm the Zoho API console lists `https://marketing-as-art-backend.onrender.com/api/oauth/zoho/callback`, matching Render. |
| G11 | Push the SHOPLINE commit `3469e26` (privacy URL and spec documents), which is local only. |
| A6 | A DMARC record exists on `biaaai.com` (`p=none`). Confirm it is the policy wanted, then close. |
| A7 | `enterprise@biaaai.com` was added and tested by the founder on 9 October. Check the other aliases the same way, then close. |

### Step 0 — founder actions before any new coding (order matters)

1. G3: replace the bot token, both webhook secrets and the Salesforce secret. Update Render, then re-run `scripts/telegram_setup.py`.
2. G8, then G11. Push the SHOPLINE commit before T19, which rewrites history.
3. G4, then G1. Create the Supabase webhook with the new secret, so G3 comes first.
4. G9, G10: confirm the HubSpot and Zoho redirects match Render.
5. G2: one real sign-up on a phone through to approval, on current `main`. Then T39. After T39 deploys, re-run only the approval half.
6. One CRM connect each for HubSpot, Salesforce and Zoho, after the secrets are replaced.

Corrections made to this file on 9 October: the next migration number is 022 (rule 7), T18 seeds `schema_migrations` with 001 to 021, and the test baselines are marked stale. Note that the local folder is on `task/T02-founder-notify`, whose `migrations/` stops at 018; `main` has 019 to 021.

## Status on 6 October 2026

Launch 1 is merged to `main` and deployed (pull request #2, backend version 8.2.0). Migrations 018 to 021 are applied in production.

| Task | State |
|---|---|
| T01 to T10, T12, T38 | DONE, merged and deployed. Proof files are in `docs/proof/`. |
| T11 | Closed by CI: the pull request ran green on Python 3.11.9. Update its proof file from PARTIAL to DONE and paste the CI run. |
| T13 to T36 | Not started. |
| T39 to T42 | New on 6 October (after T37 below). Do T39 first. |

Checked live on 6 October: the confirm page and both email templates, the Telegram channel (`/status`, `/test`, `/payments`, `/pending`, `/signups`, `/errors` all answered), and the test notification by email and Telegram. Not checked live: a real sign-up from start to approval.

Start new work from `main`, not from `integration/launch-1`.

## Status on 5 October 2026

| Task | State |
|---|---|
| T02 | Built and tested on branch `task/T02-founder-notify` (commit `7ad229e`), pushed, NOT merged. Migration 018 has been applied to production by the founder. Do not rebuild it: review it, write its proof file, and leave the merge to the founder. |
| T38 | New: Telegram command channel (see Phase 1). Depends on T02. |
| All others | Not started. |

Before anything else in every session:

1. Confirm you are in the right project: the folder must contain `Backend/main.py`, `Frontend/app` and `migrations/017_launch_access_control.sql`. If it does not, stop. This file was once run in the wrong project by mistake.
2. If `.git/HEAD.lock` or `.git/index.lock` exists and no git process is running, they are stale leftovers: remove them, and say so in the proof file.
3. Two stray files from another project sit in the repository root: `fix-prod-guard.patch` and `RUNBOOK_remaining_steps.md`. Never stage them.

## Session rules (apply to every task)

1. Start with `git status` and `git log --oneline -3`. The working tree already shows about 190 modified files that differ only in line endings. They are not yours: never stage them, never revert them, never run `git add -A` or `git add .`. Stage files by path.
2. Create a branch from `main` named `task/Txx-short-name`. Do not push to `main`. Do not deploy. Do not merge. The founder merges.
3. Frontend files use CRLF line endings. Keep them.
4. Read before you change. State in the proof file which files you read and what you found before the first edit.
5. Every behaviour change gets a test that fails before the change and passes after.
6. The plan catalogue is `Backend/app/services/plans.py`. Do not hard-code a price or limit anywhere else.
7. Database changes go in a new numbered file in `migrations/` (next is `022_`: 018 to 021 are on `main` and applied in production; check `migrations/` on `main` before numbering). Each must be idempotent and written against the live schema. Do not assume a column exists: ask the founder for the column list of any table you alter. Never apply a migration to production yourself. The founder runs it in the Supabase SQL editor.
8. Never display a number that was not measured. Missing data is shown as "not available", never as zero.
9. Never print, log, commit or paste a secret, token, password, phone number or personal email address. Recipients and credentials live in environment variables only.
10. Do not send a real message to a real customer or lead from a test. Mock the provider.
11. If a step cannot be done, stop and report BLOCKED with the reason. Do not work around it and do not report it as done.

### Standard checks (run at the end of every task)

The commands in `.github/workflows/ci.yml` are the source of truth. Today they are:

```bash
# Backend (baseline of 4 October: 338 passed. Stale: record a fresh count on `main` before the first task)
cd Backend && MAA_ENV_STRICT=0 PYTHONPATH=. python -m pytest tests app/skb/tests app/api/webhooks/tests ml_infrastructure/tests -q --import-mode=importlib
cd Backend && MAA_ENV_STRICT=0 PYTHONPATH=. python -c "import main; print(len(main.app.openapi()['paths']))"

# Frontend (baseline of 4 October: 60 unit tests passed. Stale: record a fresh count on `main` before the first task)
cd Frontend && npx tsc --noEmit -p .
cd Frontend && npm run lint
cd Frontend && npm run test:unit
cd Frontend && npm run build
```

Pass criteria: no failures, backend test count is at least the baseline plus the tests you added, the route count changes only by the routes the task adds or removes, typecheck and build succeed. Lint may report existing errors until T10 is merged; it must not report new ones in files you touched.

## Proof protocol (required for every task)

A task is not complete until its proof file exists. Create `docs/proof/Txx.md` on the task branch with exactly these sections:

1. **Status**: one of `DONE`, `PARTIAL`, `BLOCKED`. `DONE` is allowed only when every validation check of the task passed.
2. **Branch and commits**: branch name and `git log --oneline main..HEAD`.
3. **Files changed**: output of `git diff --stat main..HEAD`.
4. **What was read first**: files read and the finding that drove the change.
5. **Validation results**: one row per numbered check of the task: the command or action, the real output pasted verbatim (last 15 lines for long output), and PASS or FAIL. Paraphrased output is not accepted.
6. **Standard checks**: the verbatim final lines of each standard command, with the test counts.
7. **Screenshots**: for any screen change, save Playwright screenshots under `docs/proof/Txx/` and list them. If the screen needs a signed-in session you do not have, say so and mark that check NOT VERIFIED.
8. **Not verified**: everything you could not check, and why. An empty section is suspicious; live behaviour on production is never verified by you.
9. **Founder actions**: exact steps the founder must take after merging (SQL to run, variables to set, dashboard settings), each with a query or URL that confirms it worked.

Then add one row to `docs/proof/INDEX.md`: task id, title, status, branch, date, link to the proof file. Commit the proof file and the index on the task branch. End the session by printing the proof file.

---

# Phase 1 — Launch blockers

## T01 — Fix the sign-up confirmation and password-reset links

Covers: A1, D11. Size: small. Depends on: none.

**Goal.** A customer who opens the confirmation email in any browser, on any device, ends up signed in. Today the link shows "Authentication failed. Please try again."

**What is already known.** `Frontend/app/auth/callback/route.ts` handles every email link with `supabase.auth.exchangeCodeForSession(code)`. That is the PKCE flow: it only works in the browser that started the sign-up, because the code verifier is stored there. A link opened in another browser, in a mail app, or pre-opened by a mail scanner fails, and the route returns the generic message. This was found by reading the code; it has not been confirmed against the Supabase auth log. The route does not write to `user_profiles`, so a collision with the `handle_new_user_profile` trigger from migration 017 is not the cause in this route. Check whether any other sign-up step inserts into `user_profiles` without an upsert.

**Do.**
1. Read `Frontend/app/auth/callback/route.ts`, `Frontend/app/auth/verify-email/page.tsx`, `Frontend/app/auth/signup/page.tsx`, the login page and the password-reset flow. Write down which Supabase call each uses.
2. Add `Frontend/app/auth/confirm/page.tsx`: it reads `token_hash`, `type` and `next` from the URL, shows a "Confirm my email" button, and calls `supabase.auth.verifyOtp({ token_hash, type })` only when the button is clicked. A page load alone must not consume the token, so a mail scanner cannot use it up.
3. On success redirect to the sanitised `next` (relative paths only). On failure show the real reason (expired, already used, invalid) and a "Send a new link" action that calls `supabase.auth.resend`.
4. Use the same page for password recovery (`type=recovery`), ending on the set-new-password screen.
5. Keep `/auth/callback` for Google and LinkedIn sign-in. Change its error redirect to carry the real error reason instead of the generic text.
6. Make every `user_profiles` write in the sign-up path an upsert on the user id.
7. Write the exact Supabase email-template text for "Confirm signup" and "Reset password" that points to `/auth/confirm?token_hash={{ .TokenHash }}&type=...&next=...`, keeping today's destination after confirmation.

**Validate.**
1. Unit test: the confirm page does not call `verifyOtp` on render, and calls it once on click.
2. Unit test: `next` values `https://evil.example` and `//evil.example` are replaced by the default path.
3. Unit test: each failure reason renders its own message and the resend action.
4. `grep -rn "user_profiles" Frontend/app/auth Frontend/lib` shows no plain `.insert(` left in the sign-up path.
5. Standard checks pass.

**Proof extras.** Screenshots of the confirm page in its three states (ready, success, failure). The two email-template texts in full.

**Founder actions.** Paste the two templates in Supabase, Authentication, Email Templates. Then sign up with a new address, open the email on a phone, and confirm it signs in. Until that is done this task is merged but not verified live.

## T02 — Instant sign-up notification to the founder

Covers: C1 (part 1), A10. Size: medium. Depends on: none. Ship this alone, before T03.

**Goal.** The founder is told within seconds when an account is created, when its email is confirmed, and when onboarding is finished. Launch channels are email and Telegram. WhatsApp and SMS are optional adapters that stay off until configured.

**Context.** Sign-up goes from the browser straight to Supabase, so the backend does not see it. `Backend/app/services/alerts.py` already posts to `ALERT_WEBHOOK_URL` through `send_alert`. `Backend/app/services/whatsapp_service.py` has `send_whatsapp_message`. Find the existing email sender (Resend over SMTP) and reuse it. `Backend/app/services/scheduler_lock.py` provides the lease lock for scheduled jobs.

**Do.**
1. Migration `018_`: add `account_status` to `user_profiles` with values `onboarding`, `pending_review`, `active`, default `onboarding`. Set every existing row to `active` so nobody is locked out. Add a `founder_notifications` table: id, event, user id, channel, status, error, dedupe key (unique), created at.
2. New module `Backend/app/services/founder_notify.py` with one function per event and one adapter per channel:
   - Email: one message per address in `MAA_NOTIFY_EMAILS` (comma-separated). If unset, fall back to `MAA_ADMIN_EMAILS`. No address is written in code.
   - Telegram: `sendMessage` on the Bot API when `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` are set.
   - Webhook: reuse `alerts.send_alert` when `ALERT_WEBHOOK_URL` is set.
   - WhatsApp: only when `MAA_NOTIFY_WHATSAPP` and `MAA_NOTIFY_WHATSAPP_TEMPLATE` are both set; template message only, never free-form.
   - SMS: only when provider credentials and `MAA_NOTIFY_SMS` are set; otherwise skipped silently.
   Channels are independent: one failing must not stop the others. Every attempt writes a row to `founder_notifications`.
3. New route `POST /internal/founder-notify`, protected by a shared secret header compared in constant time (`MAA_INTERNAL_WEBHOOK_SECRET`). It receives the Supabase database-webhook payload for `user_profiles` insert and update, works out which of the three events happened, and sends once per event per user using the dedupe key.
4. The onboarding-finished message carries: name, email, brand, website, connected platforms, chosen plan, and a link to that account in `/admin`.
5. Admin-only route `POST /admin/notify-test`: sends a test on every configured channel and returns the result per channel.
6. Scheduled job every 30 minutes under the lease lock: remind the founder about any account in `pending_review` for more than 12 hours, at most once per account per 12 hours.
7. Add the new variables to `Backend/.env.example` and `Backend/render.yaml` with empty values and a one-line comment each.
8. Write the exact Supabase database-webhook settings (table, events, URL, header) for the founder.

**Validate.**
1. Test: each of the three events sends exactly once per configured channel.
2. Test: the same payload delivered twice sends nothing the second time.
3. Test: Telegram raising an error still delivers email, and the failure is recorded.
4. Test: with no Telegram, WhatsApp or SMS variables set, only email is attempted and nothing raises.
5. Test: the internal route returns 401 without the secret and with a wrong secret.
6. Test: `/admin/notify-test` returns 403 for a non-admin.
7. Test: the reminder job sends once for a 13-hour-old pending account and not again within 12 hours.
8. `grep -rnE "outlook\.com|\+971|@Adexntn" Backend Frontend --include=*.py --include=*.ts --include=*.tsx` returns nothing added by this task.
9. Standard checks pass.

**Proof extras.** The migration file in full. The webhook settings. A sample of each message body with fake data.

**Founder actions.** Run migration 018. Create the Telegram bot with @BotFather, press Start on it, set `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `MAA_NOTIFY_EMAILS` and `MAA_INTERNAL_WEBHOOK_SECRET` in Render, create the database webhook in Supabase, then press the test button in `/admin` and confirm the email and the Telegram message arrive.

## T03 — Review-mode onboarding: waiting screen and approval

Covers: C1 (part 2). Size: large. Depends on: T02.

**Goal.** After onboarding the customer sees a waiting screen and cannot use the product until the founder approves. The promise shown is 24 hours.

**Do.**
1. After the ecosystem-connection step set `account_status` to `pending_review` and show a screen: "We are building your workspace. You will receive an email within 24 hours."
2. Enforce it on the server in `Backend/app/services/access.py` and the access middleware: a `pending_review` or `onboarding` account may call only its own account, onboarding and sign-out routes. Hiding screens in the browser is not enough.
3. In `Frontend/app/(dashboard)/admin/page.tsx` add a waiting list: customer, time waited, onboarding answers, connected platforms, and an Approve button. Approve sets `active`, records who approved and when, and emails the customer.
4. Add "Ask for more information": the founder writes a question; the customer gets it by email and sees it on the waiting screen with a reply box; the reply notifies the founder through T02.
5. Start the early-access and trial clocks at approval, not at sign-up. Change this in `access.py`. Accounts already `active` keep their current clock.
6. Admin accounts (`MAA_ADMIN_EMAILS`) are never held in review.

**Validate.**
1. Test: a `pending_review` account gets 403 on a generation route and 200 on its account route.
2. Test: approve by a non-admin returns 403; approve by an admin sets `active` and sends one email.
3. Test: the early-access window for an account approved today starts today, even if it signed up 5 days ago.
4. Test: an existing `active` account's window is unchanged.
5. Test: the reply to a founder question triggers one founder notification.
6. Standard checks pass.

**Proof extras.** Screenshots of the waiting screen, the waiting screen with a founder question, and the admin waiting list.

**Founder actions.** Run any new migration. Sign up with a test address and walk the full path: waiting screen, notification, approve, access opens.

## T04 — Workspace build tools, no empty pages, customer emails

Covers: C1 (part 3), section F customer emails. Size: large. Depends on: T03.

**Do.**
1. A "Build workspace" button on the admin account view that runs for that account, in order: Brand DNA, competitor scan, SWOT, first strategy draft, and a pull from each connected source. Show the result of each step (done, failed with reason, skipped because not connected). A failed step does not stop the rest.
2. Hide navigation entries whose data source the account has not connected, so an approved workspace has no empty pages. The rule lives in one place and is covered by a test.
3. Customer emails through the existing sender, each with a plain-text version: workspace ready, information needed, trial ending (2 days before), payment failed, cancellation confirmed. Do not email credentials. Do not build per-customer URLs.
4. The trial-ending and payment-failed emails are sent at most once per event, using a dedupe key.

**Validate.**
1. Test: the build runs all five steps and reports each; one step raising still runs the others.
2. Test: a non-admin cannot trigger a build.
3. Test: navigation for an account with no ad platform connected omits the ad screens.
4. Test: each of the five emails renders with fake data and contains no unresolved placeholder.
5. Test: the trial-ending email is not sent twice for the same trial.
6. Standard checks pass.

**Proof extras.** Rendered HTML of the five emails saved under `docs/proof/T04/`. Screenshot of the build result panel.

## T38 — Telegram as a two-way channel between the founder and the platform

Covers: founder request of 5 October. Size: large. Depends on: T02 merged. The approve and ask actions depend on T03; build them behind a check that returns "not available yet" until T03 exists.

**Goal.** The founder runs the platform's day-to-day watch from Telegram: the bot tells him what happens, and he can ask it questions and take a small set of safe actions.

**Context.** T02 already sends one-way messages through `Backend/app/services/founder_notify.py` using `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`. `TELEGRAM_CHAT_ID` is a number, not a phone number and not an @username. The bot and the founder's account are identified only by environment variables: write no handle, phone number, address or token in code, tests, comments or proof files.

**Do.**
1. Route `POST /webhooks/telegram`. Verify the header `X-Telegram-Bot-Api-Secret-Token` against `TELEGRAM_WEBHOOK_SECRET` in constant time; when the variable is unset the route answers 503. Answer Telegram within 2 seconds and do the work in a background task.
2. Accept a message only when its chat id is listed in `TELEGRAM_CHAT_ID`. Anything else gets no reply at all and one log line without the message text. Group chats are ignored.
3. Idempotency: store each processed `update_id` under a unique key; a redelivered update does nothing.
4. Read commands. Every number comes from a table; a missing source is reported as "not available", never as zero.
   - `/help` lists the commands.
   - `/status` service health, version, last run and result of each scheduled job, error count for the last 24 hours.
   - `/signups` counts for the last 24 hours and 7 days, and the last five sign-ups.
   - `/pending` accounts waiting for approval with hours waited.
   - `/account <email>` plan, account status, 30-day usage, connected platforms.
   - `/payments` the last five payment events and the number of unattributed payments.
   - `/errors` the last five application errors with their reference ids.
   - `/usage` generation counts for the last 24 hours by feature.
   - `/test` sends a test on every configured notification channel and reports each result.
5. Actions. Each one asks for confirmation with inline Confirm and Cancel buttons, expires after 5 minutes, runs at most once, and writes an audit row (who, what, target, when).
   - `/approve <email>` opens a waiting account (uses the T03 approval path, including the customer email).
   - `/ask <email> <question>` sends the founder's question to a waiting customer (T03).
   - `/mute <hours>` and `/unmute` pause and resume non-critical notifications. Critical alerts are never muted.
   - `/digest on|off` turns the daily summary on or off.
6. Notifications the bot sends on its own, each once per event through the T02 claim mechanism:
   - the three sign-up events and the 12-hour reminder (already built in T02);
   - payment succeeded, payment failed, subscription cancelled, unattributed payment;
   - critical errors (reuse `Backend/app/services/alerts.py`);
   - a customer's connected platform lost its authorisation;
   - a daily digest at 09:00 Asia/Dubai: sign-ups, waiting accounts, payments, errors, scheduler health.
7. Not allowed through Telegram, and refused with a clear message: deleting an account, changing a plan or price, refunds, reading or changing secrets, sending anything to customers other than the T03 emails.
8. Limit commands to 30 per minute.
9. `scripts/telegram_setup.py`: registers the webhook URL with the secret, and publishes the command list with `setMyCommands`. It reads the token from the environment, prints the result only, and never prints the token.
10. Add `TELEGRAM_WEBHOOK_SECRET` to `Backend/.env.example` and `Backend/render.yaml`. Add `/webhooks/telegram` to the IP-limit exemptions only if it is not already covered by the `/webhooks/` prefix.

**Validate.**
1. Test: no secret configured gives 503; a missing or wrong secret header gives 401; nothing is sent in either case.
2. Test: a message from a chat id that is not configured produces no outgoing message.
3. Test: the same `update_id` delivered twice runs the command once.
4. Test: each read command returns its data from fixture rows, and "not available" when its source raises.
5. Test: `/approve` without confirmation changes nothing; Confirm changes the status once and writes one audit row; a second Confirm on the same message does nothing; Confirm after 5 minutes is refused.
6. Test: a muted founder still receives a critical alert and does not receive a sign-up alert; `/unmute` restores it.
7. Test: each refused action in step 7 returns the refusal and performs no write.
8. Test: the 31st command in a minute is refused.
9. Test: no outgoing message, log line or stored row contains the bot token (assert on a marker token set in the test environment).
10. `grep -rnE "\+971|@[A-Za-z0-9_]{5,}bot\b" Backend --include=*.py` returns nothing added by this task.
11. Standard checks pass.

**Proof extras.** A transcript of every command and its reply, generated by the tests with fake data. The exact `setWebhook` settings.

**Founder actions.** Set `TELEGRAM_WEBHOOK_SECRET` in Render, run `scripts/telegram_setup.py` once, then send `/help` and `/status` to the bot and confirm the replies.

---

# Phase 2 — Truthfulness

## T05 — Hide or label everything that has no working backend

Covers: B2, C12. Size: medium. Depends on: none.

**Do.**
1. Inventory every route under `Frontend/app`. For each screen and each section of a screen, record whether it has a working backend. Save the table as `docs/screen-inventory.md` with columns: route, section, data source, state (Live, Partial, Roadmap).
2. Create one shared "Roadmap" label component in `Frontend/components/maa`. Every Roadmap section is either removed from navigation or carries that label. Known cases: A/B testing, conversion optimisation, anomaly detection, forecast bands showing "NOT COMPUTED", the activity log at `settings/activity`.
3. Remove forecast bands from the screen until they are computed.
4. Rename "Semantic search" to "Search" everywhere: the archive search is keyword matching.
5. Activity log: wire it to the existing logs table scoped to the signed-in account, or label it Roadmap. Say which and why.

**Validate.**
1. `grep -rni "not computed" Frontend/app Frontend/components` returns nothing.
2. `grep -rni "semantic search" Frontend/app Frontend/components Frontend/public` returns nothing.
3. Test: every route marked Roadmap in the inventory is absent from the navigation config or renders the label.
4. Standard checks pass.

**Proof extras.** `docs/screen-inventory.md`. A screenshot of one labelled section.

## T06 — Remove claims the code cannot back

Covers: B3, B5, B7, B9, B11. Size: small. Depends on: none.

**Do.**
1. Remove "self-learning" and equivalents (self-improving, learns automatically, continuously learning) from `Frontend/public/landing.html`, in-app copy, and the feature and overview Markdown files in the repository root.
2. Governance copy says "quality-checked and improved". Remove "enforced" and "guaranteed": the gates run in enhance mode and block nothing.
3. Budget copy says "recommends". Remove "reallocates", "moves budget" and "autonomous budget".
4. Remove claims of automatic competitor monitoring and automatic analytics sync: both jobs are switched off until T25.
5. Enterprise card in `Frontend/lib/plans.ts` and `landing.html`: mark single sign-on and model fine-tuning as "scoped per contract".
6. List every binary document in the repository (pptx, pdf, docx, xlsx) that contains these claims. Do not edit them; the founder owns those.

**Validate.**
1. `grep -rniE "self-learning|self learning|self-improving|learns automatically" Frontend/app Frontend/components Frontend/public Frontend/lib *.md` returns nothing.
2. `grep -rniE "reallocat|autonomous budget" Frontend/app Frontend/components Frontend/public Frontend/lib` returns nothing.
3. The plan catalogue test still passes and prices are unchanged.
4. Standard checks pass.

**Proof extras.** A before-and-after table of every sentence changed. The list of binary documents for the founder.

## T07 — Automation picker and post buttons tell the truth

Covers: B8, B10. Size: small. Depends on: none.

**Do.**
1. Automation rule creation: the four types with no executor (`ab_testing`, `competitor_monitor`, `sentiment_shield`, `funnel_healing`) are removed from the picker, driven by a list the backend returns from `Backend/app/services/automation_engine.py`. When T26 adds an executor the type reappears with no frontend change.
2. Connect page: show Post and Schedule only for platforms `Backend/app/services/publisher.py` supports. Drive this from a backend list as well.

**Validate.**
1. Test: the backend list of executable rule types matches the executors that exist.
2. Test: creating a rule of a non-executable type through the API is refused with a clear message.
3. Test: the connect page renders no Post button for TikTok and YouTube.
4. Standard checks pass.

## T08 — One verified set of product numbers

Covers: B4. Size: small. Depends on: T05.

**Do.**
1. Write `scripts/verified_claims.py`. It prints, from the code only: number of page routes, number of API routes, and the model identifiers in the router configuration.
2. Add a feature table to its output built from `docs/screen-inventory.md`, counting Live, Partial and Roadmap separately. Do not invent a feature count.
3. Save the output as `docs/verified-claims.md` with the commit hash it was generated from.
4. List every place in the repository's text files that states a different number, and replace it.

**Validate.**
1. Running the script twice gives identical output.
2. The API route count it prints equals the count from the standard backend command.
3. `grep -rnE "124 features|114 features|15 model|12 models|27 pages|18 departments" --include=*.md --include=*.html --include=*.tsx --include=*.ts .` returns nothing outside `node_modules`.
4. Standard checks pass.

## T09 — One source for the version label, and clean start-up

Covers: B6, E13. Size: small. Depends on: none.

**Do.**
1. `Backend/main.py` returns `"version": "8.1.0"` in two places (near lines 2020 and 2403). Create one constant and use it in both and in the OpenAPI metadata. Set it to the release version the founder confirms; if not told, ask.
2. Fix the invalid string-escape warning near `main.py` line 1641.
3. Make a missing `BACKEND_URL` a clear single log line at start-up that says what it affects.

**Validate.**
1. Test: `/health` and the root route report the same version as the constant.
2. `python -W error -c "import ast,sys; ast.parse(open('Backend/main.py').read())"` exits 0.
3. `grep -n '"8\.1\.0"' Backend/main.py` shows at most the constant.
4. Standard checks pass.

---

# Phase 3 — Build health

## T10 — Fix lint and make it blocking

Covers: E8. Size: medium. Depends on: none.

**Do.** Fix every ESLint error in `Frontend`. Do not disable rules to get to zero; a disable comment needs a one-line reason. Then remove `continue-on-error` from the lint step in `.github/workflows/ci.yml`.

**Validate.**
1. `cd Frontend && npm run lint` exits 0. Paste the summary line.
2. `grep -n "continue-on-error" .github/workflows/ci.yml` returns nothing for the lint step.
3. `grep -rn "eslint-disable" Frontend/app Frontend/components Frontend/lib Frontend/hooks | wc -l` is reported before and after; any increase is explained line by line.
4. Standard checks pass.

## T11 — Pin one Python version

Covers: E9. Size: small. Depends on: none.

**Do.** `Backend/runtime.txt` says 3.11.9 and CI uses 3.11, but the Render log showed 3.14. Find why Render ignores the pin (service setting, `render.yaml`, `PYTHON_VERSION`) and set one version in `Backend/render.yaml`, `Backend/runtime.txt` and `.github/workflows/ci.yml`.

**Validate.**
1. The three files state the same version. Paste the three lines.
2. Standard checks pass on that version.

**Founder actions.** After deploy, the first lines of the Render log show the pinned version.

## T12 — Browser end-to-end tests in CI

Covers: E11. Size: medium. Depends on: T01.

**Do.** Run the Playwright suite in `Frontend/e2e` (`npm run test:e2e`). Fix or remove tests that no longer match the product, with a reason for each removal. Add tests for: landing page loads with the current prices, sign-up page loads, the confirm page from T01, and a signed-out visit to a dashboard route redirects to login. Add the suite to CI against a local build with mocked auth; it must not need production credentials.

**Validate.**
1. `npm run test:e2e` passes locally. Paste the summary.
2. The CI workflow file contains the new job and it needs no secret.
3. Standard checks pass.

---

# Phase 4 — Security and hygiene

## T13 — Encrypt connection tokens at rest

Covers: E2. Size: medium. Depends on: none.

**Context.** Store credentials are encrypted with Fernet through the `MAA_CREDENTIAL_KEY` helper in `Backend/app/services/commerce.py`. OAuth tokens in `oauth_tokens` and `crm_integrations` are plain text.

**Do.**
1. Move the encrypt and decrypt helper to its own module and use it from commerce, `oauth_refresh.py`, `crm_adapters.py` and every other reader or writer of those two tables. List every call site in the proof file.
2. Write encrypted on every write. On read accept both forms (a marker prefix tells them apart) so the service keeps working during migration.
3. Write `scripts/encrypt_existing_tokens.py`: idempotent, dry-run by default, prints counts only, never prints a token.
4. A missing key must fail closed on write with a clear error, never store plain text silently.

**Validate.**
1. Test: a value written through the helper is not equal to the plain text in the stored row and reads back equal.
2. Test: a legacy plain row still reads correctly.
3. Test: writing with the key absent raises and stores nothing.
4. Test: the script run twice changes nothing the second time.
5. `grep -rnE "access_token|refresh_token" Backend/app Backend/main.py | grep -vE "encrypt|decrypt|test"` is reviewed line by line in the proof file: each remaining hit is explained.
6. Standard checks pass.

**Founder actions.** Run the script once with `--apply` from a trusted machine, then run the count query supplied in the proof file to confirm no plain rows remain.

## T14 — Require the second factor at the database

Covers: E1. Size: medium. Depends on: none.

**Do.** The API refuses a password-only session for an account with 2FA; the row-level policies do not. Write a migration that adds a restrictive policy on each browser-readable table: when the user has a verified factor, the session must be at assurance level 2 (`auth.jwt() ->> 'aal' = 'aal2'`). Ask the founder for the list of tables and their existing policies before writing; do not guess. Service-role access is unaffected.

**Validate.**
1. The migration is idempotent: every statement is guarded.
2. The proof file contains, for each table, the policy text and a read-only query the founder can run to list the policies after applying.
3. A written test plan with three cases (no 2FA, 2FA with aal1, 2FA with aal2) and the expected result of a direct table read for each.
4. Standard checks pass.

**Not verifiable by you.** Policy behaviour on the live database. Mark it NOT VERIFIED and give the founder the three checks to run.

## T15 — Remove key-in-URL routes and close the store address gap

Covers: E4, E5. Size: small. Depends on: none.

**Do.**
1. Remove the two older store-validation routes that accept a store key as a URL parameter. Confirm with a search that the frontend does not call them.
2. WooCommerce: resolve the store host once, check the resolved address against the blocked ranges, and connect to that same address with the original host name sent for TLS and the Host header. No second lookup.

**Validate.**
1. Test: the removed paths return 404.
2. Test: a host that resolves to a private address is refused before any request is made.
3. Test: a host whose second resolution would differ still connects only to the first, checked address.
4. The route count drops by exactly the number of routes removed.
5. Standard checks pass.

## T16 — Rate limits in the shared cache

Covers: E6. Size: small. Depends on: none.

**Do.** Move rate-limit counters into `Backend/app/services/cache.py` (Upstash with the in-process fallback already there). Use an atomic increment with expiry. Keep the limits and response codes unchanged.

**Validate.**
1. Test: two limiter instances sharing one fake store enforce one combined limit.
2. Test: with the shared store unavailable the limiter falls back in-process and still limits.
3. Test: existing rate-limit tests pass unchanged.
4. Standard checks pass.

## T17 — Usage totals from one database function

Covers: E7. Size: small. Depends on: none.

**Do.** `access.usage_since` reads the month's usage rows page by page on each metered request. Replace it with one database function that returns totals per feature for a user and period, in a new migration. Keep the paged path as a fallback when the function is missing, and log once when the fallback is used.

**Validate.**
1. Test: totals from the new path equal totals from the old path for the same fixture rows, including zero rows and more than one page of rows.
2. Test: with the function absent the fallback is used and the result is the same.
3. Standard checks pass.

**Founder actions.** Run the migration; run the supplied query that calls the function for one user and compare with the admin page.

## T18 — Migration tracking and the brand-limit race

Covers: E12, E14. Size: small. Depends on: none.

**Do.**
1. Migration: a `schema_migrations` table (name, applied at). Insert rows for 001 to 021 as already applied, guarded so it can be run twice. Add to every new migration a final statement that records itself. Document this in `RUNBOOK.md`.
2. Brand limit: enforce the per-plan brand count inside one database statement (a function that inserts only when the count is below the limit, under a lock on the owner) and call it from the brand-creation route in `Backend/main.py`.

**Validate.**
1. Test: two concurrent brand creations at one below the limit result in exactly one new brand.
2. Test: the limit still comes from `plans.py`.
3. The migration run twice makes no change the second time: explain why, statement by statement.
4. Standard checks pass.

## T19 — Repository clean-up and removing a password from history

Covers: E15, A8. Size: small. Depends on: none. Deletions need the founder's approval.

**Do.**
1. Move documents from the repository root into `docs/` with `git mv`. Do not move anything the build, CI or deploy reads; list what you checked.
2. Produce `docs/proof/T19-delete-candidates.md`: every batch file, VBS script and archive in the root, whether anything references it, and a recommendation. Delete nothing in this session.
3. Prepare, and do not run, the exact command that removes `get-fresh-token.js` and `SUPABASE_SMTP_ANSWER.txt` from all history, with the consequences: every commit hash changes, a force-push is required, and every clone must be re-cloned.
4. Do not print the contents of either file.

**Validate.**
1. `git status` shows only renames and the new proof files for this task.
2. CI workflow paths still resolve: list each path the workflow uses and confirm it exists.
3. Standard checks pass.

**Founder actions.** Change that test account's password in Supabase first: rewriting history does not un-leak it. Then approve or reject each delete candidate and decide on the history rewrite.

## T20 — Check the CRM deal lookup

Covers: section D1 suspected defect. Size: small. Depends on: none.

**Do.** In `Backend/app/services/crm_adapters.py`, `pull_crm_deal_updates` appears to look up HubSpot deals using a contact-id column. Read the adapter and the table definition, decide whether it is wrong, and state the evidence. If wrong: write a failing test, fix it, and check Zoho and Salesforce for the same mistake.

**Validate.**
1. The proof file states the verdict with the lines of code that prove it.
2. If fixed: the new test fails on `main` and passes on the branch. Paste both runs.
3. Standard checks pass.

---

# Phase 5 — Feature completion (one task per session)

## T21 — Admin reset for a lost 2FA device

Covers: C16. Size: small.

**Do.** Admin-only action that removes a user's authenticator factor so they can enrol again. It requires the admin to type the user's email to confirm, writes an audit row (who, whom, when, reason), and emails the user that their 2FA was reset. Document the identity check the founder must do first in `RUNBOOK.md`.

**Validate.** Tests: non-admin gets 403; wrong confirmation email does nothing; success writes one audit row and sends one email; the action cannot target an admin account other than through the same checks. Standard checks pass.

## T22 — Hot-lead alerts that arrive

Covers: C15. Size: small.

**Do.** Trace the hot-lead alert from the scoring point to delivery. A code comment says the destination column does not exist. Report where the path stops. Make it deliver through the preferences in `Backend/app/services/notification_prefs.py`, once per lead per threshold crossing.

**Validate.** Tests: a lead crossing the threshold sends one alert to the account owner's chosen channel; crossing again without dropping below sends none; a user with alerts off gets none. The proof file contains the trace with file and line for each hop. Standard checks pass.

## T23 — Brand switcher on every screen

Covers: C9. Size: medium.

**Do.** `Frontend/components/BrandSwitcher.tsx` exists. Confirm whether it is mounted in the dashboard header and whether it uses `Frontend/hooks/useOwnedBrand.ts`. Mount it once in the dashboard layout. Then check every screen under `Frontend/app/(dashboard)`: each must read the selected brand from the hook, not the first brand. Record the result per screen in the proof file.

**Validate.** Test: changing the selection changes the brand id passed to the data calls of at least three different screens. A table of every dashboard route with "uses selected brand: yes, no (fixed), or not applicable". `grep` for direct first-brand access (for example `brands[0]`) returns only explained hits. Standard checks pass.

## T24 — Google Analytics property picker

Covers: C8. Size: small.

**Do.** The API returns the customer's GA4 properties and the screen always uses the first. Add a selector, store the choice per brand, and use it in every GA4 call. If the stored property is no longer in the list, fall back to asking, not to the first.

**Validate.** Tests: with two properties the stored choice is the one requested; a stored choice that disappears prompts for a new one; a brand with one property needs no selection. Standard checks pass.

## T25 — Background jobs that do real work

Covers: C6. Size: medium.

**Do.** Under the lease lock in `scheduler_lock.py`: a weekly competitor refresh per brand, and a GA4 pull per connected account. Each records its last run, result and error per brand. Do NOT schedule nurture sending: it messages real leads and needs the founder's decision. After this task, restore only the claims in T06 that are now true.

**Validate.** Tests: each job runs once when two schedulers race; one brand failing does not stop the others; a disconnected account is skipped and recorded; the nurture job is still unscheduled (assert on the scheduler's job list). Standard checks pass.

## T26 — The four missing automation executors

Covers: C5. Size: large. One executor per commit, in this order: `competitor_monitor`, `sentiment_shield`, `funnel_healing`, `ab_testing`.

**Do.** Add each executor to `Backend/app/services/automation_engine.py`. An executor may recommend and notify; it must not spend money or publish without an explicit approval step. Any path that is not implemented keeps returning `not_executed` with a reason. The picker from T07 shows a type only when its executor exists.

**Validate.** Per executor: a test with real-shaped input that produces a result; a test with missing data that returns "not available", not zero; a test that no external write happens without approval. The backend list of executable types grows by one per commit. Standard checks pass after each commit; paste all four runs.

## T27 — Budget recommendations beyond Meta

Covers: C13. Size: medium.

**Do.** Add Google Ads and TikTok Ads delivery data as inputs to `recommend_budget`. Output stays recommendation-only. A platform that is not connected is left out and named as left out.

**Validate.** Tests: with Meta and Google connected the recommendation covers both and totals reconcile to the input spend; with one platform returning an error the result covers the other and names the failure; no call that changes a budget exists (assert on the mocked clients). Standard checks pass.

## T28 — TikTok and YouTube publishing

Covers: C7. Size: large.

**Do.** Add both platforms to `Backend/app/services/publisher.py` using each platform's video upload flow. Both require a video file; a post without one is refused with a clear message. Publishing must be once-only using the claim mechanism the publisher already has.

**Validate.** Tests against mocked provider APIs: a successful upload marks the post published once; a retry after a timeout does not publish twice; a text-only post is refused; an expired token triggers one refresh then one retry. Standard checks pass.

**Not verifiable by you.** Real uploads: both platforms require app review. State the review status as unknown.

## T29 — Search: make it semantic or keep it honest

Covers: C10. Size: medium.

**Do.** First report what the archive search does today and what embedding support exists in the code. Then stop and ask the founder to choose: (a) add embeddings for saved outputs with a similarity query and a backfill script, or (b) keep keyword search under the name "Search". Implement only the chosen option.

**Validate.** Option (a): tests that a paraphrased query finds a saved output that shares no keyword with it, results are scoped to the account, and the backfill is idempotent. Option (b): the name is "Search" everywhere (T05 check). Standard checks pass.

## T30 — WhatsApp number per customer

Covers: C14. Size: report first.

**Do.** Report whether WhatsApp uses one platform-wide phone id or one per account, with the lines that prove it. If it is shared: write `docs/whatsapp-per-account.md` describing per-account phone id and token storage (encrypted, per T13), webhook routing by receiving number, and migration of the existing number. Stop for approval. Do not implement in this session.

**Validate.** The report cites file and line for every claim. The design names every table, route and environment variable that changes. No code change outside `docs/`.

## T31 — Forecast bands and anomaly detection

Covers: C11. Size: medium. Do not start until at least 30 daily KPI snapshots exist for a real account.

**Do.** First count the stored snapshots per account and report it. If there are fewer than 30 days for every account, stop and report BLOCKED. Otherwise compute a forecast band from the stored history with a documented method, and flag a point as an anomaly only when it falls outside the band. Show "not available" for accounts with too little history.

**Validate.** Tests: a known series gives the expected band within tolerance; fewer than 30 points gives "not available"; an injected spike is flagged and a normal point is not. The method is described in the proof file in plain words. Standard checks pass.

---

# Phase 6 — Large structural work

## T32 — Team seats: design only

Covers: C2. Size: design.

**Do.** Write `docs/team-access.md` and stop for approval. It must cover: a `workspace_members` table (owner, member user, role, status); resolving a member's requests to the owning account in ONE place in `Backend/app/core/auth.py`; owner-only areas (billing, security, API keys, account deletion); invite and accept flow; seat limits from `plans.py`; and a list of every route whose ownership check changes, generated from the code, not from memory.

**Validate.** The route list is produced by a script included in the proof file, and its count is stated. Every database policy that keys on the user id is listed with its required change. No code change outside `docs/` and the script.

## T33 — Team seats: implementation

Covers: C2. Size: large. Depends on: T32 approved.

**Do.** Implement the approved design. Then review your own diff as an attacker: for each changed route, try to reach another account's data as a member, a removed member, and a member of a different workspace.

**Validate.** Tests for each of those three cases on at least: brands, generated outputs, billing, API keys, integrations. A removed member loses access on the next request. Seat limit enforced at invite and at accept. A table in the proof file: route, who may call it, test name. Standard checks pass.

## T34 — Single sign-on

Covers: C3. Size: large. Depends on: T33.

**Do.** Supabase SAML single sign-on: a per-account domain setting, an "enforce" switch that refuses password sign-in for that domain, and a break-glass path for the account owner. Report first whether the current Supabase plan includes SAML; if you cannot tell, ask.

**Validate.** Tests: an address on an enforced domain cannot sign in with a password; the owner break-glass works and is audited; an unverified domain cannot be enforced. Standard checks pass. Mark the real identity-provider round trip NOT VERIFIED.

## T35 — Split `Backend/main.py`

Covers: E10. Size: large. Depends on: T12.

**Do.** Move routes out of the 11,700-line file into router modules by area, one area per commit, with no behaviour change. Keep paths, methods, response shapes and middleware order identical.

**Validate after every commit.** The route count is unchanged; a script compares the sorted list of (method, path) before and after and prints "identical"; the full backend suite passes. Paste the three results for each commit.

## T36 — Move old-design screens to the current components

Covers: C17. Size: large.

**Do.** Starting with `Frontend/app/(dashboard)/revenue`, move screens that still use the previous style to the components in `Frontend/components/maa`. Keep every data call exactly as it is. One screen per commit.

**Validate.** For each screen: before and after screenshots at desktop and phone width; a diff showing no change to data-fetching code; standard checks pass.

---

# Phase 7 — Live-test fixes

## T37 — Fix a defect found in live testing (reusable)

Use this once per finding from section D of the checklist. The founder pastes: what was done, what was expected, what happened, and any error text.

**Do.** Reproduce the defect with a failing test first. If it cannot be reproduced, say so and list what information is missing; do not guess a fix. Then fix it and show the test passing.

**Validate.** The test fails on `main` and passes on the branch (paste both). No other test changed to make it pass. Standard checks pass.

## T39 — The review gate must refuse when it cannot check

Covers: review finding on pull request #2 (medium, security). Size: small. Depends on: none.

**Why.** An account in `onboarding` or `pending_review` is meant to be held until the founder approves it. Today the hold is skipped in two cases: when the profile read fails, and when general access control is switched off. In both cases a held account reaches product routes.

**Do.**
1. Read `Backend/app/api/access_middleware.py` and the review check it calls. List every path where the check returns "allow" without having read `account_status`.
2. Make the review check independent of the general access-control switch.
3. When `account_status` cannot be read, answer 503 with a retry message for product routes. Keep the onboarding allow-list working. Do not answer "allow".
4. Admin accounts keep their current behaviour.

**Validate.**
1. A test where the profile read raises: a product route answers 503, an allow-listed onboarding route still answers as before. Paste both.
2. A test with general access control off and `account_status = pending_review`: a product route answers 403 `account_in_review`.
3. A test with `account_status = active`: unchanged. Paste the test names and results.
4. Standard checks pass.

## T40 — Remove the dead browser-test workflow

Covers: CI hygiene. Size: small. Depends on: none.

**Why.** `.github/workflows/playwright.yml` runs at the repository root, finds no tests and fails on every push to `main` and every pull request. The `ci.yml` workflow already runs the browser tests in `Frontend`.

**Do.** Delete `.github/workflows/playwright.yml`. Change nothing in `ci.yml`.

**Validate.**
1. `ls .github/workflows` no longer lists `playwright.yml`.
2. `grep -n "playwright" .github/workflows/ci.yml` still shows the end-to-end job.
3. On the pull request, every check is green. Paste the check list.

## T41 — Founder alerts must not depend on a busy server

Covers: A1 (immediate notification). Size: medium. Depends on: none.

**Why.** The sweep that catches missed sign-up alerts runs every 5 minutes inside the web process. On an instance that sleeps, it does not run while asleep, so an alert can wait until the next visitor. The `/status` reply in Telegram also does not list the sweep, so the founder cannot see whether it ran.

**Do.**
1. Run one sweep at start-up, after the scheduler starts, under the same lease lock.
2. Record each sweep run the same way the other scheduled jobs are recorded, so `/status` lists `founder_notify_sweep` and the daily digest with their last run and result.
3. Add `GET /internal/founder-sweep`, protected by the same `x-maa-webhook-secret` header as `/internal/founder-notify`, that runs one sweep and returns counts only. This lets an external uptime monitor trigger it.
4. Do not change what is sent or to whom.

**Validate.**
1. A test that start-up schedules exactly one immediate sweep.
2. A test that `/status` text contains `founder_notify_sweep` after a sweep ran.
3. The new route answers 401 without the header, 503 when the secret is unset, 200 with counts when correct. Paste all three.
4. Standard checks pass.

## T42 — Make the Telegram setup script hard to run wrongly

Covers: T38 follow-up. Size: small. Depends on: none.

**Why.** On 6 October the script was run four times before it worked: from the wrong folder, with a placeholder token, with an empty token, and with the token of a different bot than the one the server uses.

**Do.** In `scripts/telegram_setup.py`:
1. When `TELEGRAM_BOT_TOKEN` is not set, ask for it with `getpass` instead of stopping. Never echo it.
2. Reject a token that does not match `digits:letters` before calling Telegram.
3. After `setWebhook`, call `getMe` and print the bot's username and numeric id, so the founder sees which bot was configured.
4. Add `--check`: print `getMe` and `getWebhookInfo` only, change nothing.
5. Print one line saying the same token must be the value of `TELEGRAM_BOT_TOKEN` on the server.

**Validate.**
1. Tests with a mocked Telegram API: empty token prompts; malformed token exits 2 without a network call; success prints the username and id; `--check` makes no `setWebhook` call.
2. `grep -n "print" scripts/telegram_setup.py` shows no line that prints the token or the secret.
3. Standard checks pass.

---

# Not coding tasks (owner: founder)

These are in the checklist and cannot be done by Claude Code.

| Item | What is needed |
|---|---|
| A2 | Run purchase, trial, upgrade, downgrade and cancel in Dodo test mode |
| A3 | Confirm Dodo mode on Render matches checkout, product ids, API key and webhook secret |
| A4 | Move the Render service to an always-on instance |
| A5 | Click through the new screens signed in as a user and as an admin |
| A6 | Add a DMARC record |
| A7 | Check the ImprovMX log and test with a direct mailbox |
| A8 | Change the leaked test account's password |
| A9 | Decide what happens to accounts past early access |
| C4 | Decide whether model fine-tuning is a product feature or a contract deliverable |
| E3 | Set `MAA_CONNECTOR_SECRET` |
| D1 to D12 | Live tests of each integration; defects come back as T37 |
| G1 | Create the Supabase database webhook on `public.user_profiles` (Insert, Update) to `/internal/founder-notify` with the `x-maa-webhook-secret` header |
| G2 | Walk one real sign-up from a new address to approval, on a phone |
| G3 | Replace the bot token and both webhook secrets that were shared in chat on 6 October, then re-run `scripts/telegram_setup.py` |
| G4 | Decide who is a platform admin: `MAA_ADMIN_EMAILS` must contain the address the founder signs in with |
| G5 | Dodo is in test mode in production: switch to live keys and product ids before taking money |
| G6 | Fund the third inference provider or remove it from the router chain |
| G7 | Decide when the paid trial starts: at checkout (today) or at approval |
| F | Legal pages, platform app approvals, Dodo live account, tax, support channel, uptime monitoring, backups, decks |

# Final completion report

When every task from T01 to T36 and T38 to T42 has a proof file, write `docs/proof/FINAL.md`:

1. The index table with the status of every task.
2. Totals: backend test count, frontend unit test count, end-to-end test count, API route count, each compared with the baseline at the top of this file.
3. Every item marked NOT VERIFIED across all proof files, grouped by who can verify it.
4. Every founder action still open.
5. Anything in this file that turned out to be wrong, with the correction.

Do not write "complete" for the platform while any task is PARTIAL or BLOCKED or any founder action is open.
