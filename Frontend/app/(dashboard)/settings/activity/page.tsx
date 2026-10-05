'use client';

import React, { useEffect, useState } from 'react';
import { Activity as ActivityIcon, Clock, Menu } from 'lucide-react';
import { FigureNote, NotComputed } from '@/components/maa';
import { MAA_CONSTANTS } from '@/lib/supabase';
import { authedFetch } from '@/lib/api/authedFetch';
import { loadActivity, type ActivityEntry } from '@/lib/activity';

const STATUS_COLOR: Record<string, string> = {
  success: 'text-[#4ADE80]',
  info: 'text-[#38BDF8]',
  error: 'text-red-400',
  failed: 'text-red-400',
};

export default function ActivityPage() {
  /* This list was once four hardcoded entries rendered as a real audit feed
     (F112). T05 wires it to GET /api/logs, which the backend scopes to the
     signed-in account. A failed read shows "not available", never an empty
     list that would read as "nothing happened". */
  const [state, setState] = useState<'loading' | 'ok' | 'unavailable'>('loading');
  const [logs, setLogs] = useState<ActivityEntry[]>([]);

  useEffect(() => {
    let alive = true;
    loadActivity((url) => authedFetch(url, { cache: 'no-store' }), MAA_CONSTANTS.BACKEND_URL).then((r) => {
      if (!alive) return;
      setLogs(r.entries);
      setState(r.state);
    });
    return () => { alive = false; };
  }, []);

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Sky-Horizon', sans-serif",
        transform: 'scale(0.78)',
        transformOrigin: 'top left',
        width: 'calc(100% / 0.78)',
        height: 'calc(100% / 0.78)'
      }}
    >
      {/* Background - Full frame cover */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/6.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#38BDF8]" />
        </div>
      </div>

      {/* Content Layer - Centered */}
      <div className="absolute inset-0 z-10 flex items-center justify-center">
        <div className="p-8 max-w-4xl w-full mx-auto pt-24">
          <div className="bg-white/10 backdrop-blur-[2px] p-8 rounded-2xl border border-white/20">
            <div className="flex items-center mb-8 border-b border-white/20 pb-6">
              <ActivityIcon className="w-8 h-8 mr-3 text-[#38BDF8]" />
              <h1 className="text-3xl font-bold tracking-widest uppercase text-[#FFFFFF]">System Activity</h1>
            </div>
            
            <div className="space-y-4">
              {state === 'loading' && (
                <p className="p-4 text-xs text-[#E0F2FE]/50">Loading activity…</p>
              )}
              {state === 'unavailable' && (
                <div className="flex flex-col items-start gap-3 p-4 bg-white/5 border border-white/15 rounded-xl">
                  <p className="font-medium text-[#E0F2FE] tracking-wide">
                    <NotComputed /> Activity not available
                  </p>
                  <p className="text-xs text-[#E0F2FE]/50">
                    The activity log could not be loaded. This does not mean nothing happened.
                  </p>
                  <FigureNote kind="not-connected" />
                </div>
              )}
              {state === 'ok' && logs.length === 0 && (
                <p className="p-4 text-xs text-[#E0F2FE]/50">
                  No activity has been recorded for your account yet.
                </p>
              )}
              {logs.map((log, index) => (
                <div 
                  key={index} 
                  className="flex items-center justify-between p-4 bg-white/5 border border-white/15 rounded-xl hover:border-white/30 transition-colors"
                >
                  <div className="flex items-center">
                    <Clock className="w-5 h-5 text-[#E0F2FE]/50 mr-4" />
                    <div>
                      <p className="font-medium text-[#E0F2FE] tracking-wide">{log.action}</p>
                      <p className="text-xs text-[#E0F2FE]/50 mt-1">
                        {log.type} · {log.at ? new Date(log.at).toLocaleString() : 'time not available'}
                      </p>
                    </div>
                  </div>
                  <div>
                    <span className={`px-3 py-1 rounded-full text-xs font-semibold border border-current ${STATUS_COLOR[log.status] ?? 'text-[#E0F2FE]/70'} bg-transparent`}>
                      {log.status.toUpperCase()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}