'use client';

/**
 * Deprecated stale-link redirect stub.
 *
 * /auth/signup/payment-confirm was an implementation artifact from earlier onboarding
 * work. The canonical BIAA AI OS architecture map defines this page as a
 * top-level product route. Reconciled 2026-08-17 — real functionality now
 * lives at /payment-confirm. This stub exists only so old bookmarks/links do not 404.
 */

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
    router.replace(qs ? `/payment-confirm?${qs}` : '/payment-confirm');
  }, [router, searchParams]);
  return null;
}

export default function DeprecatedRedirect() {
  return (
    <Suspense fallback={null}>
      <RedirectInner />
    </Suspense>
  );
}
