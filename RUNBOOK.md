# Runbook

## Where to look first

| Symptom | Look at |
|---|---|
| Something is failing for users | `/admin` (errors, last 50) or the `app_errors` table |
| A customer paid and has no plan | `/admin` → Unattributed payments (`payment_orphans`) |
| Posts did not publish | `scheduled_posts.status` and `error` for the post |
| A scheduled job did not run | `scheduler_locks` (who holds the lease, until when) |
| Is the API up | `GET /health` |

Alerts go to the Slack or Discord webhook in `ALERT_WEBHOOK_URL`. If it is not
set, errors are still recorded in `app_errors` but nobody is told.

## A customer paid but has no plan

1. Open `/admin`. The payment appears under Unattributed payments with the
   payer email and the reason it could not be matched.
2. Find the account (search by email in Users).
3. Resolve the payment against that account. The plan is applied and the
   record is closed.

The payment provider keeps retrying an unmatched webhook, so most of these fix
themselves once the account exists.

## Payments

- A plan changes only when a signed webhook arrives. A redirect back from
  checkout grants nothing.
- Upgrades and downgrades for a subscribed account go through the provider's
  change-plan call. If it is refused, nothing changes here.
- `DODO_PAYMENTS_ENVIRONMENT` is `test_mode` or `live_mode`. Run a full
  test-mode purchase, upgrade, downgrade and cancellation before switching.

## Emergency switches (Render environment)

| Variable | Effect |
|---|---|
| `MAA_ACCESS_CONTROL=0` | Turns off plan gating and usage limits entirely. Everyone can use everything. Last resort. |
| `MAA_EARLY_ACCESS_ENABLED=0` | Closes the no-card early access offer to new accounts. |
| `MAA_GOVERNANCE_MODE=shadow` | Quality gates score outputs but never regenerate them. |

## Secrets

- `MAA_CREDENTIAL_KEY` encrypts stored Shopify and WooCommerce credentials.
  If it is lost or changed, every store must be reconnected.
- Rotate a leaked key at its provider first, then update Render. Removing it
  from the repository does not un-leak it: it stays in git history.

## Rollback

- Backend and frontend: redeploy the previous commit from the Render / Vercel
  dashboard.
- Migrations are additive. Rolling back code does not require reverting one.
