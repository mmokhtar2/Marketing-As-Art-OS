'use client';

import React from 'react';
import { Menu } from 'lucide-react';

export default function NotificationsPage() {
  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Electric-Blue', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/15.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#00D1FF]" />
        </div>
      </div>

      {/* Content Layer - Centered */}
      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="p-8 max-w-6xl w-full mx-auto pt-24">
            <div className="bg-white/10 backdrop-blur-[2px] p-8 rounded-2xl border border-white/20">
              <div className="flex justify-between items-center mb-8 border-b border-white/20 pb-6">
                <h1 className="text-3xl font-bold tracking-widest uppercase text-[#00D1FF]">
                  Notifications & Alerts
                </h1>
                <div className="flex items-center space-x-3 bg-white/10 px-4 py-2 rounded-full border border-white/20">
                  <span className="text-sm text-[#E0F7FA]/60">Enable All / Disable All</span>
                  <div className="w-10 h-5 bg-[#00D1FF]/30 rounded-full flex items-center p-1 cursor-pointer border border-[#00D1FF]/50">
                    <div className="w-4 h-4 bg-[#00D1FF] rounded-full transform translate-x-4 shadow-lg"></div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                {/* Delivery Channels */}
                <div className="space-y-4">
                  <h3 className="text-[#E0F7FA]/60 text-sm uppercase tracking-wider mb-4 border-b border-white/20 pb-2">Delivery Channels</h3>
                  {[
                    { name: 'Email Notifications', desc: 'Receive alerts via email' },
                    { name: 'Push Notifications', desc: 'Receive alerts on your devices' },
                    { name: 'SMS Alerts', desc: 'Receive alerts via SMS' }
                  ].map(item => (
                    <div key={item.name} className="flex justify-between items-center">
                      <div>
                        <h4 className="text-[#F8FAFC] text-sm font-medium">{item.name}</h4>
                        <p className="text-xs text-[#E0F7FA]/50">{item.desc}</p>
                      </div>
                      <div className="w-10 h-5 bg-[#00D1FF]/30 rounded-full flex items-center p-1 border border-[#00D1FF]/50">
                        <div className="w-4 h-4 bg-[#00D1FF] rounded-full transform translate-x-4 shadow-lg"></div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Campaign Alerts */}
                <div className="space-y-4">
                  <h3 className="text-[#E0F7FA]/60 text-sm uppercase tracking-wider mb-4 border-b border-white/20 pb-2">Campaign Alerts</h3>
                  {[
                    { name: 'Campaign performance drops', active: true },
                    { name: 'Campaign success milestones', active: true },
                    { name: 'Budget exhaustion warnings', active: false, color: 'orange' }
                  ].map(item => (
                    <div key={item.name} className="flex justify-between items-center">
                      <h4 className="text-[#F8FAFC] text-sm font-medium">{item.name}</h4>
                      <div className={`w-10 h-5 rounded-full flex items-center p-1 border ${item.color === 'orange' ? 'bg-[#00D1FF]/30 border-[#00D1FF]/50' : 'bg-[#00D1FF]/30 border-[#00D1FF]/50'}`}>
                        <div className={`w-4 h-4 bg-[#00D1FF] rounded-full transform translate-x-4 shadow-lg`}></div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* System Alerts */}
                <div className="space-y-4">
                  <h3 className="text-[#E0F7FA]/60 text-sm uppercase tracking-wider mb-4 border-b border-white/20 pb-2">System Alerts</h3>
                  {[
                    { name: 'API failures', active: true, color: 'blue' },
                    { name: 'Integration errors', active: false, color: 'orange' },
                    { name: 'System downtime', active: false, color: 'orange' }
                  ].map(item => (
                    <div key={item.name} className="flex justify-between items-center">
                      <h4 className="text-[#F8FAFC] text-sm font-medium">{item.name}</h4>
                      <div className={`w-10 h-5 rounded-full flex items-center p-1 border ${item.color === 'orange' ? 'bg-[#00D1FF]/30 border-[#00D1FF]/50' : 'bg-[#00D1FF]/30 border-[#00D1FF]/50'}`}>
                        <div className={`w-4 h-4 bg-[#00D1FF] rounded-full transform translate-x-4 shadow-lg`}></div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}