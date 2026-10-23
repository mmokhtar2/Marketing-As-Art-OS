# T34 — Does the Supabase plan include SAML single sign-on

**Decision needed.** Write `yes`, `no` or `unknown` into `docs/tracker/founder-inputs/T34-saml-plan.txt`. T34 also depends on T33 (team seats) being merged, so nothing is blocked today.

## Facts

- T34 builds Supabase SAML sign-on: a per-account domain setting, an "enforce" switch, an owner break-glass path. It must first report whether the plan includes SAML.
- Supabase pricing page (https://supabase.com/pricing, read 11 October 2026): the Auth row "Single Sign-On (SAML 2.0)" shows "50 included, then $0.015 per MAU" for Pro and for Team; not included on Free; Enterprise "Contact Us".
- The same page: Free projects pause "After 1 week of inactivity"; Pro, Team and Enterprise never pause. Daily backups: none on Free, 7 days on Pro, 14 days on Team.
- `plans.py`: `sso` is an Enterprise-only capability. The landing page no longer mentions single sign-on on the Enterprise card.
- Which Supabase plan project `ftqbsvzwcwnvonyobgmn` is on is not written in any proof file.

## How to answer

1. Supabase dashboard > organisation > Billing: read the plan name.
2. Free: write `no`. Pro or Team: write `yes`. Enterprise or unsure: write `unknown` and ask Supabase support.
3. Optional confirmation on Pro or Team: Authentication > Sign In / Providers shows a SAML 2.0 section that can be enabled.

## Options if the answer is `no`

| Option | What it means | Cost | Risk |
|---|---|---|---|
| A. Upgrade Supabase to Pro | SAML becomes available; also daily backups and no pausing | Pro subscription (price on the Supabase page; not quoted here) plus $0.015 per SSO user per month above 50 | None for SSO. Worth doing for backups alone, see `ops-checklists.md` |
| B. Keep SSO as "scoped per contract" and do not build T34 yet | T34 stays parked until an Enterprise customer asks | None | Enterprise prospects who require SSO wait for T32, T33 and T34 |

## Unknown

- Current Supabase plan. [CONFIRM]
- Whether any prospect requires SSO now. [CONFIRM]
- The real identity-provider round trip can only be tested by the founder with an identity provider account (T34 marks it NOT VERIFIED).

## Recommendation (suggestion)

Answer the file today (it takes one minute). If the project is on Free, upgrade to Pro for the backup and no-pause reasons regardless of SSO.
