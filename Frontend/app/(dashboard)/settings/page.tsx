'use client';

import React, { useState, useEffect } from 'react';
import { User, Shield, Zap, Bell, Globe, ChevronRight, Fingerprint, Cpu, Share2, Menu, Download, Trash2, LogOut } from 'lucide-react';
import { createBrowserClient } from '@supabase/ssr';
import { useRouter } from 'next/navigation';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

export default function SettingsOverviewPage() {
  const router = useRouter();
  const [pdplStatus, setPdplStatus] = useState<'idle'|'exporting'|'exported'|'deleting'|'deleted'|'error'>('idle');
  const [pdplMsg, setPdplMsg]       = useState<string | null>(null);
  const [userEmail, setUserEmail]   = useState<string>('');
  const [userId, setUserId]         = useState<string>('');
  const [userDisplay, setUserDisplay] = useState<string>('');
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    const supabase = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );
    supabase.auth.getUser().then(({ data }) => {
      if (data?.user) {
        setUserId(data.user.id);
        setUserEmail(data.user.email || '');
        const meta = data.user.user_metadata;
        setUserDisplay(meta?.full_name || meta?.name || data.user.email?.split('@')[0] || 'Commander');
      }
    });
  }, []);

  const handleExportData = async () => {
    setPdplStatus('exporting');
    setPdplMsg(null);
    // Identity must come only from the verified Supabase session (build audit,
    // 2026-08-17). Previously this fell back to a localStorage-derived id and
    // then to the literal string 'anonymous' if the session hadn't loaded
    // yet — a race that could export data under an unverified/anonymous
    // identity. Fail truthfully instead.
    if (!userId) {
      setPdplStatus('error');
      setPdplMsg('Your session has not finished loading. Please wait a moment and try again.');
      return;
    }
    try {
      const res = await fetch(`${BACKEND_URL}/api/user/export-data?user_id=${userId}`);
      if (!res.ok) throw new Error(`Export failed: ${res.status}`);
      const data = await res.json();
      // Trigger download in browser
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href     = url;
      a.download = `maa-data-export-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setPdplStatus('exported');
      setPdplMsg('Â£ Data exported. Check your downloads folder.');
    } catch (e: unknown) {
      setPdplStatus('error');
      setPdplMsg(`Export failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    const supabase = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  };

  const handleDeleteAccount = async () => {
    const confirmed = typeof window !== 'undefined'
      && window.confirm(
          'Are you sure you want to delete your account?\n\n' +
          'This will anonymize all your personal data (soft-delete).\n' +
          'Aggregate data is retained. This cannot be undone.'
        );
    if (!confirmed) return;
    setPdplStatus('deleting');
    setPdplMsg(null);
    // Identity must come only from the verified Supabase session (build audit,
    // 2026-08-17) — see handleExportData above for why the previous
    // localStorage/'anonymous' fallback was unsafe here too.
    if (!userId) {
      setPdplStatus('error');
      setPdplMsg('Your session has not finished loading. Please wait a moment and try again.');
      return;
    }
    try {
      const res = await fetch(`${BACKEND_URL}/api/user/delete-account`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: userId, confirm: true, soft_delete: true }),
      });
      if (!res.ok) throw new Error(`Delete failed: ${res.status}`);
      setPdplStatus('deleted');
      setPdplMsg('Account deleted. You will be signed out shortly.');
      // Sign out after 3 seconds
      setTimeout(() => {
        if (typeof window !== 'undefined') window.location.href = '/';
      }, 3000);
    } catch (e: unknown) {
      setPdplStatus('error');
      setPdplMsg(`Delete failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{
        fontFamily: "'Night-Vision', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwewnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/22.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#6366F1]" />
        </div>
      </div>

      {/* Content Layer - Centered */}
      <div className="absolute inset-0 z-10 overflow-y-auto">
        <div className="flex justify-center min-h-full">
          <div className="p-8 max-w-[1200px] w-full mx-auto space-y-6 pt-24">
            <h1 className="text-2xl font-bold tracking-[0.3em] text-[#F8FAFC] mb-8 uppercase flex items-center">
              System Settings
            </h1>

            <div className="grid grid-cols-12 gap-6">
              
              {/* LEFT COLUMN */}
              <div className="col-span-12 lg:col-span-8 space-y-6">
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Account Profile Card - Minimum Blur */}
                  <div className="bg-white/10 backdrop-blur-[2px] p-5 rounded-xl relative overflow-hidden group border border-white/20">
                    <div className="flex justify-between items-start mb-4">
                      <h3 className="text-[#EEF2FF]/60 text-[10px] uppercase tracking-widest font-bold">Identity Core</h3>
                      <Fingerprint className="w-4 h-4 text-[#6366F1]/50" />
                    </div>
                    <div className="flex items-center gap-4 mb-4">
                      <div className="w-14 h-14 rounded-full border border-[#6366F1]/50 p-1 bg-gradient-to-tr from-[#6366F1]/20 to-transparent">
                        <img 
                          src="https://i.pravatar.cc/150?u=maa_admin" 
                          className="w-full h-full rounded-full grayscale group-hover:grayscale-0 transition-all duration-500 object-cover" 
                          alt="User" 
                        />
                      </div>
                      <div>
                        <h4 className="font-bold text-md tracking-wide text-[#F8FAFC]">{userDisplay || 'Commander'}</h4>
                        <p className="text-[10px] text-[#EEF2FF]/50 font-mono">{userEmail || 'Loading...'}</p>
                      </div>
                    </div>
                    <div className="flex justify-between items-center mt-6">
                      <span className="text-[10px] text-[#6366F1] flex items-center gap-1 uppercase font-bold">
                        <Shield className="w-3 h-3" /> {userId ? 'Account Verified' : 'NOT CONNECTED'}
                      </span>
                      <button className="text-[10px] uppercase font-bold px-3 py-1.5 bg-[#6366F1]/20 border border-[#6366F1]/30 rounded flex items-center hover:bg-[#6366F1]/30 transition-all text-[#6366F1]">
                        Update Profile <ChevronRight className="w-3 h-3 ml-1" />
                      </button>
                    </div>
                    <div className="mt-3">
                      <button
                        onClick={handleLogout}
                        disabled={loggingOut}
                        className="w-full text-[10px] uppercase font-bold px-3 py-1.5 bg-white/5 border border-white/20 rounded flex items-center justify-center gap-1 hover:bg-white/10 transition-all text-[#EEF2FF]/80 disabled:opacity-50"
                      >
                        <LogOut className="w-3 h-3" /> {loggingOut ? 'Logging out...' : 'Log Out'}
                      </button>
                    </div>
                  </div>

                  {/* Neural Automation Preferences - Minimum Blur */}
                  <div className="bg-white/10 backdrop-blur-[2px] p-5 rounded-xl border border-white/20">
                    <div className="flex justify-between items-center mb-4">
                      <h3 className="text-[#EEF2FF]/60 text-[10px] uppercase tracking-widest font-bold">Neural Automation</h3>
                      <div className="w-8 h-4 bg-[#6366F1]/20 rounded-full border border-[#6366F1]/40 relative cursor-pointer">
                        <div className="absolute right-1 top-0.5 w-3 h-3 bg-[#6366F1] rounded-full shadow-lg"></div>
                      </div>
                    </div>
                    <div className="space-y-4">
                      <div className="flex justify-between text-[11px] items-center">
                        <span className="text-[#EEF2FF]/80">Predictive Budget Scaling</span>
                        <span className="text-white/40 font-bold">NOT CONNECTED</span>
                      </div>
                      <div className="w-full h-1.5 bg-white/10 rounded-full relative overflow-hidden">
                        <div className="absolute left-0 top-0 h-full w-0 bg-gradient-to-r from-[#6366F1] to-[#6366F1] shadow-lg"></div>
                      </div>
                      <div className="flex justify-between text-[9px] font-mono text-[#EEF2FF]/50">
                        <span>— no budget-scaling backend —</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Brand Architecture (Middle Large Card) - Minimum Blur */}
                <div className="bg-white/10 backdrop-blur-[2px] p-6 rounded-xl border border-white/20 relative overflow-hidden">
                  <div className="absolute top-0 right-0 p-4 opacity-10">
                     <Cpu className="w-24 h-24 text-[#6366F1]" />
                  </div>
                  <div className="flex justify-between items-start mb-8 relative z-10">
                    <div>
                      <h3 className="text-[#EEF2FF]/60 text-[10px] uppercase tracking-widest font-bold mb-1">Brand OS Configuration</h3>
                      <h2 className="text-3xl font-black tracking-[.3em] text-transparent bg-clip-text bg-gradient-to-r from-[#F8FAFC] to-[#EEF2FF]/50 uppercase">
                        Marketing As Art
                      </h2>
                    </div>
                    <button className="text-[10px] uppercase font-bold px-4 py-2 border border-[#6366F1]/30 rounded bg-[#6366F1]/10 hover:bg-[#6366F1]/20 transition-all text-[#6366F1] tracking-tighter">
                      Manage Ecosystem
                    </button>
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6 relative z-10">
                    <div className="space-y-1">
                      <p className="text-[9px] text-[#EEF2FF]/50 uppercase font-bold">Primary Engine</p>
                      <p className="text-xs text-[#F8FAFC]">Neural Content OS</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[9px] text-[#EEF2FF]/50 uppercase font-bold">Deployment</p>
                      <p className="text-xs text-[#F8FAFC]">Multi-Channel Alpha</p>
                    </div>
                    <div className="flex items-end justify-end gap-3">
                      <div className="w-3 h-3 rounded-sm bg-[#6366F1] rotate-45 shadow-lg"></div>
                      <div className="w-3 h-3 rounded-sm bg-black border border-white/20 rotate-45"></div>
                      <div className="w-3 h-3 rounded-sm bg-[#6366F1] rotate-45"></div>
                    </div>
                  </div>
                </div>

                {/* API Integrations Summary - Minimum Blur */}
                <div className="bg-white/10 backdrop-blur-[2px] p-5 rounded-xl border border-white/20">
                  <div className="flex items-center gap-2 mb-6">
                    <Share2 className="w-3 h-3 text-[#6366F1]" />
                    <h3 className="text-[#EEF2FF]/60 text-[10px] uppercase tracking-widest font-bold">Neural Bridge Integrations</h3>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-12 gap-y-5">
                    {[
                      { name: 'Meta Intelligence', status: 'Syncing', color: 'text-[#6366F1]' },
                      { name: 'Google Neural Ads', status: 'Active', color: 'text-[#6366F1]' },
                      { name: 'TikTok Creative Engine', status: 'Active', color: 'text-[#6366F1]' },
                      { name: 'Vector DB Memory', status: 'Optimizing', color: 'text-[#EEF2FF]' }
                    ].map((api) => (
                      <div key={api.name} className="flex justify-between items-center group cursor-crosshair">
                        <span className="text-[11px] text-[#EEF2FF]/60 group-hover:text-[#F8FAFC] transition-colors">{api.name}</span>
                        <div className="flex items-center gap-2">
                          <span className={`text-[10px] font-bold uppercase ${api.color}`}>{api.status}</span>
                          <div className={`w-1.5 h-1.5 rounded-full ${api.color === 'text-[#6366F1]' ? 'bg-[#6366F1] animate-pulse' : 'bg-current'}`}></div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* RIGHT COLUMN - Minimum Blur */}
              <div className="col-span-12 lg:col-span-4 space-y-6">
                <div className="bg-white/10 backdrop-blur-[2px] p-6 rounded-xl border border-white/20 h-full flex flex-col">
                  <h3 className="text-[#EEF2FF]/60 text-[10px] uppercase tracking-widest font-bold mb-8">Protocol & Access</h3>
                  
                  <div className="space-y-8 flex-grow">
                    <div className="p-4 bg-[#6366F1]/10 border border-[#6366F1]/30 rounded-lg relative group">
                      <span className="text-[10px] text-[#6366F1] flex items-center gap-3 uppercase font-black tracking-tighter">
                        <Shield className="w-5 h-5" /> Encryption: Level 7 Active
                      </span>
                    </div>

                    <div className="space-y-6">
                      <div className="flex items-center justify-between p-2 border-b border-white/10">
                        <div className="flex items-center gap-3">
                          <Globe className="w-4 h-4 text-[#6366F1]/50" />
                          <div className="flex flex-col">
                            <span className="text-[10px] text-[#F8FAFC] font-bold">Dubai, UAE</span>
                            <span className="text-[9px] text-[#EEF2FF]/50 font-mono">Chrome / macOS v14.2</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                           <span className="text-[8px] text-[#6366F1] font-bold uppercase">Current</span>
                           <span className="w-2 h-2 rounded-full bg-[#6366F1] shadow-lg"></span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between p-2 border-b border-white/10 opacity-60">
                        <div className="flex items-center gap-3">
                          <Zap className="w-4 h-4 text-[#6366F1]/50" />
                          <div className="flex flex-col">
                            <span className="text-[10px] text-[#F8FAFC]">Riyadh, KSA</span>
                            <span className="text-[9px] text-[#EEF2FF]/50 font-mono">Mobile App / iOS</span>
                          </div>
                        </div>
                        <span className="w-2 h-2 rounded-full bg-white/20"></span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-8 pt-6 border-t border-white/10 space-y-3">
                    <button className="w-full py-3 bg-white/10 border border-white/20 rounded text-[10px] uppercase font-bold tracking-[.2em] hover:bg-white/20 transition-all text-[#EEF2FF]/80">
                      Audit Access Logs
                    </button>
                    <button className="w-full py-3 bg-[#6366F1]/10 border border-[#6366F1]/30 rounded text-[10px] uppercase font-bold tracking-[.2em] hover:bg-[#6366F1]/20 transition-all text-[#6366F1]">
                      Terminate All Sessions
                    </button>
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
