'use client';

import { useEffect, useState } from 'react';
import { authedFetch } from '@/lib/api/authedFetch';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

type Level = 'good' | 'limited' | 'low' | 'unknown';

const COPY: Record<Level, [string, string, string]> = {
  good: ['AI capacity: good', 'سعة الذكاء الاصطناعي: جيدة', 'text-green-400'],
  limited: ['AI capacity: limited, a run may be slower or fail', 'السعة محدودة، قد يتأخر التشغيل أو يفشل', 'text-amber-400'],
  low: ['AI capacity: low, better to try again later', 'السعة منخفضة، يُفضل المحاولة لاحقاً', 'text-red-400'],
  unknown: ['AI capacity: no recent runs to judge from', 'السعة: لا توجد عمليات حديثة للحكم', 'text-white/40'],
};

/** Recent success rate of the AI providers, shown before a run. Says nothing if it cannot be read. */
export default function EngineCapacity({ arabic = false }: { arabic?: boolean }) {
  const [level, setLevel] = useState<Level | null>(null);

  useEffect(() => {
    let cancelled = false;
    authedFetch(`${BACKEND_URL}/api/engines/capacity`)
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => { if (!cancelled && body && body.level in COPY) setLevel(body.level as Level); })
      .catch(() => { /* no indicator */ });
    return () => { cancelled = true; };
  }, []);

  if (!level) return null;
  const [en, ar, tone] = COPY[level];
  return <p data-testid="engine-capacity" className={`text-[10px] font-mono ${tone}`}>{arabic ? ar : en}</p>;
}
