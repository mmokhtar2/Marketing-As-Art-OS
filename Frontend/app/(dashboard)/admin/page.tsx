'use client';

import React from 'react';
import { Users, Server, Key, ShieldCheck, Cpu, Database, ChevronRight } from 'lucide-react';

export default function AdminPanel() {
  const stats = [
    { label: 'Active Users', val: '1,284', icon: Users, color: 'text-blue-400' },
    { label: 'API Calls', val: '84.2M', icon: Cpu, color: 'text-purple-400' },
    { label: 'DB Latency', val: '12ms', icon: Database, color: 'text-emerald-400' },
    { label: 'Active Keys', val: '42', icon: Key, color: 'text-amber-400' },
  ];

  return (
    <div className="relative w-full min-h-screen flex flex-col p-8 gap-8 overflow-hidden bg-black text-white">
      {/* BACKGROUND */}
      <div 
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-30"
        style={{ backgroundImage: "url('/assets/admin.jpg')" }}
      />

      <div className="relative z-10 flex flex-col w-full max-w-[1800px] mx-auto gap-8">
        {/* HEADER */}
        <div className="flex justify-between items-end border-b border-white/10 pb-6">
          <div>
            <h1 className="text-4xl font-black tracking-widest uppercase italic">Admin Nexus</h1>
            <p className="text-blue-400 font-mono text-[10px] mt-2 tracking-[0.3em] uppercase">Core System Governance Layer</p>
          </div>
          <div className="flex items-center gap-3 px-4 py-2 bg-emerald-500/10 border border-emerald-500/30 rounded-full text-emerald-400">
            <ShieldCheck size={14} />
            <span className="text-[10px] font-black uppercase tracking-widest">Root Access Authenticated</span>
          </div>
        </div>

        {/* SYSTEM STATUS GRID */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {stats.map((stat, i) => (
            <div key={i} className="bg-white/[0.03] backdrop-blur-3xl border border-white/10 rounded-3xl p-6 hover:bg-white/[0.05] transition-all">
              <div className="flex justify-between items-start mb-4">
                 <div className={`p-2 rounded-xl bg-white/5 ${stat.color}`}><stat.icon size={18}/></div>
                 <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shadow-[0_0_10px_rgba(16,185,129,0.5)]" />
              </div>
              <p className="text-[10px] text-white/40 uppercase tracking-widest mb-1">{stat.label}</p>
              <p className="text-3xl font-black italic">{stat.val}</p>
            </div>
          ))}
        </div>

        {/* USER MANAGEMENT TABLE */}
        <div className="bg-white/[0.02] backdrop-blur-2xl border border-white/10 rounded-[2.5rem] overflow-hidden">
          <div className="p-8 border-b border-white/5 flex justify-between items-center">
            <h3 className="text-sm font-black uppercase tracking-widest flex items-center gap-2"><Server size={16}/> User Entitlements</h3>
            <button className="text-[10px] font-black uppercase tracking-widest text-blue-400 hover:underline">View All Users</button>
          </div>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-white/5 text-[10px] uppercase tracking-widest text-white/40">
                <th className="p-6 font-black">Identity</th>
                <th className="p-6 font-black">Access Level</th>
                <th className="p-6 font-black">Join Date</th>
                <th className="p-6 font-black">API Status</th>
                <th className="p-6 text-right font-black">Actions</th>
              </tr>
            </thead>
            <tbody className="text-xs font-mono">
              {[
                { name: 'Alpha_User_01', level: 'The One', date: 'Jan 12, 2026', status: 'Active' },
                { name: 'Beta_Growth_04', level: 'The Effective', date: 'Feb 02, 2026', status: 'Active' },
                { name: 'Creator_X_99', level: 'The Confident', date: 'Mar 15, 2026', status: 'Active' },
                { name: 'Dev_Root', level: 'System Admin', date: 'Launch', status: 'Active' },
              ].map((user, i) => (
                <tr key={i} className="border-t border-white/5 hover:bg-white/[0.02] transition-colors group">
                  <td className="p-6 font-black text-white">{user.name}</td>
                  <td className="p-6">
                    <span className={`px-3 py-1 rounded-full text-[9px] font-black uppercase ${
                      user.level === 'The One' ? 'bg-amber-500/10 text-amber-500 border border-amber-500/20' : 'bg-white/5 text-white/60 border border-white/10'
                    }`}>
                      {user.level}
                    </span>
                  </td>
                  <td className="p-6 text-white/40">{user.date}</td>
                  <td className="p-6 text-emerald-400">{user.status}</td>
                  <td className="p-6 text-right">
                    <button className="p-2 hover:bg-white/10 rounded-lg transition-colors"><ChevronRight size={14}/></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}