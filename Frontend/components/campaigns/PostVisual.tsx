'use client';

/**
 * Visual attached to a generated post (PLAN.md W5 step 5).
 *
 * The backend creates the asset in state `pending` and generates it in the
 * background, so the post text is on screen first. This component polls the
 * asset until it is `ready` or `failed`:
 *   ready   -> the image, with Regenerate and Download
 *   failed  -> the error on THIS asset, with Retry (the text is unaffected)
 * A failed asset is always shown; it is never silently dropped.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getAuthHeaders } from '@/lib/api/authedFetch';

const BACKEND = (
  process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com'
).replace(/\/$/, '');

export interface PostVisualAsset {
  id: string;
  post_id?: string;
  kind?: string;
  width: number;
  height: number;
  status: 'pending' | 'ready' | 'failed';
  url?: string | null;
  error?: string | null;
}

export default function PostVisual({ asset: initial }: { asset: PostVisualAsset }) {
  const [asset, setAsset] = useState<PostVisualAsset>(initial);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`${BACKEND}/api/visuals/${initial.id}`, { headers: await getAuthHeaders() });
      if (res.status === 404) {
        setAsset((a) => ({ ...a, status: 'failed', error: 'This visual is no longer available. Generate the post again.' }));
        return;
      }
      if (res.ok) setAsset(await res.json());
    } catch {
      /* keep the last known state; the next poll tries again */
    }
  }, [initial.id]);

  useEffect(() => {
    if (asset.status !== 'pending') return;
    timer.current = setTimeout(() => void refresh(), 6000);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [asset, refresh]);

  const regenerate = async () => {
    setBusy(true);
    try {
      const res = await fetch(`${BACKEND}/api/visuals/${initial.id}/retry`, {
        method: 'POST',
        headers: await getAuthHeaders(),
      });
      if (res.ok) setAsset(await res.json());
      else setAsset((a) => ({ ...a, status: 'failed', error: 'The visual could not be regenerated. Try again.' }));
    } catch {
      setAsset((a) => ({ ...a, status: 'failed', error: 'The visual could not be regenerated. Try again.' }));
    } finally {
      setBusy(false);
    }
  };

  const ratio = `${asset.width} / ${asset.height}`;
  const button =
    'px-3 py-1.5 bg-maa-panel border border-maa rounded-maa-control text-[10px] text-maa-55 hover:text-white transition-all disabled:opacity-50';

  return (
    <div className="flex flex-col gap-2" data-testid="post-visual" data-status={asset.status}>
      <div
        className="relative w-full overflow-hidden rounded-maa-control border border-maa bg-black/30"
        style={{ aspectRatio: ratio, maxHeight: 360 }}
      >
        {asset.status === 'ready' && asset.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={asset.url} alt="Generated visual for this post" className="h-full w-full object-contain" />
        ) : asset.status === 'failed' ? (
          <div role="alert" className="flex h-full w-full items-center justify-center p-4 text-center text-[11px] text-maa-warning">
            {asset.error || 'The image could not be generated. Use Retry to try again.'}
          </div>
        ) : (
          <div className="flex h-full w-full items-center justify-center text-[11px] text-maa-45" aria-live="polite">
            Generating visual ({asset.width}×{asset.height})…
          </div>
        )}
      </div>
      <div className="flex items-center gap-2">
        {asset.status === 'failed' ? (
          <button type="button" onClick={() => void regenerate()} disabled={busy} className={button}>
            {busy ? 'Retrying…' : 'Retry'}
          </button>
        ) : null}
        {asset.status === 'ready' ? (
          <>
            <button type="button" onClick={() => void regenerate()} disabled={busy} className={button}>
              {busy ? 'Regenerating…' : 'Regenerate'}
            </button>
            {asset.url ? (
              <a href={asset.url} download={`post-visual-${asset.id}.png`} target="_blank" rel="noopener noreferrer" className={button}>
                Download
              </a>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
