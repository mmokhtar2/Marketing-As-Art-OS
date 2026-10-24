'use client';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEntitlements } from '@/components/entitlements/EntitlementsProvider';
import {
  Menu, ChevronDown, ChevronRight, MoreVertical, X,
  ShieldAlert, MessageSquare,
  Brain, Target, Lightbulb, Compass,
  Rocket, Calendar, Play, Zap,
  BarChart3, TrendingUp, Filter,
  Database, ScrollText,
  Settings, UserCog, ArrowUpRight,
  Users, FileText, Briefcase, PieChart, Sparkles
} from 'lucide-react';

const BIAA_LOGO_URL =
  "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/Brand%20Logo.jpg";

const slogansList = [
  "Science Informs. Intelligence Decides. Technology Delivers.",
  "Built on Science. Driven by Intelligence. Engineered for Outcomes.",
  "The Intelligence Layer Where Science Becomes Business Success.",
  "Science Leads. Intelligence Decides. Technology Executes.",
  "Where Intelligence Is Engineered, Success Is Decided.",
  "Rooted in Science. Driven by Intelligence. Engineered for Impact.",
  "Master the Science. Command the Future. Engineer the Outcome.",
  "Engineering Intelligence. Determining What Happens Next.",
  "Where Science Becomes Intelligence. Where Intelligence Becomes Action."
];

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
      { name: "Content Calendar", href: "/content-calendar", icon: Calendar },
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
  const { entitlements } = useEntitlements();
  const isAdmin = Boolean(entitlements?.is_admin);
  const [isMasterMenuOpen, setIsMasterMenuOpen] = useState<boolean>(false);
  const [openGroups, setOpenGroups] = useState<string[]>([]);
  
  // Slogan rotation state with fade animation trigger
  const [sloganIndex, setSloganIndex] = useState<number>(0);
  const [fadeAnim, setFadeAnim] = useState<boolean>(true);

  useEffect(() => {
    const interval = setInterval(() => {
      setFadeAnim(false); // trigger fade out
      setTimeout(() => {
        setSloganIndex((prev) => (prev + 1) % slogansList.length);
        setFadeAnim(true); // trigger fade in
      }, 300);
    }, 5000); // rotates every 5 seconds
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    setIsMasterMenuOpen(false);
  }, [pathname]);

  const toggleGroup = (title: string) => {
    setOpenGroups(prev =>
      prev.includes(title) ? prev.filter(t => t !== title) : [...prev, title]
    );
  };

  const closeMenu = () => setIsMasterMenuOpen(false);
  const toggleMenu = () => setIsMasterMenuOpen(v => !v);

  const brandBlock = (
    <div className="flex flex-col items-center text-center gap-3 min-w-0 py-2">
      {/* Exact Logo & Rotating SVG Ring from HTML snippet */}
      <div className="relative flex items-center justify-center shrink-0 w-24 h-24 my-1">
        <div className="absolute inset-0 rounded-full bg-radial from-[rgba(255,138,31,0.2)] via-[rgba(47,140,255,0.1)] to-transparent blur-md animate-pulse" />
        <img
          src={BIAA_LOGO_URL}
          alt="BIAA AI OS Logo"
          className="w-16 h-16 rounded-full object-cover shadow-[0_0_25px_rgba(233,180,76,0.4)] border-2 border-[rgba(255,222,170,0.7)] animate-[spin_26s_linear_infinite]"
        />
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none animate-[spin_34s_linear_infinite]"
          viewBox="0 0 270 270"
        >
          <defs>
            <path id="sidebarRingPath" d="M 135,135 m -104,0 a 104,104 0 1,1 208,0 a 104,104 0 1,1 -208,0" />
          </defs>
          <text className="text-[10px] font-bold tracking-[1.5px] fill-[#f6dc9a]">
            <textPath href="#sidebarRingPath" startOffset="0%" textLength="654">
              UNDERSTAND  ──►  DISCOVER  ──►  DECIDE  ──►  CREATE  ──►  LEARN  ──►  SUCCEED  ──►  
            </textPath>
          </text>
        </svg>
      </div>

      {/* Brand Name & Animated Rotating Slogan */}
      <div className="flex flex-col items-center drop-shadow-md min-w-0 w-full px-1">
        <h2 className="text-transparent bg-clip-text bg-gradient-to-r from-[#f6dc9a] to-[#3aa7ff] font-extrabold text-[15px] tracking-[4px] leading-tight uppercase">
          BIAA AI OS
        </h2>
        <p className={`text-[8px] text-[rgba(169,220,255,0.85)] font-bold leading-tight mt-2 uppercase tracking-tight transition-opacity duration-300 ${fadeAnim ? 'opacity-100' : 'opacity-0'}`}>
          {slogansList[sloganIndex]}
        </p>
      </div>
    </div>
  );

  const coreOsButton = (
    <button
      onClick={toggleMenu}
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
  );

  const navSections = (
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
                {section.links.filter((link) => link.href !== '/admin' || isAdmin).map((link) => {
                  const isActive = pathname === link.href || pathname.startsWith(link.href + '/');
                  return (
                    <div key={link.href}>
                      <Link
                        href={link.href}
                        className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-[11px] font-bold transition-all group/link min-h-[40px] ${
                          isActive
                            ? 'bg-[#FFB800]/10 text-[#FFB800] border border-[#FFB800]/20'
                            : 'text-white/40 hover:text-white hover:bg-white/5 active:bg-white/10'
                        }`}
                      >
                        <link.icon size={14} className={isActive ? 'text-[#FFB800]' : 'group-hover/link:text-[#FFB800]/70'} />
                        <span className="tracking-tight uppercase flex-1 break-words">{link.name}</span>
                      </Link>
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
  );

  const footerBlock = (
    <div className="p-4 border-t border-white/5 bg-transparent mt-auto">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-1.5 h-1.5 bg-[#FFB800] rounded-full animate-pulse shadow-[0_0_8px_rgba(255,184,0,1)]" />
          <span className="text-[8px] font-mono text-white/30 uppercase tracking-widest">BIAA AI OS v1.02 Online</span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div className="md:hidden w-full bg-maa-bg/95 backdrop-blur-xl border-b border-white/10 z-40 relative">
        <div className="px-4 py-3 flex flex-col items-center justify-center gap-3">
          {brandBlock}
          <div className="w-full flex items-center justify-between">
            {coreOsButton}
            <button
              onClick={toggleMenu}
              aria-label={isMasterMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={isMasterMenuOpen}
              className="shrink-0 p-2.5 rounded-lg bg-maa-glass border border-white/10 text-white active:bg-white/10 ml-2"
            >
              <MoreVertical size={20} />
            </button>
          </div>
        </div>
      </div>

      {isMasterMenuOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex" role="dialog" aria-modal="true">
          <div
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={closeMenu}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[85vw] max-w-sm h-full bg-maa-panel border-r border-white/10 shadow-2xl flex flex-col overflow-y-auto custom-scrollbar animate-in slide-in-from-left duration-300">
            <div className="p-5 border-b border-white/5 flex items-center justify-between gap-3">
              {brandBlock}
              <button
                onClick={closeMenu}
                aria-label="Close navigation menu"
                className="shrink-0 p-2 rounded-lg bg-white/5 border border-white/10 text-white active:bg-white/10"
              >
                <X size={20} />
              </button>
            </div>
            <div className="px-4 pt-3">
              <div className="w-full flex items-center gap-3 p-3 rounded-lg border border-[#FFB800]/30 bg-[#FFB800]/10 text-[#FFB800] shadow-lg">
                <Menu size={18} className="text-[#FFB800]" />
                <span className="text-[11px] font-black tracking-widest uppercase">🖥️ THE CORE OS</span>
              </div>
            </div>
            {navSections}
            {footerBlock}
          </aside>
        </div>
      )}

      <aside
        onMouseLeave={closeMenu}
        className={`hidden md:flex w-72 h-screen flex-col z-50 sticky top-0 transition-all duration-300 ${
          isMasterMenuOpen
            ? 'bg-maa-panel border-r border-white/10 backdrop-blur-xl shadow-2xl'
            : 'bg-transparent border-transparent'
        }`}
      >
        <div className={`p-4 mb-2 transition-colors duration-300 ${isMasterMenuOpen ? 'border-b border-white/5' : 'border-transparent'}`}>
          {brandBlock}
        </div>
        <div className="px-4 mb-2">
          {coreOsButton}
        </div>
        {isMasterMenuOpen && navSections}
        {isMasterMenuOpen && footerBlock}
      </aside>
    </>
  );
}