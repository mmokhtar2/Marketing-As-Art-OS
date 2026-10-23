# Meta (Facebook and Instagram) — note, not a full pack

Read on 11 October 2026: https://developers.facebook.com/documentation/instagram-platform/app-review

Meta is not in the CW06 row (T28 covers TikTok and YouTube). This note exists because Facebook and Instagram publishing is already built, so the same question applies today.

## Facts

- The app requests, depending on what the user connects: `ads_management`, `ads_read`, `business_management`, `pages_show_list`, `pages_read_engagement`, `pages_manage_ads`, `instagram_basic`, `instagram_content_publish`, and `pages_manage_posts` only when `META_ENABLE_PAGE_PUBLISHING` is on (`Backend/main.py`).
- Meta's page: Standard Access needs no App Review when the app is used only for a business you own or manage. An app that serves other businesses needs Advanced Access for each permission, which requires App Review: per permission a description of use, a screencast of the end-to-end experience, and at least one successful API call; plus an app icon, a privacy policy URL, a category and a contact email.
- The page read does not mention business verification. It is commonly required for Advanced Access. [CONFIRM in the Meta App Dashboard]

## Open questions

- Which permissions already have Advanced Access for the MAA app. [CONFIRM in App Dashboard > App Review > Permissions and Features]
- Whether `META_ENABLE_PAGE_PUBLISHING` is on in Render. If it is off, Facebook Page posting cannot work for anyone.
- If Advanced Access is missing for `instagram_content_publish` or `pages_manage_posts`, customers other than the founder's own business cannot publish, and D2 in the live tests will fail for a customer-owned Page while passing for the founder's Page.

## Suggestion

Check the App Dashboard before D2. If Advanced Access is missing, ask for a Meta pack in the same format as the TikTok one (run the Cowork prompt with that request).
