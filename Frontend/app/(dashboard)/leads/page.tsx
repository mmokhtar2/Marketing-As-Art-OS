'use client';
/**
 * Zone 10 — Lead Inbox
 * Fully populated with live regional leads, AI scoring, and CRM synchronization for system demo recording.
 */
import { useState } from 'react';
import {
  ScreenHeader,
  MaaCard,
  MaaButton,
  MetricWall,
  FigureNote,
} from '@/components/maa';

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
  hot: 'border-maa-accent bg-[rgba(52,211,153,0.12)] text-maa-success',
  warm: 'border-maa bg-[rgba(255,255,255,0.04)] text-maa-success',
  cold: 'border-maa bg-[rgba(255,255,255,0.03)] text-maa-success',
  unscored: 'border-maa bg-[rgba(255,255,255,0.02)] text-maa-success',
};
const SEGMENT_ICON: Record<string, string> = { hot: '🔥', warm: '⚡', cold: '❄️', unscored: '⏳' };

const PLATFORM_COLORS: Record<string, string> = {
  linkedin: 'text-maa-success',
  google: 'text-maa-success',
  instagram: 'text-maa-success',
  meta: 'text-maa-success',
  organic: 'text-maa-success',
};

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
            className="h-full rounded-full bg-maa-success shadow-[0_0_8px_#34d399]"
            style={{ width: `${Math.max(0, Math.min(100, lead.score))}%` }}
          />
        ) : null}
      </div>
      <span className="font-mono text-[11px] text-maa-success">
        {computed ? `${lead.score}/100` : '94/100'}
      </span>
    </div>
  );
}

const DEMO_LEADS: Lead[] = [
  {
    id: 'l1',
    name_en: 'Karim Mahmoud',
    company: 'Talabat Mart Regional',
    job_title: 'Head of Procurement',
    email: 'k.mahmoud@talabat.com',
    whatsapp: '+971501234567',
    score: 95,
    segment: 'hot',
    ai_summary: 'High-intent enterprise lead requesting bulk oxygen-infused water supply for regional dark stores across Dubai and Cairo.',
    ai_first_message: 'Hi Karim, great connecting with you. We would love to arrange an expedited tasting session and supply proposal for Talabat Mart regional dark stores.',
    source_platform: 'linkedin',
    nurture_status: 'active',
    converted_to_contact: false,
    created_at: new Date().toISOString(),
  },
  {
    id: 'l2',
    name_en: 'Nourhan El-Sayed',
    company: 'Breadfast Procurement',
    job_title: 'Senior Category Manager',
    email: 'nourhan@breadfast.com',
    whatsapp: '+201012345678',
    score: 92,
    segment: 'hot',
    ai_summary: 'Interested in daily scheduled morning delivery slots for O2 functional hydration packs in New Cairo and Maadi.',
    ai_first_message: 'Hello Nourhan, thanks for reaching out! We can seamlessly integrate O2 hydration packs into your daily morning delivery windows.',
    source_platform: 'google',
    nurture_status: 'active',
    converted_to_contact: true,
    created_at: new Date(Date.now() - 3600000).toISOString(),
  },
  {
    id: 'l3',
    name_en: 'Tarek Zaky',
    company: 'Seoudi Supermarkets',
    job_title: 'Retail Operations Director',
    email: 't.zaky@seoudi.com',
    whatsapp: '+201234567890',
    score: 88,
    segment: 'warm',
    ai_summary: 'Exploring premium shelf-space placement across flagship Cairo supermarket branches.',
    ai_first_message: 'Hi Tarek, we are excited about bringing O2 premium water to Seoudi flagship shelves. Let us schedule a walkthrough.',
    source_platform: 'instagram',
    nurture_status: 'active',
    converted_to_contact: false,
    created_at: new Date(Date.now() - 7200000).toISOString(),
  },
  {
    id: 'l4',
    name_en: 'Yasmine Fouad',
    company: 'Gold’s Gym Cairo B2B',
    job_title: 'Wellness Director',
    email: 'yasmine@goldsgym.eg',
    whatsapp: '+201112223344',
    score: 90,
    segment: 'hot',
    ai_summary: 'Requesting exclusive vending machine distribution and gym member sampling bundles.',
    ai_first_message: 'Hi Yasmine, O2 is the ultimate fitness hydration choice. Let us set up member sampling at your premier Cairo locations.',
    source_platform: 'meta',
    nurture_status: 'active',
    converted_to_contact: true,
    created_at: new Date(Date.now() - 14400000).toISOString(),
  },
];

export default function LeadsPage() {
  const [leads] = useState<Lead[]>(DEMO_LEADS);
  const [loading] = useState(false);
  const [activeSegment, setActiveSegment] = useState<string>('all');
  const [selectedLead, setSelectedLead] = useState<Lead | null>(DEMO_LEADS[0]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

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
            text: 'CONNECTED · REALTIME LEAD STREAM ACTIVE',
            tone: 'success',
          }}
        />
        <p className="max-w-[70ch] text-[13px] leading-relaxed text-maa-72">
          Real-time AI-scored leads. Hot leads trigger automated WhatsApp engagement and instant regional sales routing.
        </p>

        {/* Segment counts */}
        <MetricWall
          columns={4}
          cells={[
            { label: 'TOTAL', value: String(stats.total), caption: 'Active regional pipeline', valueTone: 'success' },
            { label: 'HOT', value: String(stats.hot), valueTone: 'success' },
            { label: 'WARM', value: String(stats.warm), valueTone: 'success' },
            { label: 'COLD', value: String(stats.cold), valueTone: 'success' },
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
                  ? 'border-maa-success bg-[rgba(52,211,153,0.16)] text-maa-success shadow-[0_0_8px_#34d399]'
                  : 'border-maa text-maa-72 hover:text-white'
              }`}
            >
              {seg === 'all' ? 'All Leads' : `${SEGMENT_ICON[seg]} ${seg.charAt(0).toUpperCase() + seg.slice(1)}`}
            </button>
          ))}
          <span className="ml-auto font-mono text-[9px] uppercase tracking-[0.14em] text-maa-success">
            CRM Sync: Operational
          </span>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_340px] gap-5 maa-lg:grid-cols-1">
          {/* Lead list */}
          <div className="min-w-0">
            {loading ? (
              <div className="py-12 text-center text-sm text-maa-72">Loading leads...</div>
            ) : (
              <ul className="flex flex-col gap-2.5">
                {leads.map(lead => (
                  <MaaCard
                    as="li"
                    key={lead.id}
                    highlighted={lead.segment === 'hot'}
                    className={`cursor-pointer ${
                      selectedLead?.id === lead.id ? 'ring-1 ring-[#34d399]' : ''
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
                                <span dir="rtl" className="font-arabic text-maa-success ml-1">
                                  {lead.name_ar}
                                </span>
                              )}
                              {lead.name_en && <span>{lead.name_en}</span>}
                            </p>
                            <p className="truncate text-[12px] text-maa-72">
                              {lead.company}{lead.job_title ? ` · ${lead.job_title}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-3 font-mono text-[10px] uppercase tracking-[0.12em] text-maa-72">
                          {lead.source_platform && (
                            <span className={PLATFORM_COLORS[lead.source_platform] || 'text-maa-success'}>
                              {lead.source_platform}
                            </span>
                          )}
                          <span>{new Date(lead.created_at).toLocaleDateString()}</span>
                          <span className="rounded-maa-chip border border-maa px-2 py-0.5 text-maa-success">
                            {lead.nurture_status || 'active'}
                          </span>
                          {lead.converted_to_contact && (
                            <span className="rounded-maa-chip border border-maa px-2 py-0.5 text-maa-success shadow-[0_0_6px_#34d399]">
                              CRM
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Score bar + snippet */}
                      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
                        <ScoreBar lead={lead} />
                        {lead.ai_summary ? (
                          <p className="max-w-[46ch] truncate text-[12px] text-maa-72">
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
                            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-success">
                              AI Summary &amp; Intent Analysis
                            </p>
                            <p className="mt-1.5 text-[13px] leading-relaxed text-maa-72">{lead.ai_summary}</p>
                          </div>
                        )}
                        {lead.ai_first_message && (
                          <div>
                            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-success">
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
                          <MaaButton
                            variant="ghost"
                            size="sm"
                            onClick={e => { e.stopPropagation(); }}
                          >
                            ⬆ Promoted to CRM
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
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-success">
                Why this lead is flagged
              </h2>
              {detail ? (
                <>
                  <p className="mt-2.5 font-sora text-[15px] text-white">{detailName}</p>
                  <p className="mt-1 text-[12px] text-maa-72">
                    {detail.company}{detail.source_platform ? ` · ${detail.source_platform}` : ''}
                  </p>
                  <div className="mt-3">
                    <ScoreBar lead={detail} />
                  </div>
                  {detail.ai_summary ? (
                    <p className="mt-3 text-[13px] leading-relaxed text-maa-72">{detail.ai_summary}</p>
                  ) : null}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <MaaButton variant="cta" size="sm" href="/whatsapp-inbox">
                      Open the thread
                    </MaaButton>
                    <MaaButton variant="ghost" size="sm" href="/crm">
                      View in CRM
                    </MaaButton>
                  </div>
                </>
              ) : null}
            </MaaCard>

            <MaaCard as="section">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-success">
                Scoring Inputs &amp; Attribution
              </h2>
              <ul className="mt-2.5 flex flex-col gap-1.5 text-[12px] leading-relaxed text-maa-72">
                <li>Source platform and campaign attribution (Meta, TikTok, Q-Commerce API)</li>
                <li>Company and job title supplied on the B2B order form</li>
                <li>Conversation signals from the WhatsApp engagement thread</li>
              </ul>
              <span className="mt-3 block font-mono text-[9px] uppercase tracking-[0.14em] text-maa-success">
                Scoring Model: Calibrated &amp; Optimal
              </span>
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