'use client';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Terminal, Activity, AlertTriangle, CheckCircle, Info, Menu, Zap, RefreshCw, Filter } from 'lucide-react';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

type LogEntry = {
  id: string; 
  event_type: string; 
  content: string;
  status: string; 
  timestamp: string; 
  user_id?: string;
};

const LEVEL_CONFIG: Record<string, { color: string; bg: string; icon: typeof Info }> = {
  SUCCESS:    { color: 'text-emerald-400', bg: 'border-emerald-500/40', icon: CheckCircle },
  FAILED:     { color: 'text-red-400',     bg: 'border-red-500/40',     icon: AlertTriangle },
  INFO:       { color: 'text-[#00D1FF]',   bg: 'border-[#00D1FF]/30',   icon: Info },
  brand_dna:  { color: 'text-[#F97316]', bg: 'border-[#F97316]/30', icon: Zap },
  strategy:   { color: 'text-purple-400', bg: 'border-purple-400/30', icon: Activity },
  content:    { color: 'text-pink-400',   bg: 'border-pink-400/30',   icon: Activity },
  competitor: { color: 'text-amber-400',  bg: 'border-amber-400/30',  icon: AlertTriangle },
  sentiment:  { color: 'text-sky-400',    bg: 'border-sky-400/30',    icon: Info },
  forecast:   { color: 'text-green-400',  bg: 'border-green-400/30',  icon: CheckCircle },
  vision:     { color: 'text-indigo-400', bg: 'border-indigo-400/30', icon: Zap },
  automation: { color: 'text-teal-400',   bg: 'border-teal-400/30',   icon: Activity },
  chat:       { color: 'text-[#6366F1]',  bg: 'border-[#6366F1]/30',  icon: Info },
  DEFAULT:    { color: 'text-white/60',   bg: 'border-white/15',      icon: Info },
};

function getConfig(type: string, status: string) {
  return LEVEL_CONFIG[status === 'FAILED' ? 'FAILED' : type] || LEVEL_CONFIG.DEFAULT;
}

export default function SystemLogs() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [paused, setPaused] = useState(false);
  const [newCount, setNewCount] = useState(0);
  const bottomRef = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(false);

  pausedRef.current = paused;

  const fetchLogs = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('logs')
        .select('*')
        .order('timestamp', { ascending: false })
        .limit(150);
      
      if (error) throw error;
      setLogs(data || []);
    } catch (err) {
      console.error('Initial Log Load Error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLogs();

    const channel = supabase
      .channel('logs-live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'logs' }, (payload) => {
        if (pausedRef.current) { 
          setNewCount(n => n + 1); 
          return; 
        }
        setLogs(prev => [payload.new as LogEntry, ...prev].slice(0, 300));
      })
      .subscribe();

    return () => { 
      supabase.removeChannel(channel); 
    };
  }, [fetchLogs]);

  const resume = () => {
    setPaused(false);
    setNewCount(0);
    fetchLogs();
  };

  const filteredLogs = filter === 'all' ? logs : logs.filter(l => l.event_type === filter || l.status === filter);
  const eventTypes = ['all', 'SUCCESS', 'FAILED', ...Array.from(new Set(logs.map(l => l.event_type))).filter(Boolean).slice(0, 6)];

  const formatTime = (ts: string) => {
    try { return new Date(ts).toLocaleTimeString('en-US', { hour12: false }); }
    catch { return '--:--:--'; }
  };

  return (
    <div className="relative min-h-screen w-full" style={{ fontFamily: "'Flow-State', sans-serif" }}>
      <div className="fixed inset-0 -z-10 bg-cover bg-center"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/34.jpg')" }} />
      <div className="fixed inset-0 -z-10 bg-black/50" />

      <div className="fixed left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center">
        <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#00D1FF]" />
        </div>
      </div>

      <div className="relative w-full"
        style={{ transform: 'scale(0.78)', transformOrigin: 'top left', width: 'calc(100% / 0.78)', minHeight: 'calc(100vh / 0.78)' }}>
        <div className="relative z-10 flex items-center justify-center min-h-screen">
          <div className="flex flex-col w-full max-w-[1300px] mx-auto h-screen gap-5 px-8 pt-20 pb-8 pl-24">

            {/* Header */}
            <div className="shrink-0 flex flex-col items-center border-b border-white/20 pb-4">
              <h1 className="text-3xl font-black uppercase tracking-widest flex items-center gap-3 text-[#F1F5F9]">
                <Terminal className="text-[#00D1FF] animate-pulse" /> Transparency Engine
              </h1>
              <div className="flex gap-4 text-xs font-mono text-[#E0F7FA]/60 mt-2 items-center">
                <span className="flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${paused ? 'bg-amber-400' : 'bg-[#00D1FF] animate-ping'}`} />
                  {paused ? 'Stream Paused' : 'Live Reasoning Feed'}
                </span>
                <span className="text-white/30">•</span>
                <span>{filteredLogs.length} audit trail events</span>
              </div>
            </div>

            {/* Controls */}
            <div className="shrink-0 flex items-center gap-3 flex-wrap">
              <Filter size={12} className="text-white/40" />
              {eventTypes.map(t => (
                <button key={t} onClick={() => setFilter(t)}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wide border transition-all ${
                    filter === t ? 'bg-[#00D1FF]/20 border-[#00D1FF]/50 text-[#00D1FF]' : 'bg-white/5 border-white/15 text-white/40 hover:text-white hover:border-white/30'
                  }`}>
                  {t}
                </button>
              ))}
              <div className="ml-auto flex items-center gap-2">
                {paused && newCount > 0 && (
                  <button onClick={resume}
                    className="flex items-center gap-2 px-3 py-1.5 bg-[#00D1FF]/20 border border-[#00D1FF]/50 text-[#00D1FF] rounded-lg text-[10px] font-bold uppercase tracking-wide animate-pulse">
                    {newCount} deferred events — Resume
                  </button>
                )}
                <button onClick={() => setPaused(p => !p)}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wide border transition-all ${
                    paused ? 'bg-amber-400/20 border-amber-400/40 text-amber-400' : 'bg-white/5 border-white/15 text-white/40 hover:text-white'
                  }`}>
                  {paused ? 'Continue Stream' : 'Halt Stream'}
                </button>
                <button onClick={() => { setLoading(true); fetchLogs(); }}
                  className="w-8 h-8 flex items-center justify-center bg-white/5 border border-white/15 rounded-lg text-white/40 hover:text-white transition-colors">
                  <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
                </button>
              </div>
            </div>

            {/* Terminal */}
            <div className="flex-1 bg-white/8 backdrop-blur-md border border-white/15 rounded-2xl flex flex-col overflow-hidden">
              <div className="h-8 bg-white/8 border-b border-white/15 flex items-center px-4 gap-2 shrink-0">
                <div className="flex gap-1.5">
                  <div className="w-2.5 h-2.5 rounded-full bg-red-500/50" />
                  <div className="w-2.5 h-2.5 rounded-full bg-amber-500/50" />
                  <div className="w-2.5 h-2.5 rounded-full bg-emerald-500/50" />
                </div>
                <span className="text-[10px] font-mono text-[#E0F7FA]/40 ml-4 uppercase tracking-widest">
                  Neural Decision Audit Trail // Node: 0xMAA_LIVE // Integrity: Verified
                </span>
              </div>

              <div className="flex-1 p-5 overflow-y-auto space-y-1 font-mono text-xs">
                {loading ? (
                  <div className="flex items-center justify-center h-full gap-3 text-white/40">
                    <RefreshCw size={16} className="animate-spin" />
                    <span>Syncing audit logs...</span>
                  </div>
                ) : filteredLogs.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-full gap-3 text-white/30">
                    <Terminal size={32} />
                    <p>No decision logs recorded in this session.</p>
                  </div>
                ) : (
                  filteredLogs.map((log, i) => {
                    const cfg = getConfig(log.event_type, log.status);
                    const Icon = cfg.icon;
                    return (
                      <div key={log.id || i}
                        className={`flex gap-4 py-2.5 border-b border-white/8 hover:bg-white/5 transition-colors rounded px-2 group pl-3 border-l-2 ${cfg.bg}`}>
                        <span className="text-[#E0F7FA]/40 shrink-0 w-20 text-[10px]">[{formatTime(log.timestamp)}]</span>
                        <Icon size={12} className={`${cfg.color} shrink-0 mt-0.5`} />
                        <span className={`${cfg.color} w-24 shrink-0 font-black tracking-tighter text-[10px] truncate`}>
                          [{log.event_type?.toUpperCase()}]
                        </span>
                        <span className="text-[#E0F7FA]/80 flex-1 leading-relaxed text-[11px]">{log.content}</span>
                        <span className={`shrink-0 text-[8px] font-bold uppercase tracking-widest ${log.status === 'SUCCESS' ? 'text-emerald-400' : log.status === 'FAILED' ? 'text-red-400' : 'text-white/30'}`}>
                          {log.status}
                        </span>
                      </div>
                    );
                  })
                )}

                {/* Cursor */}
                {!loading && !paused && (
                  <div className="flex gap-4 py-2 px-2 mt-2 opacity-40">
                    <span className="text-[#E0F7FA]/40 shrink-0 w-20 text-[10px]">[{new Date().toLocaleTimeString('en-US', { hour12: false })}]</span>
                    <span className="text-[#00D1FF] text-[10px]">{'>'}</span>
                    <div className="w-2 h-3 bg-[#00D1FF]/50 animate-pulse" />
                  </div>
                )}
                <div ref={bottomRef} />
              </div>
            </div>

            <div className="shrink-0 text-center opacity-30">
              <p className="text-[8px] font-mono tracking-[1.2em] uppercase italic text-[#F1F5F9]">
                System Transparency Interface // Audit Integrity Protocol Enabled
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}