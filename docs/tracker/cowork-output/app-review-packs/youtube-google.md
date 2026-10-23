# YouTube upload and Google OAuth verification — review pack (DRAFT)

Read on 11 October 2026:
- OAuth app verification requirements: https://support.google.com/cloud/answer/13464321
- Unverified apps: https://support.google.com/cloud/answer/15549945
- `videos.insert` reference (page says "Last updated 2026-10-08 UTC"): https://developers.google.com/youtube/v3/docs/videos/insert
- Quota and compliance audits (page says "Last updated 2026-09-14 UTC"): https://developers.google.com/youtube/v3/guides/quota_and_compliance_audits
- YouTube API Services Developer Policies (page says "Last updated 2026-09-14 UTC"): https://developers.google.com/youtube/terms/developer-policies
- YouTube Data API revision history: https://developers.google.com/youtube/v3/revision_history

## 1. Where the product is today

| Item | Today (code on `main`) | Needed for publishing |
|---|---|---|
| Google scopes requested | `spreadsheets`, `calendar.events`, `analytics.readonly`, `youtube.readonly`, `webmasters.readonly`, `openid`, `email`, `profile` | Add one upload scope. `videos.insert` accepts `youtube.upload`, `youtube`, `youtubepartner` or `youtube.force-ssl`. `youtube.upload` is the narrowest |
| Redirect | `https://marketing-as-art-backend.onrender.com/api/oauth/google/callback` (default of `GOOGLE_OAUTH_REDIRECT_URI`) | Unchanged |
| Privacy policy | `https://www.biaaai.com/privacy` has a "Google user data" section listing each scope and a "Limited Use disclosure" | Add the upload scope and the YouTube-specific sentences in section 6 |
| Publishing | `publisher.py` refuses YouTube: "YouTube publishing needs a video upload, which is not built yet." | T28 |

A code comment dated 31 August 2026 says the privacy copy was published for "Google OAuth verification for the four sensitive scopes". Whether that verification was submitted or granted is not recorded anywhere. [CONFIRM status in Google Cloud console > Google Auth Platform > Verification Center]

## 2. What Google requires (with source)

### OAuth verification (support.google.com/cloud/answer/13464321)

- Homepage "hosted on a verified domain you own", describing the app; it "can not be only a login page"; it links to the privacy policy, and that link matches the one on the consent screen.
- Privacy policy "hosted within the domain that hosts your homepage", disclosing "how your app accesses, uses, stores, and/or shares Google user data".
- Every authorised domain verified in Google Search Console by a project owner or editor.
- Demo video: "Must show the end-to-end flow of your app including the OAuth grant process", the same app name and branding as submitted, the consent screen with "the same exact scopes you are requesting", consent screen language set to English, and the feature that uses each scope.
- Scope justification, including "An explanation why narrower scopes would not work". Do not request scopes for "future enhancements".
- Restricted scopes additionally need an annual security assessment. [CONFIRM in the console that none of the app's scopes is labelled restricted]

### Unverified apps (support.google.com/cloud/answer/15549945)

- A cap of "100 new users in total, after the app presents the unverified app screen", for the lifetime of the project, and an "Unverified apps" warning shown to users.
- In Testing status: up to 100 test users, and their authorisations expire after seven days.

Consequence: after the domain move, the homepage, privacy policy and authorised domain must all be on `biaaai.com`, and `biaaai.com` must be verified in Search Console. If verification was granted on `marketingasart.art`, the consent screen branding changed and Google may ask for re-verification. [CONFIRM what the console shows now]

### YouTube upload (developers.google.com/youtube/v3/docs/videos/insert)

- Cost: "1 unit in the Video Uploads quota bucket", default "100 calls per day". The revision history records that from 1 June 2026 `videos.insert` is charged to its own quota bucket.
- **Conflict to resolve before relying on either statement.** The reference page read on 11 October 2026 says: "Videos uploaded from unverified API projects are not restricted to private viewing mode." The revision-history entry of 28 July 2020 says uploads from unverified API projects created after that date "will be restricted to private viewing mode", with a compliance audit as the way out. No later revision entry was found that announces a change. Treat the private-only restriction as possibly still in force until one real test upload from the project shows otherwise. [CONFIRM by test in T28's live check, or ask YouTube API support]
- More quota than the default needs the "YouTube API Services - Audit and Quota Extension Form" (quota and compliance audits page).

### YouTube API Services Developer Policies (page updated 2026-09-14)

- III.A.1: display a link to YouTube's Terms of Service, and state in your own terms that by using the client users agree to them.
- III.A.2: the privacy policy must say the client "uses YouTube API Services", link to the Google Privacy Policy, explain what is accessed, stored and shared, and explain that users can revoke access through the Google security settings page.
- III.D.2.1.b: request only scopes the client currently uses.
- III.D.2.3: an easy way to revoke; on revocation delete the affected data within 7 calendar days; data of users who revoke through Google's page deleted within 30 calendar days.
- III.E.3: write actions must be clearly identified and consented to before they run; the channel must be shown; the user chooses the visibility.
- III.C.3: the user has final control over what is published; suggested values must not replace the user's without consent.
- III.E.4.c: authorised data other than Analytics and Reporting data kept no longer than 30 calendar days, then deleted or refreshed. III.E.4.g: users can request deletion, done within 7 calendar days.
- III.E.4.h: do not create new derived metrics from API data; label any non-YouTube metric shown next to it.
- III.F.2: YouTube branding where YouTube content is shown.

## 3. Gaps found against these rules (to fix before submitting)

| Gap | Rule | Where |
|---|---|---|
| Terms do not mention the YouTube Terms of Service | III.A.1 | `https://www.biaaai.com/terms`, read 11 October 2026: the word "YouTube" does not appear; the "Connected platforms" section names Google only |
| Privacy policy does not say the product "uses YouTube API Services" and does not mention the Google Privacy Policy. It mentions revoking "in your Google Account permissions" but gives no link | III.A.2.b, c, h | `https://www.biaaai.com/privacy`, read 11 October 2026 |
| Retention of YouTube data: the policy says connected-platform data is deleted on disconnect. It does not state the 30-day refresh or the 7-day deletion on request | III.E.4.c, g | Privacy policy; also a backend behaviour to confirm with Claude Code |
| YouTube metrics shown next to other platforms' metrics and platform-computed scores | III.E.4.h | Reporting screens; needs a "not from YouTube" label on computed scores [CONFIRM which screen shows YouTube data] |
| `/robots.txt`, `/sitemap.xml` return the sign-in page | Homepage and domain checks | Defect filed |
| T28 spec does not require showing the channel, a visibility choice and an explicit confirm before upload | III.E.3 | Suggest adding to T28's task text |

## 4. Scope justification (draft text)

**`youtube.readonly`** (current)
> Marketing As Art shows a business user the performance of their own YouTube channel and videos inside their marketing dashboard, next to their other channels. We read channel and video metadata and statistics for the account the user connects. A narrower scope does not exist for reading the user's own channel and video list.

**`youtube.upload`** (only after T28 is built)
> A business user creates or uploads a video in the content calendar and chooses to publish it to their own YouTube channel. The upload happens only after the user sees the target channel, sets the title, description and visibility, and presses Publish. We request youtube.upload rather than the broader youtube scope because we only need to upload; we do not need to manage, edit or delete existing videos.

**`analytics.readonly`, `webmasters.readonly`, `spreadsheets`, `calendar.events`** (current, already described in the live privacy policy)
> As written in the "Google user data" section of the policy. Note for `spreadsheets`: Google will ask why the narrower `drive.file` scope is not enough. [CONFIRM the feature needs to read a sheet the user did not create in the app; if not, switch to the narrower scope]

## 5. Data-use text (draft)

> We access YouTube data through YouTube API Services for the channel the user connects. We read the channel's and its videos' metadata and statistics to display them to that user. With the user's explicit confirmation we upload a video they provide to their own channel with the title, description and visibility they chose. We store the access and refresh tokens and the statistics we display; stored YouTube data is refreshed or deleted within 30 days. We do not sell this data, do not use it for advertising, do not share it with other customers and do not use it to train generalised AI models. The user can disconnect in Ecosystem Connect, which deletes the stored token and cached data, or revoke access on the Google security settings page [insert the URL given in Developer Policies III.A.2.h]. Deleting data here does not delete it from YouTube.

Every sentence above must be true of the code before it is submitted. Two are not confirmed: the 30-day refresh or deletion, and encryption of the stored tokens (T13). [CONFIRM with Claude Code]

## 6. Privacy-policy URL checklist

- [x] `https://www.biaaai.com/privacy` loads signed out (11 October 2026)
- [x] Same domain as the homepage
- [x] Lists each Google scope and its purpose
- [x] Contains the Limited Use statement and names the Google API Services User Data Policy
- [ ] Linked from the OAuth consent screen with the same URL [CONFIRM in the console; the old domain may still be there]
- [ ] `biaaai.com` verified in Search Console and listed under authorised domains [CONFIRM]
- [ ] States "uses YouTube API Services", links to the YouTube Terms of Service and the Google Privacy Policy (take the exact URLs from the Developer Policies page, sections III.A.1 and III.A.2)
- [ ] Explains revocation through the Google security settings page
- [ ] States retention and deletion times for YouTube data
- [ ] Names the upload scope once it is requested
- [ ] AI providers named match the code (the policy names "NVIDIA, OpenRouter and Anthropic"; the code calls NVIDIA, Groq and OpenRouter) [Lawyer and founder]
- [ ] "Access tokens encrypted at rest" is true (after T13 and its script)

## 7. Screencast script (record only after T28 works)

English interface, consent screen language set to English, address bar visible.

| # | Show | Caption |
|---|---|---|
| 1 | `https://www.biaaai.com/` and the privacy link in the footer | "Marketing As Art homepage and privacy policy." |
| 2 | Sign in with a test account, open Ecosystem Connect | "A business user connects Google." |
| 3 | Click the YouTube or Google tile; the Google account chooser; the consent screen. Pause on the full scope list. Show the client id in the address bar if Google asks for it | "The consent screen shows exactly the scopes requested." |
| 4 | Approve; back in the app the tile shows connected | "Connection complete." |
| 5 | The screen showing channel and video statistics | "youtube.readonly: the user's own channel and video statistics." |
| 6 | The screens using GA4, Search Console, Sheets and Calendar, one each | "analytics.readonly, webmasters.readonly, spreadsheets, calendar.events in use." |
| 7 | Content calendar: new post, attach a video, choose YouTube. The panel shows the channel name, title, description, visibility selector | "The user prepares an upload and chooses the visibility." |
| 8 | Press Publish; status; the video on the channel in YouTube Studio | "youtube.upload: the video is uploaded only after the user confirms." |
| 9 | Disconnect in Ecosystem Connect | "The user can disconnect; stored tokens and data are deleted." |

## 8. Test-account notes

- Use a Google account and YouTube channel created for testing. Add it as a test user while the project is in Testing status; test authorisations expire after seven days.
- Uploads may be forced to private until the project passes YouTube's compliance audit (see the conflict in section 2). Record what happens to the first test upload.
- The default allowance is 100 uploads per day for the whole project, all customers together.
- The founder signs in to Google himself; no credentials go into any file.
