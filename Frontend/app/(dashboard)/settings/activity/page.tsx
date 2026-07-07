'use client';

import React from 'react';
import { Activity as ActivityIcon, Clock, Menu } from 'lucide-react';

export default function ActivityPage() {
  const logs = [
    { action: 'User login detected from new IP', time: '10 mins ago', status: 'Warning', color: 'text-[#38BDF8]' },
    { action: 'API key "Production_Key" rotated', time: '2 hours ago', status: 'Success', color: 'text-[#38BDF8]' },
    { action: 'Campaign "Summer Sale" auto-paused due to budget', time: 'Yesterday', status: 'Info', color: 'text-[#E0F2FE]' },
    { action: 'Failed webhook delivery to HubSpot', time: '2 days ago', status: 'Error', color: 'text-[#38BDF8]' },
  ];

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