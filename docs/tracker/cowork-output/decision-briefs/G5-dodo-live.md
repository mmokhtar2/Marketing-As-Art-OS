# G5 — When to switch Dodo to live keys

**Decision needed.** Production runs Dodo in test mode. No money can be taken until the live API key, live product ids and live webhook secret are set on Render (and the frontend return URL stays `https://www.biaaai.com/payment-confirm`).

## Facts

- `RUNBOOK.md`: `DODO_PAYMENTS_ENVIRONMENT` is `test_mode` or `live_mode`. "Run a full test-mode purchase, upgrade, downgrade and cancellation before switching." That run (A2) has not been done.
- A plan changes only when a signed webhook arrives. The webhook endpoint stays `https://marketing-as-art-backend.onrender.com/api/webhooks/dodo`.
- Dodo docs (read 11 October 2026): each mode has its own API keys, products and webhooks; products can be copied from test to live; live payments are blocked "until every required verification form is approved" (Product Information, identity, business verification for a registered entity, bank). Typical verification time 1 to 3 business days. Sources: https://docs.dodopayments.com/miscellaneous/test-mode-vs-live-mode and https://docs.dodopayments.com/miscellaneous/verification-process
- Dodo asks that a visitor with no account can find on the site: pricing with the billing interval, terms, privacy policy, a refund and cancellation policy, and a contact route. The live site on 11 October has pricing, terms, privacy and a contact address. It has no refund and cancellation policy page or link.
- Not verified live: Dodo `payment.failed` and `subscription.cancelled` payload fields, and that the stored period end is the trial end (T04 section 8).

## Options

| Option | What it means | Cost | Risk |
|---|---|---|---|
| A. Switch now | Set live values on Render today | None | Untested purchase, upgrade, downgrade and cancel paths run for the first time on a real card. A wrong product id map grants the wrong plan or none (payment lands in Unattributed) |
| B. Switch after A2 passes and Dodo has approved the account | Run A2 in test mode, publish the refund page, complete Dodo verification, then switch and make one real low-risk purchase yourself and refund it | A few days | Low. Delay only |
| C. Stay in test mode until the first customer is ready to pay | Keep early access open, switch when someone asks to subscribe | None now | The first paying customer waits 1 to 3 business days or more for verification; looks unprepared |

## Unknown

- Whether the Dodo account's verification forms are submitted or approved. [CONFIRM]
- Account type chosen in Dodo: Individual or Registered Entity (the company is Marketing As Art AI LLC). Dodo says the choice becomes permanent once a form is approved, failed or on hold. [CONFIRM]
- Dodo's fees and payout schedule for this account. Not read; check the Dodo dashboard.
- Who is merchant of record for tax on the invoice. Question for the accountant (see `ops-checklists.md`).
- Whether the product-id map on Render (`DODO_PRODUCT_TIER_MAP` or `DODO_PRODUCT_IDS`) is the test or the live one (A3).

## Recommendation (suggestion)

Option B. Start the Dodo verification forms now because they take days and need the refund page first; run A2 in parallel; switch only after both.
