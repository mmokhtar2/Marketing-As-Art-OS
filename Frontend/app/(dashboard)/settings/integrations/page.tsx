'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { CheckCircle, XCircle, AlertCircle, RefreshCw, ExternalLink, Lock, Unlock, Settings2 } from 'lucide-react';
import { authedFetch } from '@/lib/api/authedFetch';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

// ── Integration catalogue ─────────────────────────────────────────────────────
const INTEGRATIONS = [
  {
    category: 'Advertising',
    items: [
      { id: 'meta_ads',     name: 'Meta Ads',          icon: '📘', authType: 'oauth',     description: 'Facebook & Instagram Ads' },
      { id: 'google_ads',   name: 'Google Ads',         icon: '🔍', authType: 'oauth',     description: 'Search & Display Network' },
      { id: 'tiktok_ads',   name: 'TikTok Ads',         icon: '🎵', authType: 'coming_soon', description: 'Short-form Video Ads' },
      { id: 'linkedin_ads', name: 'LinkedIn Ads',        icon: '💼', authType: 'oauth',     description: 'B2B Sponsored Content' },
      { id: 'twitter_ads',  name: 'X / Twitter Ads',    icon: '🐦', authType: 'coming_soon', description: 'Promoted Tweets' },
    ],
  },
  {
    category: 'Social Channels',
    items: [
      { id: 'instagram', name: 'Instagram',     icon: '📸', authType: 'oauth',     description: 'Posts, Stories & Reels' },
      { id: 'facebook',  name: 'Facebook',      icon: '👍', authType: 'connected', description: 'Pages & Groups — connected via access token' },
      { id: 'tiktok',   name: 'TikTok',         icon: '🎵', authType: 'oauth',     description: 'Short-form Video' },
      { id: 'youtube',  name: 'YouTube',         icon: '▶️', authType: 'oauth',     description: 'Video & Shorts' },
      { id: 'linkedin', name: 'LinkedIn',        icon: '💼', authType: 'connected', description: 'Professional Network — connected via access token' },
      { id: 'twitter',  name: 'X / Twitter',    icon: '🐦', authType: 'oauth',     description: 'Tweets & Spaces' },
      { id: 'pinterest', name: 'Pinterest',     icon: '📌', authType: 'oauth',     description: 'Visual Discovery' },
    ],
  },
  {
    category: 'Messaging',
    items: [
      { id: 'whatsapp', name: 'WhatsApp Business', icon: '💬', authType: 'connected', description: 'Customer conversations' },
      { id: 'sms',      name: 'SMS',               icon: '📱', authType: 'coming_soon', description: 'Text Marketing' },
      { id: 'telegram', name: 'Telegram',          icon: '✈️', authType: 'coming_soon', description: 'Bot & Broadcasts' },
    ],
  },
  {
    category: 'Analytics & SEO',
    items: [
      { id: 'ga4',           name: 'Google Analytics 4',    icon: '📊', authType: 'oauth',    description: 'Website Traffic' },
      { id: 'google_search', name: 'Google Search Console', icon: '🌐', authType: 'oauth',    description: 'SEO Performance' },
      { id: 'semrush',       name: 'SEMrush',               icon: '🔎', authType: 'api_key',  description: 'SEO & Keywords' },
      { id: 'meta_pixel',    name: 'Meta Pixel',            icon: '🎯', authType: 'api_key',  description: 'Conversion Tracking' },
      { id: 'hotjar',        name: 'Hotjar',                icon: '🔥', authType: 'api_key',  description: 'Heatmaps & Recordings' },
    ],
  },
  {
    category: 'E-Commerce',
    items: [
      { id: 'shopify',     name: 'Shopify',     icon: '🛍️', authType: 'api_key',     description: 'Online Store' },
      { id: 'woocommerce', name: 'WooCommerce', icon: '🛒', authType: 'api_key',     description: 'WordPress Store' },
      { id: 'amazon',      name: 'Amazon',      icon: '📦', authType: 'coming_soon', description: 'Marketplace' },
      { id: 'noon',        name: 'Noon',        icon: '🟡', authType: 'coming_soon', description: 'MENA Marketplace' },
    ],
  },
  {
    category: 'CRM & Email',
    items: [
      { id: 'hubspot',    name: 'HubSpot',    icon: '🧲', authType: 'api_key',  description: 'CRM & Marketing Hub' },
      { id: 'mailchimp',  name: 'Mailchimp',  icon: '✉️', authType: 'api_key',  description: 'Email Campaigns' },
      { id: 'klaviyo',    name: 'Klaviyo',    icon: '📧', authType: 'api_key',  description: 'Email & SMS' },
      { id: 'salesforce', name: 'Salesforce', icon: '☁️', authType: 'oauth',    description: 'Enterprise CRM' },
      { id: 'zoho',       name: 'Zoho CRM',   icon: '🔷', authType: 'oauth',    description: 'CRM Platform' },
    ],
  },
];

// IDs that are always considered connected (server-side tokens in .env)
const SERVER_CONNECTED = new Set<string>(); // nothing is connected by default

type StatusMap = Record<string, 'connected' | 'disconnected' | 'loading'>;

export default function IntegrationsPage() {
  const [statusMap, setStatusMap] = useState<StatusMap>({});
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'CONNECTED' | 'AVAILABLE' | 'ERRORS'>('ALL');
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const allItems = INTEGRATIONS.flatMap(c => c.items);

  const checkStatuses = useCallback(async () => {
    setRefreshing(true);
    const userId = typeof window !== 'undefined'
      ? (localStorage.getItem('maa_user_id') || 'anonymous')
      : 'anonymous';

    const results: StatusMap = {};

    // Server-pre-connected items
    SERVER_CONNECTED.forEach(id => { results[id] = 'connected'; });

    // Check Google OAuth
    try {
      const r = await authedFetch(`${BACKEND_URL}/api/auth/google/status?user_id=${userId}`);
      if (r.ok) {
        const d = await r.json();
        if (d.connected) {
          ['ga4', 'google_ads', 'youtube', 'google_search'].forEach(id => { results[id] = 'connected'; });
        }
      }
    } catch { /* silent */ }

    // OAuth providers — check via /api/auth/{provider}/status
    const oauthProviders: Record<string, string> = {
      tiktok: 'tiktok', twitter: 'twitter', pinterest: 'pinterest',
      salesforce: 'salesforce', zoho: 'zoho', hubspot: 'hubspot',
      instagram: 'facebook', // Instagram uses Facebook token
      meta_ads: 'facebook',
      linkedin_ads: 'linkedin',
      facebook: 'facebook',
      linkedin: 'linkedin',
    };
    await Promise.allSettled(Object.entries(oauthProviders).map(async ([id, provider]) => {
      if (results[id] === 'connected') return;
      try {
        const r = await authedFetch(`${BACKEND_URL}/api/auth/${provider}/status?user_id=${userId}`);
        if (r.ok) {
          const d = await r.json();
          results[id] = d.connected ? 'connected' : 'disconnected';
        } else {
          results[id] = 'disconnected';
        }
      } catch {
        results[id] = 'disconnected';
      }
    }));

    // API-key providers — check via /api/integrations/status/:provider
    const apiKeyProviders = ['semrush', 'shopify', 'woocommerce', 'mailchimp', 'klaviyo', 'meta_pixel', 'hotjar'];
    await Promise.allSettled(apiKeyProviders.map(async (id) => {
      if (results[id] === 'connected') return;
      try {
        const r = await authedFetch(`${BACKEND_URL}/api/integrations/status/${id}?user_id=${userId}`);
        if (r.ok) {
          const d = await r.json();
          results[id] = d.connected ? 'connected' : 'disconnected';
        } else {
          results[id] = 'disconnected';
        }
      } catch {
        results[id] = 'disconnected';
      }
    }));

    setStatusMap(results);
    setRefreshing(false);
  }, []);

  useEffect(() => { checkStatuses(); }, [checkStatuses]);

  const getStatus = (id: string, authType: string): 'connected' | 'disconnected' | 'coming_soon' | 'loading' => {
    if (authType === 'coming_soon') return 'coming_soon';
    // Never assume a connection: only a server status check can say 'connected'.
    if (authType === 'connected') return statusMap[id] ?? 'disconnected';
    return statusMap[id] ?? 'loading';
  };

  // Filter & search
  const filtered = INTEGRATIONS.map(cat => ({
    ...cat,
    items: cat.items.filter(item => {
      const name = item.name.toLowerCase();
      const q = search.toLowerCase();
      if (q && !name.includes(q) && !item.description.toLowerCase().includes(q)) return false;
      const st = getStatus(item.id, item.authType);
      if (activeFilter === 'CONNECTED' && st !== 'connected') return false;
      if (activeFilter === 'AVAILABLE' && st !== 'disconnected') return false;
      return true;
    }),
  })).filter(cat => cat.items.length > 0);

  const connectedCount = allItems.filter(i => getStatus(i.id, i.authType) === 'connected').length;
  const disconnectedCount = allItems.filter(i => {
    const st = getStatus(i.id, i.authType);
    return st === 'disconnected';
  }).length;

  function StatusBadge({ id, authType }: { id: string; authType: string }) {
    const st = getStatus(id, authType);
    if (st === 'loading')     return <span className="text-[10px] text-white/30 font-mono animate-pulse">checking…</span>;
    if (st === 'coming_soon') return <span className="text-[9px] font-bold uppercase tracking-widest text-white/20 bg-white/5 border border-white/10 px-2 py-0.5 rounded-full">Soon</span>;
    if (st === 'connected')   return <span className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-widest text-green-400 bg-green-400/10 border border-green-400/30 px-2 py-0.5 rounded-full"><CheckCircle size={8}/> Connected</span>;
    return <span className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-widest text-white/40 bg-white/5 border border-white/10 px-2 py-0.5 rounded-full"><XCircle size={8}/> Connect</span>;
  }

  function AuthTypeBadge({ authType }: { authType: string }) {
    if (authType === 'oauth' || authType === 'connected') return <span className="text-[8px] text-[#8B5CF6]/70 flex items-center gap-0.5"><Unlock size={7}/> OAuth</span>;
    if (authType === 'api_key') return <span className="text-[8px] text-amber-400/70 flex items-center gap-0.5"><Lock size={7}/> API Key</span>;
    return null;
  }

  const goToEcosystem = () => { window.location.href = '/auth/signup/ecosystem-connect'; };

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{
        fontFamily: "'Oceanic', sans-serif",
        transform: 'scale(0.78)',
        transformOrigin: 'top left',
        width: 'calc(100% / 0.78)',
        height: 'calc(100% / 0.78)',
      }}
    >
      {/* Background */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/14.jpg')" }}
      />
      <div className="absolute inset-0 z-0 bg-black/55" />

      {/* Main Content */}
      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="p-8 max-w-5xl w-full mx-auto pt-10">

            {/* Header */}
            <div className="flex justify-between items-center mb-6">
              <div>
                <h1 className="text-3xl font-bold tracking-widest uppercase italic text-white">Integrations</h1>
                <p className="text-[10px] font-mono text-white/30 mt-1 tracking-wider uppercase">
                  {connectedCount} connected · {disconnectedCount} available to connect
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  onClick={checkStatuses}
                  disabled={refreshing}
                  className="flex items-center gap-2 px-3 py-2 bg-white/10 border border-white/20 text-white/60 rounded-lg text-[10px] hover:bg-white/20 transition disabled:opacity-40"
                >
                  <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
                  Refresh
                </button>
                <button
                  onClick={goToEcosystem}
                  className="flex items-center gap-2 px-4 py-2 bg-[#8B5CF6] border border-[#8B5CF6] text-white rounded-lg text-[10px] font-bold hover:bg-[#7C3AED] transition"
                >
                  <Settings2 size={12} /> Manage Connections
                  <ExternalLink size={10} />
                </button>
                <input
                  type="text"
                  placeholder="Search integrations..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="bg-white/10 border border-white/20 rounded-lg px-4 py-2 text-sm text-white/80 focus:outline-none focus:border-[#8B5CF6]/50 placeholder:text-white/30"
                />
              </div>
            </div>

            {/* Filter Tabs */}
            <div className="flex space-x-6 border-b border-white/20 pb-0 mb-6 text-sm font-medium tracking-wider">
              {(['ALL', 'CONNECTED', 'AVAILABLE'] as const).map(tab => (
                <button
                  key={tab}
                  onClick={() => setActiveFilter(tab)}
                  className={`pb-3 transition-colors text-[11px] font-bold border-b-2 ${
                    activeFilter === tab
                      ? 'text-[#38BDF8] border-[#38BDF8]'
                      : 'text-white/30 border-transparent hover:text-white/60'
                  }`}
                >
                  {tab}
                  {tab === 'CONNECTED' && ` (${connectedCount})`}
                  {tab === 'AVAILABLE' && ` (${disconnectedCount})`}
                </button>
              ))}
            </div>

            {/* Integration List */}
            <div className="space-y-8">
              {filtered.map(cat => (
                <div key={cat.category}>
                  <h3 className="text-[#E0F2FE]/50 text-xs uppercase tracking-wider mb-3 flex justify-between items-center">
                    {cat.category}
                    <span className="text-[10px] font-mono text-white/20">{cat.items.length} integration{cat.items.length !== 1 ? 's' : ''}</span>
                  </h3>

                  <div className="space-y-2">
                    {cat.items.map(item => {
                      const st = getStatus(item.id, item.authType);
                      const isConnected = st === 'connected';
                      return (
                        <div
                          key={item.id}
                          className={`flex items-center justify-between p-4 rounded-xl border transition-colors ${
                            isConnected
                              ? 'bg-green-400/5 border-green-400/20 hover:border-green-400/40'
                              : st === 'coming_soon'
                                ? 'bg-white/3 border-white/8 opacity-50'
                                : 'bg-white/5 border-white/15 hover:border-white/30'
                          }`}
                        >
                          {/* Left: icon + name */}
                          <div className="flex items-center gap-3 w-1/3">
                            <span className="text-xl">{item.icon}</span>
                            <div>
                              <p className="font-semibold text-white text-sm">{item.name}</p>
                              <p className="text-[9px] text-white/30 mt-0.5">{item.description}</p>
                            </div>
                          </div>

                          {/* Auth type */}
                          <div className="w-1/6">
                            <AuthTypeBadge authType={item.authType} />
                          </div>

                          {/* Status */}
                          <div className="w-1/4 flex items-center">
                            <StatusBadge id={item.id} authType={item.authType} />
                          </div>

                          {/* Action */}
                          <div className="w-1/4 flex justify-end">
                            {st === 'coming_soon' ? (
                              <span className="text-[9px] text-white/20 font-mono uppercase">Coming Soon</span>
                            ) : st === 'connected' ? (
                              <button
                                onClick={goToEcosystem}
                                className="px-3 py-1.5 bg-white/8 border border-white/15 text-white/60 rounded-lg text-[10px] hover:bg-white/15 transition flex items-center gap-1"
                              >
                                Manage <ExternalLink size={9} />
                              </button>
                            ) : (
                              <button
                                onClick={goToEcosystem}
                                className="px-3 py-1.5 bg-[#8B5CF6]/20 border border-[#8B5CF6]/40 text-[#C4B5FD] rounded-lg text-[10px] font-bold hover:bg-[#8B5CF6]/40 transition flex items-center gap-1"
                              >
                                Connect <ExternalLink size={9} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* WhatsApp Inbox CTA */}
            <div className="mt-8 p-5 bg-[#25D366]/10 border border-[#25D366]/30 rounded-2xl flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="text-2xl">💬</span>
                <div>
                  <p className="text-sm font-bold text-white">WhatsApp Inbox</p>
                  <p className="text-[10px] text-[#25D366]/80 font-mono mt-0.5">
                    View & reply to customer WhatsApp conversations in real time
                  </p>
                </div>
              </div>
              <a
                href="/whatsapp-inbox"
                className="px-4 py-2 bg-[#25D366] text-black text-[10px] font-black uppercase tracking-wider rounded-xl hover:bg-[#22c55e] transition"
              >
                Open Inbox →
              </a>
            </div>

            {/* Meta Business Suite link */}
            <div className="mt-4 p-4 bg-white/5 border border-white/10 rounded-xl flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertCircle size={14} className="text-amber-400" />
                <p className="text-[10px] text-white/50 font-mono">
                  Need to reply to WhatsApp from Meta Business Suite?
                </p>
              </div>
              <a
                href="https://business.facebook.com/latest/inbox/all/"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 bg-white/10 border border-white/20 text-white/60 text-[9px] font-mono rounded-lg hover:bg-white/20 transition flex items-center gap-1"
              >
                Open Meta Inbox <ExternalLink size={9} />
              </a>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}
