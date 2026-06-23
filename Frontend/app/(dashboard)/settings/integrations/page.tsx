'use client';

import React from 'react';
import { Menu } from 'lucide-react';

export default function IntegrationsPage() {
  const adPlatforms = [
    { name: 'Meta Ads', status: 'Connected', time: 'Synced 5 min ago', color: 'text-[#38BDF8]', dot: 'bg-[#38BDF8]' },
    { name: 'Google Ads', status: 'Connected', time: 'Synced 12 min ago', color: 'text-[#38BDF8]', dot: 'bg-[#38BDF8]' },
    { name: 'TikTok Ads', status: 'Error', time: 'Last sync failed 1hr ago', color: 'text-[#F43F5E]', dot: 'bg-[#F43F5E]' },
    { name: 'LinkedIn Ads', status: 'Not Connected', time: 'Last synced 3 days ago', color: 'text-[#F97316]', dot: 'bg-[#F97316]' },
  ];

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Oceanic', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/14.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#38BDF8]" />
        </div>
      </div>

      {/* Main Content Wrapper - Centered */}
      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="p-8 max-w-5xl w-full mx-auto pt-24">
            <div className="bg-white/10 backdrop-blur-[2px] p-8 rounded-2xl border border-white/20">
              
              {/* Header Section */}
              <div className="flex justify-between items-center mb-6">
                <h1 className="text-3xl font-bold tracking-widest uppercase italic text-[#FFFFFF]">Integrations</h1>
                <input 
                  type="text" 
                  placeholder="Search integrations..." 
                  className="bg-white/10 border border-white/20 rounded-lg px-4 py-2 text-sm text-[#E0F2FE] focus:outline-none focus:border-[#38BDF8]/50"
                />
              </div>

              {/* Navigation Tabs */}
              <div className="flex space-x-6 border-b border-white/20 pb-4 mb-6 text-sm font-medium tracking-wider">
                <button className="text-[#38BDF8] border-b-2 border-[#38BDF8] pb-4 -mb-4">ALL</button>
                <button className="text-[#E0F2FE]/50 hover:text-[#FFFFFF] transition-colors">CONNECTED (12)</button>
                <button className="text-[#E0F2FE]/50 hover:text-[#FFFFFF] transition-colors">NOT CONNECTED</button>
                <button className="text-[#E0F2FE]/50 hover:text-[#FFFFFF] transition-colors">ERRORS</button>
              </div>

              {/* Platforms List */}
              <div className="space-y-6">
                <div>
                  <h3 className="text-[#E0F2FE]/60 text-sm uppercase tracking-wider mb-4 flex justify-between">
                    Advertising Platforms
                    <span className="text-xs flex items-center">
                      <span className="w-2 h-2 rounded-full border border-white/30 mr-2"></span> 
                      4 INTEGRATIONS
                    </span>
                  </h3>
                  
                  <div className="space-y-2">
                    {adPlatforms.map((platform) => (
                      <div 
                        key={platform.name} 
                        className="flex items-center justify-between bg-white/5 border border-white/15 p-4 rounded-xl hover:border-white/30 transition-colors"
                      >
                        <div className="flex items-center w-1/4">
                          <div className="w-8 h-8 rounded bg-white/10 mr-3"></div>
                          <span className="font-semibold text-[#E0F2FE]">{platform.name}</span>
                        </div>
                        
                        <div className="w-1/4 flex items-center">
                          <span className={`${platform.color} flex items-center text-sm`}>
                            <span className={`w-2 h-2 rounded-full ${platform.dot} mr-2`}></span>
                            {platform.status}
                          </span>
                        </div>
                        
                        <div className="w-1/4 text-sm text-[#E0F2FE]/50">{platform.time}</div>
                        
                        <div className="w-1/4 flex justify-end space-x-2">
                          <button className="px-4 py-2 bg-white/10 border border-white/20 text-[#E0F2FE] rounded-lg text-sm hover:bg-white/20 transition">
                            {platform.status === 'Error' ? 'Reconnect' : platform.status === 'Not Connected' ? 'Connect' : 'Manage'}
                          </button>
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
    </div>
  );
}