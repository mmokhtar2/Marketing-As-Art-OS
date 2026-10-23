# TikTok — Content Posting API review pack (DRAFT)

Read on 11 October 2026:
- App review guidelines: https://developers.tiktok.com/doc/app-review-guidelines
- Content sharing guidelines: https://developers.tiktok.com/doc/content-sharing-guidelines
- Content Posting API, get started: https://developers.tiktok.com/doc/content-posting-api-get-started

The pages carry no "last updated" date (footer "© 2026 TikTok").

## 1. Where the product is today

| Item | Today (code on `main`) | Needed for publishing |
|---|---|---|
| TikTok product | Login Kit | Add Content Posting API, enable Direct Post |
| Scopes requested | `user.info.basic`, `user.info.profile`, `user.info.stats`, `video.list` | Add `video.publish` |
| Redirect URI | The value of `TIKTOK_REDIRECT_URI`; the backend serves both `/api/oauth/tiktok/callback` and `/api/auth/tiktok/callback` on `marketing-as-art-backend.onrender.com` | Unchanged. Must match the registered value exactly |
| Publishing | `publisher.py` refuses TikTok: "TikTok publishing needs a video upload, which is not built yet." | T28 |

[CONFIRM: is `user.info.stats` used by a screen? TikTok asks to remove unused scopes before review, "or the review will be delayed".]

## 2. What TikTok requires (with source)

### App review submission (app review guidelines)

- App name: must match the product or website name, must not reference social media companies or describe the function.
- Icon: clear, consistent with the brand.
- Description: what the app does and how it works.
- Website URL: "Your website URL cannot be a landing page or login page." Privacy Policy and Terms links must be visible on the site without opening a menu, and active.
- Web apps: a valid redirect URI.
- Scopes: only what the app needs.
- A detailed explanation of how each product and scope is used.
- Demo video: 1 to 5 videos, each up to 50 MB. "All selected products and scopes must be clearly demonstrated in the video." The domain shown must match the website URL. If the app has not been approved before, the demo must use the sandbox environment on the Developer Portal.
- "Apps that are still in development or testing will not be approved." Apps for private or personal use are not approved.

### Content Posting API rules (content sharing guidelines and get started)

- Unaudited clients: "All content posted by unaudited clients will be restricted to private viewing mode." Up to 5 users can post in a 24-hour window, and each posting account must be set to private at the time of posting.
- After audit: a creator cap per client based on the usage estimate given in the audit application, and a posting cap "typically around 15 posts per day/ creator account" shared across all Direct Post clients.
- Not acceptable: copying content from other platforms to TikTok; "a utility for uploading to accounts you or your team manage"; adding watermarks, logos, links or promotional text to the content.
- Required on the posting screen:
  1. Fetch creator info when the screen opens and show the creator's nickname.
  2. If creator info says the creator cannot post now, stop and say so.
  3. Check the video length against `max_video_post_duration_sec`.
  4. Privacy level: a dropdown built from `privacy_level_options`, with no default value.
  5. Comment, Duet, Stitch: none checked by default; grey out any the creator has disabled.
  6. Commercial content disclosure: off by default; when on, "Your brand" and "Branded content" checkboxes with TikTok's label texts; publish disabled until one is chosen; branded content cannot be private.
  7. Consent line before the publish button: "By posting, you agree to TikTok's Music Usage Confirmation." (with the Branded Content Policy added when branded content is selected).
  8. A preview of the content; editable title and hashtags; nothing sent to TikTok before the user expressly consents.
  9. Tell the user processing can take a few minutes; poll the status endpoint.
- Endpoints: creator info `https://open.tiktokapis.com/v2/post/publish/creator_info/query/`, video init `https://open.tiktokapis.com/v2/post/publish/video/init/`, status `https://open.tiktokapis.com/v2/post/publish/status/fetch/`.
- `PULL_FROM_URL` needs the media URL to be under a domain or prefix verified in the developer portal ("Manage URL properties"). `FILE_UPLOAD` is for files on the user's device only.

### Consequence for T28

The spec for T28 asks for: video required, once-only publish, refresh-then-retry on an expired token. It does not list the nine screen requirements above. Without them the audit will fail even if the upload works. Suggestion: add them to T28's task text before it starts. [CONFIRM: founder edits the spec; Cowork does not.]

Media storage: generated or uploaded media appears to live in Supabase storage (`ftqbsvzwcwnvonyobgmn.supabase.co`). For `PULL_FROM_URL` that domain or a prefix of it must be verifiable in the TikTok portal. [CONFIRM where videos will be stored; a Supabase-owned domain may not be verifiable by you, in which case `FILE_UPLOAD` from the browser or a custom storage domain is needed.]

## 3. Scope justification (draft text for the submission form)

**Product: Login Kit**
> Marketing As Art is a marketing intelligence and automation platform for businesses. A business user connects their own TikTok account from the Ecosystem Connect screen so the platform can show their account profile and their own videos' performance next to their other marketing channels.

**`user.info.basic`**
> Used to identify which TikTok account the user connected and to show its display name and avatar on the connection tile, so the user can confirm the right account is linked.

**`user.info.profile`**
> Used to show the connected account's profile link and bio in the user's own workspace. [CONFIRM a screen shows this; if not, remove the scope]

**`user.info.stats`**
> Used to show the connected account's follower, like and video counts in the user's own reporting. [CONFIRM a screen shows this; if not, remove the scope]

**`video.list`**
> Used to list the user's own public videos with their metrics in the user's reporting, so they can compare content performance. Only the connected user sees this data.

**Product: Content Posting API (Direct Post), scope `video.publish`** — only after T28 is built
> Used when the user schedules or publishes a video they created or uploaded in the content calendar. Before anything is sent, the user sees a preview, the TikTok account it will be posted to, chooses the privacy level and interaction settings themselves, sets the commercial content disclosure, and confirms. Nothing is posted without that explicit action. The platform does not add watermarks or links to the video.

## 4. Data-use text (draft, for the form and to check against the privacy policy)

> We access TikTok data only for the account the user connects and only with the permissions they grant. We read the account's basic profile and the user's own video list and metrics to display them to that user inside their workspace. With the user's explicit action we publish a video they provide to their own TikTok account. We store the access and refresh tokens to keep the connection working, and the metrics we display. We do not sell TikTok data, do not share it with other customers, do not use it for advertising, and do not use it to train generalised AI models. Disconnecting TikTok in Ecosystem Connect deletes the stored token and the cached data for that connection.

Check against the live policy before use:
- The policy lists TikTok among connected platforms in one sentence. It has no TikTok-specific section. Reviewers usually accept a general section; a short TikTok paragraph is safer. [Lawyer]
- The policy says access tokens are "encrypted at rest". OAuth tokens are stored as plain text until T13 is merged and its script has been run. Do not rely on that sentence in a submission before then.

## 5. Screencast script (record only after T28 works in the TikTok sandbox)

Record in the browser at `https://www.biaaai.com` so the address bar shows the domain given as website URL. English interface. One take per section is fine; total under 50 MB each.

| # | Show | Say or caption |
|---|---|---|
| 1 | Landing page, scroll to the footer | "Marketing As Art, a marketing platform for businesses. Privacy Policy and Terms are linked here." |
| 2 | Sign in with a test account | "A business user signs in." |
| 3 | Ecosystem Connect, TikTok tile, click Connect | "The user chooses to connect TikTok." |
| 4 | TikTok consent screen, pause on the scope list, approve | "TikTok shows the permissions requested. The user approves." |
| 5 | Back in the app: tile shows connected with the account nickname and avatar | "user.info.basic identifies the connected account." |
| 6 | The screen that shows profile and stats | "user.info.profile and user.info.stats are shown to the user here." |
| 7 | The screen that lists the user's videos with metrics | "video.list shows the user's own videos and their performance." |
| 8 | Content calendar: create a post, attach a video, choose TikTok | "The user prepares a video post." |
| 9 | The TikTok posting panel: nickname shown, privacy dropdown with no default, interaction boxes unchecked, disclosure toggle, consent line | "The user chooses privacy and interaction settings and the commercial content disclosure. Nothing is preselected." |
| 10 | Preview, then Publish | "The user sees a preview and confirms. Only now is the video sent to TikTok." |
| 11 | Status changes to processing, then published | "The app tells the user processing may take a few minutes and shows the result." |
| 12 | The TikTok account showing the post (private, sandbox) | "The video is on the user's account." |
| 13 | Ecosystem Connect: Disconnect TikTok | "The user can disconnect at any time. The token and cached data are deleted." |

## 6. Privacy-policy and site checklist for TikTok

- [x] Privacy Policy loads signed out at `https://www.biaaai.com/privacy` (checked 11 October 2026)
- [x] Terms load signed out at `https://www.biaaai.com/terms`
- [x] Both linked in the landing page footer
- [ ] Links visible "without opening a menu" on a phone. Not checked on a phone. [CONFIRM]
- [ ] Website URL is not only a landing or login page. `https://www.biaaai.com/` is a marketing page with a sign-in link; TikTok's wording could be read against a pure landing page. `https://www.biaaai.com/about` exists and is public. [CONFIRM which URL to submit]
- [ ] `/robots.txt` and `/sitemap.xml` fixed
- [ ] Landing page numbers fixed
- [ ] Policy names TikTok and describes what is read and what is published
- [ ] App name in the TikTok portal matches the site name and does not contain "TikTok"
- [ ] Unused scopes removed from the app before submitting
- [ ] Redirect URI in the portal equals `TIKTOK_REDIRECT_URI` on Render, character for character

## 7. Test-account notes

- Use a TikTok account created for testing. In the sandbox, add it as a target user in the Developer Portal.
- Until the client is audited: the account must be private when posting, posts are visible only to the account, and at most 5 users can post in 24 hours. Tell early customers this plainly or keep TikTok publishing hidden until the audit passes (the T07 mechanism hides Post buttons for unsupported platforms).
- Never record a real customer's account in the screencast.
- The founder signs in to TikTok himself; no credentials go into any file.
