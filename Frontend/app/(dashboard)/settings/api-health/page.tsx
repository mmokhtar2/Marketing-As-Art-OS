'use client';

import { friendlyMessage } from '@/lib/friendlyError';
import RetryButton from '@/components/RetryButton';
import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, XCircle, RefreshCw, Menu } from 'lucide-react';
import { authedFetch } from '@/lib/api/authedFetch';

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

interface GroupStatus {
  status: string;
  cost?: string;
  endpoints?: string[];
  nlp_via_gemini?: string[];
  note?: string;
  notes?: Record<string, string>;
}

interface StatusPayload {
  status: string;
  timestamp: string;
  confirmed_free_apis_enabled: number;
  last_verified: string;
  gcp_project: string;
  groups: Record<string, GroupStatus>;
  credentials: Record<string, string>;
  removed_apis: string[];
  all_17_enabled_apis: string[];
}

function StatusDot({ s }: { s: string }) {
  if (s === 'ACTIVE' || s === 'READY' || s === 'OK') return <CheckCircle2 size={15} className="text-emerald-400" />;
  if (s === 'NEEDS_OAUTH') return <AlertCircle size={15} className="text-amber-400" />;
  return <XCircle size={15} className="text-rose-400" />;
}

function CredDot({ s }: { s: string }) {
  return s === 'SET'
    ? <span className="inline-flex items-center gap-1 text-emerald-400 text-xs"><CheckCircle2 size={12} /> SET</span>
    : <span className="inline-flex items-center gap-1 text-rose-400 text-xs"><XCircle size={12} /> MISSING</span>;
}

const GROUP_LABELS: Record<string, string> = {
  gemini_ai_stack: 'Gemini AI Stack',
  intelligence_research: 'Intelligence & Research',
  campaign_lead_ops: 'Campaign & Lead Ops',
  crm_workspace: 'CRM & Workspace',
  ml_analytics_platform: 'ML & Analytics Platform',
  language_auth: 'Language & Auth',
};

export default function ApiHealthSettings() {
  const [data, setData] = useState<StatusPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastFetched, setLastFetched] = useState<string>('');

  const fetchStatus = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authedFetch(`${BACKEND}/api/google/status`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json: StatusPayload = await res.json();
      setData(json);
      setLastFetched(new Date().toLocaleTimeString());
    } catch (e: unknown) {
      setError(friendlyMessage(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchStatus(); }, []);

  const allCredsSet = data
    ? Object.values(data.credentials).every(v => v === 'SET')
    : false;

  const groupEntries = data ? Object.entries(data.groups) : [];
  const activeGroups = groupEntries.filter(([, g]) => g.status === 'ACTIVE' || g.status === 'READY').length;

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{
        fontFamily: "'Dream-Gen', sans-serif",
        transform: 'scale(0.78)',
        transformOrigin: 'top left',
        width: 'calc(100% / 0.78)',
        height: 'calc(100% / 0.78)',
      }}
    >
      {/* Background */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/7%20(1).jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar placeholder */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#8B5CF6]" />
        </div>
      </div>

      {/* Content */}
      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="space-y-6 w-full max-w-5xl mx-auto p-8 pt-24 animate-in fade-in slide-in-from-bottom-4 duration-500">

            {/* Header */}
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-semibold text-white mb-1">Google APIs — Health & Status</h2>
                <p className="text-sm text-[#EDE9FE]/60">
                  {data
                    ? `${data.confirmed_free_apis_enabled} APIs enabled · GCP: ${data.gcp_project} · Verified ${data.last_verified}`
                    : 'Loading status from backend…'}
                </p>
              </div>
              <div className="flex items-center gap-3">
                {lastFetched && (
                  <span className="text-xs text-white/40">Updated {lastFetched}</span>
                )}
                <button
                  onClick={fetchStatus}
                  disabled={loading}
                  className="flex items-center gap-2 px-3 py-1.5 bg-[#8B5CF6]/20 text-[#8B5CF6] rounded-full text-sm font-medium border border-[#8B5CF6]/30 hover:bg-[#8B5CF6]/30 transition disabled:opacity-50"
                >
                  <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                  {loading ? 'Checking…' : 'Refresh'}
                </button>
              </div>
            </div>

            {/* Error banner */}
            {error && (
              <div className="flex items-center gap-3 p-4 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-300 text-sm">
                <XCircle size={16} />
                <span>Backend unreachable: {error}.</span>
                <RetryButton onRetry={() => void fetchStatus()} />
              </div>
            )}

            {/* Summary cards */}
            {data && (
              <div className="grid grid-cols-3 gap-4">
                {[
                  {
                    label: 'API Groups Active',
                    value: `${activeGroups} / ${groupEntries.length}`,
                    color: activeGroups === groupEntries.length ? 'text-[#8B5CF6]' : 'text-amber-400',
                  },
                  {
                    label: 'Credentials Set',
                    value: `${Object.values(data.credentials).filter(v => v === 'SET').length} / ${Object.keys(data.credentials).length}`,
                    color: allCredsSet ? 'text-emerald-400' : 'text-amber-400',
                  },
                  {
                    label: 'Free APIs Confirmed',
                    value: `${data.confirmed_free_apis_enabled}`,
                    color: 'text-white',
                  },
                ].map((s, i) => (
                  <div key={i} className="p-5 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-xl">
                    <p className="text-sm text-[#EDE9FE]/60 mb-2">{s.label}</p>
                    <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
                  </div>
                ))}
              </div>
            )}

            {/* API Groups */}
            {data && (
              <div className="space-y-3">
                <h3 className="font-medium text-white">API Groups</h3>
                {groupEntries.map(([key, group]) => {
                  const allEndpoints = [
                    ...(group.endpoints || []),
                    ...(group.nlp_via_gemini || []),
                  ];
                  return (
                    <div
                      key={key}
                      className="p-4 bg-white/10 backdrop-blur-[2px] rounded-xl border border-white/20"
                    >
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2">
                          <StatusDot s={group.status} />
                          <span className="text-white font-medium text-sm">
                            {GROUP_LABELS[key] ?? key}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          {group.cost && (
                            <span className="text-xs text-emerald-400/80">{group.cost}</span>
                          )}
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${
                            group.status === 'NEEDS_OAUTH'
                              ? 'text-amber-400 border-amber-400/30 bg-amber-400/10'
                              : 'text-emerald-400 border-emerald-400/30 bg-emerald-400/10'
                          }`}>
                            {group.status}
                          </span>
                        </div>
                      </div>
                      {group.note && (
                        <p className="text-xs text-[#EDE9FE]/50 mb-2">{group.note}</p>
                      )}
                      {allEndpoints.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {allEndpoints.map(ep => (
                            <code
                              key={ep}
                              className="text-[10px] px-2 py-0.5 bg-white/5 border border-white/10 rounded text-[#EDE9FE]/70"
                            >
                              {ep}
                            </code>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Credentials */}
            {data && (
              <div className="pt-4 border-t border-white/20">
                <h3 className="font-medium text-white mb-3">Credentials</h3>
                <div className="grid grid-cols-2 gap-2">
                  {Object.entries(data.credentials).map(([key, val]) => (
                    <div
                      key={key}
                      className="flex items-center justify-between px-3 py-2 bg-white/5 border border-white/10 rounded-lg"
                    >
                      <span className="text-xs text-[#EDE9FE]/60 font-mono">{key}</span>
                      <CredDot s={val} />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Removed APIs */}
            {data && (
              <div className="pt-4 border-t border-white/20">
                <h3 className="font-medium text-white mb-3">Removed / Blocked APIs</h3>
                <div className="space-y-1.5">
                  {data.removed_apis.map((api, i) => (
                    <div key={i} className="flex items-start gap-2 text-xs text-[#EDE9FE]/50">
                      <XCircle size={12} className="text-rose-400 mt-0.5 shrink-0" />
                      {api}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* All 17 enabled */}
            {data && (
              <div className="pt-4 border-t border-white/20">
                <h3 className="font-medium text-white mb-3">
                  All {data.confirmed_free_apis_enabled} Enabled APIs
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {data.all_17_enabled_apis.map((api, i) => (
                    <div key={i} className="flex items-center gap-2 text-xs text-[#EDE9FE]/70 px-3 py-2 bg-white/5 border border-white/10 rounded-lg">
                      <CheckCircle2 size={12} className="text-emerald-400 shrink-0" />
                      {api}
                    </div>
                  ))}
                </div>
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}
