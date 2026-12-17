'use client';

import { useEffect, useState } from 'react';
import { authedFetch } from '@/lib/api/authedFetch';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

/** Expected run time from measured runs; says only the hard limit when there are too few. */
export default function EngineEta({ feature, arabic = false }: { feature: string; arabic?: boolean }) {
  const [eta, setEta] = useState<{ p50: number; p95: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    authedFetch(`${BACKEND_URL}/api/engines/eta?feature=${encodeURIComponent(feature)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => { if (!cancelled && body?.p50 && body?.p95) setEta(body); })
      .catch(() => { /* the fallback line stays */ });
    return () => { cancelled = true; };
  }, [feature]);

  if (arabic) return <>{eta ? `عادةً حوالي ${eta.p50} ثانية، وقد تصل إلى ${eta.p95} ثانية` : 'يتوقف خلال 90 ثانية على الأكثر'}</>;
  return <>{eta ? `usually about ${eta.p50}s, up to ${eta.p95}s` : 'stops after 90 seconds at most'}</>;
}
