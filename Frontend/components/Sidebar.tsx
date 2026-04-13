'use client';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { 
  Menu,
  ChevronDown, ChevronRight, LayoutDashboard, MessageSquare, 
  Target, Lightbulb, BarChart, Calendar, Play, Database, Settings, 
  UserCog, Network, Activity, Radar, Fingerprint, Users,
  TrendingUp, ShieldAlert, UploadCloud, Table, Crown, Brain, 
  Filter, LayoutGrid, ScrollText, User, Zap, Share2, Shield, Rocket,
  Compass, BarChart3, ArrowUpRight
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
  "/login": "Enter Intelligence. Exit Guesswork.",
  "/signup": "Start with Intelligence. Scale with Certainty.",
  "/plan-selection": "Choose Your Level of Control.",
  "/payment-confirm": "Power Activated. Intelligence Unlocked.",
  "/brand-dna": "Where Your Brand Becomes Art.",
  "/audience": "Know Exactly Who You Win.",
  "/ecosystem-connect": "Connect the Data. Activate the System.",
  "/baseline-snapshot": "Measure Before You Master.",
  "/swot-workspace": "Clarity Creates Advantage.",
  "/dashboard": "Control the Moment. Control the Market.",
  "/the-war-room": "Where Strategy Becomes Action.",
  "/chat": "Intelligence, On Demand.",
  "/market-radar": "See the Market Before It Moves.",
  "/strategy-engine": "We Don’t Grow. We Design Growth.",
  "/vision-lab": "Where Data Meets Design.",
  "/sentiment": "Perception is Data. We Read It.",
  "/intelligence": "Intelligence Leads. Data Decides. You Win.",
  "/navigation-hub": "Navigate with Precision.",
  "/campaigns": "Every Move, Measured.",
  "/content-calendar": "Timing is the Strategy.",
  "/live-stream": "See Performance as It Happens.",
  "/automation": "Execution Without Friction.",
  "/execution": "From Strategy to Reality.",
  "/kpi-matrix": "What Gets Measured Gets Mastered.",
  "/prediction-sim": "Predict. Act. Win.",
  "/evolution": "Growth, Engineered Over Time.",
  "/revenue": "Turn Performance into Profit.",
  "/forecast": "See What’s Next. Act First.",
  "/funnel": "Every Step Optimized.",
  "/simulator": "Test Before You Move.",
  "/action-table": "Decisions, Backed by Data.",
  "/archive": "Nothing is Lost. Everything is Insight.",
  "/mission-logs": "Every Action. Fully Accounted.",
  "/memory-archive": "Intelligence That Never Forgets.",
  "/admin": "Total System Control.",
  "/upgrade": "Scale Your Intelligence.",
  "/settings/account": "Your System. Your Identity.",
  "/settings/activity": "Track Every Move.",
  "/settings/api-health": "System Health. Always Visible.",
  "/settings/audience": "Refine Who You Target.",
  "/settings/automation": "Define How the System Acts.",
  "/settings/brand-dna": "Shape Your Identity Engine.",
  "/settings/integrations": "Connect Everything That Matters.",
  "/settings/notifications": "Stay Ahead of Every Signal.",
  "/settings/security": "Control Access. Protect Intelligence.",
};

const menuSections = [
  {
    name: "🛡️ COMMAND HUB",
    links: [
      { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      { name: "War Room", href: "/the-war-room", icon: ShieldAlert },
      { name: "Chat", href: "/chat", icon: MessageSquare },
    ]
  },
  {
    name: "🧬 INTELLIGENCE & STRATEGY",
    links: [
      { name: "Market Radar", href: "/market-radar", icon: Radar },
      { name: "Strategy Engine", href: "/strategy-engine", icon: Target },
      { name: "Vision Lab", href: "/vision-lab", icon: Lightbulb },
      { name: "Sentiment", href: "/sentiment", icon: Compass },
      { name: "Intelligence", href: "/intelligence", icon: Brain },
      { name: "Navigation Hub", href: "/navigation-hub", icon: Network },
    ]
  },
  {
    name: "🚀 EXECUTION",
    links: [
      { name: "Campaigns", href: "/campaigns", icon: Rocket },
      { name: "Content Calendar", href: "/content-calendar", icon: Calendar },
      { name: "Live Stream", href: "/live-stream", icon: Play },
      { name: "Automation", href: "/automation", icon: Zap },
      { name: "Execution", href: "/execution", icon: Rocket },
    ]
  },
  {
    name: "📊 ANALYSIS & FORECASTING",
    links: [
      { name: "KPI Matrix", href: "/kpi-matrix", icon: BarChart },
      { name: "Prediction Sim", href: "/prediction-sim", icon: TrendingUp },
      { name: "Evolution", href: "/evolution", icon: Brain },
      { name: "Revenue", href: "/revenue", icon: TrendingUp },
      { name: "Forecast", href: "/forecast", icon: BarChart3 },
      { name: "Funnel", href: "/funnel", icon: Filter },
      { name: "Simulator", href: "/simulator", icon: LayoutGrid },
      { name: "Action Table", href: "/action-table", icon: Table },
    ]
  },
  {
    name: "💾 SYSTEM PERSISTENCE",
    links: [
      { name: "Archive", href: "/archive", icon: Database },
      { name: "Mission Logs", href: "/mission-logs", icon: ScrollText },
      { name: "Memory Archive", href: "/memory-archive", icon: Database },
    ]
  },
  {
    name: "⚙️ ROOT CONTROLS",
    links: [
      { name: "Admin", href: "/admin", icon: UserCog },
      { name: "Upgrade", href: "/upgrade", icon: UploadCloud },
    ]
  },
  {
    name: "⚙️ SETTINGS",
    links: [
      { name: "Account Management", href: "/settings/account", icon: User },
      { name: "Activity Log", href: "/settings/activity", icon: Activity },
      { name: "API Health", href: "/settings/api-health", icon: Zap },
      { name: "Audience Settings", href: "/settings/audience", icon: Users },
      { name: "Automation Preferences", href: "/settings/automation", icon: Zap },
      { name: "Brand DNA Configuration", href: "/settings/brand-dna", icon: Fingerprint },
      { name: "Integrations", href: "/settings/integrations", icon: Share2 },
      { name: "Notifications", href: "/settings/notifications", icon: MessageSquare },
      { name: "Security & Permissions", href: "/settings/security", icon: Shield },
    ]
  }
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
          ? 'bg-black/95 border-r border-white/10 backdrop-blur-xl shadow-2xl' 
          : 'bg-transparent border-transparent'
      }`}
    >
      
      {/* 1. Top-left Fixed Header (Never disappears) */}
      <div className={`p-6 mb-2 transition-colors duration-300 ${isMasterMenuOpen ? 'border-b border-white/5' : 'border-transparent'}`}>
        <div className="flex items-start gap-3">
          {currentLogo && (
            <div className="relative">
              <img 
                src={currentLogo}
                alt="Marketing As Art Logo"
                className="w-10 h-10 rounded-2xl object-cover border border-white/20 shadow-[0_0_20px_rgba(255,184,0,0.25)]"
              />
              <div className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-[#FFB800] rounded-full border-2 border-black animate-pulse"></div>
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

      {/* 2. Master Toggle Button (Amazon Style) */}
      <div className="px-4 mb-2">
        <button 
          onClick={() => setIsMasterMenuOpen(!isMasterMenuOpen)}
          className={`w-full flex items-center gap-3 p-3 rounded-lg transition-all duration-300 border shadow-lg backdrop-blur-md ${
            isMasterMenuOpen 
              ? 'bg-[#FFB800]/10 border-[#FFB800]/30 text-[#FFB800]' 
              : 'bg-black/40 border-white/10 text-white hover:bg-black/60'
          }`}
        >
          <Menu size={18} className={isMasterMenuOpen ? 'text-[#FFB800]' : 'text-white'} />
          <span className="text-[11px] font-black tracking-widest uppercase">🖥️ THE CORE OS</span>
          {isMasterMenuOpen ? (
            <ChevronDown size={16} className="ml-auto opacity-50" />
          ) : (
            <ChevronRight size={16} className="ml-auto opacity-50" />
          )}
        </button>
      </div>

      {/* 3. The 7 Sections (Hidden by default, shown on toggle) */}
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
                  {isOpen ? <ChevronDown size={14} className="text-[#FFB800]" /> : <ChevronRight size={14} />}
                </button>
                
                {isOpen && (
                  <div className="mt-2 ml-1 border-l border-white/10 space-y-1 pl-3">
                    {section.links.map((link) => {
                      const isActive = pathname === link.href;
                      return (
                        <Link 
                          key={link.href} 
                          href={link.href}
                          className={`flex items-center gap-3 px-3 py-2 rounded-lg text-[11px] font-bold transition-all group/link ${
                            isActive 
                              ? 'bg-[#FFB800]/10 text-[#FFB800] border border-[#FFB800]/20' 
                              : 'text-white/40 hover:text-white hover:bg-white/5'
                          }`}
                        >
                          <link.icon size={14} className={isActive ? 'text-[#FFB800]' : 'group-hover/link:text-[#FFB800]/70'} />
                          <span className="tracking-tight uppercase">{link.name}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      )}

      {/* 4. Footer Fixed - Only visible when menu is open to match background style */}
      {isMasterMenuOpen && (
        <div className="p-4 border-t border-white/5 bg-transparent mt-auto">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-1.5 h-1.5 bg-[#FFB800] rounded-full animate-pulse shadow-[0_0_8px_rgba(255,184,0,1)]"></div>
              <span className="text-[8px] font-mono text-white/30 uppercase tracking-widest">Neural Core v1.02 Online</span>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}