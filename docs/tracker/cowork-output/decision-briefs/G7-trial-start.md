# G7 — When the paid trial starts: at checkout or at approval

**Decision needed.** The 7-day Growth and Pro trial is a Dodo trial product. Dodo starts it at checkout, which happens at plan selection, before the founder reviews the account. A customer can lose up to 24 hours of the 7 days (the promise on the waiting screen) or more while waiting for approval.

## Facts

- `plans.py`: `TRIAL_DAYS = 7`, card required; "the tier is only ever granted by the payment webhook".
- T03 proof, section 8: "This backend has no trial clock to move. Starting it at approval needs a product decision (for example: take the trial checkout after approval instead of before, or extend the trial in Dodo when approving). Not done."
- The free early-access clock (3 days, no card) already starts at approval (T03, Do 5).
- Onboarding order in the code: sign up, confirm email, plan selection (checkout), brand DNA, audience, SWOT, connect, waiting screen, approval.
- The waiting screen promises an email within 24 hours.

## Options

| Option | What it means | Cost | Risk |
|---|---|---|---|
| A. Keep: trial starts at checkout | No change | None | Customer pays for waiting time out of the trial. First charge lands 7 days after checkout even if approval took days. Refund and chargeback requests more likely |
| B. Move checkout after approval | Paid plan chosen at onboarding, card taken only after approval | New coding task (onboarding order, emails, tests). No task exists in the spec | Fewer cards captured: some approved customers never return to pay |
| C. Keep checkout first, extend the trial at approval | On Approve, add the waited time to the Dodo trial | New coding task; depends on what Dodo's API allows | Unknown until the Dodo API is read |
| D. Keep checkout first, approve paid sign-ups within hours | Operational promise for card-holding accounts, no code | Founder's time; needs alerts that always arrive (G1, T41, A4) | Fails when the founder is unavailable |

## Unknown

- Whether Dodo lets a merchant extend or restart a running trial through the API or dashboard. Not read. [CONFIRM with Dodo docs or support before choosing C]
- How many sign-ups choose a paid trial rather than early access. No data yet.
- What the terms should say. The live terms say "Where a free trial is offered, its length and terms are shown at signup."

## Recommendation (suggestion)

Option D at launch, with one sentence at checkout and on the waiting screen saying the 7 days run from checkout. Decide between B and C after the first ten paid trials show how long approvals really take.
