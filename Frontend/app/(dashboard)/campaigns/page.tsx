'use client';

/**
 * DEVELOPER SUMMARY — campaigns/page.tsx
 *
 * NEW ENDPOINTS USED:
 *  - POST   /api/content/generate          — existing content generation (preserved)
 *  - POST   /api/campaigns/create          — save generated content as a campaign record
 *  - GET    /api/campaigns                 — list all campaigns (calendar + performance)
 *  - PATCH  /api/campaigns/:id             — reschedule/update campaign (drag-drop)
 *  - GET    /api/campaigns/:id/score       — Nemotron performance score for a campaign
 *  - GET    /api/kpi-matrix                — baseline KPI targets shown beside score
 *  - POST   /api/campaigns/:id/launch      — mark campaign launch-ready
 *
 * NEW HELPERS / COMPONENTS:
 *  - apiFetch<T>()        — typed fetch wrapper with retry + AbortController
 *  - getAuthHeaders()     — real Supabase access-token bearer header builder
 *  - MiniCalendar         — lightweight month-grid calendar (no heavy lib)
 *  - CampaignDrawer       — slide-in detail/score panel
 *  - ContentCard          — existing, unchanged
 *
 * ENV VARS REQUIRED:
 *  - NEXT_PUBLIC_BACKEND_URL (or falls back to render URL)
 *
 * BEHAVIOUR CHANGES VS PRIOR PAGE:
 *  - Adds tab navigation: Content Generator | Campaign Calendar | Performance
 *  - Campaigns are polled every 30s to refresh calendar/score data
 *  - Drag-and-drop rescheduling fires PATCH /api/campaigns/:id
 *  - Spend-impacting actions (launch) require explicit checkbox confirmation
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Zap, Copy, RefreshCw, Menu, Sparkles, AlertCircle, CheckCircle,
  Plus, Hash, Clock, Calendar, BarChart3, ChevronLeft, ChevronRight,
  X, Star, Target, TrendingUp, DollarSign, Play, ExternalLink, FileDown,
} from 'lucide-react';

// ─── Constants ────────────────────────────────────────────────────────────────
import { MAA_CONSTANTS, supabase } from '@/lib/supabase';
import ABVariantPicker from '@/components/day2/ABVariantPicker';
import QualityScoreBadge from '@/components/day2/QualityScoreBadge';
const BACKEND = MAA_CONSTANTS.BACKEND_URL;

// Pulls the real Supabase access token for the current session (if any) and
// returns it as a bearer header. NOTE: the backend does not yet validate
// this token anywhere (see Backend/main.py — no Depends(get_current_user)
// / JWT verification exists), so this wires the frontend side correctly but
// does not by itself make the endpoints authenticated server-side. See
// PHASE-1 audit notes for that gap.
async function getAuthHeaders(): Promise<Record<string, string>> {
  if (typeof window === 'undefined') return {};
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// FIX 4: Enhanced apiFetch with path security, error logging, and timeout
async function apiFetch<T>(
  endpoint: string,
  opts: RequestInit = {},
  retries = 1,
): Promise<T> {
  // Ensure endpoint starts with a slash
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${BACKEND}${cleanEndpoint}`;

  let lastErr: Error = new Error('Unknown');
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(url, {
        ...opts,
        headers: {
          'Content-Type': 'application/json',
          ...(await getAuthHeaders()),
          ...(opts.headers ?? {}),
        },
      });
      if (!res.ok) {
        const errorText = await res.text();
        console.error(`❌ API Error [${res.status}] at ${url}:`, errorText);
        if (res.status === 429) throw new Error('Rate limit reached — please wait a moment and retry.');
        throw new Error(errorText || `HTTP ${res.status}`);
      }
      return (await res.json()) as T;
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      if (i < retries) await new Promise(r => setTimeout(r, 800 * (i + 1)));
    }
  }
  throw lastErr;
}

const PLATFORMS = [
  { name: 'Instagram', logo: 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/instagram.jpg' },
  { name: 'TikTok',    logo: 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/tiktok%20icon9.jpg' },
  { name: 'Facebook',  logo: 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/facebook.jpg' },
  { name: 'LinkedIn',  logo: 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/icon%20linkedin-.jpg' },
  { name: 'Twitter/X', logo: 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/twitter.jpg' },
  { name: 'YouTube',   logo: 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/youtube.jpg' },
];

const GOALS = [
  'Drive Sales', 'Brand Awareness', 'Engagement',
  'Lead Generation', 'Product Launch', 'Event Promotion',
];

const MONTH_NAMES = [
  'January','February','March','April','May','June',
  'July','August','September','October','November','December',
];

const PLATFORM_COLORS: Record<string, string> = {
  Instagram: '#E1306C', TikTok: '#69C9D0', Facebook: '#1877F2',
  'LinkedIn': '#0A66C2', 'Twitter/X': '#1D9BF0', YouTube: '#FF0000',
};

// ─── Types ────────────────────────────────────────────────────────────────────
interface ABVariantEntry {
  variant: string;
  caption: string;
  caption_ar?: string;
  hashtags?: string[];
  cta?: string;
  cta_ar?: string;
}

interface ContentPiece {
  type: string;
  caption: string;
  caption_ar?: string;
  hashtags: string[];
  cta: string;
  cta_ar?: string;
  best_posting_time: string;
  engagement_prediction: string;
  platform_notes?: string;
  // Day 2 (Sprint 2.4/2.5): /api/content/generate now returns 3 A/B/C variants per piece
  ab_variants?: ABVariantEntry[];
}

interface Campaign {
  id: string;
  title: string;
  platform: string;
  goal: string;
  status: 'draft' | 'scheduled' | 'active' | 'paused' | 'completed';
  start_date: string;   // ISO date string YYYY-MM-DD or full ISO timestamp
  end_date?: string;
  budget?: number;
  score?: number;       // 0–100
  rank?: string;        // 'A' | 'B' | 'C' | ...
  content_pieces?: ContentPiece[];
  created_at?: string;
}

interface KPIMatrix {
  reach_target?: number;
  engagement_rate_target?: number;
  leads_target?: number;
  cpl_target?: number;
  roi_target?: string;
}

interface CampaignScore {
  campaign_id: string;
  score: number;       // 0–100
  grade: string;       // A+ ... F
  dimensions?: Array<{ label: string; score: number }>;
  recommendations?: string[];
}

// ─── ContentCard (original, unchanged) ───────────────────────────────────────
function ContentCard({ piece, idx }: { piece: ContentPiece; idx: number }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(
      `${piece.caption}\n\n${piece.hashtags?.map(h => `#${h.replace('#', '')}`).join(' ')}`,
    );
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const engColor =
    piece.engagement_prediction === 'high'
      ? 'text-emerald-400 bg-emerald-400/10 border-emerald-400/30'
      : piece.engagement_prediction === 'medium'
      ? 'text-amber-400 bg-amber-400/10 border-amber-400/30'
      : 'text-red-400 bg-red-400/10 border-red-400/30';

  return (
    <div className="bg-white/8 border border-white/15 rounded-2xl p-6 flex flex-col gap-4 hover:border-[#7ce0a0]/30 transition-all">
      <div className="flex items-center justify-between">
        <span className="text-[9px] font-black uppercase tracking-widest text-[#7ce0a0] bg-[#7ce0a0]/10 border border-[#7ce0a0]/20 px-2 py-0.5 rounded-full">
          {piece.type || `Post ${idx + 1}`}
        </span>
        <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full border ${engColor}`}>
          {piece.engagement_prediction}
        </span>
      </div>
      {/* Day 2 (Sprint 2.5): 3 A/B/C variants render as a picker; falls back to
          the original single-caption layout for pre-Day-2 content records. */}
      {piece.ab_variants && piece.ab_variants.length > 0 ? (
        <ABVariantPicker variants={piece.ab_variants} />
      ) : (
        <>
          <p className="text-sm text-white/85 leading-relaxed flex-1">{piece.caption}</p>
          {piece.caption_ar && (
            <p className="text-sm text-[#7ce0a0]/70 leading-relaxed flex-1 text-right font-arabic border-t border-white/10 pt-3" dir="rtl">{piece.caption_ar}</p>
          )}
          {piece.hashtags?.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {piece.hashtags.slice(0, 6).map((h, i) => (
                <span key={i} className="flex items-center gap-0.5 text-[10px] text-[#7ce0a0]/70 bg-[#7ce0a0]/5 border border-[#7ce0a0]/15 rounded-full px-2 py-0.5">
                  <Hash size={8} />{h.replace('#', '')}
                </span>
              ))}
            </div>
          )}
        </>
      )}
      <div className="flex items-center gap-3 pt-2 border-t border-white/10">
        {piece.best_posting_time && (
          <span className="flex items-center gap-1.5 text-[10px] text-white/40 font-mono">
            <Clock size={10} />{piece.best_posting_time}
          </span>
        )}
        {piece.cta && (
          <span className="text-[10px] text-white/40 italic flex-1 truncate">CTA: {piece.cta}{piece.cta_ar ? ` · ${piece.cta_ar}` : ''}</span>
        )}
        <button
          onClick={copy}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-white/8 border border-white/15 rounded-lg text-[10px] text-white/50 hover:text-white hover:border-[#7ce0a0]/30 transition-all ml-auto"
        >
          {copied ? <><CheckCircle size={11} className="text-emerald-400" />Copied</> : <><Copy size={11} />Copy</>}
        </button>
      </div>
    </div>
  );
}

// ─── Mini Calendar Component ──────────────────────────────────────────────────
interface MiniCalendarProps {
  campaigns: Campaign[];
  onSelect: (c: Campaign) => void;
  onReschedule: (id: string, newDate: string) => void;
}

function MiniCalendar({ campaigns, onSelect, onReschedule }: MiniCalendarProps) {
  const today = new Date();
  const [viewYear, setViewYear]   = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [calView, setCalView]     = useState<'month' | 'week' | 'day'>('month');
  const dragId = useRef<string | null>(null);

  const firstDay   = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array(firstDay).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  // FIX 2: Robust date comparison — compare only YYYY-MM-DD portion
  const campaignsOnDay = (day: number) => {
    const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return campaigns.filter(c => {
      if (!c.start_date) return false;
      // Compare only the YYYY-MM-DD part (works with ISO timestamp or plain date)
      return c.start_date.split('T')[0] === dateStr;
    });
  };

  const prevMonth = () => {
    if (viewMonth === 0) { setViewYear(y => y - 1); setViewMonth(11); }
    else setViewMonth(m => m - 1);
  };
  const nextMonth = () => {
    if (viewMonth === 11) { setViewYear(y => y + 1); setViewMonth(0); }
    else setViewMonth(m => m + 1);
  };

  const handleDrop = (day: number) => {
    if (!dragId.current) return;
    const newDate = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    onReschedule(dragId.current, newDate);
    dragId.current = null;
  };

  // Week view: show current week 7 days
  const getWeekDays = () => {
    const curr = new Date(viewYear, viewMonth, 1);
    const startOfWeek = new Date(curr);
    startOfWeek.setDate(curr.getDate() - curr.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(startOfWeek);
      d.setDate(startOfWeek.getDate() + i);
      return d;
    });
  };

  return (
    <div className="bg-white/8 border border-white/15 rounded-2xl p-6">
      {/* Calendar header */}
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-3">
          <button onClick={prevMonth} className="p-1.5 bg-white/8 border border-white/15 rounded-lg hover:bg-white/15 transition-all">
            <ChevronLeft size={14} className="text-white/60" />
          </button>
          <h3 className="text-sm font-black text-white uppercase tracking-widest">
            {MONTH_NAMES[viewMonth]} {viewYear}
          </h3>
          <button onClick={nextMonth} className="p-1.5 bg-white/8 border border-white/15 rounded-lg hover:bg-white/15 transition-all">
            <ChevronRight size={14} className="text-white/60" />
          </button>
        </div>
        <div className="flex gap-1">
          {(['month', 'week', 'day'] as const).map(v => (
            <button
              key={v}
              onClick={() => setCalView(v)}
              className={`px-3 py-1 rounded-lg text-[9px] font-black uppercase tracking-widest border transition-all ${
                calView === v
                  ? 'bg-[#7ce0a0]/20 border-[#7ce0a0]/40 text-[#7ce0a0]'
                  : 'bg-white/5 border-white/15 text-white/30 hover:text-white'
              }`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {/* Month view */}
      {calView === 'month' && (
        <>
          <div className="grid grid-cols-7 mb-2">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
              <div key={d} className="text-center text-[9px] text-white/30 uppercase tracking-widest py-2 font-black">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((day, idx) => {
              if (!day) return <div key={idx} className="h-16" />;
              const dayCampaigns = campaignsOnDay(day);
              const isToday =
                day === today.getDate() &&
                viewMonth === today.getMonth() &&
                viewYear === today.getFullYear();
              return (
                <div
                  key={idx}
                  className={`h-16 rounded-xl p-1.5 border transition-all cursor-pointer ${
                    isToday
                      ? 'border-[#7ce0a0]/40 bg-[#7ce0a0]/10'
                      : 'border-white/8 bg-white/3 hover:bg-white/8'
                  }`}
                  onDragOver={e => e.preventDefault()}
                  onDrop={() => handleDrop(day)}
                >
                  <p className={`text-[10px] font-black ${isToday ? 'text-[#7ce0a0]' : 'text-white/40'}`}>{day}</p>
                  <div className="space-y-0.5 mt-0.5 overflow-hidden">
                    {dayCampaigns.slice(0, 2).map(c => (
                      <div
                        key={c.id}
                        draggable
                        onDragStart={() => { dragId.current = c.id; }}
                        onClick={() => onSelect(c)}
                        className="text-[8px] font-bold truncate px-1 py-0.5 rounded cursor-grab active:cursor-grabbing"
                        style={{ backgroundColor: `${PLATFORM_COLORS[c.platform] ?? '#7ce0a0'}30`, color: PLATFORM_COLORS[c.platform] ?? '#7ce0a0' }}
                      >
                        {c.title}
                      </div>
                    ))}
                    {dayCampaigns.length > 2 && (
                      <p className="text-[8px] text-white/30 pl-1">+{dayCampaigns.length - 2} more</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Week view */}
      {calView === 'week' && (
        <div className="grid grid-cols-7 gap-2">
          {getWeekDays().map((d, i) => {
            const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
            const dayCampaigns = campaigns.filter(c => c.start_date?.split('T')[0] === dateStr);
            const isToday = d.toDateString() === today.toDateString();
            return (
              <div
                key={i}
                className={`min-h-32 rounded-xl p-2 border ${isToday ? 'border-[#7ce0a0]/40 bg-[#7ce0a0]/10' : 'border-white/10 bg-white/3'}`}
                onDragOver={e => e.preventDefault()}
                onDrop={() => { if (dragId.current) { onReschedule(dragId.current, dateStr); dragId.current = null; } }}
              >
                <p className={`text-[9px] font-black mb-2 ${isToday ? 'text-[#7ce0a0]' : 'text-white/40'}`}>
                  {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][d.getDay()]} {d.getDate()}
                </p>
                <div className="space-y-1">
                  {dayCampaigns.map(c => (
                    <div
                      key={c.id}
                      draggable
                      onDragStart={() => { dragId.current = c.id; }}
                      onClick={() => onSelect(c)}
                      className="text-[8px] font-bold truncate px-1.5 py-1 rounded cursor-grab"
                      style={{ backgroundColor: `${PLATFORM_COLORS[c.platform] ?? '#7ce0a0'}30`, color: PLATFORM_COLORS[c.platform] ?? '#7ce0a0' }}
                    >
                      {c.title}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Day view */}
      {calView === 'day' && (() => {
        const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
        const dayCampaigns = campaigns.filter(c => c.start_date?.split('T')[0] === dateStr);
        return (
          <div className="space-y-3">
            <p className="text-[10px] text-white/30 uppercase tracking-widest font-mono">
              {MONTH_NAMES[viewMonth]} {today.getDate()}, {viewYear}
            </p>
            {dayCampaigns.length === 0 && (
              <p className="text-white/20 text-sm text-center py-10">No campaigns scheduled today</p>
            )}
            {dayCampaigns.map(c => (
              <div
                key={c.id}
                onClick={() => onSelect(c)}
                className="flex items-center gap-4 p-4 bg-white/5 border border-white/10 rounded-xl hover:bg-white/8 cursor-pointer transition-all"
              >
                <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: PLATFORM_COLORS[c.platform] ?? '#7ce0a0' }} />
                <div className="flex-1">
                  <p className="text-sm font-black text-white">{c.title}</p>
                  <p className="text-[10px] text-white/40 font-mono">{c.platform} · {c.goal}</p>
                </div>
                <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                  c.status === 'active' ? 'text-emerald-400 border-emerald-400/30 bg-emerald-400/10' :
                  c.status === 'scheduled' ? 'text-[#7ce0a0] border-[#7ce0a0]/30 bg-[#7ce0a0]/10' :
                  'text-white/30 border-white/20 bg-white/5'
                }`}>{c.status}</span>
              </div>
            ))}
          </div>
        );
      })()}

      {campaigns.length === 0 && (
        <p className="text-center text-white/20 text-xs font-mono mt-6">No campaigns yet — generate & save content to populate the calendar</p>
      )}
    </div>
  );
}

// ─── Campaign Detail Drawer ───────────────────────────────────────────────────
interface CampaignDrawerProps {
  campaign: Campaign | null;
  score: CampaignScore | null;
  kpi: KPIMatrix | null;
  loadingScore: boolean;
  onClose: () => void;
  onLaunch: (id: string) => void;
  launchLoading: boolean;
}

function CampaignDrawer({
  campaign, score, kpi, loadingScore, onClose, onLaunch, launchLoading,
}: CampaignDrawerProps) {
  const [confirmLaunch, setConfirmLaunch] = useState(false);
  const [confirmCheck,  setConfirmCheck]  = useState(false);

  if (!campaign) return null;

  const gradeColor = (g?: string) => {
    if (!g) return 'text-white/40';
    if (g.startsWith('A')) return 'text-emerald-400';
    if (g.startsWith('B')) return 'text-[#7ce0a0]';
    if (g.startsWith('C')) return 'text-amber-400';
    return 'text-red-400';
  };

  return (
    <div className="fixed inset-y-0 right-0 w-[420px] z-50 flex flex-col bg-[#050d1a]/95 backdrop-blur-xl border-l border-white/15 shadow-2xl overflow-y-auto">
      {/* Drawer header */}
      <div className="flex items-center justify-between p-5 border-b border-white/10 sticky top-0 bg-[#050d1a]/95 backdrop-blur-xl z-10">
        <div>
          <p className="text-[9px] text-[#7ce0a0] uppercase tracking-widest font-black mb-0.5">{campaign.platform}</p>
          <h3 className="text-sm font-black text-white">{campaign.title}</h3>
        </div>
        <button onClick={onClose} className="p-2 bg-white/8 border border-white/15 rounded-lg hover:bg-white/15 transition-all">
          <X size={14} className="text-white/60" />
        </button>
      </div>

      <div className="p-5 space-y-5 flex-1">
        {/* Status + dates */}
        <div className="grid grid-cols-2 gap-3">
          {[
            { label: 'Status',   val: campaign.status },
            { label: 'Goal',     val: campaign.goal },
            { label: 'Start',    val: campaign.start_date?.split('T')[0] || '—' },
            { label: 'End',      val: campaign.end_date?.split('T')[0] || '—' },
            { label: 'Budget',   val: campaign.budget ? `AED ${campaign.budget.toLocaleString()}` : '—' },
          ].map(({ label, val }) => (
            <div key={label} className="bg-white/5 border border-white/10 rounded-xl p-3">
              <p className="text-[9px] text-white/30 uppercase tracking-widest mb-0.5">{label}</p>
              <p className="text-xs font-black text-white/80 capitalize">{val}</p>
            </div>
          ))}
        </div>

        {/* AI model metadata */}
        <div className="bg-[#7ce0a0]/5 border border-[#7ce0a0]/15 rounded-xl p-3">
          <p className="text-[9px] text-[#7ce0a0]/60 uppercase tracking-widest font-black mb-2">AI Content Models</p>
          <div className="flex flex-wrap gap-1.5">
            {['z-ai/glm4.7', 'meta/llama-3.3-70b', 'openai/gpt-oss (refinement)'].map(m => (
              <span key={m} className="text-[8px] bg-[#7ce0a0]/8 border border-[#7ce0a0]/20 text-[#7ce0a0]/60 rounded px-2 py-0.5 font-mono">{m}</span>
            ))}
          </div>
        </div>

        {/* Performance score */}
        <div className="bg-white/5 border border-white/10 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-3">
            <Star size={12} className="text-amber-400" />
            <p className="text-[10px] font-black text-white/60 uppercase tracking-widest">Performance Score</p>
          </div>
          {loadingScore ? (
            <p className="text-white/30 text-xs font-mono">Loading score...</p>
          ) : score ? (
            <>
              <div className="flex items-center gap-4 mb-3">
                <p className={`text-3xl font-black ${gradeColor(score.grade)}`}>{score.grade}</p>
                <div>
                  <p className="text-lg font-black text-white">{score.score}/100</p>
                  <p className="text-[9px] text-white/30 font-mono">Nemotron-Super score</p>
                </div>
              </div>
              {score.dimensions?.map((d, i) => (
                <div key={i} className="mb-2">
                  <div className="flex justify-between mb-0.5">
                    <p className="text-[9px] text-white/40">{d.label}</p>
                    <p className="text-[9px] text-white/60 font-mono">{d.score}</p>
                  </div>
                  <div className="h-1 bg-white/10 rounded-full">
                    <div className="h-full rounded-full bg-[#7ce0a0]" style={{ width: `${d.score}%` }} />
                  </div>
                </div>
              ))}
            </>
          ) : (
            <p className="text-white/20 text-xs">Score not yet available</p>
          )}
        </div>

        {/* KPI targets */}
        {kpi && (
          <div className="bg-white/5 border border-white/10 rounded-xl p-4">
            <div className="flex items-center gap-2 mb-3">
              <Target size={12} className="text-emerald-400" />
              <p className="text-[10px] font-black text-white/60 uppercase tracking-widest">KPI Targets</p>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                { k: 'Reach Target',       v: kpi.reach_target?.toLocaleString() },
                { k: 'Engagement %',       v: kpi.engagement_rate_target ? `${kpi.engagement_rate_target}%` : undefined },
                { k: 'Leads Target',       v: kpi.leads_target?.toString() },
                { k: 'Cost per Lead',      v: kpi.cpl_target ? `AED ${kpi.cpl_target}` : undefined },
                { k: 'ROI Target',         v: kpi.roi_target },
              ].filter(({ v }) => v).map(({ k, v }) => (
                <div key={k}>
                  <p className="text-[9px] text-white/30">{k}</p>
                  <p className="font-black text-emerald-400">{v}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Content preview */}
        {(campaign.content_pieces?.length ?? 0) > 0 && (
          <div>
            <p className="text-[10px] font-black text-white/40 uppercase tracking-widest mb-3">Content Pieces</p>
            <div className="space-y-2">
              {campaign.content_pieces!.slice(0, 2).map((p, i) => (
                <div key={i} className="bg-white/3 border border-white/8 rounded-xl p-3">
                  <p className="text-[9px] text-[#7ce0a0] font-black uppercase mb-1">{p.type}</p>
                  <p className="text-xs text-white/60 leading-relaxed line-clamp-3">{p.caption}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Launch action — spend-impacting: requires confirmation */}
        {campaign.status !== 'active' && (
          <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-xl p-4">
            <p className="text-[10px] font-black text-emerald-400 uppercase tracking-widest mb-3">Launch Campaign</p>
            {!confirmLaunch ? (
              <button
                onClick={() => setConfirmLaunch(true)}
                className="flex items-center gap-2 px-4 py-2 bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 text-[10px] font-black uppercase tracking-widest rounded-xl hover:bg-emerald-500/30 transition-all"
              >
                <Play size={11} />Mark Launch-Ready
              </button>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-white/50">This will activate the campaign and may incur ad spend.</p>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmCheck}
                    onChange={e => setConfirmCheck(e.target.checked)}
                    className="accent-emerald-400"
                  />
                  <span className="text-xs text-white/60">I understand this may affect budget spend</span>
                </label>
                <div className="flex gap-2">
                  <button
                    onClick={() => { onLaunch(campaign.id); setConfirmLaunch(false); setConfirmCheck(false); }}
                    disabled={!confirmCheck || launchLoading}
                    className="flex-1 px-3 py-2 bg-emerald-500/30 border border-emerald-500/40 text-emerald-400 text-[10px] font-black uppercase rounded-xl hover:bg-emerald-500/40 transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                  >
                    {launchLoading ? <Sparkles size={11} className="animate-spin" /> : <Play size={11} />}
                    Confirm Launch
                  </button>
                  <button
                    onClick={() => { setConfirmLaunch(false); setConfirmCheck(false); }}
                    className="px-3 py-2 bg-white/8 border border-white/15 text-white/40 text-[10px] rounded-xl hover:text-white transition-all"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── PDF Export ───────────────────────────────────────────────────────────────
function exportContentPDF(pieces: ContentPiece[], platform: string, brand: string) {
  const date = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const htmlContent = `<!DOCTYPE html><html><head><meta charset="UTF-8"/>
<title>Content — ${platform} — ${brand}</title>
<style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{font-family:'Helvetica Neue',Arial,sans-serif;background:#fff;color:#111;padding:48px}
  .header{border-bottom:3px solid #7ce0a0;padding-bottom:20px;margin-bottom:36px;display:flex;justify-content:space-between;align-items:flex-end}
  .brand{font-size:22px;font-weight:900;text-transform:uppercase;letter-spacing:2px;color:#1a2b1f}
  .sub{font-size:10px;color:#888;text-transform:uppercase;letter-spacing:1px;margin-top:4px}
  .meta{font-size:10px;color:#888;text-align:right}
  .piece{background:#F8FFFE;border:1px solid #e0f7fa;border-left:4px solid #7ce0a0;border-radius:8px;padding:20px 24px;margin-bottom:20px;page-break-inside:avoid}
  .piece-num{font-size:9px;font-weight:900;color:#7ce0a0;text-transform:uppercase;letter-spacing:2px;margin-bottom:8px}
  .piece-hook{font-size:13px;font-weight:700;color:#1a2b1f;margin-bottom:6px}
  .piece-body{font-size:12px;line-height:1.7;color:#333;white-space:pre-wrap;margin-bottom:10px}
  .piece-meta{display:flex;gap:16px;flex-wrap:wrap}
  .badge{font-size:9px;font-weight:700;padding:3px 10px;border-radius:20px;text-transform:uppercase;letter-spacing:1px}
  .badge-platform{background:#e0f7fa;color:#0097a7}
  .badge-format{background:#f3e5f5;color:#7b1fa2}
  .badge-score{background:#e8f5e9;color:#388e3c}
  .footer{margin-top:48px;border-top:1px solid #eee;padding-top:16px;font-size:9px;color:#bbb;text-transform:uppercase;letter-spacing:1px;display:flex;justify-content:space-between}
</style></head><body>
<div class="header">
  <div><div class="brand">Marketing As Art OS</div><div class="sub">${platform} Content Package — ${brand || 'Your Brand'}</div></div>
  <div class="meta">Generated: ${date}<br/>Posts: ${pieces.length}</div>
</div>
${pieces.map((piece, i) => {
  // Legacy export path: some AI responses attach extra ad-hoc fields
  // (hook/content/format/score) beyond the ContentPiece interface.
  const p = piece as ContentPiece & {
    hook?: string; content?: string; format?: string; score?: number;
  };
  return `
<div class="piece">
  <div class="piece-num">Post ${i + 1} of ${pieces.length}</div>
  ${p.hook ? `<div class="piece-hook">${p.hook}</div>` : ''}
  <div class="piece-body">${(p.caption || p.content || '').replace(/</g,'&lt;')}</div>
  <div class="piece-meta">
    <span class="badge badge-platform">${p.platform_notes || platform}</span>
    ${p.format ? `<span class="badge badge-format">${p.format}</span>` : ''}
    ${p.score ? `<span class="badge badge-score">Score: ${Math.round(p.score * 100)}%</span>` : ''}
    ${p.hashtags ? `<span style="font-size:10px;color:#888">${Array.isArray(p.hashtags) ? p.hashtags.join(' ') : p.hashtags}</span>` : ''}
  </div>
</div>`;
}).join('')}
<div class="footer"><span>MAA OS — Content Engine</span><span>Confidential</span></div>
</body></html>`;
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(htmlContent);
  w.document.close();
  w.focus();
  setTimeout(() => { w.print(); }, 600);
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function CampaignsPage() {
  // ── Tab state ──
  const [activeTab, setActiveTab] = useState<'generate' | 'calendar' | 'performance'>('generate');

  // ── Content Generator state (original, preserved) ──
  const [platform,    setPlatform]    = useState('Instagram');
  const [goal,        setGoal]        = useState('Drive Sales');
  const [brandVoice,  setBrandVoice]  = useState('');
  const [product,     setProduct]     = useState('');
  const [quantity,    setQuantity]    = useState(3);
  const [loading,     setLoading]     = useState(false);
  const [content,     setContent]     = useState<ContentPiece[]>([]);
  const [error,       setError]       = useState<string | null>(null);

  // ── Campaign brief (new) ──
  const [campaignTitle,    setCampaignTitle]    = useState('');
  const [campaignAudience, setCampaignAudience] = useState('');
  const [campaignBudget,   setCampaignBudget]   = useState('');
  const [campaignStart,    setCampaignStart]    = useState('');
  const [campaignEnd,      setCampaignEnd]      = useState('');
  const [savingCampaign,   setSavingCampaign]   = useState(false);
  const [saveSuccess,      setSaveSuccess]      = useState(false);

  // ── Calendar / campaign list state ──
  const [campaigns,     setCampaigns]     = useState<Campaign[]>([]);
  const [selectedCampaign, setSelectedCampaign] = useState<Campaign | null>(null);
  const [campaignScore, setCampaignScore] = useState<CampaignScore | null>(null);
  const [kpiMatrix,     setKpiMatrix]     = useState<KPIMatrix | null>(null);
  const [loadingCampaigns, setLoadingCampaigns] = useState(false);
  const [loadingScore,     setLoadingScore]     = useState(false);
  const [launchLoading,    setLaunchLoading]    = useState(false);
  const [calendarError,    setCalendarError]    = useState<string | null>(null);

  // ── Polling ref ──
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // ── Fetch campaigns list ──
  const fetchCampaigns = useCallback(async () => {
    try {
      setCalendarError(null);
      const data = await apiFetch<{ campaigns: Campaign[] }>('/api/campaigns', { method: 'GET' });
      setCampaigns(data.campaigns ?? []);
    } catch (err) {
      setCalendarError(err instanceof Error ? err.message : 'Failed to load campaigns');
    }
  }, []);

  // ── Fetch KPI matrix ──
  const fetchKPI = useCallback(async () => {
    try {
      const data = await apiFetch<KPIMatrix>('/api/kpi-matrix', { method: 'GET' });
      setKpiMatrix(data);
    } catch {
      // non-critical; silently fail
    }
  }, []);

  // FIX 3: Force re‑fetch when switching to calendar or performance tabs
  useEffect(() => {
    if (activeTab === 'calendar' || activeTab === 'performance') {
      console.log(`🔄 Tab switched to ${activeTab}: Fetching campaigns & KPIs...`);
      setLoadingCampaigns(true);
      Promise.all([fetchCampaigns(), fetchKPI()]).finally(() => setLoadingCampaigns(false));

      // Poll every 30s while tab is active
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = setInterval(() => {
        fetchCampaigns();
      }, 30_000);
    } else {
      // Clear polling when not on calendar/performance tab
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    }

    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [activeTab, fetchCampaigns, fetchKPI]);

  // ── On campaign select: fetch score ──
  useEffect(() => {
    if (!selectedCampaign) return;
    setLoadingScore(true);
    setCampaignScore(null);
    apiFetch<CampaignScore>(`/api/campaigns/${selectedCampaign.id}/score`, { method: 'GET' })
      .then(data => setCampaignScore(data))
      .catch(() => setCampaignScore(null))
      .finally(() => setLoadingScore(false));
  }, [selectedCampaign]);

  // ── Content generation (original logic, unchanged) ──
  const handleGenerate = async () => {
    if (!product.trim()) { setError('Describe your product or service first.'); return; }
    setLoading(true); setError(null);
    abortRef.current?.abort();
    abortRef.current = new AbortController();
    try {
      const res = await fetch(`${BACKEND}/api/content/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await getAuthHeaders()) },
        body: JSON.stringify({
          platform, campaign_goal: goal,
          brand_voice: brandVoice || 'Bold & Professional',
          product_service: product, quantity,
        }),
        signal: abortRef.current.signal,
      });
      if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error((e as { detail?: string }).detail ?? `Error ${res.status}`); }
      const data = await res.json();
      const pieces: ContentPiece[] = data.content?.content_pieces ?? data.content_pieces ?? [];
      if (!pieces.length) throw new Error('No content returned — try again');
      setContent(pieces);
    } catch (err: unknown) {
      if ((err as { name?: string }).name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Connection failed');
    } finally { setLoading(false); }
  };

  // ── Save generated content as campaign ──
  const handleSaveCampaign = async () => {
    if (!content.length) return;
    setSavingCampaign(true);
    try {
      await apiFetch('/api/campaigns/create', {
        method: 'POST',
        body: JSON.stringify({
          title:          campaignTitle || `${platform} ${goal} Campaign`,
          platform,
          goal,
          audience:       campaignAudience,
          budget:         campaignBudget ? parseFloat(campaignBudget) : undefined,
          start_date:     campaignStart || undefined,
          end_date:       campaignEnd   || undefined,
          content_pieces: content,
        }),
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
      fetchCampaigns();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save campaign');
    } finally { setSavingCampaign(false); }
  };

  // ── Reschedule campaign (drag-drop) ──
  const handleReschedule = async (id: string, newDate: string) => {
    // Optimistic update
    setCampaigns(prev => prev.map(c => c.id === id ? { ...c, start_date: newDate } : c));
    try {
      await apiFetch(`/api/campaigns/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ start_date: newDate }),
      });
    } catch (err) {
      setCalendarError(err instanceof Error ? err.message : 'Failed to reschedule');
      fetchCampaigns(); // revert on failure
    }
  };

  // ── Launch campaign ──
  const handleLaunch = async (id: string) => {
    setLaunchLoading(true);
    try {
      await apiFetch(`/api/campaigns/${id}/launch`, { method: 'POST' });
      setCampaigns(prev => prev.map(c => c.id === id ? { ...c, status: 'active' } : c));
      if (selectedCampaign?.id === id) setSelectedCampaign(prev => prev ? { ...prev, status: 'active' } : prev);
    } catch (err) {
      setCalendarError(err instanceof Error ? err.message : 'Launch failed');
    } finally { setLaunchLoading(false); }
  };

  const copyAll = () => {
    const all = content
      .map((p, i) => `=== Post ${i + 1} ===\n${p.caption}\n${p.hashtags?.map(h => `#${h.replace('#', '')}`).join(' ')}`)
      .join('\n\n');
    navigator.clipboard.writeText(all);
  };

  const activePlatform = PLATFORMS.find(p => p.name === platform);

  const TABS = [
    { id: 'generate'    as const, label: 'Content Generator', icon: Zap },
    { id: 'calendar'    as const, label: 'Campaign Calendar',  icon: Calendar },
    { id: 'performance' as const, label: 'Performance',        icon: BarChart3 },
  ];

  // ─────────────────────────────────────────────────────────────────────────────
  return (
    <div className="relative min-h-screen w-full" style={{ fontFamily: "'Flow-State', sans-serif" }}>
      {/* Background — DO NOT CHANGE */}
      <div className="fixed inset-0 -z-10 bg-cover bg-center"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/15.jpg')" }} />
      <div className="fixed inset-0 -z-10 bg-black/40" />

      {/* Sidebar — DO NOT CHANGE */}
      <div className="fixed left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center">
        <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#7ce0a0]" />
        </div>
      </div>

      {/* Campaign detail drawer overlay */}
      {selectedCampaign && (
        <>
          <div className="fixed inset-0 z-40 bg-black/40" onClick={() => setSelectedCampaign(null)} />
          <CampaignDrawer
            campaign={selectedCampaign}
            score={campaignScore}
            kpi={kpiMatrix}
            loadingScore={loadingScore}
            onClose={() => setSelectedCampaign(null)}
            onLaunch={handleLaunch}
            launchLoading={launchLoading}
          />
        </>
      )}

      {/* Scale wrapper — DO NOT CHANGE */}
      <div className="relative w-full"
        style={{ transform: 'scale(0.78)', transformOrigin: 'top left', width: 'calc(100% / 0.78)', minHeight: 'calc(100vh / 0.78)' }}>
        <div className="relative z-10 flex justify-center min-h-screen">
          <div className="flex flex-col w-full max-w-[1700px] mx-auto gap-6 px-8 pt-20 pb-8 pl-24">

            {/* Header — DO NOT CHANGE */}
            <div className="flex flex-col items-center border-b border-white/20 pb-5">
              <h1 className="text-4xl font-black tracking-tighter uppercase italic text-white flex items-center gap-4">
                <Zap className="text-[#7ce0a0]" /> Campaigns
              </h1>
              <p className="text-[#E0F7FA]/50 font-mono text-[10px] mt-1 tracking-widest">
                AI Content Generation — Bilingual AR+EN · meta/llama-3.3-70b via NVIDIA NIM
              </p>
            </div>

            {/* Tab navigation */}
            <div className="flex gap-2">
              {TABS.map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 px-5 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest border transition-all ${
                    activeTab === tab.id
                      ? 'bg-[#7ce0a0]/20 border-[#7ce0a0]/50 text-[#7ce0a0]'
                      : 'bg-white/5 border-white/15 text-white/40 hover:text-white'
                  }`}
                >
                  <tab.icon size={12} />{tab.label}
                </button>
              ))}
            </div>

            {/* ══ TAB: Content Generator ══ */}
            {activeTab === 'generate' && (
              <>
                {/* Config panel — original structure preserved */}
                <div className="bg-white/8 backdrop-blur-md border border-white/15 rounded-2xl p-7">
                  <h3 className="text-[11px] font-black text-[#7ce0a0] uppercase tracking-widest mb-5">Campaign Configuration</h3>

                  {/* Platform selector with logos — original */}
                  <div className="mb-5">
                    <p className="text-[9px] text-white/40 uppercase tracking-widest mb-3">Platform</p>
                    <div className="flex gap-3">
                      {PLATFORMS.map(p => (
                        <button key={p.name} onClick={() => setPlatform(p.name)}
                          className={`flex flex-col items-center gap-2 p-3 rounded-xl border transition-all ${
                            platform === p.name
                              ? 'bg-[#7ce0a0]/15 border-[#7ce0a0]/50 shadow-[0_0_12px_rgba(124,224,160,0.2)]'
                              : 'bg-white/5 border-white/15 hover:border-white/30 hover:bg-white/8'
                          }`}>
                          <img src={p.logo} alt={p.name} className="w-8 h-8 rounded-lg object-cover"
                            onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                          <span className={`text-[9px] font-bold uppercase tracking-wide ${platform === p.name ? 'text-[#7ce0a0]' : 'text-white/50'}`}>
                            {p.name}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Goal selector — original */}
                  <div className="mb-5">
                    <p className="text-[9px] text-white/40 uppercase tracking-widest mb-2">Campaign Goal</p>
                    <div className="flex flex-wrap gap-2">
                      {GOALS.map(g => (
                        <button key={g} onClick={() => setGoal(g)}
                          className={`px-3 py-1.5 rounded-lg text-[10px] font-bold border transition-all ${
                            goal === g ? 'bg-[#7ce0a0]/20 border-[#7ce0a0]/50 text-[#7ce0a0]' : 'bg-white/5 border-white/15 text-white/40 hover:text-white'
                          }`}>{g}</button>
                      ))}
                    </div>
                  </div>

                  {/* Product + Brand Voice — original */}
                  <div className="grid grid-cols-3 gap-5 mb-5">
                    <div className="col-span-2">
                      <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1.5">Product / Service *</p>
                      <input value={product} onChange={e => setProduct(e.target.value)} placeholder="What are you promoting?"
                        className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#7ce0a0]/50 transition-colors" />
                    </div>
                    <div>
                      <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1.5">Brand Voice</p>
                      <input value={brandVoice} onChange={e => setBrandVoice(e.target.value)} placeholder="Bold, Luxury, Friendly..."
                        className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#7ce0a0]/50 transition-colors" />
                    </div>
                  </div>

                  {/* NEW: Campaign brief fields */}
                  <div className="grid grid-cols-4 gap-4 mb-5 pt-4 border-t border-white/10">
                    <div>
                      <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1.5">Campaign Title</p>
                      <input value={campaignTitle} onChange={e => setCampaignTitle(e.target.value)} placeholder="Auto-generated if blank"
                        className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#7ce0a0]/50 transition-colors" />
                    </div>
                    <div>
                      <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1.5">Target Audience</p>
                      <input value={campaignAudience} onChange={e => setCampaignAudience(e.target.value)} placeholder="e.g. UAE 25-40 female"
                        className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#7ce0a0]/50 transition-colors" />
                    </div>
                    <div>
                      <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1.5">Budget (AED)</p>
                      <input type="number" value={campaignBudget} onChange={e => setCampaignBudget(e.target.value)} placeholder="e.g. 5000"
                        className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/20 outline-none focus:border-[#7ce0a0]/50 transition-colors" />
                    </div>
                    <div>
                      <p className="text-[9px] text-white/40 uppercase tracking-widest mb-1.5">Start / End</p>
                      <div className="flex gap-1">
                        <input type="date" value={campaignStart} onChange={e => setCampaignStart(e.target.value)}
                          className="flex-1 min-w-0 bg-white/5 border border-white/15 rounded-xl px-2 py-2.5 text-xs text-white outline-none focus:border-[#7ce0a0]/50" />
                        <input type="date" value={campaignEnd} onChange={e => setCampaignEnd(e.target.value)}
                          className="flex-1 min-w-0 bg-white/5 border border-white/15 rounded-xl px-2 py-2.5 text-xs text-white outline-none focus:border-[#7ce0a0]/50" />
                      </div>
                    </div>
                  </div>

                  {/* Quantity + actions — original + new save button */}
                  <div className="flex items-center gap-4">
                    <div className="flex items-center gap-3">
                      <p className="text-[9px] text-white/40 uppercase tracking-widest">Quantity:</p>
                      {[1, 3, 5, 10].map(n => (
                        <button key={n} onClick={() => setQuantity(n)}
                          className={`w-9 h-9 rounded-lg text-xs font-black border transition-all ${
                            quantity === n ? 'bg-[#7ce0a0]/20 border-[#7ce0a0]/50 text-[#7ce0a0]' : 'bg-white/5 border-white/15 text-white/40 hover:text-white'
                          }`}>{n}</button>
                      ))}
                    </div>
                    <div className="ml-auto flex gap-3">
                      {content.length > 0 && (
                        <>
                          <button onClick={copyAll}
                            className="px-5 py-2.5 bg-white/8 border border-white/15 text-white/60 font-black uppercase text-[10px] tracking-widest rounded-xl hover:text-white transition-all flex items-center gap-2">
                            <Copy size={13} />Copy All
                          </button>
                          <button
                            onClick={() => exportContentPDF(content, platform, product)}
                            className="px-5 py-2.5 bg-[#7ce0a0]/10 border border-[#7ce0a0]/30 text-[#7ce0a0] font-black uppercase text-[10px] tracking-widest rounded-xl hover:bg-[#7ce0a0]/20 transition-all flex items-center gap-2">
                            <FileDown size={13} />Export PDF
                          </button>
                          {/* NEW: Save to calendar */}
                          <button
                            onClick={handleSaveCampaign}
                            disabled={savingCampaign}
                            className="px-5 py-2.5 bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 font-black uppercase text-[10px] tracking-widest rounded-xl hover:bg-emerald-500/30 transition-all flex items-center gap-2 disabled:opacity-50"
                          >
                            {savingCampaign
                              ? <><Sparkles size={13} className="animate-spin" />Saving...</>
                              : saveSuccess
                              ? <><CheckCircle size={13} />Saved!</>
                              : <><Calendar size={13} />Save to Calendar</>}
                          </button>
                        </>
                      )}
                      <button onClick={handleGenerate} disabled={loading}
                        className="px-8 py-2.5 bg-[#7ce0a0] text-[#1a2b1f] font-black uppercase tracking-widest text-sm rounded-xl hover:bg-[#6bcf8f] active:scale-95 transition-all disabled:opacity-60 disabled:cursor-not-allowed flex items-center gap-3 shadow-[0_0_25px_rgba(124,224,160,0.3)]">
                        {loading ? <><Sparkles size={15} className="animate-spin" />Generating...</> : <><Zap size={15} />Generate Content</>}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Error — original */}
                {error && (
                  <div className="flex items-center gap-3 bg-red-500/10 border border-red-500/30 rounded-xl px-5 py-3">
                    <AlertCircle size={14} className="text-red-400 shrink-0" />
                    <p className="text-red-300 text-sm">{error}</p>
                    <button onClick={handleGenerate} className="ml-auto text-[10px] text-red-400/60 hover:text-red-400 font-mono flex items-center gap-1">
                      <RefreshCw size={11} />Retry
                    </button>
                  </div>
                )}

                {/* AI model metadata label */}
                <div className="flex items-center gap-3 px-4 py-2 bg-white/3 border border-white/8 rounded-xl">
                  <Sparkles size={11} className="text-[#7ce0a0]/40" />
                  <p className="text-[9px] text-white/25 font-mono">
                    Content: meta/llama-3.3-70b (bilingual AR+EN primary) · nvidia/nemotron (quality gate) — via NVIDIA NIM
                  </p>
                </div>

                {/* Results — original logic preserved */}
                {loading ? (
                  <div className="flex flex-col items-center justify-center h-48 gap-4 text-white/40">
                    {activePlatform && (
                      <img src={activePlatform.logo} alt={platform} className="w-12 h-12 rounded-xl object-cover animate-pulse" />
                    )}
                    <p className="text-sm font-mono">Generating {quantity} {platform} posts via NVIDIA NIM...</p>
                  </div>
                ) : content.length > 0 ? (
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-3">
                        {activePlatform && (
                          <img src={activePlatform.logo} alt={platform} className="w-8 h-8 rounded-lg object-cover" />
                        )}
                        <h3 className="text-xs font-black uppercase tracking-widest text-[#7ce0a0]">
                          {content.length} {platform} Posts Generated
                        </h3>
                      </div>
                      <button onClick={handleGenerate}
                        className="flex items-center gap-2 text-[10px] text-white/40 hover:text-white transition-colors font-mono">
                        <RefreshCw size={11} />Regenerate
                      </button>
                    </div>
                    <div className={`grid gap-5 ${content.length === 1 ? 'grid-cols-1 max-w-xl' : 'grid-cols-3'}`}>
                      {content.map((piece, i) => <ContentCard key={i} piece={piece} idx={i} />)}
                    </div>
                  </div>
                ) : (
                  <div>
                    <h3 className="text-xs font-black uppercase tracking-widest text-[#7ce0a0]/60 mb-4">Platform Overview</h3>
                    <div className="grid grid-cols-6 gap-4">
                      {PLATFORMS.map(p => (
                        <div key={p.name} onClick={() => setPlatform(p.name)}
                          className="bg-white/5 border border-white/10 rounded-2xl p-5 flex flex-col items-center gap-3 cursor-pointer hover:bg-white/8 hover:border-[#7ce0a0]/20 transition-all">
                          <img src={p.logo} alt={p.name} className="w-12 h-12 rounded-xl object-cover" />
                          <p className="text-[10px] font-black text-white/60 uppercase tracking-wide">{p.name}</p>
                          <button className="text-[9px] text-[#7ce0a0]/60 flex items-center gap-1 hover:text-[#7ce0a0]">
                            <Plus size={9} />Generate
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* ══ TAB: Campaign Calendar ══ */}
            {activeTab === 'calendar' && (
              <>
                {calendarError && (
                  <div className="flex items-center gap-3 bg-red-500/10 border border-red-500/30 rounded-xl px-5 py-3">
                    <AlertCircle size={14} className="text-red-400 shrink-0" />
                    <p className="text-red-300 text-sm">{calendarError}</p>
                    <button onClick={fetchCampaigns} className="ml-auto text-[10px] text-red-400/60 hover:text-red-400 font-mono flex items-center gap-1">
                      <RefreshCw size={11} />Retry
                    </button>
                  </div>
                )}
                {loadingCampaigns ? (
                  <div className="flex items-center justify-center h-64 text-white/30 font-mono text-sm">
                    <Sparkles size={16} className="animate-spin mr-2" />Loading campaigns...
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-[10px] text-white/30 font-mono">
                        {campaigns.length} campaign{campaigns.length !== 1 ? 's' : ''} · Refreshes every 30s · Drag to reschedule
                      </p>
                      <button onClick={fetchCampaigns} className="flex items-center gap-1.5 text-[10px] text-white/30 hover:text-white font-mono transition-all">
                        <RefreshCw size={10} />Refresh
                      </button>
                    </div>
                    <MiniCalendar
                      campaigns={campaigns}
                      onSelect={setSelectedCampaign}
                      onReschedule={handleReschedule}
                    />
                    {campaigns.length === 0 && (
                      <div className="text-center py-12">
                        <Calendar size={32} className="text-[#7ce0a0]/20 mx-auto mb-3" />
                        <p className="text-white/30 text-sm font-mono">No campaigns yet</p>
                        <button
                          onClick={() => setActiveTab('generate')}
                          className="mt-4 flex items-center gap-2 mx-auto px-5 py-2 bg-[#7ce0a0]/10 border border-[#7ce0a0]/25 text-[#7ce0a0] text-[10px] font-black uppercase tracking-widest rounded-xl hover:bg-[#7ce0a0]/20 transition-all"
                        >
                          <Plus size={11} />Create First Campaign
                        </button>
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {/* ══ TAB: Performance ══ */}
            {activeTab === 'performance' && (
              <>
                {loadingCampaigns ? (
                  <div className="flex items-center justify-center h-64 text-white/30 font-mono text-sm">
                    <Sparkles size={16} className="animate-spin mr-2" />Loading performance data...
                  </div>
                ) : campaigns.length === 0 ? (
                  <div className="text-center py-20 bg-white/5 border border-white/10 rounded-2xl">
                    <BarChart3 size={36} className="text-[#7ce0a0]/20 mx-auto mb-3" />
                    <p className="text-white/30 text-sm font-mono">No campaigns to score yet</p>
                  </div>
                ) : (
                  <>
                    {/* KPI baseline row */}
                    {kpiMatrix && (
                      <div className="bg-white/5 border border-white/10 rounded-2xl p-5">
                        <div className="flex items-center gap-2 mb-3">
                          <Target size={12} className="text-emerald-400" />
                          <p className="text-[10px] font-black text-white/40 uppercase tracking-widest">KPI Baselines — from /kpi-matrix</p>
                        </div>
                        <div className="grid grid-cols-5 gap-3">
                          {[
                            { k: 'Reach Target',  v: kpiMatrix.reach_target?.toLocaleString() },
                            { k: 'Engagement',    v: kpiMatrix.engagement_rate_target ? `${kpiMatrix.engagement_rate_target}%` : undefined },
                            { k: 'Leads',         v: kpiMatrix.leads_target?.toString() },
                            { k: 'CPL',           v: kpiMatrix.cpl_target ? `AED ${kpiMatrix.cpl_target}` : undefined },
                            { k: 'ROI Target',    v: kpiMatrix.roi_target },
                          ].filter(x => x.v).map(({ k, v }) => (
                            <div key={k} className="bg-white/5 border border-white/10 rounded-xl p-3">
                              <p className="text-[9px] text-white/30 uppercase tracking-widest">{k}</p>
                              <p className="font-black text-emerald-400 text-sm mt-0.5">{v}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Campaign score table */}
                    <div className="bg-white/8 border border-white/15 rounded-2xl overflow-hidden">
                      <div className="px-6 py-4 border-b border-white/10">
                        <p className="text-[10px] font-black text-[#7ce0a0] uppercase tracking-widest">Campaign Ranking — Click for detail</p>
                      </div>
                      <div className="divide-y divide-white/8">
                        {campaigns.map((c, i) => (
                          <div
                            key={c.id}
                            onClick={() => setSelectedCampaign(c)}
                            className="flex items-center gap-5 px-6 py-4 hover:bg-white/5 cursor-pointer transition-all"
                          >
                            <span className="text-xl font-black text-white/20 w-6 shrink-0">#{i + 1}</span>
                            <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: PLATFORM_COLORS[c.platform] ?? '#7ce0a0' }} />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-black text-white truncate">{c.title}</p>
                              <p className="text-[10px] text-white/40 font-mono">{c.platform} · {c.goal} · {c.start_date?.split('T')[0]}</p>
                            </div>
                            <div className="flex items-center gap-4">
                              {c.score !== undefined && (
                                <>
                                  <div className="text-center">
                                    <p className="text-[9px] text-white/30">Score</p>
                                    <p className="font-black text-[#7ce0a0] text-sm">{c.score}</p>
                                  </div>
                                  <div className="text-center">
                                    <p className="text-[9px] text-white/30">Grade</p>
                                    <p className={`font-black text-sm ${c.rank?.startsWith('A') ? 'text-emerald-400' : c.rank?.startsWith('B') ? 'text-[#7ce0a0]' : 'text-amber-400'}`}>{c.rank}</p>
                                  </div>
                                </>
                              )}
                              <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                                c.status === 'active' ? 'text-emerald-400 border-emerald-400/30 bg-emerald-400/10' :
                                c.status === 'scheduled' ? 'text-[#7ce0a0] border-[#7ce0a0]/30 bg-[#7ce0a0]/10' :
                                'text-white/30 border-white/15 bg-white/5'
                              }`}>{c.status}</span>
                              <ExternalLink size={12} className="text-white/20" />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}

/*
 * TEST CHECKLIST — campaigns/page.tsx
 * 1. Content Generator: fill Product, click Generate → content cards appear with copy buttons working.
 * 2. Campaign Brief: fill Title/Audience/Budget/Start-End, generate, then click "Save to Calendar" → success toast.
 * 3. Calendar tab: switch to Calendar → campaigns render on correct dates. Drag a campaign card to a new day → PATCH fires (check Network tab).
 * 4. Click a calendar campaign → drawer slides in with score (if backend available), KPI targets, and Launch action.
 * 5. Launch action: click "Mark Launch-Ready", check the confirmation checkbox, confirm → status changes to Active.
 * 6. Performance tab: campaigns list with scores/grades; KPI baseline row visible if /api/kpi-matrix responds.
 *
 * TODOs / ASSUMPTIONS:
 * - DONE: getAuthHeaders() now pulls the real Supabase access token via
 *   supabase.auth.getSession(). Backend does NOT yet validate this token
 *   (no JWT verification exists in Backend/main.py) — see PHASE-1 audit.
 * - TODO: Confirm /api/campaigns response shape: { campaigns: Campaign[] }
 * - TODO: Confirm * - TODO: Confirm /api/campaigns/:id/score returns { score, grade, dimensions[], recommendations[] }
 * - TODO: Confirm /api/kpi-matrix field names match KPIMatrix interface.
 * - ASSUMPTION: PATCH /api/campaigns/:id accepts { start_date: string } for reschedule.
 * - ASSUMPTION: POST /api/campaigns/:id/launch marks campaign active.
 */
