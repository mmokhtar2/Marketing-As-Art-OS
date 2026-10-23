# App-review packs for T28 (CW06)

Written 11 October 2026. All platform requirements were read from the platforms' own pages on that date; every statement carries its source. Rules change: re-read the cited pages on the day you submit.

| File | Platform | State of the product today |
|---|---|---|
| `tiktok.md` | TikTok Content Posting API | Publishing not built (T28 not started). The app requests read scopes only |
| `youtube-google.md` | YouTube Data API upload and Google OAuth verification | Publishing not built. The app requests `youtube.readonly` among its Google scopes |
| `meta-note.md` | Meta (Facebook, Instagram) | Publishing built. Not in the CW06 row; short note because the same review logic applies |

## Read this first

1. **Neither submission can be made yet.** Both platforms require a recording of the finished feature working end to end in the real product. TikTok states "Apps that are still in development or testing will not be approved." T28 builds the feature against mocked providers; the recording needs it running against the platform's sandbox or test mode.
2. **Do not add the new scopes to the live consent screens before the feature exists.** Google and YouTube both forbid requesting scopes for features not yet built (sources in each pack).
3. **Privacy policy URL** used in both packs: `https://www.biaaai.com/privacy`. Terms: `https://www.biaaai.com/terms`. Both load signed out (checked 11 October 2026).
4. **The public site has two problems reviewers can see today**: `/robots.txt` and `/sitemap.xml` return the sign-in page (defect `D-robots-sitemap-login-page.md`), and the landing page shows numbers the code does not back (defect `D-landing-unverified-numbers.md`). Fix both before any submission.
5. Every text block below is a draft for the founder to edit. Nothing has been submitted anywhere.

## What could not be confirmed

- Review timelines: neither TikTok nor Google states one on the pages read.
- Whether the TikTok app and the Google Cloud project already exist in an approved state for the current read scopes, and under which app name. [CONFIRM]
- Whether TikTok's Content Posting API audit is a separate form after app review, and what it asks. The pages read only link to "the Content Posting API application page".
- Google's label (sensitive or restricted) for each YouTube scope. It is shown in the Google Cloud console on the Data Access page. [CONFIRM there]
- The YouTube rule on uploads from unverified projects: see the conflict noted in `youtube-google.md`.
