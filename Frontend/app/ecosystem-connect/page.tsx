'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { CheckCircle, ArrowRight, Activity, Lock, Unlock, Info, Send, Calendar as CalendarIcon, BarChart2, X, Loader } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import {
  MaaButton,
  MaaCard,
  MaaField,
  ScreenHeader,
  FigureNote,
  NotComputed,
} from '@/components/maa';
import { authedFetch } from '@/lib/api/authedFetch';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

// ── Platform definitions with OAuth URLs ──
// REAL OAuth connections = direct to the provider's OAuth page
// SIMULATED = UI only (backend integration needed later)
// Providers that use the backend OAuth flow (redirect to backend auth-url endpoint)
const BACKEND_OAUTH_PROVIDERS = ['ga4', 'google_ads', 'youtube', 'google_search', 'tiktok', 'twitter', 'pinterest', 'hubspot', 'salesforce', 'zoho', 'meta'];

const PLATFORMS = [
  {
    category: 'Advertising',
    items: [
      {
        // Routed through the backend OAuth flow (/api/oauth/meta/*), same as
        // every other provider. The previous client-side dialog URL pointed at
        // /auth/callback/meta, a route that does not exist in this app, so the
        // authorization code was always discarded.
        id: 'meta_ads', name: 'Meta Ads', sub: 'Facebook & Instagram Ads', icon: '📘',
        color: '#1877F2', authType: 'oauth', backendProvider: 'meta', oauthSurface: 'ads',
      },
      {
        id: 'google_ads', name: 'Google Ads', sub: 'Search & Display', icon: '🔍',
        color: '#4285F4', authType: 'oauth', backendProvider: 'google',
      },
      { id: 'tiktok_ads',   name: 'TikTok Ads',   sub: 'Short-form Video Ads', icon: '🎵', color: '#010101', authType: 'coming_soon' },
      { id: 'snapchat_ads', name: 'Snapchat Ads',  sub: 'Story & Discover Ads', icon: '👻', color: '#FFFC00', authType: 'coming_soon' },
      {
        id: 'linkedin_ads', name: 'LinkedIn Ads', sub: 'B2B Sponsored Content', icon: '💼',
        color: '#0A66C2', authType: 'oauth',
        authUrl: `https://www.linkedin.com/oauth/v2/authorization?response_type=code&client_id=${process.env.NEXT_PUBLIC_LINKEDIN_CLIENT_ID || ''}&redirect_uri=${encodeURIComponent(typeof window !== 'undefined' ? window.location.origin + '/auth/callback/linkedin' : '')}&scope=r_ads,rw_ads`
      },
      { id: 'twitter_ads', name: 'X / Twitter Ads', sub: 'Promoted Tweets', icon: '🐦', color: '#1D9BF0', authType: 'coming_soon' },
    ]
  },
  {
    category: 'Social Channels',
    items: [
      {
        // Instagram API use case added to the Meta app on 2026-08-29 with the
        // Facebook-login permission set, so this connect is live.
        id: 'instagram', name: 'Instagram', sub: 'Posts, Stories & Reels', icon: '📸',
        color: '#E4405F', authType: 'oauth', backendProvider: 'meta', oauthSurface: 'instagram',
      },
      {
        // Facebook Pages: posting and engagement on the Page itself, separate
        // from the Meta Ads tile which covers ad accounts.
        id: 'facebook', name: 'Facebook', sub: 'Pages, Posts & Engagement', icon: '📘',
        color: '#1877F2', authType: 'oauth', backendProvider: 'meta', oauthSurface: 'facebook',
      },
      {
        id: 'tiktok', name: 'TikTok', sub: 'Short-form Video', icon: '🎵',
        color: '#69C9D0', authType: 'oauth', backendProvider: 'tiktok',
      },
      {
        id: 'facebook', name: 'Facebook', sub: 'Pages & Groups', icon: '👍',
        color: '#1877F2', authType: 'connected',
        note: 'Connected via access token'
      },
      {
        id: 'youtube', name: 'YouTube', sub: 'Video & Shorts', icon: '▶️',
        color: '#FF0000', authType: 'oauth', backendProvider: 'google',
      },
      {
        id: 'linkedin', name: 'LinkedIn', sub: 'Professional Network', icon: '💼',
        color: '#0A66C2', authType: 'connected',
        note: 'Connected via access token'
      },
      {
        id: 'twitter', name: 'X / Twitter', sub: 'Tweets & Spaces', icon: '🐦',
        color: '#1D9BF0', authType: 'oauth', backendProvider: 'twitter',
      },
      {
        id: 'pinterest', name: 'Pinterest', sub: 'Visual Discovery', icon: '📌',
        color: '#E60023', authType: 'oauth', backendProvider: 'pinterest',
      },
    ]
  },
  {
    category: 'E-Commerce',
    items: [
      { id: 'shopify',     name: 'Shopify',         sub: 'Online Store',     icon: '🛍️', color: '#96BF48', authType: 'api_key' },
      { id: 'woocommerce', name: 'WooCommerce',      sub: 'WordPress Store',  icon: '🛒', color: '#7F54B3', authType: 'api_key' },
      { id: 'amazon',      name: 'Amazon',           sub: 'Marketplace',      icon: '📦', color: '#FF9900', authType: 'coming_soon' },
      { id: 'noon',        name: 'Noon',             sub: 'MENA Marketplace', icon: '🟡', color: '#F5DF4D', authType: 'coming_soon' },
    ]
  },
  {
    category: 'Analytics & SEO',
    items: [
      {
        id: 'ga4', name: 'Google Analytics 4', sub: 'Website Traffic', icon: '📊',
        color: '#E37400', authType: 'oauth', backendProvider: 'google',
      },
      { id: 'semrush',       name: 'SEMrush',              sub: 'SEO & Keywords',      icon: '🔎', color: '#FF642D', authType: 'api_key' },
      { id: 'meta_pixel',    name: 'Meta Pixel',           sub: 'Conversion Tracking', icon: '🎯', color: '#1877F2', authType: 'api_key' },
      { id: 'hotjar',        name: 'Hotjar',               sub: 'Heatmaps',            icon: '🔥', color: '#FF3C00', authType: 'api_key' },
      {
        id: 'google_search', name: 'Google Search Console', sub: 'SEO Performance', icon: '🌐',
        color: '#4285F4', authType: 'oauth', backendProvider: 'google',
      },
    ]
  },
  {
    category: 'CRM & Email',
    items: [
      { id: 'hubspot',    name: 'HubSpot',    sub: 'CRM & Marketing Hub', icon: '🧲', color: '#FF7A59', authType: 'api_key' },
      { id: 'mailchimp',  name: 'Mailchimp',  sub: 'Email Campaigns',     icon: '✉️', color: '#FFE01B', authType: 'api_key' },
      { id: 'klaviyo',    name: 'Klaviyo',    sub: 'Email & SMS',         icon: '📧', color: '#1F1F1F', authType: 'api_key' },
      {
        id: 'salesforce', name: 'Salesforce', sub: 'Enterprise CRM',      icon: '☁️',
        color: '#00A1E0', authType: 'oauth', backendProvider: 'salesforce',
      },
      {
        id: 'zoho', name: 'Zoho CRM', sub: 'CRM Platform', icon: '🔷',
        color: '#E42527', authType: 'oauth', backendProvider: 'zoho',
      },
    ]
  },
  {
    category: 'Messaging',
    items: [
      {
        id: 'whatsapp', name: 'WhatsApp Business', sub: 'Customer Conversations & Nurture', icon: '💬',
        color: '#25D366', authType: 'connected',
        note: 'Connected via WABA token · WABA 1883731068950523',
      },
      { id: 'sms',     name: 'SMS',             sub: 'Text Marketing',  icon: '📱', color: '#6366F1', authType: 'coming_soon' },
      { id: 'telegram', name: 'Telegram',        sub: 'Bot & Broadcasts', icon: '✈️', color: '#2AABEE', authType: 'coming_soon' },
    ]
  },
];

type Platform = {
  id: string; name: string; sub: string; icon: string; color: string;
  authType: string; authUrl?: string; note?: string; backendProvider?: string; oauthSurface?: string;
};

function AuthBadge({ type }: { type: string }) {
  const base = 'inline-flex items-center gap-1 rounded-maa-chip border px-2 py-[3px] font-mono text-[9px] uppercase leading-none tracking-[0.14em]';
  if (type === 'connected')   return <span className={`${base} border-maa-success text-maa-success`}>Connected</span>;
  if (type === 'oauth')       return <span className={`${base} border-maa-accent text-maa-accent-label`}><Unlock size={8} aria-hidden="true" /> OAuth</span>;
  if (type === 'api_key')     return <span className={`${base} border-maa-accent text-maa-accent-label`}><Lock size={8} aria-hidden="true" /> API key</span>;
  if (type === 'coming_soon') return <span className={`${base} border-dashed border-maa text-maa-38`}>Roadmap</span>;
  return null;
}

function EcosystemConnectContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Audit closure fix (2026-08-17): 'facebook' and 'linkedin' here are the
  // Ads-popup integrations (redirect_uri /auth/callback/meta and
  // /auth/callback/linkedin) — neither callback route exists anywhere in
  // this app, so the OAuth code is never captured/exchanged and there is
  // no real connection behind either, ever. Previously both were
  // hardcoded as pre-connected on page load, which lied to the user.
  // 'whatsapp' stays pre-connected: it's a real static long-lived bearer
  // token configured server-side (not a per-user OAuth grant), so
  // "connected" here reflects genuine server config, not a fabricated
  // per-user state.
  const [connected, setConnected]           = useState<Set<string>>(new Set(['whatsapp'])); // pre-connected from server-side static token only
  const [activeCategory, setActiveCategory] = useState('Advertising');
  const [apiKeys, setApiKeys]               = useState<Record<string, string>>({});
  const [showApiInput, setShowApiInput]     = useState<string | null>(null);
  const [googleOAuthStatus, setGoogleOAuthStatus] = useState<'loading'|'connected'|'disconnected'>('loading');
  const [oauthMessage, setOauthMessage]     = useState<string | null>(null);

  // ── Authoritative identity (reconciled 2026-08-17) ─────────────────────
  // Previously this page derived user_id from localStorage.getItem('maa_user_id')
  // with an 'anonymous' fallback, which lets the client dictate whose data is
  // read/written. Identity must come only from the verified Supabase session.
  const [userId, setUserId] = useState<string | null>(null);
  const [userLoading, setUserLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (cancelled) return;
      setUserId(user?.id ?? null);
      setUserLoading(false);
    });
    return () => { cancelled = true; };
  }, []);

  // ── Post / Schedule / Analyze state ──────────────────────────────────────
  const [actionModal, setActionModal] = useState<{type: 'post'|'schedule'|'analyze'; platform: Platform} | null>(null);
  const [postContent, setPostContent] = useState('');
  const [scheduleTime, setScheduleTime] = useState('');
  const [analyticsData, setAnalyticsData] = useState<Record<string, unknown> | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState('');

  // ── Load Google OAuth status from backend on mount ────────────────────
  const loadGoogleOAuthStatus = useCallback(async (uid: string | null) => {
    if (!uid) { setGoogleOAuthStatus('disconnected'); return; }
    try {
      const res = await authedFetch(`${BACKEND_URL}/api/oauth/google/status?user_id=${uid}`);
      if (res.ok) {
        const data = await res.json();
        if (data.connected) {
          setGoogleOAuthStatus('connected');
          setConnected(prev => new Set([...prev, 'ga4', 'google_ads', 'youtube', 'google_search']));
        } else {
          setGoogleOAuthStatus('disconnected');
        }
      }
    } catch {
      setGoogleOAuthStatus('disconnected');
    }
  }, []);

  // ── Handle OAuth callback result via URL params ────────────────────────
  useEffect(() => {
    const oauthSuccess = searchParams?.get('oauth_success');
    const oauthError   = searchParams?.get('oauth_error');

    if (oauthSuccess === 'google') {
      setGoogleOAuthStatus('connected');
      setConnected(prev => new Set([...prev, 'ga4', 'google_ads', 'youtube', 'google_search']));
      setOauthMessage('✓ Google account connected — Analytics, Ads, YouTube & Search Console active');
    } else if (oauthSuccess === 'tiktok') {
      setConnected(prev => new Set([...prev, 'tiktok']));
      setOauthMessage('✓ TikTok account connected successfully');
    } else if (oauthSuccess === 'twitter') {
      setConnected(prev => new Set([...prev, 'twitter']));
      setOauthMessage('✓ X / Twitter account connected successfully');
    } else if (oauthSuccess === 'pinterest') {
      setConnected(prev => new Set([...prev, 'pinterest']));
      setOauthMessage('✓ Pinterest account connected successfully');
    } else if (oauthSuccess === 'salesforce') {
      setConnected(prev => new Set([...prev, 'salesforce']));
      setOauthMessage('✓ Salesforce connected successfully');
    } else if (oauthSuccess === 'zoho') {
      setConnected(prev => new Set([...prev, 'zoho']));
      setOauthMessage('✓ Zoho CRM connected successfully');
    } else if (oauthSuccess === 'hubspot') {
      setConnected(prev => new Set([...prev, 'hubspot']));
      setOauthMessage('✓ HubSpot connected successfully');
    } else if (oauthError) {
      setOauthMessage(`⚠ OAuth error: ${oauthError.replace(/_/g, ' ')}`);
    }

    loadGoogleOAuthStatus(userId);
  }, [searchParams, loadGoogleOAuthStatus, userId]);

  const currentCategory = PLATFORMS.find(p => p.category === activeCategory);

  // Audit fix (2026-08-17): these three handlers previously called
  // /api/posts/create, /api/posts/schedule, and /api/analytics/{platform.id}
  // — none of which exist anywhere in Backend/main.py (confirmed via the
  // contract audit: full grep of every @app.* route decorator). Every
  // click on Post/Schedule/View Analytics always 404'd and only ever
  // surfaced a generic "Post failed"/"Network error" message, which reads
  // to the user as a transient failure rather than a feature that was
  // never wired up server-side. Per audit directive rule 4 (never fabricate
  // an unverified integration), a real backend implementation is NOT added
  // here — that would mean guessing at a post-scheduling/analytics API
  // contract with no existing pattern to follow, the same failure mode as
  // the historical /api/orchestrate incident. Instead these now short-circuit
  // with an honest "not available yet" message so the UI doesn't lie about
  // what happened. Flagged in FINAL-AUDIT-REPORT.md: implement
  // POST /api/posts/create, POST /api/posts/schedule, and
  // GET /api/analytics/{platform_id} server-side, or remove these UI
  // actions if post-scheduling/per-platform-analytics is out of MVP scope.
  const handlePost = async (platform: Platform) => {
    if (!postContent.trim()) return;
    if (!userId) { setActionMessage('✗ Your session has expired. Please sign in again.'); return; }
    setActionLoading(true);
    setActionMessage(`✗ Posting to ${platform.name} is not available yet — this feature is still being built.`);
    setActionLoading(false);
  };

  const handleSchedule = async (platform: Platform) => {
    if (!postContent.trim() || !scheduleTime) return;
    if (!userId) { setActionMessage('✗ Your session has expired. Please sign in again.'); return; }
    setActionLoading(true);
    setActionMessage(`✗ Scheduling for ${platform.name} is not available yet — this feature is still being built.`);
    setActionLoading(false);
  };

  const handleAnalyze = async (platform: Platform) => {
    if (!userId) { setActionMessage('✗ Your session has expired. Please sign in again.'); return; }
    setActionLoading(true);
    setAnalyticsData(null);
    setActionMessage(`✗ Per-platform analytics for ${platform.name} is not available yet — this feature is still being built.`);
    setActionLoading(false);
  };

  const handleConnect = async (platform: Platform) => {
    if (platform.authType === 'connected') return;
    if (platform.authType === 'coming_soon') return;
    if (!userId) { setOauthMessage('⚠ Your session has expired. Please sign in again.'); return; }

    if (platform.authType === 'oauth') {
      // Platforms that use a backend /api/oauth/{provider}/auth-url endpoint.
      // Audit fix (2026-08-17): every /api/oauth/{provider}/auth-url route
      // requires Depends(get_current_user) (a verified Supabase bearer
      // token) — the client-supplied ?user_id= query param was removed
      // from all of them during the Phase 15 route-identity fixes. This
      // call was never updated to match and would 401 on every click. Now
      // pulls the real session token, same pattern as kpi-matrix/page.tsx
      // and strategy-engine/page.tsx.
      const backendProvider = platform.backendProvider;
      if (backendProvider) {
        try {
          const { data: sessionData } = await supabase.auth.getSession();
          const accessToken = sessionData.session?.access_token;
          if (!accessToken) {
            setOauthMessage('⚠ Your session has expired. Please sign in again.');
            return;
          }
          const surfaceQuery = platform.oauthSurface ? `?surface=${encodeURIComponent(platform.oauthSurface)}` : '';
          const res = await fetch(`${BACKEND_URL}/api/oauth/${backendProvider}/auth-url${surfaceQuery}`, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (res.ok) {
            const data = await res.json();
            /* eslint-disable-next-line react-hooks/immutability --
               External navigation. This leaves the Next app entirely (OAuth provider /
               hosted checkout), so useRouter().push() cannot be used — it only handles
               internal routes. Assigning window.location.href is the correct API here;
               the react-hooks/immutability rule is over-firing on a browser global. */
            window.location.href = data.auth_url;
            return;
          } else {
            const err = await res.json().catch(() => ({}));
            setOauthMessage(`⚠ ${platform.name}: ${err.detail || 'OAuth not configured yet'}`);
            return;
          }
        } catch {
          setOauthMessage(`⚠ Could not reach backend for ${platform.name}`);
          return;
        }
      }

      // Direct OAuth (Meta Ads, LinkedIn Ads): opens a real provider OAuth
      // popup, but no backend callback route exists to receive/exchange
      // the authorization code (confirmed: no /auth/callback/meta,
      // /auth/callback/instagram, or /auth/callback/linkedin route in
      // this app). Audit closure fix (2026-08-17): previously marked the
      // platform "connected" immediately on window.open(), regardless of
      // whether the user completed anything in the popup — a false
      // connected state with nothing behind it. Per directive rule 4
      // (never fabricate an unverified integration), this now opens the
      // popup (so the UI affordance still exists and isn't silently
      // removed) but does not claim a connection, since none is actually
      // established.
      if (platform.authUrl) {
        window.open(platform.authUrl, '_blank', 'width=600,height=700,scrollbars=yes');
        setOauthMessage(
          `⚠ ${platform.name} connect is not fully wired up yet — the authorization popup opens, but this app cannot yet receive and confirm the result. Treat this as not connected until that's built.`
        );
        return;
      }
    }

    if (platform.authType === 'api_key') {
      setShowApiInput(showApiInput === platform.id ? null : platform.id);
      return;
    }
  };

  const saveApiKey = async (id: string) => {
    const key = apiKeys[id]?.trim();
    if (!key) return;
    if (!userId) { setActionMessage('✗ Your session has expired. Please sign in again.'); return; }
    // Persist to backend.
    // Audit fix (2026-08-17): previously marked the platform as
    // "connected" and closed the input regardless of whether the fetch
    // succeeded — fetch() does not throw on 4xx/5xx, and even the catch
    // block's comment said "store locally anyway", so a failed save
    // still showed a false "connected" state with nothing actually
    // persisted server-side. Now only marks connected on a genuine
    // res.ok, and surfaces an error message + keeps the input open on
    // failure so the user can retry.
    try {
      const res = await authedFetch(`${BACKEND_URL}/api/integrations/api-key`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: id, api_key: key, user_id: userId }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setActionMessage(`✗ Failed to save API key: ${err.detail || res.statusText}`);
        return;
      }
    } catch {
      setActionMessage('✗ Could not reach backend to save API key. Please try again.');
      return;
    }
    setConnected(prev => new Set([...prev, id]));
    setShowApiInput(null);
  };

  const disconnect = (id: string) => {
    setConnected(prev => { const n = new Set(prev); n.delete(id); return n; });
  };

  const connectedItems = PLATFORMS.flatMap(cat => cat.items).filter(p => connected.has(p.id));


  // Design §03 tile state, derived only from real app state — never hardcoded.
  const tileState = (platform: Platform): 'connected' | 'connect' | 'roadmap' =>
    connected.has(platform.id)
      ? 'connected'
      : platform.authType === 'coming_soon'
        ? 'roadmap'
        : 'connect';

  return (
    <main className="min-h-screen bg-maa-bg px-6 py-10 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-8">

        <ScreenHeader
          system="ECOSYSTEM CONNECT"
          route="/ecosystem-connect"
          title="Connect your marketing ecosystem"
          status={{ text: 'ONBOARDING STAGE 05', tone: 'neutral' }}
        />

        {/* OAuth status message — preserved verbatim from the pre-migration screen */}
        {oauthMessage && (
          <div
            role="status"
            className={`rounded-maa-card border px-4 py-3 font-mono text-[11px] leading-relaxed ${
              oauthMessage.startsWith('✓')
                ? 'border-maa-success bg-[rgba(74,168,110,0.10)] text-maa-success'
                : 'border-maa-warning bg-[rgba(224,138,74,0.10)] text-maa-warning'
            }`}
          >
            {oauthMessage}
          </div>
        )}

        {/* Google OAuth status indicator — preserved */}
        {googleOAuthStatus === 'connected' && (
          <div className="flex items-center gap-2 rounded-maa-card border border-maa-success bg-[rgba(74,168,110,0.08)] px-4 py-2.5 font-mono text-[10px] uppercase tracking-[0.14em] text-maa-success">
            <CheckCircle size={11} aria-hidden="true" />
            Google connected · Gmail · Sheets · Analytics · Calendar · YouTube · Search Console
          </div>
        )}

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 font-mono text-[10px] uppercase tracking-[0.14em]">
          <span className="flex items-center gap-1.5 text-maa-success"><CheckCircle size={11} aria-hidden="true" /> {connected.size} connected</span>
          <span className="flex items-center gap-1.5 text-maa-accent-label"><Unlock size={11} aria-hidden="true" /> OAuth = real account link</span>
          <span className="flex items-center gap-1.5 text-maa-accent-label"><Lock size={11} aria-hidden="true" /> API key = enter your key</span>
          <span className="flex items-center gap-1.5 text-maa-38"><Info size={11} aria-hidden="true" /> Roadmap = launching next sprint</span>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,320px)] gap-8 maa-lg:grid-cols-1">

          {/* ───────────── LEFT: category tabs + integration grid ───────────── */}
          <section className="flex flex-col gap-5">

            <div role="tablist" aria-label="Integration categories" className="flex flex-wrap gap-2">
              {PLATFORMS.map(p => {
                const connCount = p.items.filter(i => connected.has(i.id)).length;
                const active = activeCategory === p.category;
                return (
                  <button
                    key={p.category}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveCategory(p.category)}
                    className={`maa-focus rounded-maa-chip border px-4 py-2 font-mono text-[10px] uppercase tracking-[0.14em] transition-colors ${
                      active
                        ? 'maa-on border-maa-accent bg-[rgba(232,176,75,0.16)] text-maa-accent-label'
                        : 'border-maa text-maa-55 hover:text-maa-72'
                    }`}
                  >
                    {p.category}
                    {connCount > 0 && (
                      <span className="ml-2 rounded-maa-chip bg-[rgba(74,168,110,0.16)] px-1.5 py-0.5 text-[9px] text-maa-success">
                        {connCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-4 maa-lg:grid-cols-2 maa-sm:grid-cols-1">
              {currentCategory?.items.map((platform) => {
                const state         = tileState(platform);
                const isConnected   = state === 'connected';
                const isComingSoon  = platform.authType === 'coming_soon';
                const isApiKey      = platform.authType === 'api_key';
                const showInput     = showApiInput === platform.id;

                return (
                  <div key={platform.id} className="flex flex-col gap-1.5">
                    <div
                      className={`rounded-maa-card border p-5 transition-colors ${
                        isConnected
                          ? 'border-maa-accent bg-[rgba(232,176,75,0.06)]'
                          : isComingSoon
                            ? 'border-dashed border-maa opacity-60'
                            : 'maa-lift border-maa bg-[rgba(255,255,255,0.02)]'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={isComingSoon}
                        onClick={() => !isComingSoon && handleConnect(platform)}
                        className="maa-focus flex w-full items-start justify-between gap-3 text-left disabled:cursor-default"
                      >
                        <span className="flex items-start gap-3">
                          <span className="text-2xl" aria-hidden="true">{platform.icon}</span>
                          <span className="block">
                            <span className="block font-sora text-[13px] text-white">{platform.name}</span>
                            <span className="mt-0.5 block font-mono text-[10px] text-maa-45">{platform.sub}</span>
                            <span className="mt-2 block"><AuthBadge type={platform.authType} /></span>
                          </span>
                        </span>
                        <span
                          className={`font-mono text-[9px] uppercase tracking-[0.14em] ${
                            isConnected ? 'text-maa-success' : isComingSoon ? 'text-maa-38' : 'text-maa-accent-label'
                          }`}
                        >
                          {isConnected ? 'Connected' : isComingSoon ? 'Roadmap' : 'Connect'}
                        </span>
                      </button>

                      {isConnected && platform.authType !== 'connected' && (
                        <div className="mt-3 flex justify-end">
                          <button
                            type="button"
                            onClick={() => disconnect(platform.id)}
                            aria-label={`Disconnect ${platform.name}`}
                            className="maa-focus font-mono text-[9px] uppercase tracking-[0.14em] text-maa-38 transition-colors hover:text-maa-warning"
                          >
                            Disconnect
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Action buttons for connected platforms — behaviour unchanged */}
                    {isConnected && !isComingSoon && (
                      <div className="flex gap-1.5">
                        <MaaButton
                          variant="ghost"
                          size="sm"
                          className="flex-1"
                          onClick={() => { setActionModal({ type: 'post', platform }); setPostContent(''); setActionMessage(''); }}
                        >
                          <Send size={10} aria-hidden="true" /> Post
                        </MaaButton>
                        <MaaButton
                          variant="ghost"
                          size="sm"
                          className="flex-1"
                          onClick={() => { setActionModal({ type: 'schedule', platform }); setPostContent(''); setScheduleTime(''); setActionMessage(''); }}
                        >
                          <CalendarIcon size={10} aria-hidden="true" /> Schedule
                        </MaaButton>
                        <MaaButton
                          variant="ghost"
                          size="sm"
                          className="flex-1"
                          onClick={() => { setActionModal({ type: 'analyze', platform }); handleAnalyze(platform); }}
                        >
                          <BarChart2 size={10} aria-hidden="true" /> Analyze
                        </MaaButton>
                      </div>
                    )}

                    {/* API key input — identical wiring, now a real labelled field */}
                    {isApiKey && showInput && (
                      <div className="rounded-maa-card border border-maa-accent bg-[rgba(232,176,75,0.05)] p-4">
                        <MaaField
                          label={`${platform.name} API key`}
                          type="text"
                          placeholder={`Enter ${platform.name} API key...`}
                          value={apiKeys[platform.id] || ''}
                          onChange={e => setApiKeys(prev => ({ ...prev, [platform.id]: e.target.value }))}
                          hint="Stored server-side and encrypted before storage."
                        />
                        <MaaButton
                          size="sm"
                          className="mt-3 w-full"
                          onClick={() => saveApiKey(platform.id)}
                        >
                          Save key
                        </MaaButton>
                        {actionMessage && !actionModal && (
                          <p role="alert" className="mt-2 font-mono text-[10px] leading-relaxed text-maa-warning">
                            {actionMessage}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* ───────────── RIGHT: connected list, notes, actions ───────────── */}
          <aside className="flex flex-col gap-5">

            <MaaCard as="section" className="max-h-[440px] overflow-y-auto">
              <h2 className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55">
                <Activity size={13} aria-hidden="true" className="text-maa-accent-label" />
                Connected ({connected.size})
              </h2>
              {connectedItems.length === 0 ? (
                <p className="mt-4 text-[12px] leading-relaxed text-maa-45">
                  Select any platform to connect it to your marketing system.
                </p>
              ) : (
                <ul className="mt-4 flex flex-col gap-2.5">
                  {connectedItems.map(p => (
                    <li key={p.id} className="flex items-center gap-3 font-mono text-[11px] text-maa-72">
                      <span className="text-base" aria-hidden="true">{p.icon}</span>
                      <span className="flex-1 text-white">{p.name}</span>
                      <CheckCircle size={12} aria-hidden="true" className="text-maa-success" />
                    </li>
                  ))}
                </ul>
              )}
            </MaaCard>

            {/* §03 ingestion sparkline ("4 SOURCES STREAMING") is intentionally
                NOT rendered: there is no backend feed behind it, and inventing
                a stream rate would be fabricated telemetry. The normalisation
                note below is design copy with no backend behind it either, so
                it carries a FigureNote. */}
            <MaaCard as="section">
              <h2 className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-accent-label">
                Signal normalisation
              </h2>
              <p className="mt-2 text-[12px] leading-relaxed text-maa-55">
                Design intent: many platform formats reduced to one signal schema. No
                normalisation pipeline reports to this screen yet, so no count is shown.
              </p>
              <div className="mt-3"><FigureNote kind="not-connected" prefix="INGESTION" /></div>
            </MaaCard>

            <MaaCard as="section">
              <h2 className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-accent-label">
                OAuth platforms
              </h2>
              <p className="mt-2 text-[12px] leading-relaxed text-maa-55">
                Redirects to the provider login. After you authorize, you&apos;re returned here
                automatically.
              </p>
              <h3 className="mt-4 font-mono text-[10px] uppercase tracking-[0.16em] text-maa-accent-label">
                API key platforms
              </h3>
              <p className="mt-2 text-[12px] leading-relaxed text-maa-55">
                Enter your key from the provider&apos;s developer settings. Keys are encrypted
                before storage.
              </p>
            </MaaCard>

            <div className="flex flex-col gap-3">
              <MaaButton
                onClick={() => router.push('/initialize')}
                disabled={connected.size === 0}
                className="w-full justify-between"
              >
                <span>Build my intelligence profile</span>
                <ArrowRight size={15} aria-hidden="true" />
              </MaaButton>
              <MaaButton variant="ghost" onClick={() => router.push('/initialize')} className="w-full">
                Skip for now
              </MaaButton>
              <MaaButton variant="ghost" href="/swot-workspace" className="w-full">
                Back
              </MaaButton>
            </div>
          </aside>
        </div>
      </div>

      {/* ── Post / Schedule / Analyze modal ─────────────────────────────── */}
      {actionModal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center px-4">
          <div
            className="absolute inset-0 bg-black/75 backdrop-blur-sm"
            onClick={() => setActionModal(null)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${actionModal.platform.name} ${actionModal.type}`}
            className="relative z-10 w-[480px] max-w-full rounded-maa-card border border-maa bg-maa-panel p-6"
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="text-2xl" aria-hidden="true">{actionModal.platform.icon}</span>
                <div>
                  <p className="font-sora text-[14px] text-white">{actionModal.platform.name}</p>
                  <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.14em] text-maa-accent-label">
                    {actionModal.type === 'analyze' ? 'Analytics' : actionModal.type === 'schedule' ? 'Schedule post' : 'Create post'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActionModal(null)}
                aria-label="Close dialog"
                className="maa-focus p-1 text-maa-38 transition-colors hover:text-white"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            {actionModal.type !== 'analyze' ? (
              <>
                <label htmlFor="maa-post-content" className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55">
                  Post content
                </label>
                <textarea
                  id="maa-post-content"
                  value={postContent}
                  onChange={e => setPostContent(e.target.value)}
                  placeholder={`Write your post for ${actionModal.platform.name}...`}
                  rows={4}
                  className="maa-field mt-2 w-full resize-none px-3.5 py-3 text-sm outline-none"
                />
                <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-maa-38">
                  <span>{postContent.length} chars</span>
                  <span>{actionModal.platform.name} · {actionModal.type}</span>
                </div>
                {actionModal.type === 'schedule' && (
                  <div className="mt-3">
                    <MaaField
                      label="Scheduled time"
                      type="datetime-local"
                      value={scheduleTime}
                      onChange={e => setScheduleTime(e.target.value)}
                      min={new Date().toISOString().slice(0, 16)}
                    />
                  </div>
                )}
                {actionMessage && (
                  <div
                    role="alert"
                    className={`mt-3 rounded-maa-control border px-3 py-2 font-mono text-[10px] leading-relaxed ${
                      actionMessage.startsWith('✓')
                        ? 'border-maa-success bg-[rgba(74,168,110,0.10)] text-maa-success'
                        : 'border-maa-warning bg-[rgba(224,138,74,0.10)] text-maa-warning'
                    }`}
                  >
                    {actionMessage}
                  </div>
                )}
                <MaaButton
                  className="mt-4 w-full"
                  onClick={() => actionModal.type === 'schedule' ? handleSchedule(actionModal.platform) : handlePost(actionModal.platform)}
                  disabled={actionLoading || !postContent.trim() || (actionModal.type === 'schedule' && !scheduleTime)}
                >
                  {actionLoading
                    ? <><Loader size={14} aria-hidden="true" className="animate-spin" /> Processing...</>
                    : actionModal.type === 'schedule'
                      ? <><CalendarIcon size={14} aria-hidden="true" /> Schedule post</>
                      : <><Send size={14} aria-hidden="true" /> Publish now</>
                  }
                </MaaButton>
              </>
            ) : (
              <div className="flex min-h-[160px] flex-col">
                {actionLoading ? (
                  <div className="flex flex-1 items-center justify-center gap-2 text-maa-accent-label">
                    <Loader size={16} aria-hidden="true" className="animate-spin" />
                    <span className="font-mono text-[11px]">Fetching analytics...</span>
                  </div>
                ) : analyticsData ? (
                  <div className="max-h-[300px] space-y-2 overflow-y-auto pr-1">
                    {Object.entries(analyticsData).slice(0, 12).map(([k, v]) => (
                      <div key={k} className="flex items-center justify-between rounded-maa-control border border-maa px-3 py-2">
                        <span className="font-mono text-[11px] capitalize text-maa-55">{k.replace(/_/g, ' ')}</span>
                        <span className="font-sora text-[12px] text-white">{String(v)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
                    {actionMessage
                      ? <p role="alert" className="font-mono text-[11px] leading-relaxed text-maa-warning">{actionMessage}</p>
                      : <>
                          <p className="font-sora text-[22px] text-maa-38"><NotComputed /></p>
                          <FigureNote kind="not-computed" />
                        </>
                    }
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

export default function EcosystemConnectPage() {
  return (
    <React.Suspense fallback={null}>
      <EcosystemConnectContent />
    </React.Suspense>
  );
}
