'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { CheckCircle, ArrowRight, Activity, ExternalLink, Lock, Unlock, Info, Send, Calendar as CalendarIcon, BarChart2, X, Loader } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import Image from 'next/image';
import { supabase } from '@/lib/supabase';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

// ── Platform definitions with OAuth URLs ──
// REAL OAuth connections = direct to the provider's OAuth page
// SIMULATED = UI only (backend integration needed later)
// Providers that use the backend OAuth flow (redirect to backend auth-url endpoint)
const BACKEND_OAUTH_PROVIDERS = ['ga4', 'google_ads', 'youtube', 'google_search', 'tiktok', 'twitter', 'pinterest', 'hubspot', 'salesforce', 'zoho'];

const PLATFORMS = [
  {
    category: 'Advertising',
    items: [
      {
        id: 'meta_ads', name: 'Meta Ads', sub: 'Facebook & Instagram Ads', icon: '📘',
        color: '#1877F2', authType: 'oauth',
        authUrl: `https://www.facebook.com/v19.0/dialog/oauth?client_id=${process.env.NEXT_PUBLIC_FACEBOOK_APP_ID || '1537446044697971'}&redirect_uri=${encodeURIComponent(typeof window !== 'undefined' ? window.location.origin + '/auth/callback/meta' : '')}&scope=ads_management,ads_read,pages_read_engagement`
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
        id: 'instagram', name: 'Instagram', sub: 'Posts, Stories & Reels', icon: '📸',
        color: '#E1306C', authType: 'oauth',
        authUrl: `https://www.facebook.com/v19.0/dialog/oauth?client_id=${process.env.NEXT_PUBLIC_FACEBOOK_APP_ID || '1537446044697971'}&redirect_uri=${encodeURIComponent(typeof window !== 'undefined' ? window.location.origin + '/auth/callback/instagram' : '')}&scope=instagram_basic,instagram_content_publish,pages_show_list`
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
  authType: string; authUrl?: string; note?: string; backendProvider?: string;
};

function AuthBadge({ type }: { type: string }) {
  if (type === 'connected')    return <span className="text-[8px] font-bold uppercase tracking-widest text-green-400 bg-green-400/10 border border-green-400/30 px-2 py-0.5 rounded-full">Connected</span>;
  if (type === 'oauth')        return <span className="text-[8px] font-bold uppercase tracking-widest text-[#8B5CF6] bg-[#8B5CF6]/10 border border-[#8B5CF6]/30 px-2 py-0.5 rounded-full flex items-center gap-1"><Unlock size={8}/> OAuth</span>;
  if (type === 'api_key')      return <span className="text-[8px] font-bold uppercase tracking-widest text-amber-400 bg-amber-400/10 border border-amber-400/30 px-2 py-0.5 rounded-full flex items-center gap-1"><Lock size={8}/> API Key</span>;
  if (type === 'coming_soon')  return <span className="text-[8px] font-bold uppercase tracking-widest text-white/30 bg-white/5 border border-white/10 px-2 py-0.5 rounded-full">Soon</span>;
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
      const res = await fetch(`${BACKEND_URL}/api/oauth/google/status?user_id=${uid}`);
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
          const res = await fetch(`${BACKEND_URL}/api/oauth/${backendProvider}/auth-url`, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (res.ok) {
            const data = await res.json();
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
      const res = await fetch(`${BACKEND_URL}/api/integrations/api-key`, {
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

  return (
    <div className="relative min-h-screen w-full" style={{ fontFamily: "'Violet-Void', sans-serif" }}>

      {/* ✅ BG + Logo OUTSIDE transform */}
      <div className="fixed inset-0 -z-10 bg-cover bg-center"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/24.jpg')" }} />
      <div className="fixed inset-0 -z-10 bg-black/45" />

      <div className="fixed top-5 left-6 z-50 flex items-center gap-3">
        <div className="w-10 h-10 rounded-full overflow-hidden border border-white/30 shadow-lg">
          <Image src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo88.jpg"
            alt="MAA" width={40} height={40} className="object-cover" />
        </div>
        <div>
          <h2 className="text-sm font-black uppercase tracking-wider text-[#F8FAFC]">Marketing As Art</h2>
          <p className="text-[8px] font-mono text-[#C4B5FD] tracking-wide">Ecosystem Connect // Stage 04</p>
        </div>
      </div>

      {/* Scale wrapper */}
      <div className="relative w-full"
        style={{ transform: 'scale(0.78)', transformOrigin: 'top left', width: 'calc(100% / 0.78)', minHeight: 'calc(100vh / 0.78)' }}>

        <div className="relative z-10 flex flex-col min-h-screen px-12 pt-24 pb-10 gap-6">

          {/* Title */}
          <div className="text-center">
            <h1 className="text-5xl font-black tracking-[0.3em] text-[#F8FAFC]">ECOSYSTEM</h1>
            <p className="text-[#8B5CF6] text-xs tracking-[0.4em] mt-2 font-mono">CONNECT YOUR MARKETING TOOLS // STAGE 04</p>

            {/* OAuth status message */}
            {oauthMessage && (
              <div className={`mt-3 mx-auto max-w-md px-4 py-2 rounded-lg text-xs font-mono border ${
                oauthMessage.startsWith('✓')
                  ? 'bg-green-400/10 border-green-400/30 text-green-400'
                  : 'bg-red-400/10 border-red-400/30 text-red-400'
              }`}>
                {oauthMessage}
              </div>
            )}

            {/* Google OAuth status indicator */}
            {googleOAuthStatus === 'connected' && (
              <div className="mt-2 mx-auto max-w-md px-3 py-1.5 rounded-lg bg-green-400/10 border border-green-400/30 text-green-400 text-[10px] font-mono flex items-center justify-center gap-2">
                <CheckCircle size={10} /> Google Connected · Gmail · Sheets · Analytics · Calendar · YouTube · Search Console
              </div>
            )}

            <div className="flex items-center justify-center gap-6 mt-3">
              <span className="flex items-center gap-1.5 text-[10px] text-green-400 font-mono"><CheckCircle size={11}/> {connected.size} connected</span>
              <span className="flex items-center gap-1.5 text-[10px] text-[#8B5CF6] font-mono"><Unlock size={11}/> OAuth = real account link</span>
              <span className="flex items-center gap-1.5 text-[10px] text-amber-400 font-mono"><Lock size={11}/> API Key = enter your key</span>
              <span className="flex items-center gap-1.5 text-[10px] text-white/30 font-mono"><Info size={11}/> Soon = launching next sprint</span>
            </div>
          </div>

          <div className="flex gap-8 flex-1">

            {/* LEFT — Category tabs + grid */}
            <div className="flex-1 flex flex-col gap-4">

              {/* Category tabs */}
              <div className="flex gap-2 flex-wrap">
                {PLATFORMS.map(p => {
                  const connCount = p.items.filter(i => connected.has(i.id)).length;
                  return (
                    <button key={p.category} onClick={() => setActiveCategory(p.category)}
                      className={`px-5 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all ${
                        activeCategory === p.category
                          ? 'bg-[#8B5CF6] border-[#8B5CF6] text-white shadow-[0_0_15px_rgba(139,92,246,0.4)]'
                          : 'bg-white/10 border-white/20 text-[#C4B5FD] hover:border-[#8B5CF6]/50'
                      }`}>
                      {p.category}
                      {connCount > 0 && (
                        <span className="ml-2 bg-green-400/20 text-green-400 px-1.5 py-0.5 rounded-full text-[8px]">{connCount}</span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Platform tiles */}
              <div className="grid grid-cols-3 gap-4">
                {currentCategory?.items.map((platform) => {
                  const isConnected   = connected.has(platform.id);
                  const isComingSoon  = platform.authType === 'coming_soon';
                  const isApiKey      = platform.authType === 'api_key';
                  const showInput     = showApiInput === platform.id;

                  return (
                    <div key={platform.id} className="flex flex-col">
                      <div
                        onClick={() => !isComingSoon && handleConnect(platform)}
                        className={`relative flex items-center justify-between p-5 rounded-2xl border transition-all ${
                          isConnected
                            ? 'bg-[#8B5CF6]/15 border-[#8B5CF6] shadow-[0_0_12px_rgba(139,92,246,0.25)]'
                            : isComingSoon
                              ? 'bg-white/3 border-white/10 cursor-default opacity-60'
                              : 'bg-white/5 border-white/15 hover:border-[#8B5CF6]/50 hover:bg-white/10 cursor-pointer'
                        }`}>
                        <div className="flex items-center gap-3">
                          <span className="text-2xl">{platform.icon}</span>
                          <div>
                            <p className="text-xs font-black uppercase tracking-wide text-[#F8FAFC]">{platform.name}</p>
                            <p className="text-[9px] font-mono text-[#C4B5FD] mt-0.5">{platform.sub}</p>
                            <div className="mt-1.5"><AuthBadge type={platform.authType} /></div>
                          </div>
                        </div>
                        <div className="flex flex-col items-center gap-1">
                          <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all ${
                            isConnected ? 'bg-[#8B5CF6] border-[#8B5CF6]' : 'border-white/30'
                          }`}>
                            {isConnected && <CheckCircle size={14} className="text-white" />}
                          </div>
                          {isConnected && platform.authType !== 'connected' && (
                            <button onClick={e => { e.stopPropagation(); disconnect(platform.id); }}
                              className="text-[8px] text-white/30 hover:text-red-400 transition-colors font-mono">
                              disconnect
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Action buttons for connected platforms */}
                      {isConnected && !isComingSoon && (
                        <div className="flex gap-1 mt-1.5">
                          <button onClick={e => { e.stopPropagation(); setActionModal({type: 'post', platform}); setPostContent(''); setActionMessage(''); }}
                            className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg bg-[#8B5CF6]/20 border border-[#8B5CF6]/30 text-[#C4B5FD] text-[8px] font-black uppercase hover:bg-[#8B5CF6]/40 transition-all">
                            <Send size={8} /> Post
                          </button>
                          <button onClick={e => { e.stopPropagation(); setActionModal({type: 'schedule', platform}); setPostContent(''); setScheduleTime(''); setActionMessage(''); }}
                            className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg bg-blue-500/20 border border-blue-500/30 text-blue-300 text-[8px] font-black uppercase hover:bg-blue-500/40 transition-all">
                            <CalendarIcon size={8} /> Schedule
                          </button>
                          <button onClick={e => { e.stopPropagation(); setActionModal({type: 'analyze', platform}); handleAnalyze(platform); }}
                            className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg bg-green-500/20 border border-green-500/30 text-green-300 text-[8px] font-black uppercase hover:bg-green-500/40 transition-all">
                            <BarChart2 size={8} /> Analyze
                          </button>
                        </div>
                      )}

                      {/* API Key input — expands below tile */}
                      {isApiKey && showInput && (
                        <div className="bg-[#1a0020] border border-[#8B5CF6]/40 rounded-xl p-3 mt-1 flex gap-2">
                          <input
                            type="text"
                            placeholder={`Enter ${platform.name} API key...`}
                            value={apiKeys[platform.id] || ''}
                            onChange={e => setApiKeys(prev => ({ ...prev, [platform.id]: e.target.value }))}
                            className="flex-1 bg-white/5 border border-white/20 rounded-lg px-3 py-2 text-white text-[10px] outline-none font-mono placeholder:text-white/30"
                          />
                          <button onClick={() => saveApiKey(platform.id)}
                            className="bg-[#8B5CF6] text-white text-[9px] font-black uppercase px-3 rounded-lg hover:bg-[#7C3AED] transition-colors">
                            Save
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* RIGHT — Status + actions */}
            <div className="w-[280px] flex flex-col gap-4">

              {/* Connected list */}
              <div className="bg-white/5 border border-white/15 rounded-2xl p-6 flex-1 overflow-y-auto max-h-[420px]">
                <h3 className="text-sm font-black uppercase tracking-widest text-[#F8FAFC] mb-4 flex items-center gap-2">
                  <Activity size={16} className="text-[#8B5CF6]" /> Connected ({connected.size})
                </h3>
                {connectedItems.length === 0 ? (
                  <p className="text-xs text-[#C4B5FD] font-mono tracking-wider leading-relaxed opacity-60">
                    Click any platform to connect it to your AI system.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {connectedItems.map(p => (
                      <div key={p.id} className="flex items-center gap-3 text-[10px] font-mono text-[#C4B5FD] uppercase tracking-wider">
                        <span className="text-base">{p.icon}</span>
                        <span className="flex-1 text-[#F8FAFC]">{p.name}</span>
                        <CheckCircle size={12} className="text-[#8B5CF6]" />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Note */}
              <div className="bg-[#8B5CF6]/10 border border-[#8B5CF6]/20 rounded-xl p-4">
                <p className="text-[9px] text-[#C4B5FD] font-mono leading-relaxed">
                  <span className="text-[#8B5CF6] font-bold block mb-1">OAuth platforms</span>
                  Redirects to provider login. After you authorize, you're returned here automatically.
                </p>
                <p className="text-[9px] text-[#C4B5FD] font-mono leading-relaxed mt-2">
                  <span className="text-amber-400 font-bold block mb-1">API Key platforms</span>
                  Enter your key from the provider's developer settings. Keys are encrypted before storage.
                </p>
              </div>

              {/* Actions */}
              <div className="flex flex-col gap-3">
                <button onClick={() => router.push('/pending-review')}
                  disabled={connected.size === 0}
                  className={`w-full p-4 font-black uppercase text-[11px] tracking-[0.3em] flex items-center justify-between rounded-xl transition-all ${
                    connected.size > 0
                      ? 'bg-[#8B5CF6] text-white hover:bg-[#7C3AED] shadow-[0_0_20px_rgba(139,92,246,0.4)]'
                      : 'bg-white/10 text-white/30 cursor-not-allowed'
                  }`}>
                  <span>Launch War Room</span>
                  <ArrowRight size={16} />
                </button>
                <button onClick={() => router.push('/pending-review')}
                  className="w-full p-3 border border-white/20 text-[#C4B5FD]/60 font-black uppercase text-[10px] tracking-[0.3em] rounded-xl hover:text-white hover:border-white/40 transition-all text-center">
                  Skip for now
                </button>
              </div>

            </div>
          </div>
        </div>
      </div>

      {/* ── Post / Schedule / Analyze Modal ─────────────────────────────── */}
      {actionModal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setActionModal(null)} />
          <div className="relative bg-[#0D0118] border border-[#8B5CF6]/40 rounded-2xl p-6 w-[480px] max-w-[90vw] z-10 shadow-[0_0_40px_rgba(139,92,246,0.3)]">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-3">
                <span className="text-2xl">{actionModal.platform.icon}</span>
                <div>
                  <p className="text-sm font-black uppercase tracking-wide text-white">{actionModal.platform.name}</p>
                  <p className="text-[9px] font-mono text-[#8B5CF6] capitalize tracking-widest">{actionModal.type === 'analyze' ? 'Analytics Dashboard' : actionModal.type === 'schedule' ? 'Schedule Post' : 'Create Post'}</p>
                </div>
              </div>
              <button onClick={() => setActionModal(null)} className="text-white/30 hover:text-white transition-colors p-1">
                <X size={18} />
              </button>
            </div>

            {actionModal.type !== 'analyze' ? (
              <>
                <textarea
                  value={postContent}
                  onChange={e => setPostContent(e.target.value)}
                  placeholder={`Write your post for ${actionModal.platform.name}...`}
                  rows={4}
                  className="w-full bg-white/5 border border-white/20 rounded-xl px-4 py-3 text-white text-xs font-mono outline-none focus:border-[#8B5CF6]/60 resize-none placeholder:text-white/30 transition-colors"
                />
                <div className="flex items-center justify-between mt-2 text-[9px] text-white/30 font-mono">
                  <span>{postContent.length} chars</span>
                  <span>{actionModal.platform.name} · {actionModal.type}</span>
                </div>
                {actionModal.type === 'schedule' && (
                  <input
                    type="datetime-local"
                    value={scheduleTime}
                    onChange={e => setScheduleTime(e.target.value)}
                    min={new Date().toISOString().slice(0, 16)}
                    className="mt-3 w-full bg-white/5 border border-white/20 rounded-xl px-4 py-2.5 text-white text-xs font-mono outline-none focus:border-[#8B5CF6]/60 transition-colors"
                  />
                )}
                {actionMessage && (
                  <div className={`mt-3 px-3 py-2 rounded-lg text-[10px] font-mono border ${
                    actionMessage.startsWith('✓')
                      ? 'bg-green-400/10 text-green-400 border-green-400/20'
                      : 'bg-red-400/10 text-red-400 border-red-400/20'
                  }`}>{actionMessage}</div>
                )}
                <button
                  onClick={() => actionModal.type === 'schedule' ? handleSchedule(actionModal.platform) : handlePost(actionModal.platform)}
                  disabled={actionLoading || !postContent.trim() || (actionModal.type === 'schedule' && !scheduleTime)}
                  className="mt-4 w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-[#8B5CF6] text-white text-xs font-black uppercase tracking-wider disabled:opacity-40 hover:bg-[#7C3AED] transition-all">
                  {actionLoading
                    ? <><Loader size={14} className="animate-spin" /> Processing...</>
                    : actionModal.type === 'schedule'
                      ? <><CalendarIcon size={14} /> Schedule Post</>
                      : <><Send size={14} /> Publish Now</>
                  }
                </button>
              </>
            ) : (
              <div className="min-h-[160px] flex flex-col">
                {actionLoading ? (
                  <div className="flex-1 flex items-center justify-center gap-2 text-[#8B5CF6]">
                    <Loader size={16} className="animate-spin" />
                    <span className="text-xs font-mono">Fetching analytics...</span>
                  </div>
                ) : analyticsData ? (
                  <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                    {Object.entries(analyticsData).slice(0, 12).map(([k, v]) => (
                      <div key={k} className="flex justify-between items-center px-3 py-2 rounded-lg bg-white/5 border border-white/10">
                        <span className="text-[10px] font-mono text-[#C4B5FD] capitalize">{k.replace(/_/g, ' ')}</span>
                        <span className="text-[10px] font-black text-white">{String(v)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex-1 flex items-center justify-center text-center">
                    {actionMessage
                      ? <p className="text-xs font-mono text-red-400">{actionMessage}</p>
                      : <p className="text-xs font-mono text-white/30">No analytics data available yet.<br/>Connect your account to start tracking.</p>
                    }
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function EcosystemConnectPage() {
  return (
    <React.Suspense fallback={null}>
      <EcosystemConnectContent />
    </React.Suspense>
  );
}