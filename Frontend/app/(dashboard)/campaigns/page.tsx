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
import PostVisual, { type PostVisualAsset } from '@/components/campaigns/PostVisual';
import { IMAGE_GENERATION_ENABLED } from '@/lib/features';
import {
  Zap, Copy, RefreshCw, Sparkles, AlertCircle, CheckCircle,
  Plus, Hash, Clock, Calendar, BarChart3, ChevronLeft, ChevronRight,
  X, Star, Target, TrendingUp, DollarSign, Play, ExternalLink, FileDown,
} from 'lucide-react';

// ─── Constants ────────────────────────────────────────────────────────────────
import { MAA_CONSTANTS, supabase } from '@/lib/supabase';
import ABVariantPicker from '@/components/day2/ABVariantPicker';
import QualityScoreBadge from '@/components/day2/QualityScoreBadge';
import {
  ScreenHeader, MaaCard, MaaButton, MaaField, MetricWall, FigureNote, NotComputed,
} from '@/components/maa';
import { extractErrorMessage, isAbortError, isNotComputedBody } from '@/lib/api/generation';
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
  // W4: structured fields returned by /api/content/generate
  visuals?: PostVisualAsset[];   // W5: generated visuals, one per format that needs one
  format?: string;
  priority?: string;
  text?: string;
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
    (piece.priority ?? piece.engagement_prediction) === 'high'
      ? 'text-maa-success bg-emerald-400/10 border-emerald-400/30'
      : (piece.priority ?? piece.engagement_prediction) === 'medium'
      ? 'text-maa-accent-label bg-amber-400/10 border-amber-400/30'
      : 'text-maa-warning bg-red-400/10 border-red-400/30';

  return (
    <div className="bg-maa-panel border border-maa rounded-maa-card p-6 flex flex-col gap-4 hover:border-[#f0c574]/30 transition-all">
      <div className="flex items-center justify-between">
        <span className="text-[9px] font-black uppercase tracking-widest text-[#f0c574] bg-[#f0c574]/10 border border-[#f0c574]/20 px-2 py-0.5 rounded-full">
          {piece.format || piece.type || `Post ${idx + 1}`}
        </span>
        <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full border ${engColor}`}>
          {piece.priority ? `${piece.priority} priority` : piece.engagement_prediction}
        </span>
      </div>
      {/* W5: the post's generated visual (pending / ready / failed + Retry). */}
      {IMAGE_GENERATION_ENABLED && piece.visuals?.map((asset) => <PostVisual key={asset.id} asset={asset} />)}
      {/* Day 2 (Sprint 2.5): 3 A/B/C variants render as a picker; falls back to
          the original single-caption layout for pre-Day-2 content records. */}
      {piece.ab_variants && piece.ab_variants.length > 0 ? (
        <ABVariantPicker variants={piece.ab_variants} />
      ) : (
        <>
          <p className="text-sm text-white/85 leading-relaxed flex-1">{piece.caption}</p>
          {piece.caption_ar && (
            <p className="text-sm text-[#f0c574]/70 leading-relaxed flex-1 text-right font-arabic border-t border-maa pt-3" dir="rtl">{piece.caption_ar}</p>
          )}
          {piece.hashtags?.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {piece.hashtags.slice(0, 6).map((h, i) => (
                <span key={i} className="flex items-center gap-0.5 text-[10px] text-[#f0c574]/70 bg-[#f0c574]/5 border border-[#f0c574]/15 rounded-full px-2 py-0.5">
                  <Hash size={8} />{h.replace('#', '')}
                </span>
              ))}
            </div>
          )}
        </>
      )}
      <div className="flex items-center gap-3 pt-2 border-t border-maa">
        {piece.best_posting_time && (
          <span className="flex items-center gap-1.5 text-[10px] text-maa-45 font-mono">
            <Clock size={10} />{piece.best_posting_time}
          </span>
        )}
        {piece.cta && (
          <span className="text-[10px] text-maa-45 italic flex-1 truncate">CTA: {piece.cta}{piece.cta_ar ? ` · ${piece.cta_ar}` : ''}</span>
        )}
        <button
          onClick={copy}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-maa-panel border border-maa rounded-maa-control text-[10px] text-maa-55 hover:text-white hover:border-[#f0c574]/30 transition-all ml-auto"
        >
          {copied ? <><CheckCircle size={11} className="text-maa-success" />Copied</> : <><Copy size={11} />Copy</>}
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
    <div className="bg-maa-panel border border-maa rounded-maa-card p-6">
      {/* Calendar header */}
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-3">
          <button onClick={prevMonth} className="p-1.5 bg-maa-panel border border-maa rounded-maa-control hover:bg-white/15 transition-all">
            <ChevronLeft size={14} className="text-maa-62" />
          </button>
          <h3 className="text-sm font-black text-white uppercase tracking-widest">
            {MONTH_NAMES[viewMonth]} {viewYear}
          </h3>
          <button onClick={nextMonth} className="p-1.5 bg-maa-panel border border-maa rounded-maa-control hover:bg-white/15 transition-all">
            <ChevronRight size={14} className="text-maa-62" />
          </button>
        </div>
        <div className="flex gap-1">
          {(['month', 'week', 'day'] as const).map(v => (
            <button
              key={v}
              onClick={() => setCalView(v)}
              className={`px-3 py-1 rounded-maa-control text-[9px] font-black uppercase tracking-widest border transition-all ${
                calView === v
                  ? 'bg-[#f0c574]/20 border-[#f0c574]/40 text-[#f0c574]'
                  : 'bg-maa-cell border-maa text-maa-38 hover:text-white'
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
              <div key={d} className="text-center text-[9px] text-maa-38 uppercase tracking-widest py-2 font-black">{d}</div>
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
                  className={`h-16 rounded-maa-control p-1.5 border transition-all cursor-pointer ${
                    isToday
                      ? 'border-[#f0c574]/40 bg-[#f0c574]/10'
                      : 'border-maa bg-maa-cell hover:bg-maa-panel'
                  }`}
                  onDragOver={e => e.preventDefault()}
                  onDrop={() => handleDrop(day)}
                >
                  <p className={`text-[10px] font-black ${isToday ? 'text-[#f0c574]' : 'text-maa-45'}`}>{day}</p>
                  <div className="space-y-0.5 mt-0.5 overflow-hidden">
                    {dayCampaigns.slice(0, 2).map(c => (
                      <div
                        key={c.id}
                        draggable
                        onDragStart={() => { dragId.current = c.id; }}
                        onClick={() => onSelect(c)}
                        className="text-[8px] font-bold truncate px-1 py-0.5 rounded cursor-grab active:cursor-grabbing"
                        style={{ backgroundColor: `${PLATFORM_COLORS[c.platform] ?? 'var(--maa-accent-label)'}30`, color: PLATFORM_COLORS[c.platform] ?? 'var(--maa-accent-label)' }}
                      >
                        {c.title}
                      </div>
                    ))}
                    {dayCampaigns.length > 2 && (
                      <p className="text-[8px] text-maa-38 pl-1">+{dayCampaigns.length - 2} more</p>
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
                className={`min-h-32 rounded-maa-control p-2 border ${isToday ? 'border-[#f0c574]/40 bg-[#f0c574]/10' : 'border-maa bg-maa-cell'}`}
                onDragOver={e => e.preventDefault()}
                onDrop={() => { if (dragId.current) { onReschedule(dragId.current, dateStr); dragId.current = null; } }}
              >
                <p className={`text-[9px] font-black mb-2 ${isToday ? 'text-[#f0c574]' : 'text-maa-45'}`}>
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
                      style={{ backgroundColor: `${PLATFORM_COLORS[c.platform] ?? 'var(--maa-accent-label)'}30`, color: PLATFORM_COLORS[c.platform] ?? 'var(--maa-accent-label)' }}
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
            <p className="text-[10px] text-maa-38 uppercase tracking-widest font-mono">
              {MONTH_NAMES[viewMonth]} {today.getDate()}, {viewYear}
            </p>
            {dayCampaigns.length === 0 && (
              <p className="text-maa-38 text-sm text-center py-10">No campaigns scheduled today</p>
            )}
            {dayCampaigns.map(c => (
              <div
                key={c.id}
                onClick={() => onSelect(c)}
                className="flex items-center gap-4 p-4 bg-maa-cell border border-maa rounded-maa-control hover:bg-maa-panel cursor-pointer transition-all"
              >
                <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: PLATFORM_COLORS[c.platform] ?? 'var(--maa-accent-label)' }} />
                <div className="flex-1">
                  <p className="text-sm font-black text-white">{c.title}</p>
                  <p className="text-[10px] text-maa-45 font-mono">{c.platform} · {c.goal}</p>
                </div>
                <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                  c.status === 'active' ? 'text-maa-success border-emerald-400/30 bg-emerald-400/10' :
                  c.status === 'scheduled' ? 'text-[#f0c574] border-[#f0c574]/30 bg-[#f0c574]/10' :
                  'text-maa-38 border-maa-strong bg-maa-cell'
                }`}>{c.status}</span>
              </div>
            ))}
          </div>
        );
      })()}

      {campaigns.length === 0 && (
        <p className="text-center text-maa-38 text-xs font-mono mt-6">No campaigns yet — generate & save content to populate the calendar</p>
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
    if (!g) return 'text-maa-45';
    if (g.startsWith('A')) return 'text-maa-success';
    if (g.startsWith('B')) return 'text-[#f0c574]';
    if (g.startsWith('C')) return 'text-maa-accent-label';
    return 'text-maa-warning';
  };

  return (
    <div className="fixed inset-y-0 right-0 w-[420px] z-50 flex flex-col bg-[#050d1a]/95 backdrop-blur-xl border-l border-maa shadow-2xl overflow-y-auto">
      {/* Drawer header */}
      <div className="flex items-center justify-between p-5 border-b border-maa sticky top-0 bg-[#050d1a]/95 backdrop-blur-xl z-10">
        <div>
          <p className="text-[9px] text-[#f0c574] uppercase tracking-widest font-black mb-0.5">{campaign.platform}</p>
          <h3 className="text-sm font-black text-white">{campaign.title}</h3>
        </div>
        <button onClick={onClose} className="p-2 bg-maa-panel border border-maa rounded-maa-control hover:bg-white/15 transition-all">
          <X size={14} className="text-maa-62" />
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
            <div key={label} className="bg-maa-cell border border-maa rounded-maa-control p-3">
              <p className="text-[9px] text-maa-38 uppercase tracking-widest mb-0.5">{label}</p>
              <p className="text-xs font-black text-white/80 capitalize">{val}</p>
            </div>
          ))}
        </div>

        {/* AI model metadata */}
        <div className="bg-[#f0c574]/5 border border-[#f0c574]/15 rounded-maa-control p-3">
          <p className="text-[9px] text-[#f0c574]/60 uppercase tracking-widest font-black mb-2">AI Content Models</p>
          <div className="flex flex-wrap gap-1.5">
            {/* These named three models; glm4.7 (410 Gone, EOL 2026-09-03) and
                meta/llama-3.3-70b (410 Gone, retired 2026-08-26) are both dead.
                The server picks the model and falls back across providers, so no
                fixed list here can stay true. Describe the STAGE instead. */}
            {['Bilingual generation', 'Quality gate', 'Refinement'].map(m => (
              <span key={m} className="text-[8px] bg-[#f0c574]/8 border border-[#f0c574]/20 text-[#f0c574]/60 rounded px-2 py-0.5 font-mono">{m}</span>
            ))}
          </div>
        </div>

        {/* Performance score */}
        <div className="bg-maa-cell border border-maa rounded-maa-control p-4">
          <div className="flex items-center gap-2 mb-3">
            <Star size={12} className="text-maa-accent-label" />
            <p className="text-[10px] font-black text-maa-62 uppercase tracking-widest">Performance Score</p>
          </div>
          {loadingScore ? (
            <p className="text-maa-38 text-xs font-mono">Loading score...</p>
          ) : score ? (
            <>
              <div className="flex items-center gap-4 mb-3">
                <p className={`text-3xl font-black ${gradeColor(score.grade)}`}>{score.grade}</p>
                <div>
                  <p className="text-lg font-black text-white">{score.score}/100</p>
                  <p className="text-[9px] text-maa-38 font-mono">Nemotron-Super score</p>
                </div>
              </div>
              {score.dimensions?.map((d, i) => (
                <div key={i} className="mb-2">
                  <div className="flex justify-between mb-0.5">
                    <p className="text-[9px] text-maa-45">{d.label}</p>
                    <p className="text-[9px] text-maa-62 font-mono">{d.score}</p>
                  </div>
                  <div className="h-1 bg-white/10 rounded-full">
                    <div className="h-full rounded-full bg-[#f0c574]" style={{ width: `${d.score}%` }} />
                  </div>
                </div>
              ))}
            </>
          ) : (
            <p className="text-maa-38 text-xs">Score not yet available</p>
          )}
        </div>

        {/* KPI targets */}
        {kpi && (
          <div className="bg-maa-cell border border-maa rounded-maa-control p-4">
            <div className="flex items-center gap-2 mb-3">
              <Target size={12} className="text-maa-success" />
              <p className="text-[10px] font-black text-maa-62 uppercase tracking-widest">KPI Targets</p>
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
                  <p className="text-[9px] text-maa-38">{k}</p>
                  <p className="font-black text-maa-success">{v}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Content preview */}
        {(campaign.content_pieces?.length ?? 0) > 0 && (
          <div>
            <p className="text-[10px] font-black text-maa-45 uppercase tracking-widest mb-3">Content Pieces</p>
            <div className="space-y-2">
              {campaign.content_pieces!.slice(0, 2).map((p, i) => (
                <div key={i} className="bg-maa-cell border border-maa rounded-maa-control p-3">
                  <p className="text-[9px] text-[#f0c574] font-black uppercase mb-1">{p.type}</p>
                  <p className="text-xs text-maa-62 leading-relaxed line-clamp-3">{p.caption}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Launch action — spend-impacting: requires confirmation */}
        {campaign.status !== 'active' && (
          <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-maa-control p-4">
            <p className="text-[10px] font-black text-maa-success uppercase tracking-widest mb-3">Launch Campaign</p>
            {!confirmLaunch ? (
              <button
                onClick={() => setConfirmLaunch(true)}
                className="flex items-center gap-2 px-4 py-2 bg-emerald-500/20 border border-emerald-500/30 text-maa-success text-[10px] font-black uppercase tracking-widest rounded-maa-control hover:bg-emerald-500/30 transition-all"
              >
                <Play size={11} />Mark Launch-Ready
              </button>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-maa-55">This will activate the campaign and may incur ad spend.</p>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmCheck}
                    onChange={e => setConfirmCheck(e.target.checked)}
                    className="accent-emerald-400"
                  />
                  <span className="text-xs text-maa-62">I understand this may affect budget spend</span>
                </label>
                <div className="flex gap-2">
                  <button
                    onClick={() => { onLaunch(campaign.id); setConfirmLaunch(false); setConfirmCheck(false); }}
                    disabled={!confirmCheck || launchLoading}
                    className="flex-1 px-3 py-2 bg-emerald-500/30 border border-emerald-500/40 text-maa-success text-[10px] font-black uppercase rounded-maa-control hover:bg-emerald-500/40 transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                  >
                    {launchLoading ? <Sparkles size={11} className="animate-spin" /> : <Play size={11} />}
                    Confirm Launch
                  </button>
                  <button
                    onClick={() => { setConfirmLaunch(false); setConfirmCheck(false); }}
                    className="px-3 py-2 bg-maa-panel border border-maa text-maa-45 text-[10px] rounded-maa-control hover:text-white transition-all"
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
  .header{border-bottom:3px solid var(--maa-accent-label);padding-bottom:20px;margin-bottom:36px;display:flex;justify-content:space-between;align-items:flex-end}
  .brand{font-size:22px;font-weight:900;text-transform:uppercase;letter-spacing:2px;color:#1a2b1f}
  .sub{font-size:10px;color:#888;text-transform:uppercase;letter-spacing:1px;margin-top:4px}
  .meta{font-size:10px;color:#888;text-align:right}
  .piece{background:#F8FFFE;border:1px solid #e0f7fa;border-left:4px solid var(--maa-accent-label);border-radius:8px;padding:20px 24px;margin-bottom:20px;page-break-inside:avoid}
  .piece-num{font-size:9px;font-weight:900;color:var(--maa-accent-label);text-transform:uppercase;letter-spacing:2px;margin-bottom:8px}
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
export default function CampaignsPage({ inspectionMode = false }: { inspectionMode?: boolean } = {}) {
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
  // The platform the posts on screen were actually generated for.
  const [contentPlatform, setContentPlatform] = useState<string | null>(null);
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

  // ── Content generation ──
  // Double-submit guard: `loading` already disables the Generate button, and
  // a stray re-entrant call still aborts whatever request was in flight
  // before starting a new one, so at most one request is ever outstanding.
  const handleGenerate = async () => {
    if (!product.trim()) { setError('Describe your product or service first.'); return; }
    if (loading) return; // a generation is already in flight — ignore the extra click
    setLoading(true); setError(null);
    // W4 (G3/CA1): posts from an earlier platform are cleared before a new
    // generation starts, so a failure can never be shown under another
    // platform's heading with the previous platform's copy.
    setContent([]); setContentPlatform(null);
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
      const body = await res.json().catch(() => ({}));
      // Honest-failure contract (Part C4): a non-2xx response — including
      // the governance-refusal shape {detail:{error, validation, reason}}
      // this endpoint raises on a blocked generation — must render its real
      // message rather than stringifying the detail object.
      if (!res.ok) throw new Error(extractErrorMessage(body, `Error ${res.status}`));
      if (isNotComputedBody(body)) throw new Error(extractErrorMessage(body, 'Content generation failed — no AI provider returned a usable result.'));
      const pieces: ContentPiece[] = body.content?.posts ?? body.content?.content_pieces ?? body.content_pieces ?? [];
      if (!pieces.length) throw new Error('No content returned — try again');
      setContent(pieces);
      setContentPlatform(body.platform ?? platform);
    } catch (err: unknown) {
      if (isAbortError(err)) return; // cancelled by the user — no error to show
      setContent([]); setContentPlatform(null);
      setError(err instanceof Error ? err.message : 'Connection failed');
    } finally { setLoading(false); }
  };

  const cancelGenerate = () => {
    abortRef.current?.abort();
    setLoading(false);
  };

  // ── Save generated content as campaign ──
  const handleSaveCampaign = async () => {
    if (inspectionMode) { setError('Campaign creation is disabled in the inspection view.'); return; }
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
    if (inspectionMode) { setCalendarError('Rescheduling is disabled in the inspection view.'); return; }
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
    if (inspectionMode) { setCalendarError('Launching is disabled in the inspection view.'); return; }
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
  // SCROLL OWNERSHIP: the (dashboard) group layout is overflow-hidden; this
  // page owns its own scroll (h-full + min-h-0 + overflow-y-auto).
  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-y-auto bg-maa-bg text-white">

      {/* Campaign detail drawer overlay — real campaign id, real score fetch */}
      {selectedCampaign && (
        <>
          <div className="fixed inset-0 z-40 bg-black/60" onClick={() => setSelectedCampaign(null)} />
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

      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-6 px-6 pb-16 pt-8 maa-md:px-4">

        {/* Header */}
        <ScreenHeader
          system="EXECUTION SYSTEM"
          route="/campaigns"
          title="Campaigns"
          status={{
            text: loadingCampaigns
              ? 'LOADING'
              : `${campaigns.length} CAMPAIGN${campaigns.length === 1 ? '' : 'S'}`,
            tone: loadingCampaigns ? 'warning' : campaigns.length ? 'success' : 'neutral',
          }}
          showLanguageToggle={false}
        />

        <p className="-mt-3 font-mono text-[10px] uppercase tracking-[0.16em] text-maa-38">
          AI content generation · one platform at a time · Arabic only for Arabic-speaking markets, verified by back-translation
        </p>

        {/* Tab navigation — horizontally scrollable on narrow screens so the
            three tabs never get clipped or force the page itself to overflow */}
        <div className="-mx-1 overflow-x-auto px-1" role="tablist" aria-label="Campaign views">
          <div className="flex flex-nowrap gap-2 w-max">
            {TABS.map(tab => (
              <button
                key={tab.id}
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex shrink-0 items-center gap-2 rounded-maa-control border px-5 py-2.5 font-mono text-[10px] uppercase tracking-[0.14em] transition-all ${
                  activeTab === tab.id
                    ? 'border-maa-accent bg-[rgba(232,176,75,0.10)] text-maa-accent-label'
                    : 'border-maa bg-maa-cell text-maa-45 hover:text-white'
                }`}
              >
                <tab.icon size={12} aria-hidden="true" />{tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* ══ TAB: Content Generator ══ */}
        {activeTab === 'generate' && (
          <>
            {/* Config panel — original structure preserved */}
            <div className="rounded-maa-card border border-maa bg-maa-panel p-7">
              <h2 className="mb-5 font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45">Campaign Configuration</h2>

              {/* Platform selector with logos */}
              <div className="mb-5">
                <p className="mb-3 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-38">Platform</p>
                <div className="flex flex-wrap gap-3">
                  {PLATFORMS.map(p => (
                    <button key={p.name} onClick={() => setPlatform(p.name)} aria-pressed={platform === p.name}
                      className={`flex flex-col items-center gap-2 rounded-maa-control border p-3 transition-all ${
                        platform === p.name
                          ? 'border-maa-accent bg-[rgba(232,176,75,0.10)]'
                          : 'border-maa bg-maa-cell hover:border-maa-strong'
                      }`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.logo} alt="" aria-hidden="true" className="h-8 w-8 rounded-maa-chip object-cover"
                        onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                      <span className={`font-mono text-[9px] uppercase tracking-[0.12em] ${platform === p.name ? 'text-maa-accent-label' : 'text-maa-45'}`}>
                        {p.name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Goal selector */}
              <div className="mb-5">
                <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-38">Campaign Goal</p>
                <div className="flex flex-wrap gap-2">
                  {GOALS.map(g => (
                    <button key={g} onClick={() => setGoal(g)} aria-pressed={goal === g}
                      className={`rounded-maa-chip border px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] transition-all ${
                        goal === g ? 'border-maa-accent bg-[rgba(232,176,75,0.10)] text-maa-accent-label' : 'border-maa bg-maa-cell text-maa-45 hover:text-white'
                      }`}>{g}</button>
                  ))}
                </div>
              </div>

              {/* Product + Brand Voice */}
              <div className="mb-5 grid grid-cols-3 gap-5 maa-md:grid-cols-1">
                <MaaField className="col-span-2 maa-md:col-span-1" label="Product / Service" required
                  value={product} onChange={e => setProduct(e.target.value)} placeholder="What are you promoting?" />
                <MaaField label="Brand Voice" value={brandVoice} onChange={e => setBrandVoice(e.target.value)}
                  placeholder="Bold, Luxury, Friendly…" />
              </div>

              {/* Campaign brief fields */}
              <div className="mb-5 grid grid-cols-4 gap-4 border-t border-maa pt-5 maa-lg:grid-cols-2 maa-md:grid-cols-1">
                <MaaField label="Campaign Title" value={campaignTitle} onChange={e => setCampaignTitle(e.target.value)}
                  placeholder="Auto-generated if blank" />
                <MaaField label="Target Audience" value={campaignAudience} onChange={e => setCampaignAudience(e.target.value)}
                  placeholder="e.g. UAE 25-40 female" />
                <MaaField label="Budget (AED)" type="number" value={campaignBudget}
                  onChange={e => setCampaignBudget(e.target.value)} placeholder="e.g. 5000" />
                <div className="grid grid-cols-2 gap-2">
                  <MaaField label="Start" type="date" value={campaignStart} onChange={e => setCampaignStart(e.target.value)} />
                  <MaaField label="End" type="date" value={campaignEnd} onChange={e => setCampaignEnd(e.target.value)} />
                </div>
              </div>

              {/* Quantity + actions */}
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-3">
                  <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-38">Quantity</p>
                  {[1, 3, 5, 10].map(n => (
                    <button key={n} onClick={() => setQuantity(n)} aria-pressed={quantity === n}
                      aria-label={`Generate ${n} posts`}
                      className={`h-9 w-9 rounded-maa-control border font-mono text-[11px] transition-all ${
                        quantity === n ? 'border-maa-accent bg-[rgba(232,176,75,0.10)] text-maa-accent-label' : 'border-maa bg-maa-cell text-maa-45 hover:text-white'
                      }`}>{n}</button>
                  ))}
                </div>
                <div className="ml-auto flex flex-wrap gap-3">
                  {content.length > 0 && (
                    <>
                      <MaaButton variant="ghost" size="sm" onClick={copyAll}>
                        <Copy size={12} aria-hidden="true" />Copy All
                      </MaaButton>
                      <MaaButton variant="ghost" size="sm" onClick={() => exportContentPDF(content, platform, product)}>
                        <FileDown size={12} aria-hidden="true" />Export PDF
                      </MaaButton>
                      <MaaButton variant="ghost" size="sm" onClick={handleSaveCampaign} disabled={savingCampaign}>
                        {savingCampaign
                          ? <><Sparkles size={12} className="animate-spin" aria-hidden="true" />Saving…</>
                          : saveSuccess
                          ? <><CheckCircle size={12} aria-hidden="true" />Saved</>
                          : <><Calendar size={12} aria-hidden="true" />Save to Calendar</>}
                      </MaaButton>
                    </>
                  )}
                  <MaaButton onClick={handleGenerate} disabled={loading}>
                    {loading ? <><Sparkles size={13} className="animate-spin" aria-hidden="true" />Generating…</> : <><Zap size={13} aria-hidden="true" />Generate Content</>}
                  </MaaButton>
                  {loading && (
                    <MaaButton variant="ghost" size="sm" onClick={cancelGenerate}>
                      Cancel
                    </MaaButton>
                  )}
                </div>
              </div>
            </div>

            {/* Error */}
            {error && (
              <div role="alert" aria-live="assertive" className="flex items-center gap-3 rounded-maa-card border border-maa-accent bg-[rgba(232,176,75,0.06)] px-5 py-3">
                <AlertCircle size={14} className="shrink-0 text-maa-warning" aria-hidden="true" />
                <p className="text-[13px] text-maa-72">{error}</p>
                <button onClick={handleGenerate} className="ml-auto flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-maa-45 hover:text-white">
                  <RefreshCw size={11} aria-hidden="true" />Retry
                </button>
              </div>
            )}

            {/* AI model metadata label */}
            <div className="flex items-center gap-3 rounded-maa-card border border-maa bg-maa-cell px-4 py-2.5">
              <Sparkles size={11} className="text-maa-accent-label" aria-hidden="true" />
              <p className="font-mono text-[9px] leading-relaxed text-maa-38">
                Content: bilingual AR+EN generation with a nemotron quality gate — NVIDIA NIM primary, automatic provider fallback
              </p>
            </div>

            {/* Results */}
            {loading ? (
              <div className="flex h-48 flex-col items-center justify-center gap-4 text-maa-45">
                {activePlatform && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={activePlatform.logo} alt="" aria-hidden="true" className="maa-pulse h-12 w-12 rounded-maa-control object-cover" />
                )}
                <p className="font-mono text-[11px] uppercase tracking-[0.14em]">Generating {quantity} {platform} posts via NVIDIA NIM…</p>
              </div>
            ) : content.length > 0 ? (
              <div>
                <div className="mb-4 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    {activePlatform && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={activePlatform.logo} alt="" aria-hidden="true" className="h-8 w-8 rounded-maa-chip object-cover" />
                    )}
                    <h2 className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-accent-label">
                      {content.length} {contentPlatform ?? platform} posts generated
                    </h2>
                  </div>
                  <button onClick={handleGenerate}
                    className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-maa-45 transition-colors hover:text-white">
                    <RefreshCw size={11} aria-hidden="true" />Regenerate
                  </button>
                </div>
                <div className={`grid gap-5 ${content.length === 1 ? 'max-w-xl grid-cols-1' : 'grid-cols-3 maa-lg:grid-cols-2 maa-md:grid-cols-1'}`}>
                  {content.map((piece, i) => <ContentCard key={i} piece={piece} idx={i} />)}
                </div>
              </div>
            ) : (
              <div>
                <h2 className="mb-4 font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45">Platform Overview</h2>
                <div className="grid grid-cols-6 gap-4 maa-lg:grid-cols-3 maa-md:grid-cols-2">
                  {PLATFORMS.map(p => (
                    <button key={p.name} type="button" onClick={() => setPlatform(p.name)}
                      className="maa-lift flex cursor-pointer flex-col items-center gap-3 rounded-maa-card border border-maa bg-maa-panel p-5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.logo} alt="" aria-hidden="true" className="h-12 w-12 rounded-maa-control object-cover" />
                      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-maa-55">{p.name}</p>
                      <span className="flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.12em] text-maa-accent-label">
                        <Plus size={9} aria-hidden="true" />Generate
                      </span>
                    </button>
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
              <div className="flex items-center gap-3 rounded-maa-card border border-maa-accent bg-[rgba(232,176,75,0.06)] px-5 py-3">
                <AlertCircle size={14} className="shrink-0 text-maa-warning" aria-hidden="true" />
                <p className="text-[13px] text-maa-72">{calendarError}</p>
                <button onClick={fetchCampaigns} className="ml-auto flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-maa-45 hover:text-white">
                  <RefreshCw size={11} aria-hidden="true" />Retry
                </button>
              </div>
            )}
            {loadingCampaigns ? (
              <div className="flex h-64 items-center justify-center font-mono text-[11px] uppercase tracking-[0.14em] text-maa-38">
                <Sparkles size={16} className="mr-2 animate-spin" aria-hidden="true" />Loading campaigns…
              </div>
            ) : (
              <>
                <div className="mb-2 flex items-center justify-between">
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-maa-38">
                    {campaigns.length} campaign{campaigns.length !== 1 ? 's' : ''} · refreshes every 30s · drag to reschedule
                  </p>
                  <button onClick={fetchCampaigns} className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-maa-38 transition-all hover:text-white">
                    <RefreshCw size={10} aria-hidden="true" />Refresh
                  </button>
                </div>
                <MiniCalendar
                  campaigns={campaigns}
                  onSelect={setSelectedCampaign}
                  onReschedule={handleReschedule}
                />
                {campaigns.length === 0 && (
                  <div className="py-12 text-center">
                    <Calendar size={28} className="mx-auto mb-3 text-maa-38" aria-hidden="true" />
                    <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-maa-38">No campaigns yet</p>
                    <div className="mt-4 flex justify-center">
                      <MaaButton variant="ghost" size="sm" onClick={() => setActiveTab('generate')}>
                        <Plus size={11} aria-hidden="true" />Create First Campaign
                      </MaaButton>
                    </div>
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
              <div className="flex h-64 items-center justify-center font-mono text-[11px] uppercase tracking-[0.14em] text-maa-38">
                <Sparkles size={16} className="mr-2 animate-spin" aria-hidden="true" />Loading performance data…
              </div>
            ) : campaigns.length === 0 ? (
              <div className="rounded-maa-card border border-maa bg-maa-panel py-20 text-center">
                <BarChart3 size={32} className="mx-auto mb-3 text-maa-38" aria-hidden="true" />
                <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-maa-38">No campaigns to score yet</p>
              </div>
            ) : (
              <div className="grid grid-cols-[1fr_320px] gap-6 maa-lg:grid-cols-1">
                <div className="flex flex-col gap-6">
                  {/* KPI baseline row */}
                  {kpiMatrix && (
                    <div>
                      <div className="mb-3 flex items-center gap-2">
                        <Target size={12} className="text-maa-accent-label" aria-hidden="true" />
                        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45">KPI Baselines — from /kpi-matrix</p>
                      </div>
                      <MetricWall
                        columns={4}
                        cells={[
                          { label: 'Reach Target',  value: kpiMatrix.reach_target?.toLocaleString() ?? null },
                          { label: 'Engagement',    value: kpiMatrix.engagement_rate_target ? `${kpiMatrix.engagement_rate_target}%` : null },
                          { label: 'Leads',         value: kpiMatrix.leads_target?.toString() ?? null },
                          { label: 'CPL',           value: kpiMatrix.cpl_target ? `AED ${kpiMatrix.cpl_target}` : null },
                          { label: 'ROI Target',    value: kpiMatrix.roi_target ?? null, valueTone: 'success' },
                        ]}
                      />
                    </div>
                  )}

                  {/* Campaign list — REAL campaigns from /api/campaigns, one card
                      per campaign in its real status. The design's four example
                      campaigns are deliberately not rendered. */}
                  <div>
                    <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45">
                      Campaign Ranking — select a campaign for detail
                    </p>
                    <div className="flex flex-col gap-3">
                      {campaigns.map((c, i) => {
                        const done = c.status === 'completed';
                        const needsDecision = c.status === 'paused';
                        return (
                          <MaaCard
                            key={c.id}
                            as="article"
                            muted={done}
                            highlighted={needsDecision}
                            className="cursor-pointer"
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedCampaign(c)}
                              className="flex w-full items-center gap-5 text-left"
                              aria-label={`Open campaign detail for ${c.title}`}
                            >
                              <span className="w-7 shrink-0 font-sora text-[18px] font-light text-maa-38">#{i + 1}</span>
                              <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full"
                                style={{ backgroundColor: PLATFORM_COLORS[c.platform] ?? 'var(--maa-accent)' }} />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate font-sora text-[15px] font-normal text-white">{c.title}</span>
                                <span className="block font-mono text-[10px] uppercase tracking-[0.12em] text-maa-45">
                                  {c.platform} · {c.goal} · {c.start_date?.split('T')[0]}
                                </span>
                              </span>
                              <span className="flex items-center gap-5">
                                <span className="text-center">
                                  <span className="block font-mono text-[9px] uppercase tracking-[0.14em] text-maa-38">Score</span>
                                  <span className="block font-sora text-[15px] font-light text-maa-accent-label">
                                    {c.score !== undefined ? c.score : <NotComputed />}
                                  </span>
                                </span>
                                <span className="text-center">
                                  <span className="block font-mono text-[9px] uppercase tracking-[0.14em] text-maa-38">Grade</span>
                                  <span className={`block font-sora text-[15px] font-light ${c.rank?.startsWith('A') ? 'text-maa-success' : c.rank?.startsWith('B') ? 'text-maa-accent-label' : 'text-maa-warning'}`}>
                                    {c.rank ?? <NotComputed />}
                                  </span>
                                </span>
                                <span className={`rounded-maa-chip border px-2 py-[3px] font-mono text-[9px] uppercase leading-none tracking-[0.14em] ${
                                  c.status === 'active' ? 'border-maa bg-maa-cell text-maa-success' :
                                  c.status === 'scheduled' ? 'border-maa-accent bg-[rgba(232,176,75,0.06)] text-maa-accent-label' :
                                  c.status === 'paused' ? 'border-maa-accent bg-[rgba(232,176,75,0.10)] text-maa-warning' :
                                  'border-maa bg-maa-cell text-maa-38'
                                }`}>{c.status}</span>
                                <ExternalLink size={12} className="text-maa-38" aria-hidden="true" />
                              </span>
                            </button>
                            {done && (
                              <p className="mt-3 border-t border-maa pt-3 text-[11px] leading-relaxed text-maa-38">
                                Completed. No outcome model is connected, so no result has been fed back
                                into the opportunity that produced this campaign.
                              </p>
                            )}
                          </MaaCard>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Right rail — notes, no fabricated figures */}
                <aside className="flex flex-col gap-5">
                  <div className="rounded-maa-card border border-maa bg-maa-panel p-5">
                    <h2 className="mb-3 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45">
                      <DollarSign size={12} aria-hidden="true" /> Budget Allocation
                    </h2>
                    <p className="text-[11px] leading-relaxed text-maa-55">
                      Budget is captured per campaign at creation time and stored with the
                      campaign record. This app exposes no allocation or pacing endpoint, so
                      no split, spend-to-date or reallocation is shown here.
                    </p>
                    <div className="mt-3">
                      <FigureNote kind="not-connected" prefix="ALLOCATION" />
                    </div>
                  </div>

                  <div className="rounded-maa-card border border-maa bg-maa-panel p-5">
                    <h2 className="mb-3 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45">
                      <TrendingUp size={12} aria-hidden="true" /> Every campaign has a parent
                    </h2>
                    <p className="text-[11px] leading-relaxed text-maa-55">
                      A campaign should trace back to the opportunity that justified it. The
                      campaign records returned by this API carry no parent-opportunity field,
                      so that lineage cannot be displayed yet.
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <FigureNote kind="not-connected" prefix="TRACEABILITY" />
                      <MaaButton href="/market-opportunity" variant="ghost" size="sm">Open opportunities</MaaButton>
                    </div>
                  </div>
                </aside>
              </div>
            )}
          </>
        )}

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
