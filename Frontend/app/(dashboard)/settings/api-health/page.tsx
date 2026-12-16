'use client';

import React, { useCallback, useEffect, useState } from 'react';
import RetryButton from '@/components/RetryButton';
import { authedFetch } from '@/lib/api/authedFetch';
import { friendlyMessage } from '@/lib/friendlyError';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

/** Administrators see OK or degraded. No project names, key names or quotas are ever sent here. */
export default function ApiHealthSettings() {
  const [status, setStatus] = useState<'loading' | 'OK' | 'degraded' | 'admin-only'>('loading');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await authedFetch(`${BACKEND}/api/google/status`);
      if (res.status === 404) return setStatus('admin-only');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setStatus((await res.json()).status === 'OK' ? 'OK' : 'degraded');
    } catch (e) {
      setError(friendlyMessage(e));
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const line = {
    loading: 'Checking service status…',
    OK: 'All integration services are operating normally.',
    degraded: 'Some integration services are degraded.',
    'admin-only': 'Service status is available to administrators only.',
  }[status];

  return (
    <div className="mx-auto w-full max-w-2xl p-8 pt-24">
      <h2 className="mb-3 text-xl font-semibold text-white">API Health</h2>
      {error ? (
        <div className="flex items-center gap-3 rounded-xl border border-white/20 bg-white/10 p-4 text-sm text-white/80">
          <span>{error}</span>
          <RetryButton onRetry={() => void load()} />
        </div>
      ) : (
        <p className="rounded-xl border border-white/20 bg-white/10 p-4 text-sm text-white/80">{line}</p>
      )}
    </div>
  );
}
