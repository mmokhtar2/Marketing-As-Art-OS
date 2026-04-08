'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { 
  ChevronDown, ChevronRight, LayoutDashboard, MessageSquare, 
  Target, Lightbulb, BarChart, Calendar, Play, Database, Settings, 
  UserCog, Rocket, Network, Activity, Radar, Fingerprint, Users,
  TrendingUp, ShieldAlert, UploadCloud, Camera, Table, Crown, Brain, 
  Filter, ScrollText, User, Zap, Share2, Shield
} from 'lucide-react';

const menuGroups = [
  {
    title: "🖥️ COMMAND HUB",
    links: [
      { name: "War Room", href: "/the-war-room", icon: ShieldAlert }, 
      { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      { name: "Chat", href: "/chat", icon: MessageSquare },
      { name: "Navigation Hub", href: "/navigation-hub", icon: Network },
    ]
  },
  {
    title: "🧬 INTELLIGENCE & STRATEGY",
    links: [
      { name: "Market Radar", href: "/market-radar", icon: Radar },
      { name: "Strategy Engine", href: "/strategy-engine", icon: Target },
      { name: "Competitive Suite", href: "/advanced-competitive-suite", icon: ShieldAlert },
      { name: "Baseline Snapshot", href: "/baseline-snapshot", icon: Camera },
      { name: "Action Table", href: "/action-table", icon: Table },
      { name: "Vision Lab", href: "/vision-lab", icon: Lightbulb },
      { name: "Funnel", href: "/funnel", icon: Filter },
    ]
  },
  {
    title: "🚀 EXECUTION",
    links: [
      { name: "Campaigns", href: "/campaigns", icon: Rocket },
      { name: "Content Calendar", href: "/content-calendar", icon: Calendar },
      { name: "Live Stream", href: "/live-stream", icon: Play },
    ]
  },
  {
    title: "📊 ANALYSIS",
    links: [
      { name: "Market Dominance", href: "/dominance", icon: Crown },
      { name: "KPI Matrix", href: "/kpi-matrix", icon: BarChart },
      { name: "Prediction Sim", href: "/prediction-sim", icon: TrendingUp },
    ]
  },
  {
    title: "💾 SYSTEM PERSISTENCE",
    links: [
      { name: "Mission Logs", href: "/mission-logs", icon: ScrollText },
      { name: "Archive", href: "/archive", icon: Database },
    ]
  }
];

export default function Sidebar() {
  const pathname = usePathname();
  // ✅ All sections collapsed by default
  const [openGroups, setOpenGroups] = useState<string[]>([]);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const toggleGroup = (title: string) => {
    setOpenGroups(prev => 
      prev.includes(title) ? prev.filter(t => t !== title) : [...prev, title]
    );
  };

  return (
    <aside className="w-72 h-screen bg-black border-r border-white/10 flex flex-col z-50">
      {/* BRANDING */}
      <div className="p-6 border-b border-white/5 mb-4">
        <div className="flex items-start gap-3">
          <div className="relative">
            <img src="/assets/u1.jpg" alt="Logo" className="w-10 h-10 rounded-lg object-cover border border-white/10" />
            <div className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-[#FFB800] rounded-full border-2 border-black animate-pulse"></div>
          </div>
          <div className="flex flex-col">
            <h2 className="text-white font-black text-[13px] tracking-tighter leading-none uppercase italic">
              Marketing <span className="text-[#FFB800]">As Art</span>
            </h2>
            <p className="text-[8px] text-white/60 font-bold leading-tight mt-1.5 uppercase tracking-tighter">
              THE ART OF MARKETING, MASTERED BY INTELLIGENCE.
            </p>
          </div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-4 pb-10 space-y-2 custom-scrollbar">
        {menuGroups.map((group) => {
          const isOpen = openGroups.includes(group.title);
          return (
            <div key={group.title} className="mb-1">
              <button 
                onClick={() => toggleGroup(group.title)}
                className={`w-full flex items-center justify-between p-3 rounded-md transition-all ${
                  isOpen ? 'text-white bg-white/5' : 'text-white/30 hover:text-white/50 hover:bg-white/[0.02]'
                }`}
              >
                <span className="text-[10px] font-black tracking-[0.15em] uppercase">{group.title}</span>
                {isOpen ? <ChevronDown size={14} className="text-[#FFB800]" /> : <ChevronRight size={14} />}
              </button>

              {isOpen && (
                <div className="mt-1 ml-2 border-l border-white/10 space-y-1 py-1">
                  {group.links.map((link) => {
                    const isActive = pathname === link.href;
                    return (
                      <Link 
                        key={link.href} 
                        href={link.href}
                        className={`flex items-center gap-3 px-4 py-2 rounded-lg text-[11px] font-bold transition-all ${
                          isActive ? 'bg-[#FFB800]/10 text-[#FFB800]' : 'text-white/40 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        <link.icon size={14} className={isActive ? 'text-[#FFB800]' : ''} />
                        <span className="uppercase">{link.name}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {/* ROOT CONTROLS */}
        <div className="mb-1">
          <button 
            onClick={() => toggleGroup("ROOT CONTROLS")}
            className={`w-full flex items-center justify-between p-3 rounded-md transition-all ${
              openGroups.includes("ROOT CONTROLS") ? 'text-white bg-white/5' : 'text-white/30 hover:text-white/50'
            }`}
          >
            <span className="text-[10px] font-black tracking-[0.15em] uppercase">⚙️ ROOT CONTROLS</span>
            {openGroups.includes("ROOT CONTROLS") ? <ChevronDown size={14} className="text-[#FFB800]" /> : <ChevronRight size={14} />}
          </button>
          
          {openGroups.includes("ROOT CONTROLS") && (
            <div className="mt-1 ml-2 border-l border-white/10 space-y-1 py-1">
                {/* Settings Sub-Toggle */}
                <button 
                  onClick={() => setIsSettingsOpen(!isSettingsOpen)}
                  className="w-full flex items-center justify-between px-4 py-2 text-[11px] font-bold text-white/40 hover:text-white"
                >
                  <div className="flex items-center gap-3">
                    <Settings size={14} className={isSettingsOpen ? "text-[#FFB800]" : ""} />
                    <span className="uppercase">Settings</span>
                  </div>
                  {isSettingsOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                </button>

                {isSettingsOpen && (
                  <div className="ml-6 border-l border-[#FFB800]/20 space-y-1 mb-2">
                    {[
                      { name: 'Account', href: '/settings/account', icon: User },
                      { name: 'Brand DNA', href: '/settings/brand-dna', icon: Fingerprint },
                      { name: 'Audience', href: '/settings/audience', icon: Users },
                      { name: 'Security', href: '/settings/security', icon: Shield },
                    ].map((s) => (
                      <Link key={s.href} href={s.href} className="flex items-center gap-3 px-4 py-1.5 text-[10px] text-white/30 hover:text-[#FFB800]">
                        <s.icon size={12} /> <span className="uppercase">{s.name}</span>
                      </Link>
                    ))}
                  </div>
                )}

                {[
                  { name: "Admin", href: "/admin", icon: UserCog },
                  { name: "Upgrade", href: "/upgrade", icon: UploadCloud },
                ].map((link) => (
                  <Link 
                    key={link.href} 
                    href={link.href}
                    className={`flex items-center gap-3 px-4 py-2 rounded-lg text-[11px] font-bold ${
                      pathname === link.href ? 'text-[#FFB800]' : 'text-white/40 hover:text-white'
                    }`}
                  >
                    <link.icon size={14} />
                    <span className="uppercase">{link.name}</span>
                  </Link>
                ))}
            </div>
          )}
        </div>
      </nav>

      <div className="p-4 border-t border-white/5 opacity-30 text-[8px] font-mono tracking-widest uppercase text-center">
        Neural Core v1.02 Online
      </div>
    </aside>
  );
}