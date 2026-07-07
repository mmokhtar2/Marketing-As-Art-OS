'use client';

import React from 'react';
import { Users, Server, Key, ShieldCheck, Cpu, Database, ChevronRight } from 'lucide-react';

export default function AdminPanel() {
  const stats = [
    { label: 'Active Users', val: '1,284', icon: Users, color: 'text-[#00D1FF]' },
    { label: 'API Calls', val: '84.2M', icon: Cpu, color: 'text-[#E0F7FA]' },
    { label: 'DB Latency', val: '12ms', icon: Database, color: 'text-[#F8FAFC]' },
    { label: 'Active Keys', val: '42', icon: Key, color: 'text-[#01579B]' },
  ];

  return (
    <div 
      className="relative w-full min-h-screen flex flex-col justify-center items-center p-6 md:p-12 gap-8 overflow-x-hidden bg-transparent text-[#F8FAFC]"
      style={{ fontFamily: "'Electric-Blue', sans-serif" }}
    >
      {/* BACKGROUND */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{ 
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/15.jpg')",
          backgroundAttachment: 'fixed' 
        }}
      />

      <div className="relative z-10 flex flex-col w-full max-w-[1400px] mx-auto gap-10">
        
        {/* HEADER - Shadowed for Legibility */}
        <div className="flex justify-between items-end border-b-2 border-[#00D1FF]/40 pb-8 drop-shadow-2xl">
          <div>
            <h1 className="text-5xl md:text-6xl font-black tracking-tighter uppercase italic drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)]">
              Admin Nexus
            </h1>
            <p className="text-[#00D1FF] font-mono text-sm mt-3 tracking-[0.4em] uppercase font-bold drop-shadow-md">
              Core System Governance Layer
            </p>
          </div>
          <div className="flex items-center gap-3 px-6 py-3 bg-black/40 border-2 border-[#00D1FF] rounded-full text-[#00D1FF] backdrop-blur-sm">
            <ShieldCheck size={20} />
            <span className="text-xs font-black uppercase tracking-widest">Root Access Authenticated</span>
          </div>
        </div>

        {/* SYSTEM STATUS GRID - Semi-transparent Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {stats.map((stat, i) => (
            <div key={i} className="bg-black/40 border-2 border-[#F8FAFC]/20 rounded-3xl p-8 hover:border-[#00D1FF]/60 transition-all backdrop-blur-[2px]">
              <div className="flex justify-between items-start mb-6">
                 <div className={`p-3 rounded-2xl bg-[#F8FAFC]/10 ${stat.color}`}><stat.icon size={24}/></div>
                 <div className="w-3 h-3 rounded-full bg-[#00D1FF] animate-pulse shadow-[0_0_15px_#00D1FF]" />
              </div>
              <p className="text-xs text-[#E0F7FA] uppercase tracking-[0.2em] mb-2 font-bold">{stat.label}</p>
              <p className="text-4xl font-black italic text-white drop-shadow-md">{stat.val}</p>
            </div>
          ))}
        </div>

        {/* USER MANAGEMENT TABLE - Darker Overlay for Text Clarity */}
        <div className="bg-black/50 border-2 border-[#F8FAFC]/20 rounded-[2.5rem] overflow-hidden backdrop-blur-[3px]">
          <div className="p-8 border-b-2 border-[#F8FAFC]/10 flex justify-between items-center bg-white/5">
            <h3 className="text-lg font-black uppercase tracking-widest flex items-center gap-3">
              <Server size={22} className="text-[#00D1FF]"/> User Entitlements
            </h3>
            <button className="text-xs font-black uppercase tracking-widest text-[#00D1FF] hover:text-white transition-colors">
              View All Users
            </button>
          </div>
          
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#01579B]/30 text-xs uppercase tracking-widest text-[#E0F7FA]">
                  <th className="p-6 font-black">Identity</th>
                  <th className="p-6 font-black">Access Level</th>
                  <th className="p-6 font-black">Join Date</th>
                  <th className="p-6 font-black">API Status</th>
                  <th className="p-6 text-right font-black">Actions</th>
                </tr>
              </thead>
              <tbody className="text-sm font-bold">
                {[
                  { name: 'Alpha_User_01', level: 'The One', date: 'Jan 12, 2026', status: 'Active' },
                  { name: 'Beta_Growth_04', level: 'The Effective', date: 'Feb 02, 2026', status: 'Active' },
                  { name: 'Creator_X_99', level: 'The Confident', date: 'Mar 15, 2026', status: 'Active' },
                  { name: 'Dev_Root', level: 'System Admin', date: 'Launch', status: 'Active' },
                ].map((user, i) => (
                  <tr key={i} className="border-t border-[#F8FAFC]/10 hover:bg-[#00D1FF]/10 transition-colors">
                    <td className="p-6 font-black text-white text-base">{user.name}</td>
                    <td className="p-6">
                      <span className={`px-4 py-1.5 rounded-full text-[10px] font-black uppercase border-2 ${
                        user.level === 'The One' 
                          ? 'bg-[#00D1FF] text-black border-[#00D1FF]' 
                          : 'bg-transparent text-white border-white/40'
                      }`}>
                        {user.level}
                      </span>
                    </td>
                    <td className="p-6 text-[#E0F7FA]/80">{user.date}</td>
                    <td className="p-6 text-[#00D1FF] font-black">{user.status}</td>
                    <td className="p-6 text-right">
                      <button className="p-3 bg-white/10 hover:bg-[#00D1FF] hover:text-black rounded-xl transition-all">
                        <ChevronRight size={18}/>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
} 