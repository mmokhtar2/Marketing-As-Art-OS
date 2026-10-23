# Cookie Policy — DRAFT

> **DRAFT for a lawyer. Not legal advice. Not to be published without review.** Written 11 October 2026 from the site's code (`Frontend/components/CookieConsent.tsx`, `Frontend/app/layout.tsx`, `Frontend/public/landing.html`). [CONFIRM] marks facts to check; [LAWYER] marks legal choices.

Effective date: [date of publication]

This policy explains the cookies and similar browser storage used on biaaai.com and in the Marketing As Art application.

## 1. What we use

| Purpose | What | Set by | Needs your consent | How long |
|---|---|---|---|---|
| Keeping you signed in | Session cookies and browser storage holding your sign-in session | Our authentication provider, Supabase, on our domain | No. Essential: the product cannot work without them | Until you sign out or the session expires [CONFIRM session lifetime] |
| Remembering your cookie choice | A browser storage entry named `maa_cookie_consent` with the value `granted` or `denied` | Us | No. Essential to respect your choice | Until you clear your browser storage |
| Remembering your language on the public site | A browser storage entry named `maa.lang` | Us | No. [LAWYER: functional, set when you choose a language] | Until you clear your browser storage |
| Analytics | Google Analytics 4 cookies (for example `_ga`) [CONFIRM exact cookie names in the browser] | Google, through a script on our pages | **Yes** | Set by Google; typically up to 2 years [CONFIRM in the GA4 property settings] |

We do not use advertising cookies. The analytics script runs in Google's Consent Mode with advertising storage, advertising user data and advertising personalisation always set to denied.

[CONFIRM: no other third-party script sets cookies. The connect screen lists Meta Pixel and Hotjar as tools a customer can connect to their own account; those are not loaded on our own pages as far as the code read shows.]

## 2. Your choice

The first time you visit, a banner offers two buttons: "Essential only" and "Allow analytics".

- Until you choose, analytics storage is denied.
- "Essential only": analytics storage stays denied. Google Analytics does not set analytics cookies. [CONFIRM by test: with Consent Mode denied, Google may still receive cookieless pings; say so if that is the configured behaviour] [LAWYER]
- "Allow analytics": analytics cookies are set and usage data (pages viewed, features used, approximate location from IP address, browser and device type) is sent to Google Analytics.

Your choice is stored in your browser and applies to both the public site and the application.

## 3. Changing your mind

[CONFIRM: there is no "cookie settings" link on the site today. To change your choice now you must clear the site's browser storage, after which the banner appears again. A footer link that reopens the banner is recommended before publishing this policy.]

You can also block cookies in your browser settings or use Google's opt-out browser add-on. Blocking essential cookies will stop sign-in from working.

## 4. Data from platforms you connect

This policy covers cookies on our own site. Data you choose to connect from your own Google Analytics, Meta or other accounts is covered by the Privacy Policy.

## 5. Changes

We will update this page when the cookies we use change. The effective date shows the current version.

## 6. Contact

contact@biaaai.com
