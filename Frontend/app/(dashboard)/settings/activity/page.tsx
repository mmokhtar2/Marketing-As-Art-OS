'use client';

import React from 'react';
import { Activity as ActivityIcon, Clock, Menu } from 'lucide-react';
import { FigureNote, NotComputed } from '@/components/maa';

export default function ActivityPage() {
  /* DATA-TRUTHFULNESS FIX (§9): this list was four hardcoded entries —
     "API key 'Production_Key' rotated", "Campaign 'Summer Sale' auto-paused",
     "Failed webhook delivery to HubSpot" — rendered as a real activity/audit
     feed (F112). Fabricating an audit trail is more dangerous than fabricating
     a KPI: an operator scanning this for a security or delivery incident would
     be reading invented events, and a real incident would be indistinguishable
     from the noise. The feed stays empty until F112 is wired to a live source. */
  type ActivityEntry = { action: string; time: string; status: string; color: string };
  const logs: ActivityEntry[] = [];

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
              {logs.length === 0 && (
                <div className="flex flex-col items-start gap-3 p-4 bg-white/5 border border-white/15 rounded-xl">
                  <p className="font-medium text-[#E0F2FE] tracking-wide">
                    <NotComputed /> No activity recorded
                  </p>
                  <p className="text-xs text-[#E0F2FE]/50">
                    The activity log is not connected to a live source. An empty
                    list here means &ldquo;not recorded&rdquo;, not &ldquo;nothing happened&rdquo;.
                  </p>
                  <FigureNote kind="not-connected" />
                </div>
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
                      <p className="text-xs text-[#E0F2FE]/50 mt-1">{log.time}</p>
                    </div>
                  </div>
                  <div>
                    <span className={`px-3 py-1 rounded-full text-xs font-semibold border border-current ${log.color} bg-transparent`}>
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