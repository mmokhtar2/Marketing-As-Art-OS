# A9 — What happens to accounts past early access

**Decision needed.** Early access is free, no card, 3 days from approval, one generation per output type. The decision is what the customer meets when the 3 days end, and what happens to their account and data if they do not subscribe.

## Facts (from `plans.py` and `access.py` on `main`)

- `EARLY_ACCESS_DAYS = 3`. After that, product routes answer 402 with reason `early_access_expired` and an upgrade prompt.
- `MAA_EARLY_ACCESS_ENABLED=0` closes the offer to new accounts; a new account must then subscribe.
- An account with no trustworthy start time is treated as expired, not open-ended.
- Nothing in the proof files describes an email at early-access end, a grace period, or deletion of expired accounts. The five customer emails built in T04 are: workspace ready, information needed, trial ending, payment failed, cancellation confirmed. None covers early-access expiry.
- The live privacy policy says account data is kept "for as long as your account is active" and deleted within 30 days of account deletion. It does not define when an unpaid account stops being active.

## Options

| Option | What it means | Cost | Risk |
|---|---|---|---|
| A. Hard stop, keep data | Today's behaviour: product locked, account and outputs kept, upgrade prompt | None | Stored data of people who never became customers grows with no end date. Privacy question for the lawyer |
| B. Hard stop, read-only | Customer can still view and export what was generated, cannot generate | New coding task | More support and more cost for non-payers; better conversion argument |
| C. Extension on request | Founder can add days from `/admin` | Small coding task if no such control exists [CONFIRM] | Manual work; uneven treatment |
| D. Stop plus retention limit | As A, and expired unpaid accounts are deleted after a fixed period with a warning email | New coding task plus a policy sentence | Deleting something a late buyer wanted; needs the warning email to work |

## Unknown

- Whether `/admin` can already extend an account's window (a column `access_expires_at` is read by the code). [CONFIRM]
- What the customer currently sees on screen at expiry. To be checked in A5 with an expired test account.
- Whether a "your early access has ended" email is wanted. None exists.
- The retention period the lawyer is comfortable with for unpaid accounts.

## Recommendation (suggestion)

Option A for launch, since it is what exists, plus two small additions queued as new tasks: an expiry email, and a written retention period (option D) once the lawyer has named one.
