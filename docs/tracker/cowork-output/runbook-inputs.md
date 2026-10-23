# Runbook text for T21 and T18 (CW08)

Written 11 October 2026 for Claude Code to reuse in `RUNBOOK.md`. Three sections, each ready to paste. Sources: `MAA_CLAUDE_CODE_TASKS.md` (T18, T21, T38, T42, Step 0), `docs/proof/T38.md` section 9, the current `RUNBOOK.md`.

Items marked [CONFIRM] depend on code that does not exist yet (T18, T21, T42) or on a founder decision. Claude Code replaces them with the real names when it writes the task.

---

## 1. Resetting a lost 2FA device

### When this applies

A customer cannot sign in because the authenticator app that holds their second factor is gone (lost phone, new phone, deleted app). The admin reset removes the factor so they can enrol again. It does not change the password.

### Why the identity check matters

Removing the second factor turns a two-factor account into a password-only account until the customer enrols again. Anyone who knows the password and can convince you to reset gets in. Treat every request as possibly hostile, including requests that sound urgent.

### Identity check (do all of it before any reset)

1. **The request must come from the account's own email address.** Open the message headers or reply to the address on file and wait for the answer. A request from any other address, a chat message, a phone call or a social media message is not enough on its own.
2. **Reply to the address on file, never to the address in the request**, with a short question only the account holder can answer from inside their own records. Use two of these:
   - the month the account was created;
   - the plan they are on and the last amount charged (from the payment record, not from anything they tell you first);
   - the brand name and website entered at onboarding;
   - one platform they connected.
3. **Compare the answers with `/admin`** (account view) and the payment record. Both answers must match. A near miss is a fail.
4. **For an Enterprise account, or any account with more than one person involved**, also confirm by a call to the phone number in the signed contract or order form. [CONFIRM: is a contract phone number kept for Enterprise accounts, and where]
5. **Wait when in doubt.** If the request arrived within 24 hours of a password change or of a sign-in from a new country, wait 24 hours and tell the address on file that a reset was requested. [CONFIRM: can the admin view show the last password change and last sign-in location; if not, drop this step]
6. **Never** ask for the password, a recovery code or a current authenticator code. Never accept a screenshot as proof.

If any step fails: do not reset. Reply to the address on file that a reset was requested and refused, and that they can try again from that address.

### Doing the reset

1. Open `/admin`, find the account, choose the 2FA reset action. [CONFIRM: exact button name once T21 exists]
2. Type the customer's email address to confirm. A wrong address does nothing.
3. Enter the reason. Write what was checked, for example: "Request from address on file; creation month and last charge matched; no recent password change."
4. Submit. The action writes one audit row (who, whom, when, reason) and emails the customer that their 2FA was reset.

### After the reset

1. Confirm the audit row exists. [CONFIRM: table name and query, from the T21 proof file]
2. Confirm the customer received the notification email.
3. Ask the customer to sign in and enrol a new authenticator immediately. Until they do, the account is protected by the password alone.
4. If the customer says they did not ask for a reset: change nothing further, ask them to change their password at once, and treat it as a security incident (record time, requester address and what was checked).

### What the reset cannot do

- It cannot be used on an admin account except through the same checks.
- It does not sign the customer out of other devices. [CONFIRM with the T21 implementation]

---

## 2. Replacing the Telegram bot token and the webhook secrets

### When

- A token or secret was pasted in a chat, an email, a screenshot or a commit.
- Someone who had access leaves.
- You see Telegram commands answered that you did not send.

Order matters: replace the value at the provider first, then on the server, then re-register the webhook. Removing a value from a file or a chat does not un-leak it.

### Values involved (names only)

| Variable in Render | What it is | Who issues it |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | The bot's token | BotFather in Telegram |
| `TELEGRAM_WEBHOOK_SECRET` | Secret Telegram sends with every update | You generate it |
| `MAA_INTERNAL_WEBHOOK_SECRET` | Secret the Supabase database webhook sends to `/internal/founder-notify` | You generate it |
| `TELEGRAM_CHAT_ID` | Your chat's number | Does not change; leave it |

Never type any of these into a chat with an AI assistant, a ticket or a document. Type them only into BotFather, Render, Supabase and your own terminal prompt.

### Steps

1. **New bot token.** In Telegram open the chat with BotFather, send `/revoke`, choose the bot. BotFather shows a new token and the old one stops working at once. From this moment until step 4 the bot is silent.
2. **New webhook secrets.** Generate two different long random values. Telegram accepts only letters, digits, `_` and `-`, up to 256 characters, for `TELEGRAM_WEBHOOK_SECRET`. A password manager's generator set to 64 letters and digits is fine for both.
3. **Render.** Service `marketing-as-art-backend` > Environment. Replace `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` and `MAA_INTERNAL_WEBHOOK_SECRET`. Save. Wait for the deploy to finish and `/health` to answer.
4. **Re-register the Telegram webhook.** From a trusted machine, in the repository root:
   ```
   python scripts/telegram_setup.py --backend-url https://marketing-as-art-backend.onrender.com
   ```
   Provide the new token and secret through the environment or, once T42 is merged, at the hidden prompt. Expected output: `setWebhook: ok=True`, `setMyCommands: ok=True`, and `getWebhookInfo: url=.../webhooks/telegram ... last_error=none`. After T42 the script also prints the bot's username and numeric id: check it is the bot the server uses.
5. **Supabase database webhook.** Database > Webhooks > the `user_profiles` webhook > edit the header `x-maa-webhook-secret` to the new `MAA_INTERNAL_WEBHOOK_SECRET` value. If the webhook does not exist yet, create it now (table `public.user_profiles`, events Insert and Update, POST to `https://marketing-as-art-backend.onrender.com/internal/founder-notify`).
6. **Confirm.**
   - Send `/help` and `/status` to the bot: both answer.
   - In `/admin` press the notification test: email and Telegram both report sent, and both arrive.
   - After the next sign-up (or a test one), the Supabase webhook's Logs tab shows HTTP 200.
   - After T42: `python scripts/telegram_setup.py --check` prints the webhook URL and no error, and changes nothing.
7. **Clean up.** Delete the old values from wherever they were pasted where that is possible. Note the date of the rotation here.

### If something fails

| Symptom | Cause | Fix |
|---|---|---|
| Bot does not answer | Token on the server is not the token of the bot you are messaging | Compare the bot username printed by the script with the bot you opened; set the same token in Render |
| `/webhooks/telegram` answers 401 in the Render log | `TELEGRAM_WEBHOOK_SECRET` in Render differs from the one used when running the script | Re-run step 4 with the Render value |
| `/webhooks/telegram` answers 503 | `TELEGRAM_WEBHOOK_SECRET` is not set in Render | Set it, redeploy, re-run step 4 |
| Sign-up alerts stopped, Telegram commands work | Supabase webhook still sends the old `x-maa-webhook-secret` | Step 5 |
| Script says the token is malformed (after T42) | A placeholder or partial token was pasted | Copy the whole token from BotFather again |

---

## 3. Running a migration and confirming it is recorded

### Rules

- Migrations are numbered files in `migrations/`. The next number is 022 (018 to 021 are on `main` and applied in production). Check `migrations/` on `main` before numbering.
- Only the founder runs a migration, in the Supabase SQL editor. No agent applies one.
- Every migration is written to be safe to run twice.
- Migrations are additive. Rolling back code does not require reverting one.

### Before running

1. Read the migration's proof file (`docs/proof/Txx.md`, section 9). It names the file and gives the confirming query.
2. Open the file on `main` in GitHub and copy its full text. Do not copy from a task branch that is not merged, and do not copy from the local folder if it is on another branch.
3. Check the order: run migrations in number order. To see what is already recorded (once T18 is applied):
   ```sql
   select name, applied_at from public.schema_migrations order by name;
   ```
   [CONFIRM: exact table and column names from the T18 migration]

### Running

1. Supabase > SQL Editor > New query. Paste the whole file. Run.
2. A red error means nothing after the failing statement ran. Do not edit the SQL to make it pass. Copy the exact error text into a defect file (`docs/tracker/founder-inputs/defects/D-<name>.md`, T37 format) and stop.
3. "Success. No rows returned" is the normal result.

### Confirming

1. Run the confirming query from the proof file. It must return what the proof file says.
2. Confirm the migration recorded itself:
   ```sql
   select name, applied_at from public.schema_migrations
   where name like '022%';
   ```
   One row. From T18 onward every new migration ends with a statement that records itself; if the row is missing, the migration did not finish. [CONFIRM: pattern of the stored name, for example `022_schema_migrations.sql` or `022`]
3. Run the file a second time. It must succeed and change nothing, and the `schema_migrations` row count must stay the same.
4. Write one line in the list below.

### Migration log (keep in RUNBOOK.md)

| Number | File | Applied on | Applied by | Confirming query result |
|---|---|---|---|---|
| 001 to 021 | seeded as already applied by the T18 migration | [date T18 is run] | founder | `select count(*) from public.schema_migrations;` returns at least 21 [CONFIRM: exact count, the two dated files `2026-09-03_*.sql` are not numbered] |
| 022 | [file name] | | | |

### If a migration was run out of order or half-applied

Do not try to undo it by hand. Record what was run and the error, and open a defect file. The fix is a new numbered migration written against the real state, which needs the column list of the affected table (the query is in `founder-input-guide.md`, query 3, with the table name changed).
