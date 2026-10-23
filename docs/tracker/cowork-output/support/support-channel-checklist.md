# Support channel setup checklist (CW09)

Written 11 October 2026. A checklist for the founder to execute; nothing here has been set up by Cowork.

## Known today

- Public addresses on the site: `contact@biaaai.com` (footer, legal pages), `enterprise@biaaai.com` (Enterprise card; added and tested by the founder on 9 October).
- Mail for `biaaai.com` is forwarded through ImprovMX; sending from the app goes through Resend. Other aliases have not been tested since the domain move (tracker item A7).
- Customer emails the app sends: workspace ready, information needed, trial ending, payment failed, cancellation confirmed (T04). Default reply-to in the T03 proof file was a `contact@` address on the old domain. [CONFIRM the reply-to now ends in `@biaaai.com` and reaches a mailbox you read]
- Founder alerts arrive by email and Telegram (T02, T38).
- No help centre, ticket system or status page is mentioned in any document read.

## 1. Decide the basics

- [ ] One support address. Suggestion: `support@biaaai.com`, forwarded to the mailbox you read on your phone. Keep `contact@` for general and legal.
- [ ] Support hours and time zone, and a first-response target you can keep alone (for example one business day). Write it in the FAQ and auto-reply.
- [ ] Languages you will answer in. [CONFIRM English and Arabic]
- [ ] Who covers when you are unavailable. If nobody: say so in the auto-reply.

## 2. Mail plumbing

- [ ] Create the alias in ImprovMX and send a test from an outside mailbox. Check the ImprovMX log shows it delivered (A7).
- [ ] Reply from the support address, not a personal one: set up "send as" in your mailbox through an SMTP sender that is authorised for `biaaai.com`. [CONFIRM which sender; Resend is verified for the domain]
- [ ] Send a reply to a Gmail and an Outlook address and confirm it does not land in spam. A DMARC record exists with `p=none` (A6): fine for now.
- [ ] Auto-reply with the response target and a link to the FAQ. No auto-reply to messages that are themselves automatic.
- [ ] Set the app's customer-email reply-to (`MAA_CUSTOMER_EMAIL_REPLY_TO` on Render) to the support address.

## 3. Where requests are tracked

- [ ] Choose: a shared-inbox tool, or labels in your mailbox. With one person, labels are enough: `new`, `waiting-customer`, `waiting-fix`, `done`.
- [ ] A defect found through support becomes a file in `docs/tracker/founder-inputs/defects/` in T37 format (what was done, expected, happened, exact error text, screenshot name). Remove the customer's personal details first.
- [ ] Keep the reply templates (`reply-templates.md`) as saved replies.

## 4. In the product and on the site

- [ ] Support address visible in the app (Settings or footer) and on the waiting screen. [CONFIRM where it appears today]
- [ ] FAQ published (`faq.md` after its [CONFIRM] items are settled) and linked from the footer.
- [ ] Refund and Cancellation Policy published and linked from the footer (also needed for Dodo verification).
- [ ] The Enterprise address reaches you (tested 9 October).

## 5. Tools you need open when answering

- [ ] `/admin`: users, errors (last 50), unattributed payments, waiting list.
- [ ] Telegram: `/account <email>`, `/payments`, `/errors`, `/pending`.
- [ ] Dodo dashboard for payment status and refunds.
- [ ] Resend dashboard for delivery of a specific email.
- [ ] Supabase: Authentication > Users to see whether an email is confirmed. Read only.
- [ ] `RUNBOOK.md`.

## 6. Rules

- [ ] Never ask for or accept a password, a 2FA code, a card number or an API key by email or chat.
- [ ] Verify identity before any account change: the request must come from the account's email address. For 2FA resets follow the runbook's identity check.
- [ ] Do not open a customer's connected data unless needed to resolve their request.
- [ ] Deletion and export requests: log the date received; complete within 30 days (privacy policy).
- [ ] Security reports: acknowledge, record, do not discuss details over unencrypted channels beyond what is needed.

## 7. Before launch test

- [ ] Send a message from a personal address to the support address: arrives, auto-reply returns, your reply arrives and shows the support address as sender.
- [ ] Reply to a "workspace ready" email: the reply reaches the support mailbox.
- [ ] Ask a friend to find how to contact support starting from the landing page without help. Under 30 seconds.
