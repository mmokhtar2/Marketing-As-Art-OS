# Privacy Policy — DRAFT

> **DRAFT for a lawyer. Not legal advice. Not to be published without review.** Written 11 October 2026 as a revision of the policy live at `https://www.biaaai.com/privacy` (effective 31 August 2026). Changes from the live text are explained in `README-for-lawyer.md`. [CONFIRM] marks facts to check; [LAWYER] marks legal choices. Text in square brackets is not final.

Effective date: [date of publication]

## 1. Who we are

Marketing As Art AI LLC [CONFIRM legal name, registration number, registered address] ("Marketing As Art", "we", "us") operates the Marketing As Art marketing intelligence platform at biaaai.com. For the personal data described in sections 2 to 4 about our own account holders and site visitors, we are the data controller. For personal data about other people that a business customer brings into the service (for example contacts in a connected CRM, leads, or people who message the customer's WhatsApp Business number), the customer decides why and how it is used and we process it on the customer's behalf. [LAWYER: controller and processor roles; data processing agreement]

Contact: contact@biaaai.com

## 2. Information we collect

- **Account information.** Your email address, your name where you provide it or where a sign-in provider passes it to us, and sign-in metadata handled by our authentication provider. If you sign in with Google or LinkedIn [CONFIRM the list of sign-in providers offered] we receive your email address, name and profile picture from that provider. We never receive your password for that provider.
- **Business and brand information you give us.** Brand name, website, positioning, audience, competitor and strategy inputs, and files you upload such as a logo.
- **Data from platforms you connect.** Described in sections 3 and 4. We receive only what the permissions you grant allow, for the accounts you select.
- **Subscription information.** Your plan, subscription status, billing period and payment events sent to us by our payment provider. We do not receive or store full card numbers.
- **Usage and technical data.** Features used and generation counts (used to apply plan limits), error diagnostics, IP address (used for rate limiting and security), browser and device type. If you allow analytics cookies, Google Analytics 4 also collects pages viewed and approximate location; see the Cookie Policy.
- **Messages you send us.** Emails to our addresses, replies to questions we ask during account review.

## 3. Google user data: what we access and why

When you connect a Google account we request only these scopes:

- **Google Analytics (`analytics.readonly`)**: read-only. We read the GA4 property you select to show traffic, conversions and channel performance in your dashboard. [CONFIRM: until task T24 is done the product uses the first property returned; say "a GA4 property in your account" until the selector exists]
- **YouTube (`youtube.readonly`)**: read-only. We read your own channel and video metrics for your reporting.
- **Search Console (`webmasters.readonly`)**: read-only. We read search performance for sites already verified in your Search Console.
- **Google Sheets (`spreadsheets`)**: we read a spreadsheet you nominate as a data source and write exports to a spreadsheet you choose. [CONFIRM both features exist in the product today]
- **Google Calendar (`calendar.events`)**: we create calendar events for content and campaigns you schedule in the product. [CONFIRM the feature exists in the product today]
- **Basic sign-in scopes (`openid`, `email`, `profile`)**: to identify the Google account you connected.

[Add when the feature is released, not before: **YouTube upload (`youtube.upload`)**: with your explicit confirmation we upload a video you provide to your own channel, with the title, description and visibility you choose.]

**YouTube API Services.** The YouTube features of the product use YouTube API Services. By using them you also agree to the YouTube Terms of Service [link], and Google's Privacy Policy [link] applies to the data Google holds. You can revoke our access at any time on the Google security settings page [link]. [URLs to be taken from YouTube's Developer Policies, section III.A]

**Limited Use.** Our use and transfer of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements. We use Google user data only to provide the features you have enabled; we do not transfer it except as needed to provide those features, to comply with law, or as part of a merger or acquisition; we do not use it for advertising; we do not allow people to read it except with your consent, for security, to comply with law, or where it is aggregated and de-identified. We do not use Google user data to train generalised artificial intelligence or machine-learning models.

## 4. Meta and other connected platforms

- **Meta (Facebook, Instagram, Meta Ads).** For the assets you select: the list of Pages you manage, Page engagement, the Instagram professional account linked to a selected Page, ad accounts, campaigns and delivery metrics; and, where you ask us to publish, posting to the Page or Instagram account you chose. [CONFIRM lead-form leads and product catalogues are accessed; the live policy says so, the permissions read in the code are ads, pages, Instagram basic and content publish, and business management]
- **WhatsApp Business.** Conversations between a WhatsApp Business number and the people who message it. [CONFIRM: the product currently appears to use one WhatsApp Business number for the platform rather than one per customer (task T30). Describe accurately once T30's report exists.]
- **TikTok.** Basic profile, profile statistics and the list of your own videos with their metrics; TikTok Ads account data where you connect it. Read-only. [Add at release: publishing a video you provide to your own account with your explicit confirmation.]
- **LinkedIn, X, Pinterest.** Identifying the connected account and publishing posts you approve; for Pinterest also reading your boards and pins.
- **HubSpot, Salesforce, Zoho.** Contacts, leads and deals in the CRM account you connect. HubSpot access includes writing contacts and deals. [CONFIRM what the product writes]
- **Shopify, WooCommerce, SHOPLINE.** Order and product data from the store you connect, used for revenue summaries.
- **Other tools you choose to connect** such as SEMrush, Mailchimp or Klaviyo, using the key you enter. [CONFIRM which of these are functional]

Each platform's own terms and privacy policy continue to apply to your use of it.

## 5. How we use information

- To provide the features you use: analysis, strategy, content generation, campaign building, publishing content you approve, reporting.
- To operate your account: sign-in, account review and approval, plan limits, subscriptions and billing.
- To send service messages: confirmation and password emails, account review questions, workspace ready, trial ending, payment failed, cancellation confirmed, security and policy notices.
- To keep the service secure and investigate abuse.
- To comply with legal obligations.

We do not sell personal data. We do not sell or share data received from a connected platform. We do not use your content or connected-platform data to train generalised AI models. [CONFIRM: the product stores quality scores and examples per brand to improve that brand's own outputs ("brand memory"); describe it here if it processes personal data] [LAWYER: legal bases under GDPR if EU or UK users are accepted]

## 6. Artificial intelligence processing

The product generates analysis, strategy, copy and images using third-party AI model providers. The content needed for a task (for example your brand brief, a prompt, or data being summarised) is sent to the provider that handles the request and the result is returned to you. We do not send connected-platform access tokens to AI providers. [CONFIRM for each provider that its terms exclude training on API inputs before stating "we do not permit them to use it to train their models"]

AI output can be wrong. See the Terms of Service.

## 7. Who we share it with

We share personal data with these service providers, only as needed to run the service:

| Provider | Purpose |
|---|---|
| Supabase | Database, authentication, file storage |
| Vercel | Hosting of the web application |
| Render | Hosting of the backend |
| NVIDIA | AI model inference |
| Groq | AI model inference (backup provider) |
| OpenRouter | AI model inference (last-resort provider) [CONFIRM kept: decision G6] |
| Google | Google Cloud and Gemini APIs used by some features [CONFIRM which features are live], and Google Analytics on our own site with your consent |
| Dodo Payments | Checkout, subscription billing and payment processing |
| Resend | Sending email |
| Upstash | Short-lived cache and rate-limit counters [CONFIRM active in production and whether any personal data is stored] |
| Apify, SerpApi, DataForSEO | Public web and search data used for market and competitor research. Your brand, competitor names and search terms may be sent as queries [CONFIRM which are active] |
| Telegram | Internal operational alerts to our own team, which include a new account's name, email, brand and website [LAWYER: disclose; consider removing personal data from alerts] |
| Twilio | SMS alerts to our own team, only if enabled [CONFIRM enabled or not] |
| Meta (WhatsApp Cloud API) | Sending and receiving WhatsApp Business messages |

[CONFIRM Anthropic and SendGrid, named in the live policy, are used anywhere. They were not found in the backend code.]

We also disclose data where the law requires it, and to a successor in a merger, acquisition or sale of assets.

## 8. Where data is stored and for how long

- Data is stored on the providers' infrastructure, which may be outside your country. [CONFIRM the region of the Supabase project, Render service and Vercel deployment] [LAWYER: transfer mechanism wording]
- Account data is kept while your account is active. When you delete your account we delete or irreversibly anonymise your personal data within 30 days, except records we must keep for legal, tax or accounting reasons. Backups are purged on their normal rotation. [CONFIRM backup retention: depends on the Supabase plan]
- Accounts that used the free early access and did not subscribe: [CONFIRM retention period, decision A9].
- Data from a connected platform is deleted when you disconnect that platform. [CONFIRM cached data is deleted, not only the token] [For YouTube data: refreshed or deleted within 30 days; deleted within 7 days of your request.]

## 9. Separation between customers

Records are stored against the account that created them and access is restricted by account. [CONFIRM before publishing a stronger statement: rows in the activity log table that have no account id are currently readable by every signed-in account; see `README-for-lawyer.md` item 6]

## 10. Disconnecting and deleting

- Disconnect any platform from the Ecosystem Connect screen. This deletes the stored access token for that platform. You can also revoke access at the platform (Google Account permissions, Meta Business Settings, and so on).
- Export your data or delete your account from Settings [CONFIRM both work], or email contact@biaaai.com from your account address. We complete deletion within 30 days.

## 11. Your rights

Depending on where you live you may have the right to access, correct, delete, restrict or object to our use of your personal data, to receive a portable copy, and to withdraw consent. You can complain to your data protection authority. Email contact@biaaai.com; we answer within 30 days. [LAWYER: jurisdiction-specific sections, for example GDPR, UK, California, UAE]

## 12. Security

Data is encrypted in transit. Stored store credentials (Shopify, WooCommerce) are encrypted. [After task T13 is complete: "Access tokens for connected platforms are encrypted at rest."] Access to production systems is limited to those who need it. Two-factor authentication is available for your account. [CONFIRM where a customer turns it on; the task file refers to it (T14, T21) but the screen was not checked] No system is perfectly secure; if a breach affects your personal data we will notify you and the authorities as the law requires.

## 13. Children

The service is for businesses and is not directed at anyone under 18.

## 14. Changes

For a material change we notify you by email or in the product before it takes effect. The effective date shows the current version.
