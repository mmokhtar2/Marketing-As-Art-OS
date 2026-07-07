'use client';
/**
 * Zone 10 — Lead Inbox
 * Real-time lead feed with Hot/Warm/Cold scoring badges.
 * Endpoints: GET /api/zone/leads, POST /api/zone/leads/{id}/score, POST /api/zone/leads/{id}/promote
 */
import { useEffect, useState, useCallback } from 'react';
import { supabase, MAA_CONSTANTS } from '@/lib/supabase';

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
  hot:      'bg-orange-500/20 text-orange-300 border-orange-500/40',
  warm:     'bg-yellow-500/20 text-yellow-300 border-yellow-500/40',
  cold:     'bg-blue-500/20 text-blue-300 border-blue-500/40',
  unscored: 'bg-zinc-700/40 text-zinc-400 border-zinc-600/30',
};
const SEGMENT_ICON: Record<string, string> = { hot: '🔥', warm: '⚡', cold: '❄️', unscored: '⏳' };

const PLATFORM_COLORS: Record<string, string> = {
  linkedin: 'text-blue-400',
  google: 'text-green-400',
  instagram: 'text-pink-400',
  meta: 'text-blue-500',
  organic: 'text-teal-400',
};

export default function LeadsPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeSegment, setActiveSegment] = useState<string>('all');
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const brandId = MAA_CONSTANTS.BRAND_ID;
  const userEmail = 'mohamedwafaey02@gmail.com';

  const fetchLeads = useCallback(async () => {
    const params = new URLSearchParams({ brand_id: brandId, user_email: userEmail, limit: '100' });
    if (activeSegment !== 'all') params.set('segment', activeSegment);
    const res = await fetch(`${BACKEND}/api/zone/leads?${params}`);
    const data = await res.json();
    setLeads(data.leads || []);
    setLoading(false);
  }, [activeSegment, brandId, userEmail]);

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
    await fetch(`${BACKEND}/api/zone/leads/${leadId}/score`, { method: 'POST' });
    setTimeout(fetchLeads, 3000); // Refresh after scoring
  };

  const handlePromote = async (leadId: string) => {
    await fetch(`${BACKEND}/api/zone/leads/${leadId}/promote`, {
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

  return (
    <div className="relative min-h-screen text-white p-6 font-mono">
      {/* Background */}
      <div
        className="fixed inset-0 -z-10 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/22.jpg')" }}
      />
      <div className="fixed inset-0 -z-10 bg-black/65" />
      {/* Header */}
      <div className="mb-6">
        <div className="text-xs text-cyan-400 tracking-widest uppercase mb-1">Zone 10 — Lead Gen</div>
        <h1 className="text-2xl font-bold text-white tracking-tight">LEAD INBOX</h1>
        <p className="text-zinc-500 text-sm mt-1">Real-time AI-scored leads. Hot leads trigger WhatsApp alert in &lt;60s.</p>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-4 gap-3 mb-6">
        {[
          { label: 'Total', value: stats.total, color: 'border-zinc-700' },
          { label: '🔥 Hot', value: stats.hot, color: 'border-orange-500/50' },
          { label: '⚡ Warm', value: stats.warm, color: 'border-yellow-500/50' },
          { label: '❄️ Cold', value: stats.cold, color: 'border-blue-500/50' },
        ].map(stat => (
          <div key={stat.label} className={`border ${stat.color} bg-zinc-900/50 p-4 rounded`}>
            <div className="text-2xl font-bold">{stat.value}</div>
            <div className="text-xs text-zinc-500 mt-1">{stat.label}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex gap-2 mb-4 flex-wrap">
        {['all', 'hot', 'warm', 'cold', 'unscored'].map(seg => (
          <button
            key={seg}
            onClick={() => { setActiveSegment(seg); }}
            className={`px-3 py-1 text-xs border rounded transition-colors ${
              activeSegment === seg
                ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                : 'border-zinc-700 text-zinc-500 hover:border-zinc-500'
            }`}
          >
            {seg === 'all' ? 'All Leads' : `${SEGMENT_ICON[seg]} ${seg.charAt(0).toUpperCase() + seg.slice(1)}`}
          </button>
        ))}
        <button onClick={fetchLeads} className="ml-auto px-3 py-1 text-xs border border-zinc-700 text-zinc-500 hover:border-zinc-500 rounded">
          ↻ Refresh
        </button>
      </div>

      {/* Lead list */}
      {loading ? (
        <div className="text-zinc-600 text-sm text-center py-12">Loading leads...</div>
      ) : leads.length === 0 ? (
        <div className="text-zinc-600 text-sm text-center py-12">No leads yet. Submit the landing page form to see them here.</div>
      ) : (
        <div className="space-y-2">
          {leads.map(lead => (
            <div
              key={lead.id}
              onClick={() => setSelectedLead(selectedLead?.id === lead.id ? null : lead)}
              className={`border rounded p-4 cursor-pointer transition-all ${
                lead.segment === 'hot'
                  ? 'border-orange-500/40 bg-orange-500/5 hover:bg-orange-500/10'
                  : lead.segment === 'warm'
                  ? 'border-yellow-500/30 bg-zinc-900/50 hover:bg-zinc-900'
                  : 'border-zinc-800 bg-zinc-900/30 hover:bg-zinc-900/60'
              } ${selectedLead?.id === lead.id ? 'ring-1 ring-cyan-500/40' : ''}`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  {/* Score badge */}
                  <div className={`text-xs font-bold px-2 py-1 border rounded shrink-0 ${SEGMENT_STYLES[lead.segment]}`}>
                    {SEGMENT_ICON[lead.segment]} {lead.score}/100
                  </div>

                  {/* Lead info */}
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-white truncate">
                      {lead.name_ar && <span className="text-cyan-300 ml-1">{lead.name_ar}</span>}
                      {lead.name_en && <span>{lead.name_en}</span>}
                    </div>
                    <div className="text-xs text-zinc-500 truncate">
                      {lead.company}{lead.job_title ? ` · ${lead.job_title}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 text-xs text-zinc-600">
                  {lead.source_platform && (
                    <span className={PLATFORM_COLORS[lead.source_platform] || 'text-zinc-500'}>
                      {lead.source_platform}
                    </span>
                  )}
                  <span>{new Date(lead.created_at).toLocaleDateString()}</span>
                  {!lead.converted_to_contact && (
                    <span className={`px-2 py-0.5 border rounded text-xs ${
                      lead.nurture_status === 'active' ? 'border-green-600/40 text-green-400' : 'border-zinc-700 text-zinc-600'
                    }`}>
                      {lead.nurture_status || 'pending'}
                    </span>
                  )}
                  {lead.converted_to_contact && (
                    <span className="px-2 py-0.5 border border-purple-600/40 text-purple-400 rounded text-xs">CRM</span>
                  )}
                </div>
              </div>

              {/* Expanded detail */}
              {selectedLead?.id === lead.id && (
                <div className="mt-4 pt-4 border-t border-zinc-800 space-y-3">
                  {lead.ai_summary && (
                    <div>
                      <div className="text-xs text-zinc-600 uppercase tracking-wider mb-1">AI Summary</div>
                      <p className="text-sm text-zinc-300">{lead.ai_summary}</p>
                    </div>
                  )}
                  {lead.ai_first_message && (
                    <div>
                      <div className="text-xs text-zinc-600 uppercase tracking-wider mb-1">Suggested First WhatsApp Message</div>
                      <div className="bg-zinc-800/60 rounded p-3 text-sm text-zinc-300 border border-zinc-700">
                        {lead.ai_first_message}
                      </div>
                      <button
                        onClick={e => { e.stopPropagation(); copyMessage(lead.ai_first_message!, lead.id); }}
                        className="mt-2 px-3 py-1 text-xs border border-cyan-600/40 text-cyan-400 rounded hover:bg-cyan-500/10 transition-colors"
                      >
                        {copiedId === lead.id ? '✓ Copied' : '📋 Copy Message'}
                      </button>
                    </div>
                  )}
                  <div className="flex gap-2 pt-2 flex-wrap">
                    {lead.whatsapp && (
                      <a
                        href={`https://wa.me/${lead.whatsapp.replace(/\D/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={e => e.stopPropagation()}
                        className="px-3 py-1.5 text-xs bg-green-600/20 border border-green-500/30 text-green-400 rounded hover:bg-green-600/30"
                      >
                        💬 Send WhatsApp
                      </a>
                    )}
                    {!lead.converted_to_contact && (
                      <button
                        onClick={e => { e.stopPropagation(); handlePromote(lead.id); }}
                        className="px-3 py-1.5 text-xs bg-purple-600/20 border border-purple-500/30 text-purple-400 rounded hover:bg-purple-600/30"
                      >
                        ⬆ Promote to CRM
                      </button>
                    )}
                    <button
                      onClick={e => { e.stopPropagation(); handleRescore(lead.id); }}
                      className="px-3 py-1.5 text-xs border border-zinc-700 text-zinc-500 rounded hover:border-zinc-500"
                    >
                      ↺ Rescore
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
