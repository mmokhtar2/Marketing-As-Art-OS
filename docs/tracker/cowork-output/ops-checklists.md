# Operations checklists (CW10)

Written 11 October 2026. Checklists for the founder to execute. Cowork has not changed any setting, and no agent may: these involve billing, secrets and live accounts. Sources are named in each section; web pages were read on 11 October 2026.

Contents: 1. Always-on backend (A4) · 2. Uptime monitoring · 3. Backups · 4. Dodo live account (G5) · 5. Questions for the accountant

---

## 1. Always-on backend (A4)

**Why.** Founder alerts, the 30-minute reminder sweep, the 6-hourly trial-email job, the 09:00 Dubai digest and scheduled posts all run inside the backend's web process. T41: "On an instance that sleeps, it does not run while asleep, so an alert can wait until the next visitor."

**Facts.**
- Render: "Render spins down a Free web service that goes 15 minutes without receiving any inbound traffic", and starting again "takes about one minute". Paid compute plans remove this. Source: https://render.com/docs/free
- `Backend/render.yaml` declares `plan: starter` for the service. T11's proof file notes that `render.yaml` only applies if the service is managed by the Blueprint; a service created by hand in the dashboard ignores it.

**Checklist.**
- [ ] Render > `marketing-as-art-backend` > Settings > Instance Type. Write down what it says. [CONFIRM: Free or a paid type]
- [ ] If Free: change to a paid instance type. Read the price on that screen before confirming.
- [ ] If already paid: A4 is done; mark it in the tracker.
- [ ] After the change, wait 20 minutes without visiting the site, then send `/status` in Telegram. It answers within a few seconds, not after a minute.
- [ ] Next morning: the daily digest arrived at 09:00 Dubai time.
- [ ] Health check path is `/health` (it is in `render.yaml`; confirm in the dashboard).
- [ ] Note: a single instance still restarts on every deploy. Build reports held in memory are lost on restart (T04). Do not deploy while a workspace build is running.

---

## 2. Uptime monitoring

Two monitors. The first can be set up today. The second needs T41 merged and deployed.

### 2a. Site and API are up (today)

- [ ] Choose an uptime monitoring service. [CONFIRM which; none is named in any document]
- [ ] Monitor 1: `GET https://marketing-as-art-backend.onrender.com/health`, every 5 minutes, expect HTTP 200 and the text `"status":"ok"`. (Checked by Cowork on 11 October: answers with version 8.2.0.)
- [ ] Monitor 2: `GET https://www.biaaai.com/`, every 5 minutes, expect HTTP 200.
- [ ] Monitor 3: `GET https://www.biaaai.com/login`, expect HTTP 200.
- [ ] Alert to email and to a channel you see on your phone. Alert after 2 consecutive failures to avoid noise from deploys.
- [ ] `ALERT_WEBHOOK_URL` on Render: RUNBOOK says application errors are recorded in `app_errors` but "nobody is told" unless it is set. [CONFIRM it is set, or that Telegram critical alerts (T38) cover this]
- [ ] Optional: a public status page from the same service.

### 2b. Founder-alert sweep (only after T41 is merged and deployed)

T41 adds `GET /internal/founder-sweep`, protected by the header `x-maa-webhook-secret`; it runs one sweep and returns counts. It answers 401 without the header and 503 when the secret is unset.

- [ ] T41 merged and deployed; `/status` in Telegram lists `founder_notify_sweep`.
- [ ] In the monitoring service add: `GET https://marketing-as-art-backend.onrender.com/internal/founder-sweep`, every 5 minutes, with a custom request header `x-maa-webhook-secret`. **You type the value yourself** into the monitoring service; it is the current `MAA_INTERNAL_WEBHOOK_SECRET` (the new one from G3).
- [ ] Expect HTTP 200. Alert on 401 (secret changed and the monitor was not updated), 503 (secret missing on Render) or timeouts.
- [ ] The monitoring service now holds a secret: use an account with two-factor authentication, and add it to the list of places to update when the secret is rotated (`runbook-inputs.md`, section 2).
- [ ] With an always-on instance (section 1) this monitor is a second safety net, not a requirement. T41 calls it optional.

---

## 3. Backups

**Facts.**
- Supabase pricing page (https://supabase.com/pricing): automatic backups are not included on Free; Pro has "Daily backups stored for 7 days"; Team 14 days; point-in-time recovery is a paid add-on. Free projects are paused "After 1 week of inactivity".
- Which plan project `ftqbsvzwcwnvonyobgmn` is on is not written in any document. [CONFIRM]
- RUNBOOK: "Migrations are additive. Rolling back code does not require reverting one."
- `MAA_CREDENTIAL_KEY` encrypts stored store credentials: "If it is lost or changed, every store must be reconnected." After T13 the same applies to every connected platform's tokens.
- The repository is on GitHub. The local folder has about 190 files with line-ending differences and several unmerged branches; it is not a clean backup.

**Checklist.**
- [ ] Supabase > organisation > Billing: write down the plan.
- [ ] If Free: upgrade to Pro before taking customers. No automatic backups exist on Free.
- [ ] Supabase > Database > Backups: a backup from the last 24 hours is listed.
- [ ] Decide whether 7 days of daily backups is enough or point-in-time recovery is wanted. With daily backups, up to 24 hours of customer work can be lost in a restore.
- [ ] Do one restore test into a separate new project (never into production) and confirm the tables and row counts are there. [CONFIRM the restore procedure in Supabase's docs for your plan before doing this]
- [ ] Storage files (logos, generated images): [CONFIRM whether Supabase's database backups include Storage objects; if not, decide if losing them is acceptable]
- [ ] Secrets: every Render and Vercel environment variable value exists in a password manager, with the date last changed. In particular `MAA_CREDENTIAL_KEY`. Never in a file in the repository, never in a chat.
- [ ] Access recovery: two-factor recovery codes for GitHub, Supabase, Render, Vercel, Dodo, Resend, the domain's DNS (Vercel) and the registrar are stored in the password manager; a second owner or recovery contact exists where the service allows it.
- [ ] Code: `main` on GitHub is the source of truth. After G8 (token rotation) and G11 (SHOPLINE push), confirm nothing important exists only on the laptop.
- [ ] Dodo: products, prices and webhook endpoint written down (names and ids only, no keys) so they can be recreated.
- [ ] Write the date of the last restore test in RUNBOOK.md.

---

## 4. Dodo live account (G5)

Order matters. Do not switch Render to live values until step 4.4.

Sources: https://docs.dodopayments.com/miscellaneous/verification-process and https://docs.dodopayments.com/miscellaneous/test-mode-vs-live-mode ; `RUNBOOK.md` "Payments"; decision brief `decision-briefs/G5-dodo-live.md`.

### 4.1 Site ready for Dodo's review

Dodo checks that a visitor with no account can find these, and that they match the verification form.

- [x] Pricing with billing interval: landing page shows Growth $799/mo, Pro $1,899/mo, Enterprise range (read 11 October)
- [x] Terms of Service: `https://www.biaaai.com/terms`
- [x] Privacy Policy: `https://www.biaaai.com/privacy`
- [ ] **Refund and Cancellation Policy: missing.** Draft in `legal-drafts/refund.md`; needs the lawyer and the decision on how customers cancel
- [x] Contact route: `contact@biaaai.com` in the footer
- [ ] All of the above linked from the footer
- [ ] Landing page numbers corrected (defect `D-landing-unverified-numbers.md`): Dodo holds applications whose site and form do not match

### 4.2 Verification forms (Dodo dashboard)

- [ ] Choose account type: Individual or Registered Entity. Dodo: the choice becomes permanent once any form is approved, failed or on hold. [CONFIRM with the accountant which entity sells]
- [ ] Product Information form: website, one-sentence description, category, delivery method. Use wording that matches the site exactly.
- [ ] Identity verification: government photo ID and selfie, for you and for every director and beneficial owner (10% or more) of a registered entity. Three attempts.
- [ ] Business verification (registered entity): registration number and certificate of incorporation; tax ID optional.
- [ ] Bank verification: account name must match the verified identity or the entity's legal name.
- [ ] Typical review time stated by Dodo: 1 to 3 business days. Payouts additionally need a monitoring review.

### 4.3 Test mode passes first (A2, A3)

- [ ] A3: Render shows `DODO_PAYMENTS_ENVIRONMENT` = `test_mode`, and the API key, webhook secret and product ids are the test ones.
- [ ] A2: purchase, trial, upgrade, downgrade, cancel and a failed payment all pass (`live-test-scripts.md`).
- [ ] Cancel every test subscription afterwards (they keep renewing in test mode).

### 4.4 Switch

- [ ] In Dodo, copy each product from test mode to live mode (Growth, Pro, and Enterprise if sold through checkout). Write down the live product ids.
- [ ] In live mode create the webhook endpoint `https://marketing-as-art-backend.onrender.com/api/webhooks/dodo`. Same events as in test mode. [CONFIRM the event list from the test endpoint]
- [ ] Generate a live API key.
- [ ] On Render, in one sitting, **typing the values yourself**: `DODO_PAYMENTS_ENVIRONMENT` = `live_mode`; `DODO_PAYMENTS_API_KEY`; `DODO_PAYMENTS_WEBHOOK_SECRET`; the product id map (`DODO_PRODUCT_TIER_MAP` and/or `DODO_PRODUCT_IDS`: [CONFIRM which the code reads in production]) with the live ids. `DODO_PAYMENTS_RETURN_URL` stays `https://www.biaaai.com/payment-confirm`.
- [ ] Vercel: [CONFIRM whether any Dodo value there (checkout base, product ids) differs between test and live] and update it in the same sitting.
- [ ] Wait for both deploys.

### 4.5 Prove it with one real payment

- [ ] With a personal card, sign up as a new account and start a Growth trial. Expected: returns to `/payment-confirm`, plan becomes Growth, Telegram payment alert, nothing under Unattributed payments in `/admin`.
- [ ] Cancel that subscription before the trial ends, or let one charge through and refund it from the Dodo dashboard to see the refund path. Your choice.
- [ ] `/payments` in Telegram shows the events.
- [ ] Keep the test-mode values in the password manager, labelled test, in case you need to switch back.

### 4.6 Rollback

- [ ] If the live purchase fails: set the four Render values back to the test ones, redeploy, and write a defect file with the exact error text from the Render log (no secrets in it).

---

## 5. Questions for the accountant

Bring: the Dodo account type chosen, the company's formation documents, the price list ($799, $1,899, Enterprise from $5,000 per month, USD), and where the founder and the first customers are located.

**Entity and seller**
1. Which entity is the seller on customer invoices: Marketing As Art AI LLC, or the payment provider as merchant of record? What does Dodo's agreement say, and what follows for our books?
2. The terms name a governing law and courts. Does the entity's place of registration create filing or tax obligations that conflict with that choice?
3. Do we need a registered business presence or licence where the founder works, given the company is registered elsewhere?

**Sales tax and VAT**
4. If the payment provider is merchant of record, does it collect and remit VAT or sales tax in every customer country? What remains our responsibility?
5. For Enterprise deals invoiced directly (outside the payment provider), which taxes do we charge, and what must the invoice contain?
6. Are our prices tax-exclusive everywhere, as the terms say, and is that lawful for the countries we sell to?

**Income and payouts**
7. In which currency and to which bank account should payouts go, and what are the reporting requirements for incoming foreign payments?
8. How should revenue be recognised for monthly subscriptions with a 7-day free trial, upgrades with pro-rata charges, and refunds?
9. What records must we keep for each transaction, and for how long? (The privacy policy promises deletion within 30 days except records required by law: we need the exact list.)

**Costs**
10. How should usage-based costs be booked (AI inference from NVIDIA and Groq, hosting on Render and Vercel, Supabase, email)? Is there anything to capitalise?
11. Are startup credits or partner programme benefits taxable or reportable?

**Filings and deadlines**
12. Which annual filings apply to the entity (company report, tax return, information returns for a foreign-owned company), and when is the next one due?
13. Do we need a tax ID for Dodo's verification, and which document proves it?
14. At what revenue level do additional registrations become mandatory in the main customer countries?

**People**
15. If a contractor or first employee is engaged, what changes?

**Before launch**
16. Is there anything in the terms, the refund policy or the invoices that must change before the first live payment?
