'use client';
import React, { useState, useEffect, useCallback } from 'react';
import { CheckCircle, ArrowRight, Activity, Lock, Unlock, Info, Send, Calendar as CalendarIcon, BarChart2, X, Loader } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { markStepComplete } from '@/lib/onboarding';
import { WAITING_PATH, afterOnboarding } from '@/lib/review';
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
// NOTE (2026-08-29): a BACKEND_OAUTH_PROVIDERS array used to live here listing
// tile ids ('ga4', 'google_ads', ...). It was never referenced by any code --
// handleConnect routes purely on each tile's own `backendProvider` field -- and
// its contents had drifted out of sync with the tiles (it listed tile ids where
// the tiles carry provider names). Removed rather than repaired: a second,
// unenforced source of truth for OAuth routing is exactly how the Meta tiles
// ended up pointing at callback routes that did not exist.


// What each tile asks for, written from the scopes the backend really requests
// (Backend/main.py: GOOGLE_OAUTH_SCOPES, META_SCOPES_*, the per-provider auth-url routes).
// Read = data we fetch; Write = changes we can make. "none" means the grant carries no write scope.
// Google is one consent covering every Google tile at once; the tile shows its own part.
const ACCESS: Record<string, { read: string; write: string }> = {
  meta_ads:      { read: 'ad accounts & insights (ads_read), pages', write: 'manage ads (ads_management)' },
  instagram:     { read: 'profile (instagram_basic)', write: 'publish posts (instagram_content_publish)' },
  facebook:      { read: 'pages & engagement (pages_read_engagement)', write: 'manage page ads (pages_manage_ads)' },
  gcal:          { read: 'upcoming events (calendar.events)', write: 'create content & holiday calendar events (calendar.events)' },
  youtube:       { read: 'channel & videos (youtube.readonly)', write: 'none' },
  ga4:           { read: 'reports (analytics)', write: 'none' },
  tiktok:        { read: 'profile, stats, videos (user.info.*, video.list)', write: 'none' },
  linkedin:      { read: 'profile (openid, profile, email)', write: 'post as member (w_member_social)' },
  twitter:       { read: 'tweets & profile (tweet.read, users.read)', write: 'post tweets (tweet.write)' },
  pinterest:     { read: 'boards, pins, profile, ads (…:read)', write: 'boards & pins (…:write)' },
  hubspot:       { read: 'contacts & deals (…read)', write: 'contacts & deals (…write)' },
  salesforce:    { read: 'records via the Salesforce API (api)', write: 'records via the Salesforce API (api)' },
  zoho:          { read: 'contacts, deals, leads (READ)', write: 'none' },
  snapchat_ads:  { read: 'ad accounts & reports (snapchat-marketing-api)', write: 'manage campaigns (snapchat-marketing-api)' },
};

const PLATFORMS: { category: string; items: Platform[] }[] = [
  {
    category: 'Advertising',
    items: [
      {
        // Routed through the backend OAuth flow (/api/auth/meta/*), same as
        // every other provider. The previous client-side dialog URL pointed at
        // /auth/callback/meta, a route that does not exist in this app, so the
        // authorization code was always discarded.
        id: 'meta_ads', name: 'Meta Ads', sub: 'Facebook & Instagram Ads', icon: '📘',
        color: '#1877F2', authType: 'oauth', backendProvider: 'meta', oauthSurface: 'ads',
      },
      {
        // Snapchat Marketing API via /api/auth/snapchat/* (SNAP_CLIENT_ID, SNAP_CLIENT_SECRET_KEY).
        id: 'snapchat_ads', name: 'Snapchat Ads', sub: 'Story & Discover Ads', icon: '👻',
        color: '#FFFC00', authType: 'oauth', backendProvider: 'snapchat',
      },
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
      // REMOVED 2026-08-29: a second tile with id 'facebook' sat here, hardcoded
      // authType 'connected' / "Connected via access token". It was (a) a
      // duplicate React key against the real Facebook tile above, and (b) a
      // fabricated connected state -- there is no per-user Facebook token behind
      // it. The real Facebook Pages connect is the tile above, which goes through
      // /api/auth/meta/auth-url?surface=facebook.
      {
        id: 'youtube', name: 'YouTube', sub: 'Video & Shorts', icon: '▶️',
        color: '#FF0000', authType: 'oauth', backendProvider: 'google',
      },
      {
        // Fixed 2026-08-29: was hardcoded authType 'connected' / "Connected via
        // access token" with no per-user token behind it. Now a real OAuth tile
        // backed by /api/auth/linkedin/*.
        id: 'linkedin', name: 'LinkedIn', sub: 'Professional Network', icon: '💼',
        color: '#0A66C2', authType: 'oauth', backendProvider: 'linkedin',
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
      {
        // Built 2026-09-03 under the signed MAA x SHOPLINE Development and
        // Referral Agreement. Registered in the SHOPLINE Partner Portal as a
        // CUSTOMIZED app (app key fbb41e90...), which needs no App Store review
        // -- that is what lets the Live Customer pilot merchant of Schedule I
        // §4 be onboarded now. Conversion to a Public app happens only after
        // SHOPLINE approves Launch (§3.1h).
        //
        // SHOPLINE is store-scoped, so unlike every other tile this one needs
        // the merchant's store handle before it can build an authorization URL.
        // Until SHOPLINE's written trademark consent is on file (DRA §6.3) the
        // tile carries no SHOPLINE logo or mark.
        id: 'shopline', name: 'SHOPLINE', sub: 'Online Store', icon: '🏪',
        color: '#000000', authType: 'oauth', backendProvider: 'shopline', needsHandle: true,
      },
      { id: 'woocommerce', name: 'WooCommerce',      sub: 'WordPress Store',  icon: '🛒', color: '#7F54B3', authType: 'api_key' },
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
      { id: 'meta_pixel',    name: 'Meta Pixel',           sub: 'Conversion Tracking', icon: '🎯', color: '#1877F2', authType: 'api_key', note: 'Enter your own Meta Pixel ID. It is stored for your account only.' },
      { id: 'hotjar',        name: 'Hotjar',               sub: 'Heatmaps',            icon: '🔥', color: '#FF3C00', authType: 'api_key' },
    ]
  },
  {
    category: 'CRM & Email',
    items: [
      {
        // Fixed 2026-08-29: this tile was authType 'api_key', so clicking it
        // opened a paste-your-key box -- while a full HubSpot OAuth flow
        // (/api/auth/hubspot/*) existed in the backend and was unreachable
        // from the UI. OAuth is the better path: no key handling, and the
        // token can be revoked from HubSpot's side.
        id: 'hubspot', name: 'HubSpot', sub: 'CRM & Marketing Hub', icon: '🧲',
        color: '#FF7A59', authType: 'oauth', backendProvider: 'hubspot',
      },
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
    ]
  },
  {
    category: 'Google Workspace',
    items: [
      { id: 'gcal', name: 'Google Calendar', sub: 'Content & Holiday Calendar', icon: '📅', color: '#4285F4', authType: 'oauth', backendProvider: 'google' },
    ]
  },
];

type MetaPage = { id: string; name?: string };
type MetaIgAccount = { id: string; username?: string; page_name?: string };

type Platform = {
  id: string; name: string; sub: string; icon: string; color: string;
  authType: string; authUrl?: string; note?: string; backendProvider?: string; oauthSurface?: string;
  // Store-scoped providers (SHOPLINE) need the merchant's store handle before an
  // authorization URL can be built.
  needsHandle?: boolean;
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

  // Onboarding ends here. Tell the backend so the founder is notified and the
  // account moves to review. A no-op for accounts that are already active, and
  // it must never stand between the customer and the next screen.
  const finishOnboarding = async () => {
    let next: string = WAITING_PATH;
    try {
      await markStepComplete('ecosystem-connect');
      const res = await authedFetch(`${BACKEND_URL}/api/account/onboarding-complete`, { method: 'POST' });
      const body = res.ok ? ((await res.json()) as { account_status?: string | null }) : null;
      next = afterOnboarding(body?.account_status);
    } catch {
      /* non-blocking: the waiting screen reads the real state */
    }
    router.push(next);
  };
  const searchParams = useSearchParams();
  // Only 'whatsapp' is pre-connected here, and only because it is a real
  // static long-lived bearer token configured server-side (not a per-user
  // OAuth grant) — so "connected" reflects genuine server config rather than a
  // fabricated per-user state. Facebook and LinkedIn used to be pre-connected
  // here too; both were removed once their real backend OAuth flows landed
  // (/api/auth/meta/* on 2026-08-29, /api/auth/linkedin/* on 2026-08-29), so
  // their connected state is now established by an actual token exchange.
  const [connected, setConnected]           = useState<Set<string>>(new Set<string>());
  const [activeCategory, setActiveCategory] = useState('Advertising');
  const [apiKeys, setApiKeys]               = useState<Record<string, string>>({});
  // Shopify / WooCommerce need the store address (and, for WooCommerce, a
  // secret) as well as a key. Keyed by `${platformId}:${field}`.
  const [storeFields, setStoreFields]       = useState<Record<string, string>>({});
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
  // Meta publishing needs a target asset (a Page, or the Instagram account
  // linked to one) and, for Instagram, a media URL -- the Content Publishing
  // API has no text-only post. Held here so the modal can collect them.
  const [metaAssets, setMetaAssets] = useState<{pages: MetaPage[]; instagram: MetaIgAccount[]}>({ pages: [], instagram: [] });
  const [metaTargetId, setMetaTargetId] = useState('');
  const [metaImageUrl, setMetaImageUrl] = useState('');
  const [scheduleTime, setScheduleTime] = useState('');
  const [analyticsData, setAnalyticsData] = useState<Record<string, unknown> | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState('');

  // ── Load Google OAuth status from backend on mount ────────────────────
  const loadGoogleOAuthStatus = useCallback(async (uid: string | null) => {
    if (!uid) { setGoogleOAuthStatus('disconnected'); return; }
    try {
      const res = await authedFetch(`${BACKEND_URL}/api/auth/google/status?user_id=${uid}`);
      if (res.ok) {
        const data = await res.json();
        if (data.connected) {
          setGoogleOAuthStatus('connected');
          setConnected(prev => new Set([...prev, 'ga4', 'youtube', 'gcal']));
        } else {
          setGoogleOAuthStatus('disconnected');
        }
      }
    } catch {
      setGoogleOAuthStatus('disconnected');
    }
  }, []);

  // Review fix 2026-08-30: only Google ever had its connection state reloaded.
  // Every other provider was marked connected ONLY while handling the
  // ?oauth_success= query parameter, so a real, persisted connection rendered
  // as disconnected the moment the user reloaded or navigated back — the page
  // was reporting the presence of a URL parameter, not the state of the
  // account. The backend has served GET /api/auth/{provider}/status the whole
  // time; this asks it.
  //
  // Each provider is queried independently and failures are swallowed per
  // provider: one unreachable status endpoint must not blank the tiles for
  // every other provider. Tiles are only ever ADDED here — never removed —
  // so a transient failure degrades to "not shown as connected" rather than
  // wrongly clearing a good connection.
  const loadProviderStatuses = useCallback(async (uid: string | null) => {
    if (!uid) return;
    // Tile ids that each backend provider should light up when connected.
    const providerTiles: Record<string, string[]> = {
      meta: ['meta_ads', 'instagram', 'facebook'],
      linkedin: ['linkedin'],
      tiktok: ['tiktok'],
      snapchat: ['snapchat_ads'],
      shopline: ['shopline'],
      twitter: ['twitter'],
      pinterest: ['pinterest'],
      hubspot: ['hubspot'],
      salesforce: ['salesforce'],
      zoho: ['zoho'],
    };
    const apiKeyProviders = ['meta_pixel', 'semrush', 'hotjar', 'mailchimp', 'klaviyo'];
    await Promise.all(
      apiKeyProviders.map(async (provider) => {
        try {
          const res = await authedFetch(`${BACKEND_URL}/api/integrations/status/${provider}`);
          if (!res.ok) return;
          const data = await res.json();
          if (data.connected) setConnected(prev => new Set([...prev, provider]));
        } catch {
          /* one provider's status must not take down the rest */
        }
      })
    );
    await Promise.all(
      Object.entries(providerTiles).map(async ([provider, tiles]) => {
        try {
          const res = await authedFetch(`${BACKEND_URL}/api/auth/${provider}/status`);
          if (!res.ok) return;
          const data = await res.json();
          if (data.connected) {
            setConnected(prev => new Set([...prev, ...tiles]));
          }
        } catch {
          /* one provider's status must not take down the rest */
        }
      })
    );
  }, []);

  // ── Handle OAuth callback result via URL params ────────────────────────
  useEffect(() => {
    const oauthSuccess = searchParams?.get('oauth_success');
    const oauthError   = searchParams?.get('oauth_error');

    if (oauthSuccess === 'google') {
      setGoogleOAuthStatus('connected');
      setConnected(prev => new Set([...prev, 'ga4', 'youtube', 'gcal']));
      setOauthMessage('✓ Google account connected — Analytics, Calendar & YouTube active');
    } else if (oauthSuccess === 'snapchat') {
      setConnected(prev => new Set([...prev, 'snapchat_ads']));
      setOauthMessage('✓ Snapchat Ads connected successfully');
    } else if (oauthSuccess === 'shopline') {
      setConnected(prev => new Set([...prev, 'shopline']));
      setOauthMessage('✓ SHOPLINE store connected successfully');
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
    } else if (oauthSuccess === 'linkedin') {
      // Review fix 2026-08-30: this marked linkedin_ads connected too. A plain
      // LinkedIn grant carries only openid/profile/email/w_member_social — the
      // advertising scopes need LinkedIn's Marketing Developer Platform to be
      // approved first. Claiming the Ads tile was connected off a basic grant
      // is a fabricated connection state, the same defect this page was cleaned
      // of on 2026-08-29.
      setConnected(prev => new Set([...prev, 'linkedin']));
      setOauthMessage('✓ LinkedIn connected successfully');
    } else if (oauthSuccess === 'hubspot') {
      setConnected(prev => new Set([...prev, 'hubspot']));
      setOauthMessage('✓ HubSpot connected successfully');
    } else if (oauthError) {
      setOauthMessage(`⚠ OAuth error: ${oauthError.replace(/_/g, ' ')}`);
    }

    loadGoogleOAuthStatus(userId);
    loadProviderStatuses(userId);
  }, [searchParams, loadGoogleOAuthStatus, loadProviderStatuses, userId]);

  // Connection state belongs to the signed-in user. When the user changes
  // (sign out, then sign in as someone else) drop everything the previous
  // user had so no tile, status or data carries over.
  useEffect(() => {
    return () => {
      setConnected(new Set<string>());
      setGoogleOAuthStatus('loading');
      setAnalyticsData(null);
      setActionModal(null);
      setActionMessage('');
      setOauthMessage(null);
    };
  }, [userId]);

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
  // Load the Meta assets a publish needs to target. Called when the post modal
  // opens on a Meta-backed tile.
  const loadMetaAssets = useCallback(async (platform: Platform) => {
    if (platform.backendProvider !== 'meta') return;
    try {
      const path = platform.oauthSurface === 'instagram'
        ? '/api/meta/instagram/accounts'
        : '/api/meta/pages';
      const res = await authedFetch(`${BACKEND_URL}${path}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setActionMessage(`⚠ ${data.detail || res.statusText}`); return; }
      if (platform.oauthSurface === 'instagram') {
        const igs: MetaIgAccount[] = data.instagram_accounts || [];
        setMetaAssets((p) => ({ ...p, instagram: igs }));
        setMetaTargetId(igs[0]?.id || '');
      } else {
        const pages: MetaPage[] = data.pages || [];
        setMetaAssets((p) => ({ ...p, pages }));
        setMetaTargetId(pages[0]?.id || '');
      }
    } catch {
      setActionMessage('⚠ Could not reach the backend to load your Meta assets.');
    }
  }, []);

  // Fixed 2026-08-29: this was a flat stub for every platform. It is now a real
  // publish for the Meta surfaces, because Meta App Review approves a
  // permission only when the screencast shows the data actually being USED --
  // a granted permission with no visible usage is rejected. Instagram goes
  // through POST /api/meta/instagram/publish (container + publish) and Facebook
  // through POST /api/meta/pages/post. Every other platform keeps the honest
  // "not built yet" message rather than pretending.
  const handlePost = async (platform: Platform) => {
    if (!postContent.trim()) return;
    if (!userId) { setActionMessage('✗ Your session has expired. Please sign in again.'); return; }

    if (platform.backendProvider === 'meta' && platform.oauthSurface === 'instagram') {
      if (!metaTargetId) { setActionMessage('✗ Select an Instagram account first.'); return; }
      if (!metaImageUrl.trim().toLowerCase().startsWith('https://')) {
        setActionMessage('✗ Instagram requires a publicly reachable https image URL — the Content Publishing API has no text-only post.');
        return;
      }
      setActionLoading(true);
      try {
        const res = await authedFetch(`${BACKEND_URL}/api/meta/instagram/publish`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ig_user_id: metaTargetId, image_url: metaImageUrl.trim(), caption: postContent }),
        });
        const data = await res.json().catch(() => ({}));
        setActionMessage(res.ok
          ? `✓ Published to Instagram — media id ${data.media_id}`
          : `✗ ${data.detail || res.statusText}`);
      } catch {
        setActionMessage('✗ Could not reach the backend.');
      }
      setActionLoading(false);
      return;
    }

    // Review fix 2026-08-30: the generic Meta branch caught the Meta Ads tile
    // too, so clicking Post under "Meta Ads" published an ORGANIC post to the
    // customer's Facebook Page — a real, externally visible action, and not
    // remotely what that tile promises. Publishing is now restricted to the
    // surfaces that actually mean publishing.
    if (platform.backendProvider === 'meta' && platform.oauthSurface !== 'facebook') {
      setActionMessage(
        `✗ ${platform.name} does not publish posts. Use the Facebook or Instagram tile to publish; this tile manages advertising.`
      );
      return;
    }

    if (platform.backendProvider === 'meta') {
      if (!metaTargetId) { setActionMessage('✗ Select a Page first.'); return; }
      setActionLoading(true);
      try {
        const res = await authedFetch(`${BACKEND_URL}/api/meta/pages/post`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ page_id: metaTargetId, message: postContent }),
        });
        const data = await res.json().catch(() => ({}));
        setActionMessage(res.ok
          ? `✓ Published to your Page — post id ${data.post_id}`
          : `✗ ${data.detail || res.statusText}`);
      } catch {
        setActionMessage('✗ Could not reach the backend.');
      }
      setActionLoading(false);
      return;
    }

    setActionLoading(true);
    setActionMessage(`✗ Posting to ${platform.name} is not available yet — this feature is still being built.`);
    setActionLoading(false);
  };

  const handleSchedule = async (platform: Platform) => {
    if (!postContent.trim() || !scheduleTime) return;
    if (!userId) { setActionMessage('✗ Your session has expired. Please sign in again.'); return; }
    setActionLoading(true);
    if (platform.id === 'gcal') {
      try {
        const start = new Date(scheduleTime);
        const end = new Date(start.getTime() + 60 * 60 * 1000);
        const res = await authedFetch(`${BACKEND_URL}/api/oauth/google/calendar/events`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            summary: postContent.trim(),
            description: 'Created from BIAA AI OS content calendar',
            start_datetime: start.toISOString(),
            end_datetime: end.toISOString(),
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          }),
        });
        const data = await res.json().catch(() => ({}));
        setActionMessage(res.ok ? `✓ Added to your Google Calendar: ${data.summary || postContent.trim()}` : `✗ Google Calendar: ${typeof data.detail === 'string' ? data.detail : res.statusText}`);
      } catch {
        setActionMessage('✗ Could not reach the calendar service.');
      }
      setActionLoading(false);
      return;
    }
    setActionMessage(`✗ Scheduling for ${platform.name} is not available yet — this feature is still being built.`);
    setActionLoading(false);
  };

  const handleAnalyze = async (platform: Platform) => {
    if (!userId) { setActionMessage('✗ Your session has expired. Please sign in again.'); return; }
    setActionLoading(true);
    setAnalyticsData(null);

    // Fixed 2026-08-29: this handler was a flat stub for every platform,
    // including the Google Analytics 4 tile -- so "View Analytics" on GA4
    // always reported "not available yet" even though the backend has served
    // POST /api/analytics/ga4/report the whole time. The stub stays for every
    // other platform, because per-platform analytics genuinely is not built;
    // only the Google-backed tiles now call a route that actually exists.

    // Meta insights. Page-level for the Facebook/Instagram tiles, ad-account
    // level for Meta Ads -- these are the calls that evidence
    // pages_read_engagement and ads_read in the App Review screencast.
    if (platform.backendProvider === 'meta') {
      try {
        let url: string;
        if (platform.oauthSurface === 'ads') {
          const acctRes = await authedFetch(`${BACKEND_URL}/api/meta/ads/accounts`);
          const acctData = await acctRes.json().catch(() => ({}));
          const first = (acctData.ad_accounts || [])[0];
          if (!acctRes.ok || !first) {
            setActionMessage(`✗ ${acctData.detail || 'No ad account is connected yet.'}`);
            setActionLoading(false);
            return;
          }
          url = `${BACKEND_URL}/api/meta/ads/${first.id}/insights?date_preset=last_30d`;
        } else {
          const pgRes = await authedFetch(`${BACKEND_URL}/api/meta/pages`);
          const pgData = await pgRes.json().catch(() => ({}));
          const first = (pgData.pages || [])[0];
          if (!pgRes.ok || !first) {
            setActionMessage(`✗ ${pgData.detail || 'No Page is connected yet.'}`);
            setActionLoading(false);
            return;
          }
          url = `${BACKEND_URL}/api/meta/pages/${first.id}/insights?period=day`;
        }
        const res = await authedFetch(url);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setActionMessage(`✗ ${data.detail || res.statusText}`);
        } else {
          setAnalyticsData(data as Record<string, unknown>);
          setActionMessage(`✓ ${platform.name}: live from the Meta Graph API`);
        }
      } catch {
        setActionMessage(`✗ Could not reach the backend for ${platform.name}.`);
      }
      setActionLoading(false);
      return;
    }

    // Review fix 2026-08-30: this branch used to fire for EVERY tile whose
    // backendProvider is 'google' — Google Ads, YouTube and Search Console
    // included — and render the GA4 report under that tile's name. Three tiles
    // were therefore presenting website analytics as if it were their own ad,
    // video or search data. GA4 is the only Google source actually wired, so it
    // is the only tile allowed to claim one.
    if (platform.id === 'youtube') {
      try {
        const res = await authedFetch(`${BACKEND_URL}/api/oauth/google/youtube/channel`, { cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setActionMessage(`✗ YouTube: ${typeof data.detail === 'string' ? data.detail : res.statusText}`);
        } else if (data.status !== 'SUCCESS') {
          setActionMessage(`⚠ YouTube: ${data.note || 'No channel data is available for this account.'}`);
        } else {
          setAnalyticsData(data as Record<string, unknown>);
          setActionMessage('✓ YouTube — your channel');
        }
      } catch {
        setActionMessage('✗ Could not reach the YouTube service.');
      }
      setActionLoading(false);
      return;
    }

    if (platform.backendProvider === 'google' && platform.id !== 'ga4') {
      setActionMessage(
        `✗ ${platform.name} analytics are not wired up yet. Only Google Analytics 4 has a live data source — showing GA4 figures here would mislabel website traffic as ${platform.name} data.`
      );
      setActionLoading(false);
      return;
    }

    if (platform.backendProvider === 'google') {
      try {
        const res = await authedFetch(`${BACKEND_URL}/api/analytics/ga4/report`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ start_date: '30daysAgo', end_date: 'today' }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setActionMessage(`✗ ${platform.name}: ${data.detail || res.statusText}`);
        } else if (data.status !== 'SUCCESS') {
          // NOT_CONNECTED / NO_PROPERTY: there is no data, and none is shown.
          setActionMessage(`⚠ ${platform.name}: ${data.note || 'No Google Analytics data is available for this account.'}`);
        } else {
          setAnalyticsData(data as Record<string, unknown>);
          setActionMessage(`✓ ${platform.name}: live from the Meta Graph API`);
        }
      } catch {
        setActionMessage(`✗ Could not reach the backend for ${platform.name}.`);
      }
      setActionLoading(false);
      return;
    }

    if (platform.id === 'gcal') {
      try {
        const res = await authedFetch(`${BACKEND_URL}/api/oauth/google/calendar/events?max_results=10`, { cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setActionMessage(`✗ Google Calendar: ${typeof data.detail === 'string' ? data.detail : res.statusText}`);
        } else {
          setAnalyticsData({ upcoming_events: (data.events || []).length, events: data.events || [] });
          setActionMessage('✓ Google Calendar — upcoming events');
        }
      } catch {
        setActionMessage('✗ Could not reach the calendar service.');
      }
      setActionLoading(false);
      return;
    }

    // Review fix 2026-08-30: this branch used to fire for EVERY tile whose
    // backendProvider is 'google' — Google Ads, YouTube and Search Console
    // included — and render the GA4 report under that tile's name. Three tiles
    // were therefore presenting website analytics as if it were their own ad,
    // video or search data. GA4 is the only Google source actually wired, so it
    // is the only tile allowed to claim one.
    if (platform.backendProvider === 'google' && platform.id !== 'ga4') {
      setActionMessage(
        `✗ ${platform.name} analytics are not wired up yet. Only Google Analytics 4 has a live data source — showing GA4 figures here would mislabel website traffic as ${platform.name} data.`
      );
      setActionLoading(false);
      return;
    }

    if (platform.backendProvider === 'google') {
      try {
        const res = await authedFetch(`${BACKEND_URL}/api/analytics/ga4/report`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ start_date: '30daysAgo', end_date: 'today' }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setActionMessage(`✗ ${platform.name}: ${data.detail || res.statusText}`);
        } else if (data.status === 'MOCK') {
          // The backend answers 200 with status:'MOCK' when the GA4 service
          // account key file is absent on the server. Surfaced honestly rather
          // than rendering zeroes as if they were real traffic.
          setActionMessage(
            `⚠ ${platform.name}: the server has no GA4 service-account key installed, so there is no live data to show yet. Nothing below is real traffic.`
          );
        } else {
          setAnalyticsData(data as Record<string, unknown>);
          setActionMessage('✓ Google Analytics 4 — last 30 days');
        }
      } catch {
        setActionMessage(`✗ Could not reach the analytics service for ${platform.name}.`);
      }
      setActionLoading(false);
      return;
    }

    setActionMessage(`✗ Per-platform analytics for ${platform.name} is not available yet — this feature is still being built.`);
    setActionLoading(false);
  };

  const handleConnect = async (platform: Platform) => {
    if (platform.authType === 'connected') return;
    if (platform.authType === 'coming_soon') return;
    if (!userId) { setOauthMessage('⚠ Your session has expired. Please sign in again.'); return; }

    if (platform.authType === 'oauth') {
      // Platforms that use a backend /api/auth/{provider}/auth-url endpoint.
      // Audit fix (2026-08-17): every /api/auth/{provider}/auth-url route
      // requires Depends(get_current_user) (a verified Supabase bearer
      // token) — the client-supplied ?user_id= query param was removed
      // from all of them during the Phase 15 route-identity fixes. This
      // call was never updated to match and would 401 on every click. Now
      // pulls the real session token, same pattern as kpi-matrix/page.tsx
      // and strategy-engine/page.tsx.
      const backendProvider = platform.backendProvider;
      if (backendProvider) {
        // Fixed 2026-08-29. This whole block used to sit in ONE try/catch whose
        // only message was "Could not reach backend for X". That message was
        // wrong most of the time: supabase.auth.getSession() is inside it, so a
        // Supabase failure -- nothing to do with our backend -- reported as a
        // backend outage, and the user chased the wrong system. The two are now
        // separated, and each failure says what actually failed.
        let accessToken: string | undefined;
        try {
          const { data: sessionData } = await supabase.auth.getSession();
          accessToken = sessionData.session?.access_token;
        } catch {
          setOauthMessage('⚠ Could not read your sign-in session (auth service unreachable). Reload the page and try again.');
          return;
        }
        if (!accessToken) {
          setOauthMessage('⚠ Your session has expired. Please sign in again.');
          return;
        }

        try {
          // SHOPLINE addresses every API call at https://{handle}.myshopline.com,
          // so the store handle has to be known before the authorization URL can
          // be built. The backend binds it into the signed OAuth state, so a
          // handle tampered with in transit fails the HMAC check rather than
          // pointing the token exchange at another host.
          let handleQuery = '';
          if (platform.needsHandle) {
            const entered = window.prompt(
              `Enter your ${platform.name} store handle (the part before .myshopline.com):`
            );
            if (!entered || !entered.trim()) {
              setOauthMessage(`⚠ ${platform.name} needs your store handle to connect.`);
              return;
            }
            handleQuery = `?handle=${encodeURIComponent(entered.trim())}`;
          }
          const surfaceQuery = handleQuery
            || (platform.oauthSurface ? `?surface=${encodeURIComponent(platform.oauthSurface)}` : '');
          const target = `${BACKEND_URL}/api/auth/${backendProvider}/auth-url${surfaceQuery}`;
          const authHeaders = { Authorization: `Bearer ${accessToken}` };

          // The backend runs on a Render instance that sleeps when idle, and a
          // cold start takes long enough that the first fetch after a quiet
          // period can fail outright. That produced the intermittent
          // "Could not reach backend" on a backend that was perfectly healthy
          // seconds later. So: one retry, after giving the instance a chance to
          // wake, before reporting a failure to the user.
          let res: Response;
          try {
            res = await fetch(target, { headers: authHeaders });
          } catch {
            setOauthMessage(`⏳ Waking the server for ${platform.name}…`);
            try { await fetch(`${BACKEND_URL}/health`, { cache: 'no-store' }); } catch { /* wake attempt only */ }
            await new Promise((r) => setTimeout(r, 3000));
            res = await fetch(target, { headers: authHeaders });
          }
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
          setOauthMessage(
            `⚠ ${platform.name}: the backend did not respond, even after waiting for it to wake up. It may still be starting — try again in about a minute.`
          );
          return;
        }
      }

      // Legacy client-side OAuth escape hatch. As of 2026-08-29 NO tile uses
      // `authUrl` any more: Meta Ads, Instagram and Facebook route through
      // /api/auth/meta/*, and LinkedIn / LinkedIn Ads through
      // /api/auth/linkedin/*. Both of those used to build a provider URL here
      // pointing at /auth/callback/meta and /auth/callback/linkedin — routes
      // that do not exist in this app — so the authorization code was always
      // discarded. The branch is kept so that adding an `authUrl` tile in
      // future fails loudly and honestly rather than silently claiming a
      // connection, which is what it did before the 2026-08-17 audit fix.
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
    // Stores are connected through the commerce endpoint, which checks the
    // credentials against the live store and keeps them encrypted so sales
    // can actually be read. The generic endpoint below only keeps a hash.
    if (id === 'shopify' || id === 'woocommerce') {
      const address = storeFields[`${id}:address`]?.trim();
      const secret = storeFields[`${id}:secret`]?.trim();
      if (!address || (id === 'woocommerce' && !secret)) {
        setActionMessage('✗ Enter the store address' + (id === 'woocommerce' ? ' and consumer secret.' : '.'));
        return;
      }
      try {
        const res = await authedFetch(`${BACKEND_URL}/api/integrations/commerce/connect`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            id === 'shopify'
              ? { provider: id, shop_domain: address, access_token: key }
              : { provider: id, site_url: address, consumer_key: key, consumer_secret: secret },
          ),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          const detail = err.detail;
          setActionMessage(`✗ ${typeof detail === 'string' ? detail : detail?.message || res.statusText}`);
          return;
        }
      } catch {
        setActionMessage('✗ Could not reach the server to connect the store. Please try again.');
        return;
      }
      setApiKeys(prev => ({ ...prev, [id]: '' }));
      setStoreFields(prev => ({ ...prev, [`${id}:secret`]: '' }));
      setActionMessage('');
      setConnected(prev => new Set([...prev, id]));
      setShowApiInput(null);
      return;
    }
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

  // Disconnecting used to clear the tile in this browser only: the stored
  // token stayed on the server and the tile came back on the next load.
  const disconnect = async (id: string) => {
    const platform = PLATFORMS.flatMap(cat => cat.items).find(p => p.id === id);
    const url =
      id === 'shopify' || id === 'woocommerce'
        ? `${BACKEND_URL}/api/integrations/commerce/${id}`
        : platform?.authType === 'api_key'
          ? `${BACKEND_URL}/api/integrations/api-key/${id}`
          : platform?.backendProvider
          ? `${BACKEND_URL}/api/auth/${platform.backendProvider}/disconnect`
          : null;
    if (url) {
      try {
        const res = await authedFetch(url, { method: 'DELETE' });
        if (!res.ok) {
          setOauthMessage(`⚠ ${platform?.name ?? id} could not be disconnected (${res.status}).`);
          return;
        }
      } catch {
        setOauthMessage(`⚠ ${platform?.name ?? id} could not be disconnected. Please try again.`);
        return;
      }
    }
    const provider = platform?.backendProvider;
    setConnected(prev => {
      const n = new Set(prev);
      // Tiles that share one provider connection (e.g. the Google tiles) go together.
      for (const p of PLATFORMS.flatMap(cat => cat.items)) {
        if (p.id === id || (provider && p.backendProvider === provider)) n.delete(p.id);
      }
      return n;
    });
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
                            {ACCESS[platform.id] && (
                              <span className="mt-1.5 block font-mono text-[9px] leading-snug text-maa-45">
                                Read: {ACCESS[platform.id].read}<br />Write: {ACCESS[platform.id].write}
                              </span>
                            )}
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
                          onClick={() => { setActionModal({ type: 'post', platform }); setPostContent(''); setMetaImageUrl(''); setActionMessage(''); setMetaTargetId(''); setMetaAssets({ pages: [], instagram: [] }); loadMetaAssets(platform); }}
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
                        {(platform.id === 'shopify' || platform.id === 'woocommerce') && (
                          <MaaField
                            label={platform.id === 'shopify' ? 'Store address' : 'Store URL'}
                            type="text"
                            placeholder={platform.id === 'shopify' ? 'my-store.myshopify.com' : 'https://shop.example.com'}
                            value={storeFields[`${platform.id}:address`] || ''}
                            onChange={e => setStoreFields(prev => ({ ...prev, [`${platform.id}:address`]: e.target.value }))}
                            className="mb-3"
                          />
                        )}
                        <MaaField
                          label={
                            platform.id === 'shopify' ? 'Admin API access token'
                              : platform.id === 'woocommerce' ? 'Consumer key'
                                : platform.id === 'meta_pixel' ? 'Meta Pixel ID'
                                  : `${platform.name} API key`
                          }
                          type={platform.id === 'meta_pixel' ? 'text' : 'password'}
                          autoComplete="off"
                          placeholder={platform.id === 'meta_pixel' ? 'e.g. 123456789012345' : `Enter ${platform.name} key...`}
                          value={apiKeys[platform.id] || ''}
                          onChange={e => setApiKeys(prev => ({ ...prev, [platform.id]: e.target.value }))}
                          hint={
                            platform.id === 'shopify' || platform.id === 'woocommerce'
                              ? 'Checked against your store, then encrypted before it is stored.'
                              : 'Only a fingerprint of this key is stored; it is used to mark the connection.'
                          }
                        />
                        {platform.id === 'woocommerce' && (
                          <MaaField
                            label="Consumer secret"
                            type="password"
                            autoComplete="off"
                            value={storeFields['woocommerce:secret'] || ''}
                            onChange={e => setStoreFields(prev => ({ ...prev, 'woocommerce:secret': e.target.value }))}
                            className="mt-3"
                          />
                        )}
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
                onClick={finishOnboarding}
                disabled={connected.size === 0}
                className="w-full justify-between"
              >
                <span>Build my intelligence profile</span>
                <ArrowRight size={15} aria-hidden="true" />
              </MaaButton>
              <MaaButton variant="ghost" onClick={finishOnboarding} className="w-full">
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
                {/* Meta publishing targets a specific asset, and Instagram's
                    Content Publishing API has no text-only post -- it needs a
                    publicly reachable media URL that Meta fetches itself. Both
                    are collected here so the publish call can be made from the
                    UI, which is what the App Review screencast has to show. */}
                {actionModal.platform.backendProvider === 'meta' && (
                  <div className="mb-4">
                    <label htmlFor="maa-meta-target" className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55">
                      {actionModal.platform.oauthSurface === 'instagram' ? 'Instagram account' : 'Facebook Page'}
                    </label>
                    <select
                      id="maa-meta-target"
                      value={metaTargetId}
                      onChange={e => setMetaTargetId(e.target.value)}
                      className="maa-field mt-2 w-full px-3.5 py-3 text-sm outline-none"
                    >
                      {actionModal.platform.oauthSurface === 'instagram'
                        ? metaAssets.instagram.map(a => (
                            <option key={a.id} value={a.id}>{a.username ? `@${a.username}` : a.id}</option>
                          ))
                        : metaAssets.pages.map(pg => (
                            <option key={pg.id} value={pg.id}>{pg.name || pg.id}</option>
                          ))}
                    </select>
                    {((actionModal.platform.oauthSurface === 'instagram' && metaAssets.instagram.length === 0)
                      || (actionModal.platform.oauthSurface !== 'instagram' && metaAssets.pages.length === 0)) && (
                      <p className="mt-2 font-mono text-[10px] text-maa-38">
                        Nothing to publish to yet — connect Meta and grant this app a Page.
                      </p>
                    )}
                    {actionModal.platform.oauthSurface === 'instagram' && (
                      <div className="mt-3">
                        <MaaField
                          label="Image URL (https)"
                          value={metaImageUrl}
                          onChange={e => setMetaImageUrl(e.target.value)}
                          placeholder="https://…/image.jpg"
                        />
                      </div>
                    )}
                  </div>
                )}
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
                        <span className="max-w-[60%] break-words text-right font-sora text-[12px] text-white">{Array.isArray(v) ? `${v.length} rows${v.length ? ' · ' + v.slice(0, 3).map((r) => (typeof r === 'object' && r !== null ? Object.values(r as Record<string, unknown>).map((x) => (typeof x === 'object' && x !== null ? JSON.stringify(x) : String(x))).join(' / ') : String(r))).join(' | ') : ''}` : (typeof v === 'object' && v !== null ? Object.entries(v as Record<string, unknown>).map(([a, b]) => `${a}: ${typeof b === 'object' && b !== null ? JSON.stringify(b) : String(b)}`).join(' · ') : String(v))}</span>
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
