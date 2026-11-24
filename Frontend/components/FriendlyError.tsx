'use client';

import React from 'react';
import { FRIENDLY_MESSAGE } from '@/lib/friendlyError';

/** Shared friendly failure state: one plain sentence and a Retry button. No codes, JSON or ids. */
export default function FriendlyError({
  message = FRIENDLY_MESSAGE,
  onRetry,
  busy = false,
}: {
  message?: string;
  onRetry?: () => void;
  busy?: boolean;
}) {
  return (
    <div
      role="alert"
      data-testid="friendly-error"
      className="rounded-maa-card border border-maa-warning bg-[rgba(224,138,74,0.10)] px-4 py-3"
    >
      <p className="text-[13px] leading-relaxed text-maa-72">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          disabled={busy}
          className="maa-focus mt-2 rounded-maa-chip border border-maa px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-maa-72 hover:text-white disabled:opacity-50"
        >
          {busy ? 'Retrying…' : 'Try again'}
        </button>
      )}
    </div>
  );
}
