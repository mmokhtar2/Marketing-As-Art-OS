'use client';
/**
 * Zone 11 — CRM Lite (Phase 5)
 * Kanban pipeline · AI win probability · AED revenue attribution · stall detection
 * Endpoints: GET /api/zone/pipeline, POST /api/zone/deals, PATCH /api/zone/deals/{id}/stage,
 *            GET /api/zone/revenue/attribution, GET /api/zone/contacts
 */
import { useEffect, useState, useCallback } from 'react';
import { MAA_CONSTANTS } from '@/lib/supabase';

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

const STAGES = ['new_lead', 'contacted', 'qualified', 'proposal', 'negotiation', 'won'];
const STAGE_LABELS: Record<string, string> = {
  new_lead: 'New Lead',
  contacted: 'Contacted',
  qualified: 'Qualified',
  proposal: 'Proposal',
  negotiation: 'Negotiation',
  won: 'Won 🏆',
};
const STAGE_COLORS: Record<string, string> = {
  new_lead:    'border-zinc-700/50 bg-zinc-900/30',
  contacted:   'border-blue-700/30 bg-blue-900/10',
  qualified:   'border-cyan-700/30 bg-cyan-900/10',
  proposal:    'border-purple-700/30 bg-purple-900/10',
  negotiation: 'border-amber-700/30 bg-amber-900/10',
  won:         'border-green-700/40 bg-green-900/15',
};

function DealCard({ deal, onMoveStage }: { deal: Deal; onMoveStage: (id: string, stage: string) => void }) {
  const contactName = deal.contacts?.name_ar || deal.contacts?.name_en || 'Unknown';
  const nextStageIdx = STAGES.indexOf(deal.stage) + 1;
  const nextStage = STAGES[nextStageIdx];

  return (
    <div
      className={`border rounded p-3 mb-2 text-xs ${
        deal.is_stalled
          ? 'border-red-500/40 bg-red-900/10'
          : 'border-zinc-700 bg-zinc-900/50'
      }`}
    >
      <div className="font-semibold text-white text-sm mb-1 truncate">{deal.title}</div>
      <div className="text-zinc-400 mb-2">
        {deal.contacts?.name_ar && (
          <span className="text-cyan-300 ml-1" dir="rtl">{deal.contacts.name_ar}</span>
        )}
        {deal.contacts?.name_en && <span>{deal.contacts.name_en}</span>}
        {deal.contacts?.company && <span className="text-zinc-600"> · {deal.contacts.company}</span>}
      </div>
      <div className="flex items-center justify-between mb-2">
        <span className="text-green-300 font-bold">AED {deal.value_aed.toLocaleString()}</span>
        <span className={`px-1.5 py-0.5 rounded border text-xs ${
          deal.win_probability >= 60 ? 'border-green-600/40 text-green-400' :
          deal.win_probability >= 30 ? 'border-amber-600/40 text-amber-400' :
          'border-zinc-600/40 text-zinc-500'
        }`}>
          {deal.win_probability}% win
        </span>
      </div>
      {deal.is_stalled && (
        <div className="text-red-400 text-xs mb-2">⚠ Stalled {deal.days_in_stage} days</div>
      )}
      {deal.ai_recommendation && (
        <div className="text-zinc-500 text-xs italic mb-2 line-clamp-2">💡 {deal.ai_recommendation}</div>
      )}
      <div className="flex gap-1 mt-2">
        {nextStage && nextStage !== 'won' && (
          <button
            onClick={() => onMoveStage(deal.id, nextStage)}
            className="flex-1 py-1 border border-zinc-700 text-zinc-400 rounded hover:border-cyan-600/40 hover:text-cyan-400 transition-colors text-xs"
          >
            → {STAGE_LABELS[nextStage]}
          </button>
        )}
        {nextStage === 'won' && (
          <button
            onClick={() => {
              if (confirm(`Mark "${deal.title}" as WON? Revenue attribution will fire.`)) {
                onMoveStage(deal.id, 'won');
              }
            }}
            className="flex-1 py-1 border border-green-600/40 text-green-400 rounded hover:bg-green-500/10 transition-colors text-xs"
          >
            🏆 Mark Won
          </button>
        )}
      </div>
    </div>
  );
}

export default function CRMPage() {
  const [pipeline, setPipeline] = useState<Pipeline | null>(null);
  const [attribution, setAttribution] = useState<AttributionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'pipeline' | 'revenue'>('pipeline');

  const brandId = MAA_CONSTANTS.BRAND_ID;
  const userEmail = 'mohamedwafaey02@gmail.com';

  const fetchData = useCallback(async () => {
    const [pipelineRes, attrRes] = await Promise.all([
      fetch(`${BACKEND}/api/zone/pipeline?brand_id=${brandId}&user_email=${encodeURIComponent(userEmail)}`),
      fetch(`${BACKEND}/api/zone/revenue/attribution?brand_id=${brandId}&user_email=${encodeURIComponent(userEmail)}`),
    ]);
    const pipelineData = await pipelineRes.json();
    const attrData = await attrRes.json();
    setPipeline(pipelineData);
    setAttribution(attrData);
    setLoading(false);
  }, [brandId, userEmail]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleMoveStage = async (dealId: string, newStage: string) => {
    await fetch(`${BACKEND}/api/zone/deals/${dealId}/stage`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ new_stage: newStage, user_email: userEmail }),
    });
    fetchData();
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-black text-zinc-600 flex items-center justify-center font-mono text-sm">
        Loading CRM...
      </div>
    );
  }

  const stallCount = pipeline
    ? Object.values(pipeline.pipeline).flat().filter(d => d.is_stalled).length
    : 0;

  return (
    <div className="min-h-screen bg-black text-white font-mono p-6">
      {/* Header */}
      <div className="mb-6">
        <div className="text-xs text-purple-400 tracking-widest uppercase mb-1">Zone 11 — CRM Lite</div>
        <h1 className="text-2xl font-bold text-white tracking-tight">DEAL PIPELINE</h1>
        <p className="text-zinc-500 text-sm mt-1">Kanban · AI win probability · AED revenue attribution · stall detection</p>
      </div>

      {/* KPI Bar */}
      <div className="grid grid-cols-4 gap-3 mb-6">
        <div className="border border-zinc-800 bg-zinc-900/50 p-4 rounded">
          <div className="text-xl font-bold text-white">
            AED {(pipeline?.total_open_pipeline_aed || 0).toLocaleString()}
          </div>
          <div className="text-xs text-zinc-500 mt-1">Open Pipeline</div>
        </div>
        <div className="border border-green-700/30 bg-green-900/10 p-4 rounded">
          <div className="text-xl font-bold text-green-300">
            AED {(pipeline?.forecast_aed || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}
          </div>
          <div className="text-xs text-zinc-500 mt-1">Weighted Forecast</div>
        </div>
        <div className="border border-purple-700/30 bg-purple-900/10 p-4 rounded">
          <div className="text-xl font-bold text-purple-300">
            AED {(attribution?.total_won_aed || 0).toLocaleString()}
          </div>
          <div className="text-xs text-zinc-500 mt-1">Total Won · {attribution?.won_deals_count || 0} deals</div>
        </div>
        <div className={`border p-4 rounded ${stallCount > 0 ? 'border-red-700/40 bg-red-900/10' : 'border-zinc-800 bg-zinc-900/50'}`}>
          <div className={`text-xl font-bold ${stallCount > 0 ? 'text-red-400' : 'text-white'}`}>{stallCount}</div>
          <div className="text-xs text-zinc-500 mt-1">Stalled Deals (&gt;7 days)</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-5">
        {(['pipeline', 'revenue'] as const).map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-1.5 text-xs border rounded uppercase tracking-wider transition-colors ${
              activeTab === tab
                ? 'border-purple-500/50 text-purple-300 bg-purple-500/10'
                : 'border-zinc-700 text-zinc-500 hover:border-zinc-600'
            }`}
          >
            {tab === 'pipeline' ? '⬛ Kanban Pipeline' : '📊 Revenue Attribution'}
          </button>
        ))}
        <button
          onClick={fetchData}
          className="ml-auto px-3 py-1.5 text-xs border border-zinc-700 text-zinc-600 rounded hover:border-zinc-600"
        >
          ↻
        </button>
      </div>

      {/* Pipeline Kanban */}
      {activeTab === 'pipeline' && pipeline && (
        <div className="grid grid-cols-6 gap-3">
          {STAGES.map(stage => {
            const stageDeals = pipeline.pipeline[stage] || [];
            const stageTotal = stageDeals.reduce((sum, d) => sum + (d.value_aed || 0), 0);
            return (
              <div key={stage} className={`border rounded p-3 min-h-48 ${STAGE_COLORS[stage]}`}>
                <div className="mb-3">
                  <div className="text-xs font-bold text-zinc-300 uppercase tracking-wider">{STAGE_LABELS[stage]}</div>
                  <div className="flex items-center justify-between mt-1">
                    <span className="text-xs text-zinc-600">{stageDeals.length} deals</span>
                    {stageTotal > 0 && (
                      <span className="text-xs text-zinc-500">
                        AED {stageTotal.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                      </span>
                    )}
                  </div>
                </div>
                {stageDeals.length === 0 ? (
                  <div className="text-zinc-700 text-xs text-center py-4">—</div>
                ) : (
                  stageDeals.map(deal => (
                    <DealCard key={deal.id} deal={deal} onMoveStage={handleMoveStage} />
                  ))
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Revenue Attribution */}
      {activeTab === 'revenue' && attribution && (
        <div className="space-y-4">
          <div className="border border-green-700/30 bg-green-900/10 rounded p-5">
            <div className="text-xs text-green-400 tracking-widest uppercase mb-3">Revenue by Source Platform</div>
            <div className="space-y-3">
              {Object.entries(attribution.revenue_by_platform).map(([platform, aed]) => {
                const pct = attribution.total_won_aed > 0 ? (aed / attribution.total_won_aed) * 100 : 0;
                return (
                  <div key={platform}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-zinc-300 capitalize">{platform}</span>
                      <span className="text-green-300 font-bold">AED {(aed as number).toLocaleString()}</span>
                    </div>
                    <div className="h-1.5 bg-zinc-800 rounded overflow-hidden">
                      <div className="h-full bg-green-500/50 rounded" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="text-xs text-zinc-600 mt-0.5">{pct.toFixed(1)}% of won revenue</div>
                  </div>
                );
              })}
              {Object.keys(attribution.revenue_by_platform).length === 0 && (
                <div className="text-zinc-600 text-sm text-center py-8">
                  No won deals yet. Close a deal in the pipeline to see attribution.
                </div>
              )}
            </div>
          </div>

          <div className="border border-zinc-800 bg-zinc-900/30 rounded p-5">
            <div className="text-xs text-zinc-500 tracking-widest uppercase mb-3">Revenue Attribution Chain</div>
            <div className="text-xs text-zinc-600 leading-relaxed">
              Every won deal traces back through: <span className="text-zinc-400">Campaign → Content → Landing Page → Lead → Contact → Deal → Won → RLHF signal</span>.
              The on_deal_won() trigger fires automatically, updating campaign attribution and inserting a reward signal into strategy_outcomes for Phase 8 RLHF training.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
