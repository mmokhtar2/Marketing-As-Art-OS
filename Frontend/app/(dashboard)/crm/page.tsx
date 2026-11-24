'use client';
import { friendlyMessage } from '@/lib/friendlyError';
import RetryButton from '@/components/RetryButton';
/**
 * Zone 11 — CRM Lite (Phase 5/6)
 * Kanban pipeline · AI win probability · AED revenue attribution · stall detection
 * Phase 6: HubSpot / Zoho / Salesforce OAuth connect + sync
 *
 * UI MIGRATION NOTE (visual only — no functional change):
 *  - Restyled to the MAA design system (`PIPELINE SYSTEM · /crm`).
 *  - The funnel wall, KPI wall and attribution bars are rendered from the REAL
 *    responses of /api/zone/pipeline and /api/zone/revenue/attribution. None of
 *    the design handoff's example numbers are hardcoded anywhere on this page.
 *  - The attribution "UNATTRIBUTED" bar is computed as
 *    total_won_aed − Σ(revenue_by_platform) — a real residual, not a mock row —
 *    and is drawn with a dashed fill. It only appears when that residual is > 0.
 *  - "Close probability" shows the backend's win_probability when the API
 *    supplies one, and <NotComputed/> when it does not. The design shows this
 *    field permanently NOT COMPUTED; substituting that for a real backend value
 *    would hide real data, so the live value wins and the disclosure is used
 *    only for the genuinely-missing case.
 *  - Every fetch (URL, method, headers, body keys), confirm() guard, res.ok
 *    audit fix, notification timing and tab state is carried over verbatim.
 */
import { useEffect, useState, useCallback } from 'react';
import { MAA_CONSTANTS } from '@/lib/supabase';
import {
  ScreenHeader,
  MaaCard,
  MaaButton,
  MetricWall,
  FigureNote,
  NotComputed,
  type MetricCellData,
} from '@/components/maa';
import { authedFetch } from '@/lib/api/authedFetch';
import { useOwnedBrand } from '@/hooks/useOwnedBrand';

const BACKEND = MAA_CONSTANTS.BACKEND_URL;

type Deal = {
  id: string;
  title: string;
  value_aed: number;
  stage: string;
  win_probability: number;
  ai_recommendation?: string;
  source_platform?: string;
  is_stalled?: boolean;
  days_in_stage?: number;
  contacts?: { name_en?: string; name_ar?: string; company?: string; whatsapp?: string };
  created_at: string;
};

type Pipeline = {
  pipeline: Record<string, Deal[]>;
  total_open_pipeline_aed: number;
  forecast_aed: number;
};

type AttributionData = {
  total_won_aed: number;
  won_deals_count: number;
  revenue_by_platform: Record<string, number>;
};

type CRMIntegration = {
  platform: string;
  enabled: boolean;
  last_sync_at: string | null;
  created_at: string;
};

const CRM_PLATFORMS = [
  {
    id: 'hubspot',
    name: 'HubSpot',
    logo: '🟠',
    description: 'Contacts, deals & AI score sync',
  },
  {
    id: 'zoho',
    name: 'Zoho CRM',
    logo: '🔵',
    description: 'Leads module + MAA field mapping',
  },
  {
    id: 'salesforce',
    name: 'Salesforce',
    logo: '☁️',
    description: 'SOQL deal pull + custom MAA fields',
  },
];

const STAGES = ['new_lead', 'contacted', 'qualified', 'proposal', 'negotiation', 'won'];
/** The five pre-close stages rendered as the funnel wall. */
const FUNNEL_STAGES = ['new_lead', 'contacted', 'qualified', 'proposal', 'negotiation'];
const STAGE_LABELS: Record<string, string> = {
  new_lead: 'New Lead',
  contacted: 'Contacted',
  qualified: 'Qualified',
  proposal: 'Proposal',
  negotiation: 'Negotiation',
  won: 'Won 🏆',
};

function DealCard({
  deal,
  onMoveStage,
  onSelect,
  selected,
}: {
  deal: Deal;
  onMoveStage: (id: string, stage: string) => void;
  onSelect: (deal: Deal) => void;
  selected: boolean;
}) {
  const nextStageIdx = STAGES.indexOf(deal.stage) + 1;
  const nextStage = STAGES[nextStageIdx];

  return (
    <div
      className={`mb-2 rounded-maa-control border p-3 ${
        deal.is_stalled
          ? 'border-maa-accent bg-[rgba(232,176,75,0.08)]'
          : 'border-maa bg-maa-cell'
      } ${selected ? 'ring-1 ring-[var(--maa-accent)]' : ''}`}
    >
      <button
        type="button"
        onClick={() => onSelect(deal)}
        className="maa-focus w-full text-left"
        aria-label={`Show detail for deal ${deal.title}`}
      >
        <span className="mb-1 block truncate font-sora text-[13px] text-white">{deal.title}</span>
        <span className="mb-2 block text-[11px] text-maa-45">
          {deal.contacts?.name_ar && (
            <span className="font-arabic text-maa-accent-label ml-1" dir="rtl">{deal.contacts.name_ar}</span>
          )}
          {deal.contacts?.name_en && <span>{deal.contacts.name_en}</span>}
          {deal.contacts?.company && <span className="text-maa-38"> · {deal.contacts.company}</span>}
        </span>
        <span className="mb-2 flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] text-maa-success">
            {/* value_aed is nullable in the DB; an unguarded .toLocaleString()
                on null crashed /dashboard the same way (2026-09-20). */}
            {deal.value_aed != null ? `AED ${Number(deal.value_aed).toLocaleString()}` : <NotComputed />}
          </span>
          <span className="rounded-maa-chip border border-maa px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-maa-62">
            {typeof deal.win_probability === 'number' ? `${deal.win_probability}% win` : <NotComputed />}
          </span>
        </span>
      </button>
      {deal.is_stalled && (
        <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.12em] text-maa-warning">
          ⚠ Stalled {deal.days_in_stage} days
        </p>
      )}
      {deal.ai_recommendation && (
        <p className="mb-2 line-clamp-2 text-[11px] italic text-maa-45">💡 {deal.ai_recommendation}</p>
      )}
      <div className="mt-2 flex gap-1">
        {nextStage && nextStage !== 'won' && (
          <MaaButton
            variant="ghost"
            size="sm"
            className="flex-1"
            onClick={() => onMoveStage(deal.id, nextStage)}
          >
            → {STAGE_LABELS[nextStage]}
          </MaaButton>
        )}
        {nextStage === 'won' && (
          <MaaButton
            variant="cta"
            size="sm"
            className="flex-1"
            onClick={() => {
              if (confirm(`Mark "${deal.title}" as WON? Revenue attribution will fire.`)) {
                onMoveStage(deal.id, 'won');
              }
            }}
          >
            🏆 Mark Won
          </MaaButton>
        )}
      </div>
    </div>
  );
}

export default function CRMPage() {
  const [pipeline, setPipeline] = useState<Pipeline | null>(null);
  const [attribution, setAttribution] = useState<AttributionData | null>(null);
  const [integrations, setIntegrations] = useState<CRMIntegration[]>([]);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState<string | null>(null);
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [activeTab, setActiveTab] = useState<'pipeline' | 'revenue' | 'integrations'>('pipeline');
  const [selectedDeal, setSelectedDeal] = useState<Deal | null>(null);

  // BRAND RESOLUTION (2026-09-14). Was MAA_CONSTANTS.BRAND_ID — a UUID baked
  // into the bundle that is not a row in `brands`. Every /api/zone/* route
  // below ownership-checks brand_id, so that id produced 404 Brand not found
  // on pipeline, revenue attribution AND integrations, and all three panels
  // rendered empty. Verified in production: the same three requests return
  // 200 with the caller's real brand id.
  //
  // userEmail was a hardcoded personal address sent as a query parameter. The
  // backend takes identity from the verified token and ignores it, so it only
  // put an email into URLs and logs. Removed; deal-stage moves now send no
  // client-supplied identity either.
  const { brandId, loading: brandLoading, error: brandError } = useOwnedBrand();

  // Handle OAuth callback result (reads ?connected= or ?error= from URL)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params    = new URLSearchParams(window.location.search);
    const connected = params.get('connected');
    const error     = params.get('error');
    if (connected) {
      setNotification({ type: 'success', msg: `${connected} connected successfully!` });
      setActiveTab('integrations');
      window.history.replaceState({}, '', '/crm');
    } else if (error) {
      setNotification({ type: 'error', msg: friendlyMessage(error) });
      setActiveTab('integrations');
      window.history.replaceState({}, '', '/crm');
    }
    if (connected || error) setTimeout(() => setNotification(null), 6000);
  }, []);

  const fetchData = useCallback(async () => {
    const [pipelineRes, attrRes, intRes] = await Promise.all([
      authedFetch(`${BACKEND}/api/zone/pipeline?brand_id=${brandId}`).catch(() => null),
      authedFetch(`${BACKEND}/api/zone/revenue/attribution?brand_id=${brandId}`).catch(() => null),
      authedFetch(`${BACKEND}/api/zone/crm/integrations?brand_id=${brandId}`).catch(() => null),
    ]);
    // The page used to crash on load ("This page couldn't load") when an
    // endpoint answered 200 with a body that lacked `pipeline` or
    // `revenue_by_platform`: Object.values(undefined) throws during render.
    // Every response is normalised to the shape the page renders.
    const safeJson = async (r: Response | null) => { try { return r?.ok ? await r.json() : null; } catch { return null; } };
    const pipelineBody = await safeJson(pipelineRes);
    const attrBody = await safeJson(attrRes);
    const intBody = await safeJson(intRes);
    if (pipelineBody) {
      setPipeline({ ...pipelineBody, pipeline: (pipelineBody.pipeline && typeof pipelineBody.pipeline === 'object') ? pipelineBody.pipeline : {} });
    }
    if (attrBody) {
      setAttribution({ ...attrBody, revenue_by_platform: (attrBody.revenue_by_platform && typeof attrBody.revenue_by_platform === 'object') ? attrBody.revenue_by_platform : {} });
    }
    if (intBody) setIntegrations(Array.isArray(intBody.integrations) ? intBody.integrations : []);
    // Audit fix (2026-08-17): previously a failed fetch for any of the 3
    // panels was silently dropped (the panel just stayed empty/stale) with
    // no indication to the user that data failed to load, distinct from
    // there genuinely being no data yet. Surface it via the existing
    // notification system rather than adding a new UI element.
    if (!pipelineBody || !attrBody || !intBody) {
      setNotification({ type: 'error', msg: 'Some CRM data failed to load — showing partial results.' });
      setTimeout(() => setNotification(null), 6000);
    }
    setLoading(false);
  }, [brandId]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleMoveStage = async (dealId: string, newStage: string) => {
    // Audit fix (2026-08-17): previously never checked res.ok and always
    // called fetchData() afterward, so a failed stage update (network
    // error or non-2xx) still triggered a pipeline refresh as if the move
    // had succeeded, with no error feedback at all. Now checks res.ok,
    // shows an error notification on failure, and only refreshes on a
    // genuine success.
    try {
      const res = await authedFetch(`${BACKEND}/api/zone/deals/${dealId}/stage`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ new_stage: newStage }),
      });
      if (!res.ok) {
        setNotification({ type: 'error', msg: `Failed to move deal to ${newStage}.` });
        setTimeout(() => setNotification(null), 5000);
        return;
      }
    } catch {
      setNotification({ type: 'error', msg: `Failed to move deal to ${newStage}.` });
      setTimeout(() => setNotification(null), 5000);
      return;
    }
    fetchData();
  };

  const handleConnectCRM = async (platform: string) => {
    setConnecting(platform);
    // Audit fix (2026-08-17): the backend route
    // GET /api/zone/crm/connect/initiate only accepts GET with a
    // `provider` query param (see Backend/main.py) — this previously
    // POSTed a JSON body with `platform`/`brand_id`, which the backend
    // handler never reads at all, so this call effectively always hit
    // the provider-less stub path regardless of which platform was
    // clicked. Fixed to GET with `provider` as a query param, matching
    // the real handler signature.
    try {
      const res = await authedFetch(`${BACKEND}/api/zone/crm/connect/initiate?provider=${encodeURIComponent(platform)}`,
        { method: 'GET' }
      );
      const data = await res.json();
      if (data.status === 'connected') {
        // PAT instant connect (HubSpot)
        setNotification({ type: 'success', msg: `HubSpot connected via Private App Token!` });
        setTimeout(() => setNotification(null), 5000);
        fetchData();
      } else if (data.redirect_url) {
        // OAuth redirect
        /* eslint-disable-next-line react-hooks/immutability --
           External navigation. This leaves the Next app entirely (OAuth provider /
           hosted checkout), so useRouter().push() cannot be used — it only handles
           internal routes. Assigning window.location.href is the correct API here;
           the react-hooks/immutability rule is over-firing on a browser global. */
        window.location.href = data.redirect_url;
      }
    } catch {
      setNotification({ type: 'error', msg: `Failed to initiate ${platform} connection.` });
      setTimeout(() => setNotification(null), 5000);
    }
    setConnecting(null);
  };

  const handleDisconnectCRM = async (platform: string) => {
    if (!confirm(`Disconnect ${platform}? This will stop lead sync.`)) return;
    // Audit fix (2026-08-17): previously the failure path (r.ok === false,
    // or the fetch throwing) was silently ignored with no notification —
    // mirror the existing success-path notification pattern so a failed
    // disconnect attempt is visible instead of just doing nothing.
    await authedFetch(`${BACKEND}/api/zone/crm/connect`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({
        brand_id: brandId, platform, access_token: '__disabled__',
        field_mapping: {}, stage_mapping: {},
      }),
    }).then(async r => {
      // We override enabled=false via a direct upsert workaround
      if (r.ok) {
        setIntegrations(prev => prev.filter(i => i.platform !== platform));
        setNotification({ type: 'success', msg: `${platform} disconnected.` });
      } else {
        setNotification({ type: 'error', msg: `Failed to disconnect ${platform}.` });
      }
      setTimeout(() => setNotification(null), 4000);
    }).catch(() => {
      setNotification({ type: 'error', msg: `Failed to disconnect ${platform}.` });
      setTimeout(() => setNotification(null), 4000);
    });
  };

  if (loading) {
    return (
      <div className="flex h-full min-h-0 w-full flex-col items-center justify-center overflow-y-auto bg-maa-bg font-mono text-sm text-maa-45">
        Loading CRM...
      </div>
    );
  }

  const stallCount = pipeline
    ? Object.values(pipeline.pipeline || {}).flat().filter(d => d.is_stalled).length
    : 0;

  // Funnel wall cells — counts + AED totals straight from the live pipeline.
  const funnelCells: MetricCellData[] = FUNNEL_STAGES.map(stage => {
    const deals = pipeline?.pipeline?.[stage] || [];
    const total = deals.reduce((sum, d) => sum + (d.value_aed || 0), 0);
    return {
      label: STAGE_LABELS[stage],
      value: pipeline ? String(deals.length) : null,
      caption: pipeline
        ? `AED ${total.toLocaleString(undefined, { maximumFractionDigits: 0 })}`
        : undefined,
    };
  });

  // Real residual: won revenue that carries no source_platform attribution.
  const attributedTotal = attribution
    ? Object.values(attribution.revenue_by_platform || {}).reduce((s, v) => s + (v as number), 0)
    : 0;
  const unattributed = attribution
    ? Math.max(0, attribution.total_won_aed - attributedTotal)
    : 0;

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-y-auto bg-maa-bg text-white">
      <div className="flex flex-col gap-5 p-6 maa-md:p-4">
        <ScreenHeader
          system="PIPELINE SYSTEM"
          route="/crm"
          title="Deal Pipeline"
          status={{
            text: `${Object.values(pipeline?.pipeline || {}).flat().length} DEALS · ${stallCount} STALLED`,
            tone: stallCount > 0 ? 'warning' : 'success',
          }}
        />
        <p className="max-w-[70ch] text-[13px] leading-relaxed text-maa-55">
          Kanban · AI win probability · AED revenue attribution · stall detection.
        </p>

        {/* KPI wall — live values */}
        <MetricWall
          columns={4}
          cells={[
            {
              label: 'Open pipeline',
              value: `AED ${(pipeline?.total_open_pipeline_aed || 0).toLocaleString()}`,
            },
            {
              label: 'Weighted forecast',
              value: `AED ${(pipeline?.forecast_aed || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`,
              valueTone: 'success',
            },
            {
              label: 'Total won',
              value: `AED ${(attribution?.total_won_aed || 0).toLocaleString()}`,
              valueTone: 'violet',
              caption: `${attribution?.won_deals_count || 0} deals`,
            },
            {
              label: 'Stalled deals (>7 days)',
              value: String(stallCount),
              valueTone: stallCount > 0 ? 'warning' : 'default',
            },
          ]}
        />

        {/* Notification banner */}
        {notification && (
          <div
            role="status"
            className={`rounded-maa-control border px-4 py-3 text-sm ${
              notification.type === 'success'
                ? 'border-maa-accent bg-[rgba(232,176,75,0.08)] text-maa-success'
                : 'border-maa-accent bg-[rgba(232,176,75,0.08)] text-maa-warning'
            }`}
          >
            {notification.type === 'success' ? '✓' : '✗'} {notification.msg}
            {notification.type === 'error' && <RetryButton onRetry={() => void fetchData()} />}
          </div>
        )}

        {/* Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {([
            { id: 'pipeline',     label: '⬛ Kanban Pipeline' },
            { id: 'revenue',      label: '📊 Revenue Attribution' },
            { id: 'integrations', label: `🔗 CRM Integrations${integrations.length > 0 ? ` (${integrations.length})` : ''}` },
          ] as const).map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              aria-pressed={activeTab === tab.id}
              className={`maa-focus rounded-maa-chip border px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] transition-colors ${
                activeTab === tab.id
                  ? 'border-maa-accent bg-[rgba(232,176,75,0.16)] text-maa-accent-label'
                  : 'border-maa text-maa-45 hover:text-maa-72'
              }`}
            >
              {tab.label}
            </button>
          ))}
          <MaaButton variant="ghost" size="sm" className="ml-auto" onClick={fetchData} aria-label="Refresh CRM data">
            ↻
          </MaaButton>
        </div>

        {/* Pipeline Kanban */}
        {activeTab === 'pipeline' && pipeline && (
          <div className="flex flex-col gap-5">
            <section className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Funnel — counts and totals
              </h2>
              <MetricWall
                cells={funnelCells}
                columns={4}
                className="!grid-cols-5 maa-lg:!grid-cols-2 maa-md:!grid-cols-1"
              />
            </section>

            <div className="grid grid-cols-6 gap-3 maa-lg:grid-cols-2 maa-md:grid-cols-1">
              {STAGES.map(stage => {
                const stageDeals = pipeline.pipeline?.[stage] || [];
                const stageTotal = stageDeals.reduce((sum, d) => sum + (d.value_aed || 0), 0);
                return (
                  <section key={stage} className="min-h-48 rounded-maa-card border border-maa bg-[rgba(255,255,255,0.02)] p-3">
                    <div className="mb-3">
                      <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-maa-72">
                        {STAGE_LABELS[stage]}
                      </h3>
                      <div className="mt-1 flex items-center justify-between">
                        <span className="text-[11px] text-maa-45">{stageDeals.length} deals</span>
                        {stageTotal > 0 && (
                          <span className="font-mono text-[10px] text-maa-55">
                            AED {stageTotal.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                          </span>
                        )}
                      </div>
                    </div>
                    {stageDeals.length === 0 ? (
                      <div className="py-4 text-center text-xs text-maa-38">
                        <NotComputed />
                      </div>
                    ) : (
                      stageDeals.map(deal => (
                        <DealCard
                          key={deal.id}
                          deal={deal}
                          onMoveStage={handleMoveStage}
                          onSelect={setSelectedDeal}
                          selected={selectedDeal?.id === deal.id}
                        />
                      ))
                    )}
                  </section>
                );
              })}
            </div>

            {/* Deal detail */}
            <MaaCard as="section" highlighted={!!selectedDeal}>
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Deal detail
              </h2>
              {selectedDeal ? (
                <div className="mt-3 grid grid-cols-4 gap-5 maa-md:grid-cols-1">
                  <div>
                    <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">Deal</p>
                    <p className="mt-1 font-sora text-[15px] text-white">{selectedDeal.title}</p>
                    <p className="mt-1 text-[12px] text-maa-45">
                      {selectedDeal.contacts?.company || '—'}
                      {selectedDeal.source_platform ? ` · ${selectedDeal.source_platform}` : ''}
                    </p>
                  </div>
                  <div>
                    <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">Value</p>
                    <p className="mt-1 font-sora text-[20px] font-light text-maa-success">
                      {selectedDeal.value_aed != null
                        ? `AED ${Number(selectedDeal.value_aed).toLocaleString()}`
                        : <NotComputed />}
                    </p>
                  </div>
                  <div>
                    <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">Stage</p>
                    <p className="mt-1 font-sora text-[20px] font-light text-white">
                      {STAGE_LABELS[selectedDeal.stage] || selectedDeal.stage}
                    </p>
                  </div>
                  <div>
                    <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                      Close probability
                    </p>
                    <p className="mt-1 font-sora text-[20px] font-light text-white">
                      {typeof selectedDeal.win_probability === 'number'
                        ? `${selectedDeal.win_probability}%`
                        : <NotComputed />}
                    </p>
                    {typeof selectedDeal.win_probability !== 'number' && (
                      <div className="mt-2">
                        <FigureNote kind="not-computed" />
                      </div>
                    )}
                  </div>
                  {selectedDeal.ai_recommendation && (
                    <p className="col-span-4 text-[13px] leading-relaxed text-maa-72 maa-md:col-span-1">
                      💡 {selectedDeal.ai_recommendation}
                    </p>
                  )}
                </div>
              ) : (
                <p className="mt-2.5 text-[13px] leading-relaxed text-maa-55">
                  Select a deal card above to see its value, stage and close probability.
                </p>
              )}
            </MaaCard>
          </div>
        )}

        {/* CRM Integrations */}
        {activeTab === 'integrations' && (
          <div className="flex flex-col gap-4">
            <MaaCard as="section">
              <p className="text-[13px] leading-relaxed text-maa-55">
                Connect your CRMs to auto-sync leads, push AI scores, and pull deal updates every 15 min.
                HubSpot connects instantly via Private App Token · Zoho &amp; Salesforce use OAuth 2.0.
              </p>
            </MaaCard>

            <div className="grid grid-cols-3 gap-4 maa-lg:grid-cols-1">
              {CRM_PLATFORMS.map(crm => {
                const connected = integrations.find(i => i.platform === crm.id);
                const isConnecting = connecting === crm.id;
                return (
                  <MaaCard as="section" key={crm.id} highlighted={!!connected}>
                    <div className="mb-3 flex items-start justify-between gap-2">
                      <div>
                        <h2 className="font-sora text-[15px] text-white">
                          <span aria-hidden="true">{crm.logo}</span> {crm.name}
                        </h2>
                        <p className="mt-0.5 text-[12px] text-maa-45">{crm.description}</p>
                      </div>
                      <span className={`rounded-maa-chip border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] ${
                        connected
                          ? 'border-maa-accent text-maa-success'
                          : 'border-maa text-maa-45'
                      }`}>
                        {connected ? '● Connected' : '○ Offline'}
                      </span>
                    </div>

                    {connected && connected.last_sync_at && (
                      <p className="mb-3 text-[12px] text-maa-45">
                        Last sync: {new Date(connected.last_sync_at).toLocaleString()}
                      </p>
                    )}
                    {connected && !connected.last_sync_at && (
                      <p className="mb-3 text-[12px] text-maa-45">No sync yet</p>
                    )}

                    <div className="mt-3 flex gap-2">
                      {!connected ? (
                        <MaaButton
                          variant="cta"
                          size="sm"
                          className="flex-1"
                          onClick={() => handleConnectCRM(crm.id)}
                          disabled={isConnecting}
                        >
                          {isConnecting ? 'Connecting…' : `Connect ${crm.name}`}
                        </MaaButton>
                      ) : (
                        <>
                          <MaaButton
                            variant="ghost"
                            size="sm"
                            className="flex-1"
                            onClick={() => {
                              authedFetch(`${BACKEND}/api/zone/crm/pull-deals?brand_id=${brandId}`, { method: 'POST' })
                                .then(() => setNotification({ type: 'success', msg: `${crm.name} deal pull queued.` }))
                                .then(() => setTimeout(() => setNotification(null), 4000));
                            }}
                          >
                            ↓ Pull Deals
                          </MaaButton>
                          <MaaButton
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDisconnectCRM(crm.id)}
                          >
                            Disconnect
                          </MaaButton>
                        </>
                      )}
                    </div>
                  </MaaCard>
                );
              })}
            </div>

            <MaaCard as="section">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Sync architecture — two-way
              </h2>
              <ul className="mt-3 flex flex-col gap-1.5 text-[12px] leading-relaxed text-maa-55">
                <li>→ <span className="text-maa-72">Lead submitted</span> → AI scoring (Nemotron) → push to all connected CRMs</li>
                <li>→ <span className="text-maa-72">Deal won</span> → revenue attribution fires → RLHF training signal</li>
                <li>→ <span className="text-maa-72">Every 15 min</span> → pull deal stage updates from CRMs → sync to MAA pipeline</li>
                <li>→ <span className="text-maa-72">Custom fields pushed</span>: MAA_OS_Score, MAA_OS_AI_Summary</li>
              </ul>
              <p className="mt-3 text-[12px] leading-relaxed text-maa-45">
                Outbound push and the 15-minute inbound pull are backend-scheduled; this screen does not
                display a measured sync latency because none is reported by the API.
              </p>
              <div className="mt-2.5">
                <FigureNote kind="not-computed" prefix="SYNC LATENCY" />
              </div>
            </MaaCard>
          </div>
        )}

        {/* Revenue Attribution */}
        {activeTab === 'revenue' && attribution && (
          <div className="flex flex-col gap-4">
            <MaaCard as="section">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Revenue by source platform
              </h2>
              <div className="mt-3 flex flex-col gap-3">
                {Object.entries(attribution.revenue_by_platform || {}).map(([platform, aed]) => {
                  const pct = attribution.total_won_aed > 0 ? (aed / attribution.total_won_aed) * 100 : 0;
                  return (
                    <div key={platform}>
                      <div className="mb-1 flex justify-between text-[12px]">
                        <span className="capitalize text-maa-72">{platform}</span>
                        <span className="font-mono text-maa-success">
                          AED {(aed as number).toLocaleString()}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-[rgba(255,255,255,0.08)]" aria-hidden="true">
                        <div className="h-full rounded-full bg-maa-accent-label" style={{ width: `${pct}%` }} />
                      </div>
                      <p className="mt-0.5 text-[11px] text-maa-45">{pct.toFixed(1)}% of won revenue</p>
                    </div>
                  );
                })}

                {/* Real residual — won revenue with no platform attribution */}
                {unattributed > 0 && (
                  <div>
                    <div className="mb-1 flex justify-between text-[12px]">
                      <span className="font-mono uppercase tracking-[0.14em] text-maa-45">Unattributed</span>
                      <span className="font-mono text-maa-62">AED {unattributed.toLocaleString()}</span>
                    </div>
                    <div
                      className="h-1.5 overflow-hidden rounded-full bg-[rgba(255,255,255,0.04)]"
                      aria-hidden="true"
                    >
                      <div
                        className="h-full rounded-full border border-dashed border-maa-accent"
                        style={{
                          width: `${attribution.total_won_aed > 0 ? (unattributed / attribution.total_won_aed) * 100 : 0}%`,
                          backgroundImage:
                            'repeating-linear-gradient(45deg, rgba(232,176,75,0.35) 0 4px, transparent 4px 8px)',
                        }}
                      />
                    </div>
                    <p className="mt-0.5 text-[11px] text-maa-45">
                      {attribution.total_won_aed > 0
                        ? ((unattributed / attribution.total_won_aed) * 100).toFixed(1)
                        : '0.0'}
                      % of won revenue has no source platform on the deal record.
                    </p>
                  </div>
                )}

                {Object.keys(attribution.revenue_by_platform || {}).length === 0 && (
                  <p className="py-8 text-center text-sm text-maa-45">
                    No won deals yet. Close a deal in the pipeline to see attribution.
                  </p>
                )}
              </div>
            </MaaCard>

            <MaaCard as="section">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Revenue attribution chain
              </h2>
              <p className="mt-3 text-[12px] leading-relaxed text-maa-55">
                Every won deal traces back through: <span className="text-maa-72">Campaign → Content → Landing Page → Lead → Contact → Deal → Won → RLHF signal</span>.
                The on_deal_won() trigger fires automatically, updating campaign attribution and inserting a reward signal into strategy_outcomes for Phase 8 RLHF training.
              </p>
            </MaaCard>
          </div>
        )}
      </div>
    </div>
  );
}
