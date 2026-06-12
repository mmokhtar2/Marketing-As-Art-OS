'use client';

import React, { useEffect, useState } from 'react';
import { Radio, Activity, Eye, MessageSquare, Share2, Globe, Menu, Zap } from 'lucide-react';
import { supabase } from '@/lib/supabase';

interface ActivityLog {
  id: string;
  event_type: string;
  description: string;
  created_at: string;
  user_id?: string;
  metadata?: Record<string, unknown>;
}

const EVENT_COLORS: Record<string, string> = {
  strategy:    '#2DD4BF',
  content:     '#A855F7',
  lead:        '#F97316',
  login:       '#10B981',
  intelligence: '#6366F1',
  whatsapp:    '#25D366',
  default:     '#EF4444',
};

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60)  return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60)  return `${m}m ago`;
  const h = Math.floor(m / 60);
  return `${h}h ago`;
}

export default function LiveStream() {
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [count, setCount] = useState(0);

  // ── Load initial logs and subscribe to realtime ───────────────────────────
  useEffect(() => {
    let cancelled = false;

    async function loadInitial() {
      // Try logs table — existing table uses 'timestamp' column, new tables use 'created_at'
      const tableConfigs = [
        { table: 'logs', tsCol: 'timestamp', textCol: 'content' },
        { table: 'mission_logs', tsCol: 'created_at', textCol: 'description' },
      ];
      for (const { table, tsCol, textCol } of tableConfigs) {
        const { data, error } = await supabase
          .from(table)
          .select('*')
          .order(tsCol, { ascending: false })
          .limit(30);

        if (!error && data && data.length > 0 && !cancelled) {
          // Normalize column names to ActivityLog interface
          const normalized: ActivityLog[] = data.map((row: Record<string, unknown>) => ({
            id: String(row.id),
            event_type: String(row.event_type || 'default'),
            description: String(row[textCol] || row.description || row.content || ''),
            created_at: String(row.created_at || row.timestamp || new Date().toISOString()),
            user_id: row.user_id as string | undefined,
            metadata: row.metadata as Record<string, unknown> | undefined,
          }));
          setLogs(normalized);
          setCount(normalized.length);
          break;
        }
      }

      // If no logs table, generate activity from strategies + content
      if (cancelled) return;
      const { count: stratCount } = await supabase
        .from('strategies')
        .select('id', { count: 'exact', head: true });
      const { count: contentCount } = await supabase
        .from('content_posts')
        .select('id', { count: 'exact', head: true });
      const { count: leadCount } = await supabase
        .from('leads')
        .select('id', { count: 'exact', head: true });

      if (!cancelled) {
        setCount((stratCount ?? 0) + (contentCount ?? 0) + (leadCount ?? 0));
      }
    }

    loadInitial();

    // Subscribe to real-time inserts on logs table
    const channel = supabase
      .channel('live-stream-logs')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'logs' }, payload => {
        if (!cancelled) {
          setLogs(prev => [payload.new as ActivityLog, ...prev].slice(0, 50));
          setCount(c => c + 1);
        }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mission_logs' }, payload => {
        if (!cancelled) {
          setLogs(prev => [payload.new as ActivityLog, ...prev].slice(0, 50));
          setCount(c => c + 1);
        }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'strategies' }, payload => {
        if (!cancelled) {
          const synth: ActivityLog = {
            id: String(payload.new.id),
            event_type: 'strategy',
            description: `New strategy generated: "${(payload.new as Record<string, string>).strategy_title || 'Untitled'}"`,
            created_at: (payload.new as Record<string, string>).created_at || new Date().toISOString(),
          };
          setLogs(prev => [synth, ...prev].slice(0, 50));
          setCount(c => c + 1);
        }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'leads' }, payload => {
        if (!cancelled) {
          const synth: ActivityLog = {
            id: String(payload.new.id),
            event_type: 'lead',
            description: `New lead captured: "${(payload.new as Record<string, string>).name_en || 'Unknown'}"`,
            created_at: (payload.new as Record<string, string>).created_at || new Date().toISOString(),
          };
          setLogs(prev => [synth, ...prev].slice(0, 50));
          setCount(c => c + 1);
        }
      })
      .subscribe();

    return () => {
      cancelled = true;
      channel.unsubscribe();
    };
  }, []);

  const displayLogs: ActivityLog[] = logs.length > 0 ? logs : [
    { id: '0', event_type: 'default', description: 'MAA OS Neural Layer Online — Waiting for activity…', created_at: new Date().toISOString() },
  ];

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{
        fontFamily: "'Danger-Close', sans-serif",
        transform: 'scale(0.78)',
        transformOrigin: 'top left',
        width: 'calc(100% / 0.78)',
        height: 'calc(100% / 0.78)'
      }}
    >
      {/* Background */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/23.jpg')" }}
      />
      <div className="absolute inset-0 z-0 bg-black/40" />

      {/* Sidebar */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#EF4444]" />
        </div>
      </div>

      {/* Content */}
      <div className="absolute inset-0 z-10 flex items-center justify-center">
        <div className="flex flex-col w-full max-w-[1600px] mx-auto h-full gap-4 px-8 pt-20 pb-8 pl-28">

          {/* Header */}
          <div className="flex-shrink-0 flex flex-col items-center gap-4">
            <h1 className="text-4xl font-black tracking-widest uppercase italic text-white text-center">Live Stream</h1>
            <p className="text-[#FECACA]/60 text-[10px] font-mono uppercase tracking-wider text-center">Real-time Activity Feed — Supabase Realtime</p>
          </div>

          {/* Status bar */}
          <div className="flex-shrink-0 flex justify-between items-center bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-4">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2 px-3 py-1 bg-[#EF4444] rounded-full shadow-lg">
                <Radio size={12} className="animate-pulse" />
                <span className="text-[10px] font-black uppercase tracking-widest text-white">Live Feed</span>
              </div>
              <span className="text-[10px] font-mono text-[#FECACA]/50 uppercase tracking-tighter">Supabase Realtime · Auto-updating</span>
            </div>
            <div className="flex gap-8">
              <div className="flex items-center gap-2"><Eye size={14} className="text-[#FECACA]/50"/><span className="text-xs font-bold font-mono text-white">{count}</span></div>
              <div className="flex items-center gap-2"><Zap size={14} className="text-[#FECACA]/50"/><span className="text-xs font-bold font-mono text-white">Live</span></div>
            </div>
          </div>

          {/* Main grid */}
          <div className="flex-1 grid grid-cols-12 gap-6 min-h-0">

            {/* Primary feed */}
            <div className="col-span-12 lg:col-span-8 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl relative overflow-hidden">
              <div className="absolute inset-0 flex items-center justify-center">
                <Activity size={80} className="text-[#FECACA]/10" />
                <div className="absolute bottom-10 left-10 right-10">
                  <h3 className="text-xl font-black uppercase italic tracking-tighter text-white">Neural Activity Monitor</h3>
                  <p className="text-[10px] font-mono text-[#EF4444] mt-1 uppercase tracking-widest">
                    {count > 0 ? `${count} events captured · streaming live` : 'Waiting for activity…'}
                  </p>
                  <div className="mt-3 space-y-2 max-h-40 overflow-hidden">
                    {displayLogs.slice(0, 5).map((log, i) => (
                      <div key={log.id} className="flex items-center gap-3 opacity-50" style={{ opacity: 0.8 - i * 0.15 }}>
                        <div
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: EVENT_COLORS[log.event_type] || EVENT_COLORS.default }}
                        />
                        <p className="text-[11px] text-white/70 font-mono truncate">{log.description}</p>
                        <span className="text-[9px] text-white/30 font-mono ml-auto shrink-0">{timeAgo(log.created_at)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Side log stream */}
            <div className="col-span-12 lg:col-span-4 flex flex-col gap-4 overflow-hidden h-full">
              <div className="flex-1 min-h-0 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6 flex flex-col overflow-hidden">
                <h3 className="text-[10px] font-black uppercase tracking-[0.4em] text-[#FECACA]/60 mb-4 flex items-center gap-2">
                  <Globe size={14} className="text-[#EF4444]" /> Event Stream
                </h3>
                <div className="space-y-3 flex-1 overflow-y-auto pr-2">
                  {displayLogs.map(log => (
                    <div key={log.id} className="flex gap-3 items-start border-b border-white/10 pb-3 hover:border-white/20 transition-colors">
                      <div
                        className="w-1.5 h-1.5 rounded-full shrink-0 mt-1.5"
                        style={{ backgroundColor: EVENT_COLORS[log.event_type] || EVENT_COLORS.default }}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-[11px] leading-relaxed text-[#FECACA]/80 truncate">{log.description}</p>
                        <span className="text-[9px] font-mono text-white/30">{timeAgo(log.created_at)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="h-32 flex-shrink-0 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-5 flex flex-col justify-center">
                <span className="text-[10px] font-black text-[#FECACA]/60 uppercase mb-1 tracking-[0.2em]">Total Events</span>
                <div className="text-3xl font-black italic text-white">{count.toLocaleString()}</div>
                <p className="text-[9px] text-[#EF4444]/70 font-mono mt-1 uppercase tracking-widest">Real data · Supabase live</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
