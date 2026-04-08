import React from 'react';
import { User, Shield, Zap, Bell, Globe, ChevronRight, Fingerprint, Cpu, Share2 } from 'lucide-react';

export default function SettingsOverviewPage() {
  return (
    <>
      <div 
        className="fixed inset-0 z-[-1] bg-cover bg-center opacity-60"
        style={{ backgroundImage: `url('/assets/settings.jpg')` }}
      />
      
      <div className="p-8 max-w-[1200px] mx-auto space-y-6">
        <h1 className="text-2xl font-bold tracking-[0.3em] text-white/90 mb-8 uppercase flex items-center">
          System Settings
        </h1>

        <div className="grid grid-cols-12 gap-6">
          
          {/* LEFT COLUMN */}
          <div className="col-span-12 lg:col-span-8 space-y-6">
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Account Profile Card */}
              <div className="neural-panel p-5 rounded-xl relative overflow-hidden group border border-white/5 bg-black/40 backdrop-blur-md">
                <div className="flex justify-between items-start mb-4">
                  <h3 className="text-gray-400 text-[10px] uppercase tracking-widest font-bold">Identity Core</h3>
                  <Fingerprint className="w-4 h-4 text-orange-500/50" />
                </div>
                <div className="flex items-center gap-4 mb-4">
                  <div className="w-14 h-14 rounded-full border border-orange-500/50 p-1 bg-gradient-to-tr from-orange-500/20 to-transparent">
                    <img 
                      src="https://i.pravatar.cc/150?u=maa_admin" 
                      className="w-full h-full rounded-full grayscale group-hover:grayscale-0 transition-all duration-500 object-cover" 
                      alt="User" 
                    />
                  </div>
                  <div>
                    <h4 className="font-bold text-md tracking-wide text-white">Mohamed Mokhtar</h4>
                    <p className="text-[10px] text-gray-500 font-mono">ID: MAA-001-ALPHA</p>
                  </div>
                </div>
                <div className="flex justify-between items-center mt-6">
                  <span className="text-[10px] text-green-400 flex items-center gap-1 glow-emerald uppercase font-bold">
                    <Shield className="w-3 h-3" /> Biometric Verified
                  </span>
                  <button className="text-[10px] uppercase font-bold px-3 py-1.5 bg-orange-500/10 border border-orange-500/30 rounded flex items-center hover:bg-orange-500/20 transition-all text-orange-400">
                    Update Profile <ChevronRight className="w-3 h-3 ml-1" />
                  </button>
                </div>
              </div>

              {/* Neural Automation Preferences */}
              <div className="neural-panel p-5 rounded-xl border border-orange-500/20 bg-black/40 backdrop-blur-md">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="text-gray-400 text-[10px] uppercase tracking-widest font-bold">Neural Automation</h3>
                  <div className="w-8 h-4 bg-orange-500/20 rounded-full border border-orange-500/40 relative cursor-pointer">
                    <div className="absolute right-1 top-0.5 w-3 h-3 bg-orange-500 rounded-full shadow-[0_0_8px_#f59e0b]"></div>
                  </div>
                </div>
                <div className="space-y-4">
                  <div className="flex justify-between text-[11px] items-center">
                    <span className="text-gray-300">Predictive Budget Scaling</span>
                    <span className="text-orange-400 glow-gold font-bold">ACTIVE</span>
                  </div>
                  <div className="w-full h-1.5 bg-white/5 rounded-full relative overflow-hidden">
                    <div className="absolute left-0 top-0 h-full w-[78%] bg-gradient-to-r from-orange-600 to-orange-400 shadow-[0_0_10px_#f59e0b]"></div>
                  </div>
                  <div className="flex justify-between text-[9px] font-mono text-gray-500">
                    <span>Neural Load: 78%</span>
                    <span>Threshold: $12,500/mo</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Brand Architecture (Middle Large Card) */}
            <div className="neural-panel p-6 rounded-xl border border-orange-500/30 bg-black/60 relative overflow-hidden">
              <div className="absolute top-0 right-0 p-4 opacity-10">
                 <Cpu className="w-24 h-24 text-orange-500" />
              </div>
              <div className="flex justify-between items-start mb-8 relative z-10">
                <div>
                  <h3 className="text-gray-400 text-[10px] uppercase tracking-widest font-bold mb-1">Brand OS Configuration</h3>
                  <h2 className="text-3xl font-black tracking-[.3em] text-transparent bg-clip-text bg-gradient-to-r from-white to-gray-500 uppercase">
                    Marketing As Art
                  </h2>
                </div>
                <button className="text-[10px] uppercase font-bold px-4 py-2 border border-orange-500/30 rounded bg-orange-500/5 hover:bg-orange-500/10 transition-all text-orange-500 tracking-tighter">
                  Manage Ecosystem
                </button>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 relative z-10">
                <div className="space-y-1">
                  <p className="text-[9px] text-gray-500 uppercase font-bold">Primary Engine</p>
                  <p className="text-xs text-gray-200">Neural Content OS</p>
                </div>
                <div className="space-y-1">
                  <p className="text-[9px] text-gray-500 uppercase font-bold">Deployment</p>
                  <p className="text-xs text-gray-200">Multi-Channel Alpha</p>
                </div>
                <div className="flex items-end justify-end gap-3">
                  <div className="w-3 h-3 rounded-sm bg-orange-600 rotate-45 shadow-[0_0_10px_rgba(234,88,12,0.5)]"></div>
                  <div className="w-3 h-3 rounded-sm bg-black border border-white/20 rotate-45"></div>
                  <div className="w-3 h-3 rounded-sm bg-orange-400 rotate-45"></div>
                </div>
              </div>
            </div>

            {/* API Integrations Summary */}
            <div className="neural-panel p-5 rounded-xl border border-white/5 bg-black/40">
              <div className="flex items-center gap-2 mb-6">
                <Share2 className="w-3 h-3 text-blue-400" />
                <h3 className="text-gray-400 text-[10px] uppercase tracking-widest font-bold">Neural Bridge Integrations</h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-12 gap-y-5">
                {[
                  { name: 'Meta Intelligence', status: 'Syncing', color: 'text-blue-400' },
                  { name: 'Google Neural Ads', status: 'Active', color: 'text-green-400' },
                  { name: 'TikTok Creative Engine', status: 'Active', color: 'text-green-400' },
                  { name: 'Vector DB Memory', status: 'Optimizing', color: 'text-orange-400' }
                ].map((api) => (
                  <div key={api.name} className="flex justify-between items-center group cursor-crosshair">
                    <span className="text-[11px] text-gray-400 group-hover:text-white transition-colors">{api.name}</span>
                    <div className="flex items-center gap-2">
                      <span className={`text-[10px] font-bold uppercase ${api.color}`}>{api.status}</span>
                      <div className={`w-1.5 h-1.5 rounded-full ${api.color === 'text-green-400' ? 'bg-green-400 animate-pulse' : 'bg-current'}`}></div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN */}
          <div className="col-span-12 lg:col-span-4 space-y-6">
            {/* Security & Access Card */}
            <div className="neural-panel p-6 rounded-xl border border-blue-500/20 bg-black/50 h-full flex flex-col">
              <h3 className="text-gray-400 text-[10px] uppercase tracking-widest font-bold mb-8">Protocol & Access</h3>
              
              <div className="space-y-8 flex-grow">
                <div className="p-4 bg-blue-500/5 border border-blue-500/20 rounded-lg relative group">
                  <div className="absolute inset-0 bg-blue-500/5 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                  <span className="text-[10px] text-blue-400 flex items-center gap-3 glow-blue uppercase font-black tracking-tighter">
                    <Shield className="w-5 h-5" /> Encryption: Level 7 Active
                  </span>
                </div>

                <div className="space-y-6">
                  <div className="flex items-center justify-between p-2 border-b border-white/5">
                    <div className="flex items-center gap-3">
                      <Globe className="w-4 h-4 text-blue-500/50" />
                      <div className="flex flex-col">
                        <span className="text-[10px] text-white font-bold">Dubai, UAE</span>
                        <span className="text-[9px] text-gray-500 font-mono">Chrome / macOS v14.2</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                       <span className="text-[8px] text-green-500 font-bold uppercase">Current</span>
                       <span className="w-2 h-2 rounded-full bg-green-500 shadow-[0_0_8px_#22c55e]"></span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between p-2 border-b border-white/5 opacity-60">
                    <div className="flex items-center gap-3">
                      <Zap className="w-4 h-4 text-orange-500/50" />
                      <div className="flex flex-col">
                        <span className="text-[10px] text-white">Riyadh, KSA</span>
                        <span className="text-[9px] text-gray-500 font-mono">Mobile App / iOS</span>
                      </div>
                    </div>
                    <span className="w-2 h-2 rounded-full bg-gray-600"></span>
                  </div>
                </div>
              </div>

              <div className="mt-8 pt-6 border-t border-white/5 space-y-3">
                <button className="w-full py-3 bg-white/5 border border-white/10 rounded text-[10px] uppercase font-bold tracking-[.2em] hover:bg-white/10 transition-all text-gray-300">
                  Audit Access Logs
                </button>
                <button className="w-full py-3 bg-red-500/5 border border-red-500/20 rounded text-[10px] uppercase font-bold tracking-[.2em] hover:bg-red-500/10 transition-all text-red-500">
                  Terminate All Sessions
                </button>
              </div>
            </div>
          </div>

        </div>
      </div>
    </>
  );
}