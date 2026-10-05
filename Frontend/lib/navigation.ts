/**
 * Sidebar navigation: the one list of screens the sidebar links to.
 *
 * Kept out of components/Sidebar.tsx so tests can read it without rendering
 * the sidebar (T05: a Roadmap screen must not be in this list unless it
 * carries the Roadmap label; see docs/screen-inventory.md).
 */
import {
  ShieldAlert, MessageSquare, Brain, Target, Lightbulb, Rocket, Calendar, Play, Zap,
  BarChart3, TrendingUp, Filter, Database, ScrollText, Settings, UserCog, ArrowUpRight,
  Users, FileText, Briefcase, Sparkles,
} from 'lucide-react';

// ── Navigation structure — matches FINAL PAGE MISSIONS MAP ──
export const menuSections = [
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

/** Every href the sidebar links to. */
export const NAV_HREFS: string[] = menuSections.flatMap((s) => s.links.map((l) => l.href));

// ── Screens that need a connected source (T04: no empty pages) ─────────────
// The ONE place this rule lives. A screen listed here is shown only when the
// account has connected at least one of its sources. Screens not listed are
// always shown. Provider ids are the ones the backend stores for a connection
// (`oauth_tokens.provider`, `integration_keys.provider`).

/** Ad and analytics sources: the KPI, forecast and change screens read their data. */
export const AD_AND_ANALYTICS_SOURCES = [
  'meta', 'google', 'google_ads', 'tiktok_ads', 'linkedin_ads', 'snapchat_ads',
] as const;

export const NAV_SOURCES: Record<string, readonly string[]> = {
  '/kpi-matrix': AD_AND_ANALYTICS_SOURCES,
  '/forecast': AD_AND_ANALYTICS_SOURCES,
  '/what-changed': AD_AND_ANALYTICS_SOURCES,
};

type Section = (typeof menuSections)[number];

/**
 * The sections and links to show. `connected` null means the connections
 * could not be read: then every entry is shown rather than guessing. Admins
 * always see every entry.
 */
export function visibleSections(
  sections: readonly Section[],
  connected: readonly string[] | null,
  isAdmin: boolean,
): Section[] {
  const have = new Set(connected ?? []);
  const shown = (href: string) => {
    if (href === '/admin') return isAdmin;
    if (isAdmin || connected === null) return true;
    const needs = NAV_SOURCES[href];
    return !needs || needs.some((p) => have.has(p));
  };
  return sections
    .map((s) => ({ ...s, links: s.links.filter((l) => shown(l.href)) }))
    .filter((s) => s.links.length > 0);
}
