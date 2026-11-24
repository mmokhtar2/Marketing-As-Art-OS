'use client';

import React from 'react';

/** Retry control shown next to a friendly error. It re-runs the same action that failed. */
export default function RetryButton({ onRetry, busy = false }: { onRetry: () => void; busy?: boolean }) {
  return (
    <button
      type="button"
      data-testid="retry"
      onClick={onRetry}
      disabled={busy}
      className="maa-focus mt-2 rounded-maa-chip border border-maa px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-maa-72 hover:text-white disabled:opacity-50"
    >
      {busy ? 'Retrying…' : 'Try again'}
    </button>
  );
}
