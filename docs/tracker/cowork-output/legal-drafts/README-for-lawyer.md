# Legal drafts — notes for the lawyer (CW07)

**These are DRAFTS for review by a qualified lawyer. They are not legal advice and must not be published as they stand.** Written 11 October 2026 by an AI assistant from the product's code and documents.

## What is in this folder

| File | What it is | Exists on the live site today |
|---|---|---|
| `terms.md` | Draft Terms of Service | Yes, `https://www.biaaai.com/terms`, effective 31 August 2026. The draft is a revision of that text |
| `privacy.md` | Draft Privacy Policy | Yes, `https://www.biaaai.com/privacy`, effective 31 August 2026. The draft is a revision |
| `refund.md` | Draft Refund and Cancellation Policy | No. Needed: the payment provider asks for one before live payments (see below) |
| `cookies.md` | Draft Cookie Policy | No separate page. The privacy policy has an analytics section and the site has a consent banner |

## How the drafts were made

- Product facts come only from: `docs/verified-claims.md`, `docs/screen-inventory.md`, `Backend/app/services/plans.py` (prices, trial, limits), the proof files in `docs/proof/`, and the code's own service names and consent scopes.
- Processors are listed from the services the backend and frontend code actually call, not from the current live policy.
- Anything not established from those sources is tagged **[CONFIRM]** with the question. Legal choices are tagged **[LAWYER]**.
- No customer numbers, uptime figures, certifications or compliance claims are made, because none is verified.

## Differences between the live pages and the code (please resolve)

| # | Live text (31 August 2026) | What the code and documents show | Suggested handling |
|---|---|---|---|
| 1 | AI providers: "NVIDIA, OpenRouter and Anthropic" | Backend calls NVIDIA, Groq and OpenRouter. No Anthropic call in the backend. OpenRouter is configured but had no credits on 17 September 2026 (decision G6) | Name NVIDIA and Groq; OpenRouter only if kept. [CONFIRM Anthropic is used anywhere] |
| 2 | Email: "Resend and SendGrid" | Backend sends through Resend. No SendGrid call found | Drop SendGrid unless confirmed. [CONFIRM] |
| 3 | No mention of Google (Gemini / Cloud APIs), Upstash, Apify, SerpApi, DataForSEO, Telegram, Twilio, Meta WhatsApp Cloud API | All appear in backend code or its environment list. Telegram receives founder alerts that contain a new customer's name, email, brand and website. Twilio SMS and WhatsApp alerts are off unless configured | List the ones that receive personal data. [CONFIRM which are active in production] |
| 4 | "store access tokens encrypted at rest" | Store credentials (Shopify, WooCommerce) are encrypted. OAuth tokens in `oauth_tokens` and `crm_integrations` are plain text until task T13 is merged and its script run (`MAA_CLAUDE_CODE_TASKS.md`, T13) | Do not publish this sentence until T13 is done; draft uses a bracketed alternative |
| 5 | "never store API keys in plain text — keys entered in the product are stored as a hash" | Not checked against the code in this pass | [CONFIRM with Claude Code] |
| 6 | "One customer's data is never ... exposed to another customer", "subject to row-level access control" | `docs/screen-inventory.md`: rows in the `logs` table with no user id are visible to every signed-in account (policy `auth.uid() = user_id OR user_id IS NULL`). Open founder decision | Soften or fix the table policy first |
| 7 | Governing law: United Arab Emirates, courts of Dubai | The contracting entity named on the page is "Marketing As Art AI LLC". Where it is registered is not in the repository | [LAWYER] [CONFIRM entity, registered address, registration number] |
| 8 | Fees "non-refundable except where required by law" | Trial requires a card and converts automatically after 7 days. The paid trial clock runs from checkout, before account approval (decision G7) | Refund draft offers options; [LAWYER] |
| 9 | Deletion: "email contact@biaaai.com" | The app has `/api/user/delete-account` and `/api/user/export-data` behind the Settings screen (inventory state: Partial) | [CONFIRM they work end to end, then mention them] |
| 10 | Sign-in with "Google, LinkedIn, Microsoft or Slack" | The login screen offers Google and LinkedIn sign-in per the task file (T01 step 5). Microsoft and Slack not seen in the documents read | [CONFIRM] |
| 11 | No statement required by YouTube's API policies | Needed once YouTube data is read: "uses YouTube API Services", link to Google Privacy Policy and YouTube Terms, revocation route. See `../app-review-packs/youtube-google.md` | Added to the drafts in brackets |
| 12 | Two older legal pages remain in the source (`Frontend/app/privacy/page.tsx`, `Frontend/app/terms/page.tsx`, dated June 7, 2026) with different company name, a phone number, "17-model" and "five-layer" claims, UAE PDPL references and a liability cap in AED | The live `/privacy` and `/terms` serve the 31 August text, so these files appear unused | Remove the old files so they cannot be served by mistake (repository clean-up, founder decision) |

## Questions the drafts leave open

1. Legal entity details for the "Who we are" and "Agreement" sections. [CONFIRM]
2. Governing law, venue and consumer carve-outs. [LAWYER]
3. Whether customers are businesses only. The service is priced for businesses ($799 per month and up); the drafts say business use. [LAWYER: consumer law exposure if an individual signs up]
4. Refund position for (a) the first charge after a trial, (b) annual or monthly renewals, (c) Enterprise contracts. [LAWYER]
5. Data processing agreement for business customers whose connected data includes their own customers' personal data (CRM contacts, leads, WhatsApp conversations). None exists in the repository. [LAWYER]
6. International transfers: where each processor stores data. Not established from the code. [CONFIRM per processor]
7. Retention for accounts that used the free early access and never subscribed (decision A9).
8. Whether to keep the page effective date or publish as a new version with 30 days' notice, as the live terms promise for material changes.
9. Tax wording, and who is the seller of record on invoices issued through the payment provider. [CONFIRM with the accountant]
10. Arabic versions. The product has Arabic content; the legal pages are English only. [LAWYER: which language prevails]

## Payment provider's site requirements (for context)

Dodo Payments' verification page (https://docs.dodopayments.com/miscellaneous/verification-process, read 11 October 2026) asks that a visitor with no account can find: pricing with the billing interval, Terms of Service, Privacy Policy, a Refund and Cancellation Policy, and a contact route, and that the live site matches what is entered in the verification form.
