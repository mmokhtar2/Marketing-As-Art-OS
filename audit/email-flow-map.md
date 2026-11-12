# Email flow map (PLAN.md W2 step 1)

Where an email address can be set on an account, and where the business-email rule is enforced.
The rule itself is `Backend/app/services/email_policy.py::validate_business_email`.

| Entry point | Where it lives today | Enforcement |
|---|---|---|
| Password signup | `Frontend/app/login/actions.ts` `signup()` (server action, calls `supabase.auth.signUp`) | Server action calls `POST /api/auth/email-policy/check` first and refuses (fail closed). API clients use `POST /api/auth/signup`, which creates the user only after the check. |
| Early-access signup | `Frontend/app/login/actions.ts` `signupEarlyAccess()` | Same check. A refused address first tries a normal sign-in, so an existing personal-email user is not locked out. |
| Signup form | `Frontend/app/login/page.tsx` (both forms) | `components/auth/WorkEmailField.tsx`: on blur and on submit, same message. Not the authority. |
| Social login (Google, LinkedIn, Slack, Azure) | `Frontend/app/login/page.tsx` `OAuthButton` -> Supabase -> `Frontend/app/auth/callback/route.ts` | Callback calls `POST /api/auth/social-check`: a new personal-address account is removed and rejected; existing users and company-domain accounts pass. |
| Magic link | Not present in the product (no `signInWithOtp` call) | `POST /api/auth/magic-link` exists as the only sanctioned path: work address may sign up; a personal address only gets a link for an account that already exists (`create_user: false`). |
| Email change | Not present (Settings only displays the address) | `POST /api/auth/email-change` (authenticated): the new address must be a work address. |
| Team invites | Not present (no team model) | `POST /api/auth/invite` (authenticated): refuses a personal address; a work address gets 501 "not available yet". |
| Any direct call to the auth provider | Supabase GoTrue with the public anon key | `POST /api/auth/hooks/before-user-created` (signed Standard Webhook). **Must be enabled in the Supabase dashboard** (Authentication > Hooks > Before User Created, HTTPS, secret in env `SUPABASE_AUTH_HOOK_SECRET`). Until it is enabled, a caller who skips the app and posts straight to Supabase can still create a personal-address user. |
| Password login, password reset | `login()`, `forgot-password`, `reset-password` | Untouched on purpose: existing users are grandfathered. |
| Existing personal-email users | n/a | `GET /api/auth/email-status` + `components/auth/WorkEmailBanner.tsx` (dismissible). |

Admin override: env `ALLOWED_EMAIL_DOMAINS` (comma-separated); each use is logged.
Lists: `Backend/app/data/free_email_domains.json`, `disposable_email_domains.json`; refresh with
`Backend/scripts/update_email_domain_lists.py` (pinned commit SHA required).
