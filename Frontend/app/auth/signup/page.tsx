/**
 * File: app/auth/signup/page.tsx
 *
 * DEPRECATED — kept only as a redirect target for stale bookmarks/links.
 *
 * The canonical signup entry point is /login?earlyAccess=1 or the "Start
 * the art" flow inside /login (app/login/page.tsx + app/login/actions.ts:
 * signup / signupEarlyAccess). Real signUp() with email-confirmation
 * branching, "already registered" handling, and correct routing into the
 * real onboarding chain: /auth/signup/plan-selection -> payment-confirm
 * -> brand-dna -> audience -> swot-workspace -> ecosystem-connect.
 *
 * This file previously contained a single-step signup form built without
 * visibility into the /login system and the onboarding chain above — it
 * dead-ended after "check your email" instead of entering plan-selection.
 * Reconciled away in favor of the canonical /login implementation per the
 * MAA integration audit (see chat reference message pinned in this
 * session). Nothing in the app links to /auth/signup directly (verified
 * via repo-wide search), so this redirect exists purely as a safety net.
 */

'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

// useSearchParams() requires a Suspense boundary during static generation
// (production build audit, 2026-08-17) — without it `next build` fails to
// prerender this route entirely.
function RedirectInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const qs = searchParams.toString();
    router.replace(qs ? `/login?${qs}` : '/login');
  }, [router, searchParams]);

  return null;
}

export default function DeprecatedAuthSignupRedirect() {
  return (
    <Suspense fallback={null}>
      <RedirectInner />
    </Suspense>
  );
}
