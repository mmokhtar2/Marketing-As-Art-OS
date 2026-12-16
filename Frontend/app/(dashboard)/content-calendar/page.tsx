'use client';

import { friendlyMessage } from '@/lib/friendlyError';
/**
 * /content-calendar — schedule posts and see what is queued, sent or failed.
 *
 * REBUILT 2026-10-02 on GET/POST /api/posts. The previous version had no data
 * source: an always-empty grid, and a "Platform Connection" panel whose lit
 * indicators were hardcoded (Instagram, LinkedIn and TikTok showed as
 * connected for every account). Connection state now comes from
 * GET /api/posts/platforms, i.e. from the account's real OAuth tokens.
 *
 * TikTok and YouTube are listed as not publishable: both need a video-upload
 * flow that is not built. They are shown disabled with that reason rather
 * than offered and then failed.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScreenHeader, MaaCard, MaaButton, MaaField } from '@/components/maa';
import { MAA_CONSTANTS } from '@/lib/supabase';
import { authedFetch } from '@/lib/api/authedFetch';

const BACKEND = MAA_CONSTANTS.BACKEND_URL;

interface PlatformInfo {
  label: string;
  supported: boolean;
  connected: boolean;
  needs_reconnect?: boolean;
  reason?: string;
}
interface PlatformResult {
  status: 'published' | 'failed';
  id?: string;
  error?: string;
}
interface Post {
  id: string;
  content: string;
  platforms: string[];
  scheduled_at: string;
  status: 'pending' | 'publishing' | 'published' | 'partial' | 'failed' | 'cancelled';
  results?: Record<string, PlatformResult>;
}

const STATUS_TONE: Record<Post['status'], string> = {
  pending: 'text-maa-accent-label',
  publishing: 'text-maa-accent-label',
  published: 'text-maa-success',
  partial: 'text-maa-warning',
  failed: 'text-maa-warning',
  cancelled: 'text-maa-45',
};

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Default the form to one hour from now, rounded to the next quarter hour. */
function defaultWhen(): string {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  return `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function ContentCalendar() {
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [posts, setPosts] = useState<Post[]>([]);
  const [platforms, setPlatforms] = useState<Record<string, PlatformInfo>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [content, setContent] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [when, setWhen] = useState(defaultWhen);
  const [mediaUrl, setMediaUrl] = useState('');
  const [pageId, setPageId] = useState('');
  const [igUserId, setIgUserId] = useState('');
  const [boardId, setBoardId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const range = useMemo(() => {
    const start = new Date(month.getFullYear(), month.getMonth(), 1);
    const end = new Date(month.getFullYear(), month.getMonth() + 1, 0, 23, 59, 59);
    return { start, end, days: end.getDate(), offset: start.getDay() };
  }, [month]);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const qs = `start=${encodeURIComponent(range.start.toISOString())}&end=${encodeURIComponent(range.end.toISOString())}`;
      const [p, pl] = await Promise.all([
        authedFetch(`${BACKEND}/api/posts?${qs}`, { cache: 'no-store' }),
        authedFetch(`${BACKEND}/api/posts/platforms`, { cache: 'no-store' }),
      ]);
      if (!p.ok) throw new Error(`The calendar could not be loaded (${p.status}).`);
      setPosts(((await p.json()) as { posts: Post[] }).posts ?? []);
      if (pl.ok) setPlatforms(((await pl.json()) as { platforms: Record<string, PlatformInfo> }).platforms ?? {});
    } catch (e) {
      setPosts([]);
      setLoadError(friendlyMessage(e));
    } finally {
      setLoading(false);
    }
  }, [range.start, range.end]);

  useEffect(() => {
    void load();
  }, [load]);

  // Prefill the Facebook Page and Instagram business account the user granted
  // to Meta, so nobody has to look up numeric ids by hand.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await authedFetch(`${BACKEND}/api/oauth/meta/assets`, { cache: 'no-store' });
        if (!r.ok) return;
        const j = (await r.json()) as {
          connected?: boolean;
          pages?: { id: string; instagram_business_account?: { id: string } }[];
        };
        const page = j.pages?.[0];
        if (!alive || !j.connected || !page) return;
        setPageId((cur) => cur || page.id);
        const ig = page.instagram_business_account?.id ?? j.pages?.find((x) => x.instagram_business_account)?.instagram_business_account?.id;
        if (ig) setIgUserId((cur) => cur || ig);
      } catch {
        /* optional convenience: the fields stay editable */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const byDay = useMemo(() => {
    const map: Record<string, Post[]> = {};
    for (const post of posts) {
      const key = dayKey(new Date(post.scheduled_at));
      (map[key] ||= []).push(post);
    }
    return map;
  }, [posts]);

  const toggle = (platform: string) =>
    setSelected((cur) => (cur.includes(platform) ? cur.filter((p) => p !== platform) : [...cur, platform]));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!content.trim()) return setFormError('Write the post first.');
    if (!selected.length) return setFormError('Choose at least one platform.');
    setSaving(true);
    try {
      const metadata: Record<string, string> = {};
      if (pageId.trim()) metadata.page_id = pageId.trim();
      if (igUserId.trim()) metadata.ig_user_id = igUserId.trim();
      if (boardId.trim()) metadata.board_id = boardId.trim();
      const res = await authedFetch(`${BACKEND}/api/posts/schedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content,
          platforms: selected,
          scheduled_at: new Date(when).toISOString(),
          media_url: mediaUrl.trim() || null,
          metadata,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          detail?: { error?: string; platforms?: Record<string, string> | string[] };
        };
        const d = body.detail;
        if (d?.error === 'cannot_publish' && d.platforms && !Array.isArray(d.platforms)) {
          setFormError(Object.values(d.platforms).join(' '));
        } else if (d?.error === 'platform_not_connected' && Array.isArray(d.platforms)) {
          setFormError('Connect ' + d.platforms.join(', ') + ' in Settings → Integrations first.');
        } else if (d?.error === 'scheduled_in_the_past') {
          setFormError('Choose a time in the future.');
        } else {
          setFormError(friendlyMessage(null));
        }
        return;
      }
      setContent('');
      setMediaUrl('');
      setWhen(defaultWhen());
      await load();
    } catch {
      setFormError('Could not reach the server.');
    } finally {
      setSaving(false);
    }
  };

  const act = async (id: string, action: 'cancel' | 'publish') => {
    await authedFetch(`${BACKEND}/api/posts/${id}${action === 'publish' ? '/publish' : ''}`, {
      method: action === 'publish' ? 'POST' : 'DELETE',
    });
    await load();
  };

  const monthLabel = month.toLocaleString('en-US', { month: 'long', year: 'numeric' });
  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-6">
        <ScreenHeader
          system="EXECUTION SYSTEM"
          route="/content-calendar"
          title="Content calendar"
          status={
            loadError
              ? { text: 'NOT AVAILABLE', tone: 'warning' }
              : loading
                ? { text: 'LOADING', tone: 'warning' }
                : { text: `${posts.length} POST${posts.length === 1 ? '' : 'S'} · ${monthLabel.toUpperCase()}`, tone: 'success' }
          }
        />

        {loadError ? (
          <p role="alert" className="rounded-maa-control border border-maa-accent bg-[rgba(232,176,75,0.08)] px-4 py-3 text-[12px] text-maa-accent-label">
            {loadError}
          </p>
        ) : null}

        <div className="grid grid-cols-[1fr_380px] gap-6 maa-lg:grid-cols-1">
          <MaaCard as="section" className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">{monthLabel}</h2>
              <div className="flex gap-2">
                <MaaButton variant="ghost" size="sm" onClick={() => shift(-1)} aria-label="Previous month">◀</MaaButton>
                <MaaButton variant="ghost" size="sm" onClick={() => shift(1)} aria-label="Next month">▶</MaaButton>
              </div>
            </div>
            <div className="grid grid-cols-7 gap-px overflow-hidden rounded-maa-control border border-maa bg-[rgba(255,255,255,0.06)]">
              {WEEKDAYS.map((d) => (
                <div key={d} className="bg-maa-bg py-2 text-center font-mono text-[9px] uppercase tracking-[0.2em] text-maa-45">{d}</div>
              ))}
              {Array.from({ length: range.offset }, (_, i) => (
                <div key={`pad-${i}`} className="min-h-[92px] bg-maa-bg" />
              ))}
              {Array.from({ length: range.days }, (_, i) => {
                const date = new Date(month.getFullYear(), month.getMonth(), i + 1);
                const items = byDay[dayKey(date)] ?? [];
                return (
                  <div key={i} className="min-h-[92px] bg-maa-bg p-1.5">
                    <span className="font-mono text-[10px] text-maa-45">{i + 1}</span>
                    <ul className="mt-1 flex flex-col gap-1">
                      {items.map((post) => (
                        <li key={post.id} className="rounded border border-maa px-1.5 py-1 text-[10px] leading-snug text-maa-72" title={post.content}>
                          <span className={`font-mono uppercase ${STATUS_TONE[post.status]}`}>
                            {new Date(post.scheduled_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>{' '}
                          {post.content.slice(0, 28)}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </MaaCard>

          <MaaCard as="section">
            <form onSubmit={submit} className="flex flex-col gap-4">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">Schedule a post</h2>
              <label className="flex flex-col gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55">Post</span>
                <textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  rows={5}
                  maxLength={5000}
                  className="rounded-maa-control border border-maa bg-transparent px-3 py-2 text-[13px] text-white outline-none focus:border-maa-accent"
                />
                <span className="font-mono text-[10px] text-maa-45">{content.length} characters · X allows 280</span>
              </label>

              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55">Platforms</legend>
                {Object.entries(platforms).map(([key, info]) => {
                  const usable = info.supported && info.connected;
                  return (
                    <label key={key} className={`flex items-start gap-2 text-[12px] ${usable ? 'text-maa-72' : 'text-maa-45'}`}>
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        disabled={!usable}
                        checked={selected.includes(key)}
                        onChange={() => toggle(key)}
                      />
                      <span>
                        {info.label}
                        {!info.supported ? ` — ${info.reason}` : info.needs_reconnect ? ' — reconnect required' : !info.connected ? ' — connect first' : ''}
                      </span>
                    </label>
                  );
                })}
                {Object.keys(platforms).length === 0 ? (
                  <p className="text-[12px] text-maa-45">Platform connections could not be read.</p>
                ) : null}
              </fieldset>

              <MaaField label="Publish at" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} required />
              <MaaField label="Image URL (https)" type="url" value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} hint="Required for Instagram and Pinterest." />
              {selected.includes('facebook') ? (
                <MaaField label="Facebook Page ID" value={pageId} onChange={(e) => setPageId(e.target.value)} required />
              ) : null}
              {selected.includes('instagram') ? (
                <MaaField label="Instagram account ID" value={igUserId} onChange={(e) => setIgUserId(e.target.value)} required />
              ) : null}
              {selected.includes('pinterest') ? (
                <MaaField label="Pinterest board ID" value={boardId} onChange={(e) => setBoardId(e.target.value)} required />
              ) : null}

              {formError ? <p role="alert" className="text-[12px] text-maa-warning">{formError}</p> : null}
              <MaaButton type="submit" disabled={saving} className="w-full">
                {saving ? 'Scheduling…' : 'Schedule post'}
              </MaaButton>
            </form>
          </MaaCard>
        </div>

        <MaaCard as="section" className="flex flex-col gap-3">
          <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">Posts this month</h2>
          {posts.length ? (
            <ul className="flex flex-col divide-y divide-[rgba(255,255,255,0.08)]">
              {posts.map((post) => (
                <li key={post.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] leading-relaxed text-maa-72">{post.content}</p>
                    <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-maa-45">
                      {new Date(post.scheduled_at).toLocaleString()} · {post.platforms.join(', ')} ·{' '}
                      <span className={STATUS_TONE[post.status]}>{post.status}</span>
                    </p>
                    {Object.entries(post.results ?? {})
                      .filter(([, r]) => r.status === 'failed')
                      .map(([platform, r]) => (
                        <p key={platform} className="mt-1 text-[11px] text-maa-warning">{platform}: {r.error}</p>
                      ))}
                  </div>
                  <div className="flex gap-2">
                    {post.status === 'pending' || post.status === 'failed' || post.status === 'partial' ? (
                      <MaaButton variant="ghost" size="sm" onClick={() => act(post.id, 'publish')}>
                        {post.status === 'pending' ? 'Publish now' : 'Retry'}
                      </MaaButton>
                    ) : null}
                    {post.status === 'pending' ? (
                      <MaaButton variant="ghost" size="sm" onClick={() => act(post.id, 'cancel')}>Cancel</MaaButton>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[12px] text-maa-55">{loading ? 'Loading…' : 'Nothing is scheduled for this month.'}</p>
          )}
        </MaaCard>
      </div>
    </div>
  );
}
