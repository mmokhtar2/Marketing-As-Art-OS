'use client';

/**
 * ReviewGate — sends an account that is still onboarding or waiting for the
 * founder's approval to the waiting screen instead of the dashboard (T03).
 *
 * This is the prompt, not the protection: the server refuses product API
 * calls from such an account (`account_in_review`). If the state cannot be
 * read, the dashboard renders as before and the server decides.
 */
import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { fetchReviewState, isHeld, WAITING_PATH } from '@/lib/review';

export default function ReviewGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [held, setHeld] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchReviewState()
      .then(({ body }) => {
        if (cancelled || !body) return;
        if (isHeld(body.account_status) && !body.is_admin) {
          setHeld(true);
          router.replace(WAITING_PATH);
        }
      })
      .catch(() => { /* the server still enforces review mode */ });
    return () => {
      cancelled = true;
    };
  }, [router]);

  if (held) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-maa-bg px-5 text-[13px] text-maa-55">
        Opening your waiting page…
      </div>
    );
  }
  return <>{children}</>;
}
