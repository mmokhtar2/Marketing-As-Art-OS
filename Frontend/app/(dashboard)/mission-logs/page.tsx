'use client';
import React, { useState, useEffect } from 'react';
import { Terminal, CheckCircle, AlertTriangle, Zap, Filter, RefreshCw, Menu, ChevronDown, ChevronUp } from 'lucide-react';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

type MissionLog = { id: string; event_type: string; content: string; status: string; timestamp: string; };

const BADGE_COLORS: Record<string, string> = {
  strategy:   'bg-purple-400/15 text-purple-400 border-purple-400/30',
  content:    'bg-pink-400/15 text-pink-400 border-pink-400/30',
  brand_dna:  'bg-orange-400/15 text-orange-400 border-orange-400/30',
  competitor: 'bg-amber-400/15 text-amber-400 border-amber-400/30',
  sentiment:  'bg-sky-400/15 text-sky-400 border-sky-400/30',
  forecast:   'bg-green-400/15 text-green-400 border-green-400/30',
  automation: 'bg-teal-400/15 text-teal-400 border-teal-400/30',
  vision:     'bg-indigo-400/15 text-indigo-400 border-indigo-400/30',
  chat:       'bg-[#6366F1]/15 text-[#6366F1] border-[#6366F1]/30',
};

function groupByDate(logs: MissionLog[]) {
  const groups: Record<string, MissionLog[]> = {};
  logs.forEach(log => {
    const date = new Date(log.timestamp).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    if (!groups[date]) groups[date] = [];
    groups[date].push(log);
  });
  return groups;
}

export default function MissionLogs() {
  const [logs, setLogs]         = useState<MissionLog[]>([]);
  const [loading, setLoading]   = useState(true);
  const [filter, setFilter]     = useState('all');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  useEffect(() => { fetchLogs(); }, []);

  const fetchLogs = async () => {
    setLoading(true);
    const { data } = await supabase
      .from('logs')
      .select('*')
      .in('event_type', ['strategy', 'content', 'brand_dna', 'competitor', 'sentiment', 'forecast', 'automation', 'vision', 'chat'])
      .order('timestamp', { ascending: false })
      .limit(200);
    setLogs(data || []);
    setLoading(false);
  };

  const filtered = filter === 'all' ? logs : logs.filter(l => l.event_type === filter);
  const grouped  = groupByDate(filtered);
  const types    = ['all', ...Array.from(new Set(logs.map(l => l.event_type)))];

  const toggle = (id: string) => setExpanded(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  return (
    <div className="relative min-h-screen w-full" style={{ fontFamily: "'Flow-State', sans-serif" }}>
      <div className="fixed inset-0 -z-10 bg-cover bg-center"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/mission.jpg')" }} />
      <div className="fixed inset-0 -z-10 bg-maa-glass-soft" />

      <div className="fixed left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center">
        <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#00D1FF]" />
        </div>
      </div>

      <div className="relative w-full"
        style={{ transform: 'scale(0.78)', transformOrigin: 'top left', width: 'calc(100% / 0.78)', minHeight: 'calc(100vh / 0.78)' }}>
        <div className="relative z-10 flex justify-center min-h-screen">
          <div className="flex flex-col w-full max-w-[1100px] mx-auto gap-6 px-8 pt-20 pb-8 pl-24">

            {/* Header */}
            <div className="flex flex-col items-center border-b border-white/20 pb-5">
              <h1 className="text-3xl font-black uppercase tracking-widest flex items-center gap-3 text-[#F1F5F9]">
                <Terminal className="text-[#00D1FF]" /> Mission Logs
              </h1>
              <p className="text-[#E0F7FA]/50 font-mono text-[10px] mt-1 tracking-widest uppercase">
                Post-Campaign AI Action History
              </p>
            </div>

            {/* Filter bar */}
            <div className="flex items-center gap-2 flex-wrap">
              <Filter size={12} className="text-white/30" />
              {types.map(t => (
                <button key={t} onClick={() => setFilter(t)}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wide border transition-all ${
                    filter === t ? 'bg-[#00D1FF]/20 border-[#00D1FF]/50 text-[#00D1FF]' : 'bg-white/5 border-white/15 text-white/40 hover:text-white'
                  }`}>
                  {t}
                </button>
              ))}
              <button onClick={fetchLogs} className="ml-auto w-8 h-8 flex items-center justify-center bg-white/5 border border-white/15 rounded-lg text-white/40 hover:text-white transition-colors">
                <RefreshCw size={12} />
              </button>
            </div>

            {/* Timeline */}
            {loading ? (
              <div className="flex items-center justify-center h-64 gap-3 text-white/40">
                <RefreshCw size={18} className="animate-spin" /> Loading mission history...
              </div>
            ) : Object.keys(grouped).length === 0 ? (
              <div className="flex flex-col items-center justify-center h-64 gap-4 text-white/30">
                <Terminal size={40} />
                <p className="text-sm">No mission logs yet. AI actions will appear here after use.</p>
              </div>
            ) : (
              <div className="space-y-8">
                {Object.entries(grouped).map(([date, dateLogs]) => (
                  <div key={date}>
                    {/* Date header */}
                    <div className="flex items-center gap-4 mb-4">
                      <div className="h-px flex-1 bg-white/10" />
                      <span className="text-[10px] font-black uppercase tracking-widest text-white/30 font-mono">{date}</span>
                      <div className="h-px flex-1 bg-white/10" />
                    </div>

                    <div className="space-y-3 relative">
                      {/* Timeline line */}
                      <div className="absolute left-[17px] top-4 bottom-4 w-px bg-white/10" />

                      {dateLogs.map((log) => {
                        const isExpanded = expanded.has(log.id);
                        const badge = BADGE_COLORS[log.event_type] || 'bg-white/10 text-white/40 border-white/15';
                        return (
                          <div key={log.id} className="flex gap-4">
                            {/* Timeline dot */}
                            <div className={`w-9 h-9 rounded-full border-2 flex items-center justify-center shrink-0 z-10 ${
                              log.status === 'SUCCESS' ? 'bg-emerald-500/10 border-emerald-500/40' :
                              log.status === 'FAILED'  ? 'bg-red-500/10 border-red-500/40' : 'bg-white/5 border-white/20'
                            }`}>
                              {log.status === 'SUCCESS' ? <CheckCircle size={14} className="text-emerald-400" />
                                : log.status === 'FAILED' ? <AlertTriangle size={14} className="text-red-400" />
                                : <Zap size={14} className="text-white/40" />}
                            </div>

                            {/* Card */}
                            <div className="flex-1 bg-white/5 border border-white/10 rounded-xl p-4 cursor-pointer hover:bg-white/8 transition-colors"
                              onClick={() => toggle(log.id)}>
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                  <span className={`text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full border ${badge}`}>
                                    {log.event_type}
                                  </span>
                                  <p className="text-xs text-white/80 font-medium line-clamp-1">{log.content}</p>
                                </div>
                                <div className="flex items-center gap-3 shrink-0 ml-3">
                                  <span className="text-[9px] font-mono text-white/30">
                                    {new Date(log.timestamp).toLocaleTimeString('en-US', { hour12: false })}
                                  </span>
                                  {isExpanded ? <ChevronUp size={12} className="text-white/30" /> : <ChevronDown size={12} className="text-white/30" />}
                                </div>
                              </div>
                              {isExpanded && (
                                <div className="mt-3 pt-3 border-t border-white/10">
                                  <p className="text-xs text-white/50 font-mono leading-relaxed">{log.content}</p>
                                  <div className="flex items-center gap-3 mt-2">
                                    <span className={`text-[9px] font-bold uppercase ${log.status === 'SUCCESS' ? 'text-emerald-400' : 'text-red-400'}`}>
                                      Status: {log.status}
                                    </span>
                                    <span className="text-[9px] font-mono text-white/20">ID: {log.id?.slice(0, 8)}</span>
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
