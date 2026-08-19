'use client';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Menu, ChevronDown, ChevronRight,
  ShieldAlert, MessageSquare,
  Brain, Target, Lightbulb, Compass,
  Rocket, Calendar, Play, Zap,
  BarChart3, TrendingUp, Filter,
  Database, ScrollText,
  Settings, UserCog, ArrowUpRight,
  Users, FileText, Briefcase, PieChart, Sparkles
} from 'lucide-react';

const logoImages = [
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo2.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo3.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo4.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo5.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo6.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo7.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo8.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo9.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo10.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo1.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo100.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo11.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo101.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo12.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo13.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo14.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo15.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo16.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo17.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo20.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo66.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo67.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo68.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo70.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo76.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo79.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo88.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo89.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo90.jpg",
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo99.jpg"
];

const sloganMap: Record<string, string> = {
  "/war-room": "Where Strategy Becomes Action.",
  "/the-war-room": "Where Strategy Becomes Action.",
  "/chat": "Intelligence, On Demand.",
  "/intelligence": "Intelligence Leads. Data Decides. You Win.",
  "/strategy-engine": "We Don't Grow. We Design Growth.",
  "/vision-lab": "Where Data Meets Design.",
  "/campaigns": "Every Move, Measured.",
  "/landing-pages": "Convert Attention Into Revenue.",
  "/automation": "Execution Without Friction.",
  "/live-stream": "See Performance as It Happens.",
  "/leads": "Hot Leads. Instant Action.",
  "/crm": "Pipeline Clarity. Revenue Certainty.",
  "/kpi-matrix": "What Gets Measured Gets Mastered.",
  "/forecast": "See What's Next. Act First.",
  "/evolution": "Growth, Engineered Over Time.",
  "/market-opportunity": "Find the Gap. Own the Market.",
  "/archive": "Nothing is Lost. Everything is Insight.",
  "/logs": "Every Action. Fully Accounted.",
  "/settings": "Your System. Your Identity.",
  "/admin": "Total System Control.",
  "/upgrade": "Scale Your Intelligence.",
  "/whatsapp-inbox": "Every Conversation. Captured. Converted.",
};

// ── Navigation structure — matches FINAL PAGE MISSIONS MAP ──
const menuSections = [
  {
    name: "🛡️ COMMAND HUB",
    links: [
      {
        name: "War Room",
        href: "/war-room",
        icon: ShieldAlert,
        tabs: ["Executive", "Tactical"],
      },
      { name: "Chat", href: "/chat", icon: MessageSquare },
    ],
  },
  {
    name: "🧬 INTELLIGENCE SYSTEM",
    links: [
      {
        name: "Intelligence",
        href: "/intelligence",
        icon: Brain,
        tabs: ["Market", "Sentiment", "Competitor", "Predict"],
      },
      { name: "Strategy Engine", href: "/strategy-engine", icon: Target },
      { name: "Market Opportunity", href: "/market-opportunity", icon: Sparkles },
      // Added by the UI migration (design handoff §04 intelligence cluster).
      // These four routes exist but had no inbound link — the navigation audit
      // flagged them as unreachable. No backend is wired to them yet, so every
      // value they render is explicitly NotComputed / not-connected.
      { name: "What Changed", href: "/what-changed", icon: Brain },
      { name: "Customer Intelligence", href: "/customer-intelligence", icon: Brain },
      { name: "Voice of Customer", href: "/voice-of-customer", icon: Brain },
      { name: "Competitor Radar", href: "/competitor-radar", icon: Target },
    ],
  },
  {
    name: "🎨 CREATIVE",
    links: [
      { name: "Vision Lab", href: "/vision-lab", icon: Lightbulb },
    ],
  },
  {
    name: "🚀 EXECUTION SYSTEM",
    links: [
      {
        name: "Campaigns",
        href: "/campaigns",
        icon: Rocket,
        tabs: ["Create", "Calendar"],
      },
      { name: "Landing Pages", href: "/landing-pages", icon: FileText },
      { name: "Automation", href: "/automation", icon: Zap },
      { name: "Live Stream", href: "/live-stream", icon: Play },
    ],
  },
  {
    name: "💼 PIPELINE SYSTEM",
    links: [
      {
        name: "Leads",
        href: "/leads",
        icon: Users,
        tabs: ["Hot", "Warm", "Cold"],
      },
      {
        name: "CRM",
        href: "/crm",
        icon: Briefcase,
        tabs: ["Pipeline", "Revenue"],
      },
      { name: "WhatsApp Inbox", href: "/whatsapp-inbox", icon: MessageSquare },
    ],
  },
  {
    name: "📊 ANALYTICS SYSTEM",
    links: [
      {
        name: "KPI Matrix",
        href: "/kpi-matrix",
        icon: BarChart3,
        tabs: ["KPIs", "Funnel", "Actions"],
      },
      {
        name: "Forecast",
        href: "/forecast",
        icon: TrendingUp,
        tabs: ["Forecast", "Revenue"],
      },
      { name: "Evolution", href: "/evolution", icon: Filter },
    ],
  },
  {
    name: "💾 MEMORY SYSTEM",
    links: [
      { name: "Archive", href: "/archive", icon: Database },
      {
        name: "Logs",
        href: "/logs",
        icon: ScrollText,
        tabs: ["Live", "History"],
      },
    ],
  },
  {
    name: "⚙️ CONTROL LAYER",
    links: [
      { name: "Settings", href: "/settings", icon: Settings },
      { name: "Admin", href: "/admin", icon: UserCog },
      { name: "Upgrade", href: "/upgrade", icon: ArrowUpRight },
    ],
  },
];

export default function Sidebar() {
  const pathname = usePathname();
  const [isMasterMenuOpen, setIsMasterMenuOpen] = useState<boolean>(false);
  const [openGroups, setOpenGroups] = useState<string[]>([]);
  const [currentLogo, setCurrentLogo] = useState<string>("");
  const [currentSlogan, setCurrentSlogan] = useState<string>("THE ART OF MARKETING, MASTERED BY INTELLIGENCE.");

  useEffect(() => {
    const randomLogo = logoImages[Math.floor(Math.random() * logoImages.length)];
    setCurrentLogo(randomLogo);
    const pageSlogan = sloganMap[pathname] || "THE ART OF MARKETING, MASTERED BY INTELLIGENCE.";
    setCurrentSlogan(pageSlogan);
  }, [pathname]);

  const toggleGroup = (title: string) => {
    setOpenGroups(prev =>
      prev.includes(title) ? prev.filter(t => t !== title) : [...prev, title]
    );
  };

  return (
    <aside
      onMouseLeave={() => setIsMasterMenuOpen(false)}
      className={`w-72 h-screen flex flex-col z-50 sticky top-0 transition-all duration-300 ${
        isMasterMenuOpen
          ? 'bg-maa-panel border-r border-white/10 backdrop-blur-xl shadow-2xl'
          : 'bg-transparent border-transparent'
      }`}
    >
      {/* Header */}
      <div className={`p-6 mb-2 transition-colors duration-300 ${isMasterMenuOpen ? 'border-b border-white/5' : 'border-transparent'}`}>
        <div className="flex items-start gap-3">
          {currentLogo && (
            <div className="relative">
              <img
                src={currentLogo}
                alt="Marketing As Art Logo"
                className="w-10 h-10 rounded-2xl object-cover border border-white/20 shadow-[0_0_20px_rgba(255,184,0,0.25)]"
              />
              <div className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-[#FFB800] rounded-full border-2 border-black animate-pulse" />
            </div>
          )}
          <div className="flex flex-col drop-shadow-md">
            <h2 className="text-white font-black text-[13px] tracking-tighter leading-none uppercase italic">
              Marketing <span className="text-[#FFB800]">As Art</span>
            </h2>
            <p className="text-[8px] text-white/90 font-bold leading-tight mt-1.5 pr-2 uppercase tracking-tighter">
              {currentSlogan}
            </p>
          </div>
        </div>
      </div>

      {/* Toggle Button */}
      <div className="px-4 mb-2">
        <button
          onClick={() => setIsMasterMenuOpen(!isMasterMenuOpen)}
          className={`w-full flex items-center gap-3 p-3 rounded-lg transition-all duration-300 border shadow-lg backdrop-blur-md ${
            isMasterMenuOpen
              ? 'bg-[#FFB800]/10 border-[#FFB800]/30 text-[#FFB800]'
              : 'bg-maa-glass border-white/10 text-white hover:bg-maa-glass-deep'
          }`}
        >
          <Menu size={18} className={isMasterMenuOpen ? 'text-[#FFB800]' : 'text-white'} />
          <span className="text-[11px] font-black tracking-widest uppercase">🖥️ THE CORE OS</span>
          {isMasterMenuOpen
            ? <ChevronDown size={16} className="ml-auto opacity-50" />
            : <ChevronRight size={16} className="ml-auto opacity-50" />
          }
        </button>
      </div>

      {/* Navigation */}
      {isMasterMenuOpen && (
        <nav className="flex-1 overflow-y-auto px-4 pb-10 space-y-2 custom-scrollbar">
          {menuSections.map((section) => {
            const isOpen = openGroups.includes(section.name);
            return (
              <div key={section.name} className="mb-2">
                <button
                  onClick={() => toggleGroup(section.name)}
                  className={`w-full flex items-center justify-between p-2 rounded-md transition-all duration-300 ${
                    isOpen ? 'text-white bg-white/5' : 'text-white/30 hover:text-white/50'
                  }`}
                >
                  <span className="text-[10px] font-black tracking-[0.15em] uppercase">{section.name}</span>
                  {isOpen
                    ? <ChevronDown size={14} className="text-[#FFB800]" />
                    : <ChevronRight size={14} />
                  }
                </button>

                {isOpen && (
                  <div className="mt-2 ml-1 border-l border-white/10 space-y-1 pl-3">
                    {section.links.map((link) => {
                      const isActive = pathname === link.href || pathname.startsWith(link.href + '/');
                      return (
                        <div key={link.href}>
                          <Link
                            href={link.href}
                            className={`flex items-center gap-3 px-3 py-2 rounded-lg text-[11px] font-bold transition-all group/link ${
                              isActive
                                ? 'bg-[#FFB800]/10 text-[#FFB800] border border-[#FFB800]/20'
                                : 'text-white/40 hover:text-white hover:bg-white/5'
                            }`}
                          >
                            <link.icon size={14} className={isActive ? 'text-[#FFB800]' : 'group-hover/link:text-[#FFB800]/70'} />
                            <span className="tracking-tight uppercase flex-1">{link.name}</span>
                          </Link>
                          {/* Tab hints */}
                          {'tabs' in link && link.tabs && (
                            <div className="flex flex-wrap gap-1 pl-10 pb-1">
                              {link.tabs.map((tab: string) => (
                                <span key={tab}
                                  className="text-[8px] font-mono text-white/20 bg-white/5 px-1.5 py-0.5 rounded-full uppercase tracking-wide">
                                  {tab}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      )}

      {/* Footer */}
      {isMasterMenuOpen && (
        <div className="p-4 border-t border-white/5 bg-transparent mt-auto">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-1.5 h-1.5 bg-[#FFB800] rounded-full animate-pulse shadow-[0_0_8px_rgba(255,184,0,1)]" />
              <span className="text-[8px] font-mono text-white/30 uppercase tracking-widest">Neural Core v1.02 Online</span>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
