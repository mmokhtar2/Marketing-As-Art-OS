'use client';

import React from 'react';
import { CheckCircle2, AlertCircle, Menu } from 'lucide-react';

export default function ApiHealthSettings() {
  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Dream-Gen', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/7%20(1).jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#8B5CF6]" />
        </div>
      </div>

      {/* Content Layer - Centered */}
      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500 w-full max-w-5xl mx-auto p-8 pt-24">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-semibold text-[#FFFFFF] mb-1">API Health & Status</h2>
                <p className="text-sm text-[#EDE9FE]/60">Monitor your API uptime and performance metrics.</p>
              </div>
              <div className="flex items-center gap-2 px-3 py-1.5 bg-[#8B5CF6]/20 text-[#8B5CF6] rounded-full text-sm font-medium border border-[#8B5CF6]/30">
                <CheckCircle2 size={16} />
                <span>All Systems Operational</span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4">
              {[
                { label: 'Uptime (30d)', value: '99.99%', color: 'text-[#8B5CF6]' },
                { label: 'Avg. Response', value: '124 ms', color: 'text-[#FFFFFF]' },
                { label: 'Failed Requests', value: '0.01%', color: 'text-[#EDE9FE]' }
              ].map((stat, idx) => (
                <div key={idx} className="p-5 bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-xl">
                  <p className="text-sm text-[#EDE9FE]/60 mb-2">{stat.label}</p>
                  <p className={`text-2xl font-bold ${stat.color}`}>{stat.value}</p>
                </div>
              ))}
            </div>

            <div className="pt-6 border-t border-white/20">
              <h3 className="font-medium text-[#FFFFFF] mb-4">Recent API Events</h3>
              <div className="space-y-3">
                {[
                  { status: 'success', text: 'Daily database backup completed', time: '2 hours ago' },
                  { status: 'warning', text: 'High latency detected on /api/users', time: 'Yesterday at 14:30' }
                ].map((event, idx) => (
                  <div key={idx} className="flex items-center gap-4 p-4 bg-white/10 backdrop-blur-[2px] rounded-lg border border-white/20">
                    {event.status === 'success' ? (
                      <CheckCircle2 className="text-[#8B5CF6]" size={18} />
                    ) : (
                      <AlertCircle className="text-[#EDE9FE]" size={18} />
                    )}
                    <div className="flex-1">
                      <p className="text-sm text-[#FFFFFF]">{event.text}</p>
                    </div>
                    <span className="text-xs text-[#EDE9FE]/50">{event.time}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}