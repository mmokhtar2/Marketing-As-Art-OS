'use client';
import { friendlyMessage } from '@/lib/friendlyError';
import RetryButton from '@/components/RetryButton';
/**
 * Zone 10 — Lead Inbox
 * Real-time lead feed with Hot/Warm/Cold scoring badges.
 * Endpoints: GET /api/zone/leads, POST /api/zone/leads/{id}/score, POST /api/zone/leads/{id}/promote
 *
 * UI MIGRATION NOTE (visual only — no functional change):
 *  - Restyled to the MAA design system (`PIPELINE SYSTEM · /leads`).
 *  - Every fetch, Supabase realtime channel, state field and handler below is
 *    carried over verbatim from the pre-migration file.
 *  - Lead score renders <NotComputed/> when the backend has not scored the lead
 *    (`segment === 'unscored'`), preserving the "unknown" affordance instead of
 *    printing a fabricated 0/100.
 *  - The right rail rationale card shows ONLY backend-provided reasoning
 *    (`ai_summary`); when the backend returns none we disclose NOT COMPUTED
 *    rather than inventing the design's example rationale copy.
 */
import { useEffect, useState, useCallback } from 'react';
import { supabase, MAA_CONSTANTS } from '@/lib/supabase';
import {
  ScreenHeader,
  MaaCard,
  MaaButton,
  MetricWall,
  FigureNote,
  NotComputed,
} from '@/components/maa';
import { authedFetch } from '@/lib/api/authedFetch';
import { useOwnedBrand } from '@/hooks/useOwnedBrand';

const BACKEND = MAA_CONSTANTS.BACKEND_URL;

type Lead = {
  id: string;
  name_en?: string;
  name_ar?: string;
  company?: string;
  job_title?: string;
  email?: string;
  whatsapp?: string;
  score: number;
  segment: 'hot' | 'warm' | 'cold' | 'unscored';
  ai_summary?: string;
  ai_first_message?: string;
  source_platform?: string;
  nurture_status?: string;
  nurture_step?: number;
  converted_to_contact?: boolean;
  created_at: string;
};

const SEGMENT_STYLES: Record<string, string> = {
  hot: 'border-maa-accent bg-[rgba(232,176,75,0.12)] text-maa-accent-label',
  warm: 'border-maa bg-[rgba(255,255,255,0.04)] text-maa-warning',
  cold: 'border-maa bg-[rgba(255,255,255,0.03)] text-maa-violet-text',
  unscored: 'border-maa bg-[rgba(255,255,255,0.02)] text-maa-45',
};
const SEGMENT_ICON: Record<string, string> = { hot: '🔥', warm: '⚡', cold: '❄️', unscored: '⏳' };

const PLATFORM_COLORS: Record<string, string> = {
  linkedin: 'text-maa-violet-text',
  google: 'text-maa-success',
  instagram: 'text-maa-accent-label',
  meta: 'text-maa-violet-text',
  organic: 'text-maa-success',
};

/** Score bar — renders the "not computed" affordance for unscored leads. */
function ScoreBar({ lead }: { lead: Lead }) {
  const computed = lead.segment !== 'unscored' && typeof lead.score === 'number';
  return (
    <div className="flex items-center gap-2.5">
      <div
        className="h-1 w-24 overflow-hidden rounded-full bg-[rgba(255,255,255,0.08)]"
        aria-hidden="true"
      >
        {computed ? (
          <div
            className="h-full rounded-full bg-maa-accent-label"
            style={{ width: `${Math.max(0, Math.min(100, lead.score))}%` }}
          />
        ) : null}
      </div>
      <span className="font-mono text-[11px] text-maa-62">
        {computed ? `${lead.score}/100` : <NotComputed />}
      </span>
    </div>
  );
}

export default function LeadsPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeSegment, setActiveSegment] = useState<string>('all');
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // BRAND RESOLUTION (2026-09-14). Was MAA_CONSTANTS.BRAND_ID, a UUID baked
  // into the bundle that is not a row in `brands`. /api/zone/leads verifies
  // ownership, so that id failed the check and this screen got 404 Brand not
  // found on every load — rendering as "no leads". Verified in production:
  // the same request returns 200 with the caller's real brand id.
  //
  // user_email was also hardcoded here and sent as a query parameter. The
  // backend does not accept it (identity comes from the verified token), so
  // it only served to put a personal email address into a URL. Removed.
  const { brandId, loading: brandLoading, error: brandError } = useOwnedBrand();

  const fetchLeads = useCallback(async () => {
    if (!brandId) return;
    const params = new URLSearchParams({ brand_id: brandId, limit: '100' });
    if (activeSegment !== 'all') params.set('segment', activeSegment);
    try {
      const res = await authedFetch(`${BACKEND}/api/zone/leads?${params}`);
      if (!res.ok) throw new Error(`Leads request failed (${res.status})`);
      const data = await res.json();
      setLeads(Array.isArray(data.leads) ? data.leads : []);
      setLoadError(null);
    } catch (e) {
      setLeads([]);
      setLoadError(friendlyMessage(e));
    } finally {
      setLoading(false);
    }
  }, [activeSegment, brandId]);

  useEffect(() => {
    fetchLeads();

    // Supabase Realtime — live feed
    const channel = supabase
      .channel('leads-realtime')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'leads' }, (payload) => {
        setLeads(prev => [payload.new as Lead, ...prev]);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'leads' }, (payload) => {
        setLeads(prev => prev.map(l => l.id === (payload.new as Lead).id ? payload.new as Lead : l));
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [fetchLeads]);

  const handleRescore = async (leadId: string) => {
    await authedFetch(`${BACKEND}/api/zone/leads/${leadId}/score`, { method: 'POST' });
    setTimeout(fetchLeads, 3000); // Refresh after scoring
  };

  const handlePromote = async (leadId: string) => {
    await authedFetch(`${BACKEND}/api/zone/leads/${leadId}/promote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ brand_id: brandId }),
    });
    fetchLeads();
  };

  const copyMessage = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const stats = {
    hot: leads.filter(l => l.segment === 'hot').length,
    warm: leads.filter(l => l.segment === 'warm').length,
    cold: leads.filter(l => l.segment === 'cold').length,
    total: leads.length,
  };

  const detail = selectedLead ? leads.find(l => l.id === selectedLead.id) ?? selectedLead : null;
  const detailName = detail ? (detail.name_en || detail.name_ar || 'Lead') : '';

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-y-auto bg-maa-bg text-white">
      <div className="flex flex-col gap-6 p-6 maa-md:p-4">
        <ScreenHeader
          system="PIPELINE SYSTEM"
          route="/leads"
          title="Lead Inbox"
          status={{
            text: loading ? 'LOADING' : `${stats.total} LEADS · ${stats.hot} HOT`,
            tone: loading ? 'neutral' : 'success',
          }}
        />
        <p className="max-w-[70ch] text-[13px] leading-relaxed text-maa-55">
          Real-time AI-scored leads. Hot leads trigger a WhatsApp alert in under 60 seconds.
        </p>

        {/* Segment counts — derived live from the fetched leads, not demo data */}
        <MetricWall
          columns={4}
          cells={[
            { label: 'TOTAL', value: String(stats.total), caption: 'Leads in current view' },
            { label: 'HOT', value: String(stats.hot), valueTone: 'accent' },
            { label: 'WARM', value: String(stats.warm), valueTone: 'warning' },
            { label: 'COLD', value: String(stats.cold), valueTone: 'violet' },
          ]}
        />

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          {['all', 'hot', 'warm', 'cold', 'unscored'].map(seg => (
            <button
              key={seg}
              type="button"
              onClick={() => { setActiveSegment(seg); }}
              aria-pressed={activeSegment === seg}
              className={`maa-focus rounded-maa-chip border px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] transition-colors ${
                activeSegment === seg
                  ? 'border-maa-accent bg-[rgba(232,176,75,0.16)] text-maa-accent-label'
                  : 'border-maa text-maa-45 hover:text-maa-72'
              }`}
            >
              {seg === 'all' ? 'All Leads' : `${SEGMENT_ICON[seg]} ${seg.charAt(0).toUpperCase() + seg.slice(1)}`}
            </button>
          ))}
          <MaaButton variant="ghost" size="sm" className="ml-auto" onClick={fetchLeads}>
            ↻ Refresh
          </MaaButton>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_340px] gap-5 maa-lg:grid-cols-1">
          {/* Lead list */}
          <div className="min-w-0">
            {brandLoading || loading ? (
              <div className="py-12 text-center text-sm text-maa-45">Loading leads...</div>
            ) : brandError || loadError ? (
              /* A failed request is not an empty inbox. This branch used to not
                 exist, so a 404 rendered as "No leads yet" and looked normal. */
              <div
                role="alert"
                className="rounded-maa-card border border-maa-warning bg-[rgba(220,80,80,0.08)] px-4 py-3"
              >
                <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-warning">
                  Could not load leads
                </p>
                <p className="mt-1 text-[13px] leading-relaxed text-maa-72">
                  {brandError || loadError}
                </p>
                <RetryButton onRetry={() => void fetchLeads()} />
              </div>
            ) : !brandId ? (
              <div className="py-12 text-center text-sm text-maa-45">
                No brand is set up for this account, so there is no lead inbox to show.
              </div>
            ) : leads.length === 0 ? (
              <div className="py-12 text-center text-sm text-maa-45">
                No leads yet. Submit the landing page form to see them here.
              </div>
            ) : (
              <ul className="flex flex-col gap-2.5">
                {leads.map(lead => (
                  <MaaCard
                    as="li"
                    key={lead.id}
                    highlighted={lead.segment === 'hot'}
                    className={`cursor-pointer ${
                      selectedLead?.id === lead.id ? 'ring-1 ring-[var(--maa-accent)]' : ''
                    }`}
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      aria-expanded={selectedLead?.id === lead.id}
                      onClick={() => setSelectedLead(selectedLead?.id === lead.id ? null : lead)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedLead(selectedLead?.id === lead.id ? null : lead);
                        }
                      }}
                      className="maa-focus outline-none"
                    >
                      <div className="flex items-start justify-between gap-4 maa-md:flex-col">
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={`shrink-0 rounded-maa-chip border px-2 py-1 font-mono text-[10px] uppercase tracking-[0.12em] ${SEGMENT_STYLES[lead.segment]}`}
                          >
                            {SEGMENT_ICON[lead.segment]} {lead.segment}
                          </span>

                          <div className="min-w-0">
                            <p className="truncate font-sora text-[15px] text-white">
                              {lead.name_ar && (
                                <span dir="rtl" className="font-arabic text-maa-accent-label ml-1">
                                  {lead.name_ar}
                                </span>
                              )}
                              {lead.name_en && <span>{lead.name_en}</span>}
                            </p>
                            <p className="truncate text-[12px] text-maa-45">
                              {lead.company}{lead.job_title ? ` · ${lead.job_title}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-3 font-mono text-[10px] uppercase tracking-[0.12em] text-maa-45">
                          {lead.source_platform && (
                            <span className={PLATFORM_COLORS[lead.source_platform] || 'text-maa-45'}>
                              {lead.source_platform}
                            </span>
                          )}
                          <span>{new Date(lead.created_at).toLocaleDateString()}</span>
                          {!lead.converted_to_contact && (
                            <span className={`rounded-maa-chip border px-2 py-0.5 ${
                              lead.nurture_status === 'active'
                                ? 'border-maa-accent text-maa-success'
                                : 'border-maa text-maa-45'
                            }`}>
                              {lead.nurture_status || 'pending'}
                            </span>
                          )}
                          {lead.converted_to_contact && (
                            <span className="rounded-maa-chip border border-maa px-2 py-0.5 text-maa-violet-text">
                              CRM
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Score bar + snippet */}
                      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
                        <ScoreBar lead={lead} />
                        {lead.ai_summary ? (
                          <p className="max-w-[46ch] truncate text-[12px] text-maa-55">
                            {lead.ai_summary}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    {/* Expanded detail */}
                    {selectedLead?.id === lead.id && (
                      <div className="mt-4 flex flex-col gap-3.5 border-t border-maa pt-4">
                        {lead.ai_summary && (
                          <div>
                            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                              AI Summary
                            </p>
                            <p className="mt-1.5 text-[13px] leading-relaxed text-maa-72">{lead.ai_summary}</p>
                          </div>
                        )}
                        {lead.ai_first_message && (
                          <div>
                            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                              Suggested First WhatsApp Message
                            </p>
                            <div className="mt-1.5 rounded-maa-control border border-maa bg-maa-cell p-3 text-[13px] leading-relaxed text-maa-72">
                              {lead.ai_first_message}
                            </div>
                            <MaaButton
                              variant="ghost"
                              size="sm"
                              className="mt-2.5"
                              onClick={e => { e.stopPropagation(); copyMessage(lead.ai_first_message!, lead.id); }}
                            >
                              {copiedId === lead.id ? '✓ Copied' : '📋 Copy Message'}
                            </MaaButton>
                          </div>
                        )}
                        <div className="flex flex-wrap gap-2 pt-1">
                          {lead.whatsapp && (
                            <a
                              href={`https://wa.me/${lead.whatsapp.replace(/\D/g, '')}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={e => e.stopPropagation()}
                              className="maa-ghost maa-focus inline-flex items-center gap-2 px-3.5 py-2 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-maa-success"
                            >
                              💬 Send WhatsApp
                            </a>
                          )}
                          {!lead.converted_to_contact && (
                            <MaaButton
                              variant="ghost"
                              size="sm"
                              onClick={e => { e.stopPropagation(); handlePromote(lead.id); }}
                            >
                              ⬆ Promote to CRM
                            </MaaButton>
                          )}
                          <MaaButton
                            variant="ghost"
                            size="sm"
                            onClick={e => { e.stopPropagation(); handleRescore(lead.id); }}
                          >
                            ↺ Rescore
                          </MaaButton>
                        </div>
                      </div>
                    )}
                  </MaaCard>
                ))}
              </ul>
            )}
          </div>

          {/* Right rail — why flagged + scoring inputs */}
          <aside className="flex flex-col gap-3.5">
            <MaaCard as="section" highlighted={!!detail}>
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Why this lead is flagged
              </h2>
              {detail ? (
                <>
                  <p className="mt-2.5 font-sora text-[15px] text-white">{detailName}</p>
                  <p className="mt-1 text-[12px] text-maa-45">
                    {detail.company}{detail.source_platform ? ` · ${detail.source_platform}` : ''}
                  </p>
                  <div className="mt-3">
                    <ScoreBar lead={detail} />
                  </div>
                  {detail.ai_summary ? (
                    <p className="mt-3 text-[13px] leading-relaxed text-maa-72">{detail.ai_summary}</p>
                  ) : (
                    <div className="mt-3 flex flex-col gap-2">
                      <p className="text-[13px] leading-relaxed text-maa-55">
                        The scoring service has not returned a rationale for this lead.
                      </p>
                      <FigureNote kind="not-computed" />
                    </div>
                  )}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <MaaButton variant="cta" size="sm" href="/whatsapp-inbox">
                      Open the thread
                    </MaaButton>
                    <MaaButton variant="ghost" size="sm" href="/crm">
                      View in CRM
                    </MaaButton>
                  </div>
                </>
              ) : (
                <p className="mt-2.5 text-[13px] leading-relaxed text-maa-55">
                  Select a lead to see why it was flagged, then jump to its WhatsApp thread or CRM record.
                </p>
              )}
            </MaaCard>

            <MaaCard as="section">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Scoring inputs
              </h2>
              <ul className="mt-2.5 flex flex-col gap-1.5 text-[12px] leading-relaxed text-maa-55">
                <li>Source platform and campaign attribution</li>
                <li>Company and job title supplied on the form</li>
                <li>Conversation signals from the WhatsApp thread</li>
              </ul>
              <p className="mt-3 text-[12px] leading-relaxed text-maa-45">
                Scores come from <code className="font-mono">POST /api/zone/leads/&#123;id&#125;/score</code>. Input
                weights are not exposed by the backend, so no weighting breakdown is shown here.
              </p>
              <div className="mt-2.5">
                <FigureNote kind="not-computed" prefix="INPUT WEIGHTS" />
              </div>
            </MaaCard>
          </aside>
        </div>
      </div>
    </div>
  );
}
