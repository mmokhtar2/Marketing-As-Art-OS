'use client';
import React, { useState } from 'react';
import { CheckCircle, ArrowRight, Activity, Zap, Globe, ShoppingBag, Mail, BarChart3, MessageSquare } from 'lucide-react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';

const PLATFORMS = [
  // Advertising
  {
    category: 'Advertising',
    items: [
      { id: 'meta_ads',      name: 'Meta Ads',         sub: 'Facebook & Instagram Ads',  icon: '📘', color: '#1877F2' },
      { id: 'google_ads',    name: 'Google Ads',       sub: 'Search & Display',          icon: '🔍', color: '#4285F4' },
      { id: 'tiktok_ads',    name: 'TikTok Ads',       sub: 'Short-form Video Ads',      icon: '🎵', color: '#010101' },
      { id: 'snapchat_ads',  name: 'Snapchat Ads',     sub: 'Story & Discover Ads',      icon: '👻', color: '#FFFC00' },
      { id: 'linkedin_ads',  name: 'LinkedIn Ads',     sub: 'B2B Sponsored Content',     icon: '💼', color: '#0A66C2' },
      { id: 'twitter_ads',   name: 'X / Twitter Ads',  sub: 'Promoted Tweets',           icon: '🐦', color: '#1D9BF0' },
    ]
  },
  // Social Media
  {
    category: 'Social Channels',
    items: [
      { id: 'instagram',  name: 'Instagram',   sub: 'Posts, Stories & Reels',    icon: '📸', color: '#E1306C' },
      { id: 'tiktok',     name: 'TikTok',      sub: 'Short-form Video',          icon: '🎵', color: '#69C9D0' },
      { id: 'facebook',   name: 'Facebook',    sub: 'Pages & Groups',            icon: '👍', color: '#1877F2' },
      { id: 'youtube',    name: 'YouTube',     sub: 'Video & Shorts',            icon: '▶️', color: '#FF0000' },
      { id: 'linkedin',   name: 'LinkedIn',    sub: 'Professional Network',      icon: '💼', color: '#0A66C2' },
      { id: 'twitter',    name: 'X / Twitter', sub: 'Tweets & Spaces',           icon: '🐦', color: '#1D9BF0' },
      { id: 'pinterest',  name: 'Pinterest',   sub: 'Visual Discovery',          icon: '📌', color: '#E60023' },
    ]
  },
  // E-Commerce
  {
    category: 'E-Commerce',
    items: [
      { id: 'shopify',      name: 'Shopify',      sub: 'Online Store',       icon: '🛍️', color: '#96BF48' },
      { id: 'woocommerce',  name: 'WooCommerce',  sub: 'WordPress Store',    icon: '🛒', color: '#7F54B3' },
      { id: 'amazon',       name: 'Amazon',       sub: 'Marketplace',        icon: '📦', color: '#FF9900' },
      { id: 'noon',         name: 'Noon',         sub: 'MENA Marketplace',   icon: '🟡', color: '#F5DF4D' },
    ]
  },
  // Analytics & SEO
  {
    category: 'Analytics & SEO',
    items: [
      { id: 'ga4',            name: 'Google Analytics 4', sub: 'Website Traffic',       icon: '📊', color: '#E37400' },
      { id: 'semrush',        name: 'SEMrush',            sub: 'SEO & Keyword Research', icon: '🔎', color: '#FF642D' },
      { id: 'meta_pixel',     name: 'Meta Pixel',         sub: 'Conversion Tracking',   icon: '🎯', color: '#1877F2' },
      { id: 'hotjar',         name: 'Hotjar',             sub: 'Heatmaps & Recordings', icon: '🔥', color: '#FF3C00' },
      { id: 'google_search',  name: 'Google Search Console', sub: 'SEO Performance',   icon: '🌐', color: '#4285F4' },
    ]
  },
  // CRM & Email
  {
    category: 'CRM & Email',
    items: [
      { id: 'hubspot',      name: 'HubSpot',     sub: 'CRM & Marketing Hub', icon: '🧲', color: '#FF7A59' },
      { id: 'mailchimp',    name: 'Mailchimp',   sub: 'Email Campaigns',     icon: '✉️', color: '#FFE01B' },
      { id: 'klaviyo',      name: 'Klaviyo',     sub: 'Email & SMS',         icon: '📧', color: '#1F1F1F' },
      { id: 'salesforce',   name: 'Salesforce',  sub: 'Enterprise CRM',      icon: '☁️', color: '#00A1E0' },
      { id: 'zoho',         name: 'Zoho CRM',    sub: 'CRM Platform',        icon: '🔷', color: '#E42527' },
    ]
  },
];

export default function EcosystemConnectPage() {
  const router = useRouter();
  const [connected, setConnected] = useState<Set<string>>(new Set());
  const [activeCategory, setActiveCategory] = useState('Advertising');

  const toggle = (id: string) => {
    setConnected(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const currentCategory = PLATFORMS.find(p => p.category === activeCategory);

  return (
    <div className="relative min-h-screen w-full" style={{ fontFamily: "'Violet-Void', sans-serif" }}>

      {/* ✅ BG outside transform */}
      <div className="fixed inset-0 -z-10 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/24.jpg')" }} />
      <div className="fixed inset-0 -z-10 bg-black/40" />

      {/* ✅ Logo outside transform */}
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

        <div className="relative z-10 flex flex-col min-h-screen px-12 pt-24 pb-10 gap-8">

          {/* Page title */}
          <div className="text-center">
            <h1 className="text-5xl font-black tracking-[0.3em] text-[#F8FAFC]">ECOSYSTEM</h1>
            <p className="text-[#8B5CF6] text-xs tracking-[0.4em] mt-2 font-mono">
              CONNECT YOUR MARKETING TOOLS // STAGE 04
            </p>
            {connected.size > 0 && (
              <p className="text-[#C4B5FD] text-xs mt-2 font-mono">
                {connected.size} platform{connected.size > 1 ? 's' : ''} connected
              </p>
            )}
          </div>

          <div className="flex gap-8 flex-1">

            {/* LEFT — Category nav + platform grid */}
            <div className="flex-1 flex flex-col gap-5">

              {/* Category tabs */}
              <div className="flex gap-2 flex-wrap">
                {PLATFORMS.map(p => (
                  <button key={p.category} onClick={() => setActiveCategory(p.category)}
                    className={`px-5 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all ${
                      activeCategory === p.category
                        ? 'bg-[#8B5CF6] border-[#8B5CF6] text-white shadow-[0_0_15px_rgba(139,92,246,0.4)]'
                        : 'bg-white/10 border-white/20 text-[#C4B5FD] hover:border-[#8B5CF6]/50'
                    }`}>
                    {p.category}
                    {p.items.filter(i => connected.has(i.id)).length > 0 && (
                      <span className="ml-2 bg-[#8B5CF6]/40 text-white px-1.5 py-0.5 rounded-full text-[8px]">
                        {p.items.filter(i => connected.has(i.id)).length}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {/* Platform grid */}
              <div className="grid grid-cols-3 gap-4">
                {currentCategory?.items.map((platform) => (
                  <div key={platform.id}
                    className={`relative flex items-center justify-between p-5 rounded-2xl border transition-all cursor-pointer group ${
                      connected.has(platform.id)
                        ? 'bg-[#8B5CF6]/20 border-[#8B5CF6] shadow-[0_0_12px_rgba(139,92,246,0.3)]'
                        : 'bg-white/5 border-white/15 hover:border-[#8B5CF6]/50 hover:bg-white/10'
                    }`}
                    onClick={() => toggle(platform.id)}>
                    <div className="flex items-center gap-3">
                      <span className="text-2xl">{platform.icon}</span>
                      <div>
                        <p className="text-xs font-black uppercase tracking-wide text-[#F8FAFC]">{platform.name}</p>
                        <p className="text-[9px] font-mono text-[#C4B5FD] mt-0.5">{platform.sub}</p>
                      </div>
                    </div>
                    <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all ${
                      connected.has(platform.id)
                        ? 'bg-[#8B5CF6] border-[#8B5CF6]'
                        : 'border-white/30 group-hover:border-[#8B5CF6]/60'
                    }`}>
                      {connected.has(platform.id) && <CheckCircle size={14} className="text-white" />}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* RIGHT — Status panel */}
            <div className="w-[280px] flex flex-col gap-5">

              {/* Connected list */}
              <div className="bg-white/5 border border-white/15 rounded-2xl p-6 flex-1">
                <h3 className="text-sm font-black uppercase tracking-widest text-[#F8FAFC] mb-5 flex items-center gap-2">
                  <Activity size={16} className="text-[#8B5CF6]" /> Connected
                </h3>
                {connected.size === 0 ? (
                  <p className="text-xs text-[#C4B5FD] font-mono tracking-wider leading-relaxed opacity-60">
                    Click any platform to connect it to your AI system.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {PLATFORMS.flatMap(cat => cat.items)
                      .filter(p => connected.has(p.id))
                      .map(p => (
                        <div key={p.id} className="flex items-center gap-3 text-[10px] font-mono text-[#C4B5FD] uppercase tracking-wider">
                          <span>{p.icon}</span>
                          <span>{p.name}</span>
                          <CheckCircle size={12} className="text-[#8B5CF6] ml-auto" />
                        </div>
                      ))
                    }
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="flex flex-col gap-3">
                <button onClick={() => router.push('/dashboard')}
                  disabled={connected.size === 0}
                  className={`w-full p-4 font-black uppercase text-[11px] tracking-[0.3em] flex items-center justify-between rounded-xl transition-all ${
                    connected.size > 0
                      ? 'bg-[#8B5CF6] text-white hover:bg-[#7C3AED] shadow-[0_0_20px_rgba(139,92,246,0.4)]'
                      : 'bg-white/10 text-white/30 cursor-not-allowed'
                  }`}>
                  <span>Launch War Room</span>
                  <ArrowRight size={16} />
                </button>
                <button onClick={() => router.push('/dashboard')}
                  className="w-full p-3 border border-white/20 text-[#C4B5FD]/60 font-black uppercase text-[10px] tracking-[0.3em] rounded-xl hover:text-[#F8FAFC] hover:border-white/40 transition-all text-center">
                  Skip for now
                </button>
              </div>

            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
