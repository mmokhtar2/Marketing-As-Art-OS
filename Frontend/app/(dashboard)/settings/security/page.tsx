'use client';

import React from 'react';
import { Shield, Smartphone, Monitor, Menu } from 'lucide-react';
import { FigureNote, NotComputed } from '@/components/maa';

/** Real active sessions. Empty until session telemetry is wired — never
 *  seed this with an example device/location (see §9). */
const ACTIVE_SESSIONS: { device: string; browser: string; loc: string; time: string; icon: typeof Monitor }[] = [];

export default function SecurityPage() {
  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Teal-Tactical', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/18.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#2DD4BF]" />
        </div>
      </div>

      {/* Content Layer - Centered */}
      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="p-8 max-w-5xl w-full mx-auto pt-24">
            <div className="bg-white/10 backdrop-blur-[2px] p-8 rounded-2xl border border-white/20">
              <div className="flex justify-between items-center mb-8 border-b border-white/20 pb-6">
                <h1 className="text-3xl font-bold tracking-widest uppercase flex items-center text-[#FFFFFF]">
                  <Shield className="w-8 h-8 mr-3 text-[#2DD4BF]" />
                  Security & Access
                </h1>
                <span className="px-4 py-2 bg-[#2DD4BF]/20 text-[#2DD4BF] border border-[#2DD4BF]/30 rounded-lg text-sm flex items-center">
                  <Shield className="w-4 h-4 mr-2" /> SECURE
                </span>
              </div>

              <div className="space-y-8">
                <div>
                  <h3 className="text-[#2DD4BF] text-sm uppercase tracking-wider mb-4 flex items-center">
                    <Shield className="w-4 h-4 mr-2" /> Authentication Security
                  </h3>
                  <div className="space-y-4">
                    <div className="flex items-center justify-between bg-white/5 border border-white/15 p-4 rounded-xl">
                      <div>
                        <h4 className="font-semibold text-[#F0FDFA]">Two-Factor Authentication (2FA)</h4>
                        <p className="text-sm text-[#F0FDFA]/50">Secured</p>
                      </div>
                      <div className="flex items-center space-x-4">
                        <span className="text-[#2DD4BF] text-sm flex items-center">
                          <span className="w-2 h-2 rounded-full bg-[#2DD4BF] mr-2"></span> ENABLED
                        </span>
                        <button className="px-4 py-2 bg-[#2DD4BF]/20 border border-[#2DD4BF]/30 text-[#2DD4BF] rounded-lg text-sm hover:bg-[#2DD4BF]/30 transition">
                          Manage
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <h3 className="text-[#F0FDFA]/60 text-sm uppercase tracking-wider mb-4 flex items-center">
                    <Monitor className="w-4 h-4 mr-2" /> Active Sessions
                  </h3>
                  <div className="space-y-2">
                    {/* DATA-TRUTHFULNESS FIX (§9): this rendered one hardcoded
                        session — "Desktop · Chrome / Windows · New York, USA ·
                        5 min ago" — with a live-looking Terminate button beside
                        it. On a security surface that is the most harmful class
                        of fabrication: a user auditing for unauthorised access
                        sees a session from a city they have never visited and
                        either panics over a fake, or learns to dismiss this
                        panel and misses a real one. Terminate did nothing either.
                        Empty until real session telemetry is wired. */}
                    {ACTIVE_SESSIONS.length === 0 && (
                      <div className="flex flex-col items-start gap-3 bg-white/5 border border-white/15 p-4 rounded-xl">
                        <p className="font-semibold text-[#F0FDFA]">
                          <NotComputed /> Session list unavailable
                        </p>
                        <p className="text-xs text-[#F0FDFA]/50">
                          Active-session telemetry is not connected. This does not mean
                          there are no other sessions — it means none have been read.
                        </p>
                        <FigureNote kind="not-connected" />
                      </div>
                    )}
                    {ACTIVE_SESSIONS.map((session, i) => {
                      const Icon = session.icon;
                      return (
                        <div key={i} className="flex items-center justify-between bg-white/5 border border-white/15 p-4 rounded-xl">
                          <div className="flex items-center space-x-4 w-1/3">
                            <Icon className="w-6 h-6 text-[#F0FDFA]/50" />
                            <div>
                              <h4 className="font-semibold text-[#F0FDFA]">{session.device}</h4>
                              <p className="text-xs text-[#F0FDFA]/50">Active session</p>
                            </div>
                          </div>
                          <div className="w-1/3 text-sm text-[#F0FDFA]/50">{session.browser}</div>
                          <button className="px-4 py-2 bg-white/10 border border-white/20 text-[#2DD4BF] rounded-lg text-xs uppercase hover:bg-white/20 transition">
                            Terminate
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}