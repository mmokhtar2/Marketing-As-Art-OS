/**
 * File: app/auth/login/page.tsx
 *
 * DEPRECATED — kept only as a redirect target for stale bookmarks/links.
 *
 * The canonical login/signup entry point is /login (app/login/page.tsx +
 * app/login/actions.ts): real signInWithPassword/signUp, "already
 * registered" handling, OAuth (Google/LinkedIn/Slack/Azure),
 * email-confirmation branching, and correct routing into the real
 * onboarding chain (/auth/signup/plan-selection -> payment -> brand-dna ->
 * audience -> swot-workspace -> ecosystem-connect).
 *
 * This file previously contained a second, duplicate auth implementation
 * built without visibility into the /login system above. That duplicate
 * had no already-registered handling, no OAuth, and did not enter the real
 * onboarding chain — it was reconciled away in favor of the canonical
 * /login implementation per the MAA integration audit (see chat reference
 * message pinned in this session).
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

export default function DeprecatedAuthLoginRedirect() {
  return (
    <Suspense fallback={null}>
      <RedirectInner />
    </Suspense>
  );
}
