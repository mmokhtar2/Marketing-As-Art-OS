'use client';

import { EmptyState } from '@/components/maa/FigureNote';
import React from 'react';
import { Rocket, Zap, TrendingUp, Activity, Target, Menu } from 'lucide-react';

// Simple component replacements to avoid external imports
const Sidebar = () => (
  <div className="w-20 bg-white/10 backdrop-blur-[2px] border-r border-white/20 flex flex-col items-center py-8 gap-6 justify-start pt-32">
    <div className="w-10 h-10 rounded-xl bg-[#8B5CF6]/20 flex items-center justify-center border border-[#8B5CF6]/40">
      <Rocket size={20} className="text-[#8B5CF6]" />
    </div>
    <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center border border-white/20">
      <Target size={20} className="text-[#E0E7FF]/60" />
    </div>
    <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center border border-white/20">
      <Zap size={20} className="text-[#E0E7FF]/60" />
    </div>
    <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center border border-white/20">
      <Activity size={20} className="text-[#E0E7FF]/60" />
    </div>
  </div>
);

const Panel = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => (
  <div className={`bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-4 ${className}`}>
    {children}
  </div>
);

const MetricCard = ({ label, value, trend, color }: { label: string; value: string; trend: string; color: string }) => (
  <div className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-5">
    <p className="text-[10px] font-black text-[#E0E7FF]/60 uppercase tracking-widest">{label}</p>
    <p className="text-3xl font-black text-[#F8FAFC] mt-2">{value}</p>
    <p className={`text-[10px] font-bold mt-1 ${color === 'emerald' ? 'text-[#8B5CF6]' : 'text-[#C7D2FE]'}`}>{trend}</p>
  </div>
);

const ExecuteButton = () => (
  <button className="px-6 py-2 bg-[#8B5CF6] text-white text-[10px] font-black uppercase tracking-widest rounded-full hover:bg-[#7C3AED] transition-all shadow-lg">
    Execute
  </button>
);

const TrafficMix = () => (
  <div className="flex items-center gap-2">
    <div className="w-2 h-2 rounded-full bg-white/20" />
    <span className="text-[10px] font-mono text-[#E0E7FF]/60">Nothing here yet</span>
  </div>
);

const Card = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="bg-white/10 backdrop-blur-[2px] border border-white/20 rounded-2xl p-6">
    <h3 className="text-[11px] font-black text-[#8B5CF6] uppercase tracking-widest mb-4">{title}</h3>
    {children}
  </div>
);

// Truthfulness fix (2026-08-16): this page previously claimed "LIVE • 47
// CAMPAIGNS", displayed a fabricated campaign ("Summer Surge 2026", ROAS
// 4.8x, $127k spent, LIVE badge), fabricated KPI cards (28 ad sets, $184k
// spend, 4.82x ROAS with fake trend %), a fabricated "98.7% Optimization
// Confidence" score, and a fake "NEURAL CORE v1.02 ONLINE" status — none
// backed by any query. The page's own source contained the comment "Your
// live campaign table will go here... drop CampaignList later," confirming
// it was left as an unfinished scaffold. The real, backend-wired campaign
// execution surface is /campaigns (24 real backend references). This page
// is a duplicate placeholder, not a second production surface.
const EXECUTION_CONNECTED = false;

export default function ExecutionPage() {
  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Pattern-Logic', sans-serif",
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
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/19.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Main Layout */}
      <div className="relative z-10 flex h-full">
        {/* 1. MAIN LEFT SIDEBAR - Items positioned lower */}
        <Sidebar />

        {/* 2. SECONDARY EXECUTION SIDEBAR - Minimum Blur with content starting lower */}
        <div className="w-72 border-r border-white/20 bg-white/10 backdrop-blur-[2px] flex flex-col">
          <div className="p-6 border-b border-white/20 mt-24">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 bg-gradient-to-br from-[#8B5CF6] to-[#4338CA] rounded-2xl flex items-center justify-center text-white text-2xl shadow-lg">
                🚀
              </div>
              <div>
                <h2 className="text-3xl font-black tracking-tighter text-[#F8FAFC]">EXECUTION</h2>
                <p className="text-xs text-[#8B5CF6] font-mono tracking-widest"><EmptyState message="Your campaigns are managed in one place." href="/campaigns" action="Open Campaigns" /></p>
              </div>
            </div>
          </div>

          <div className="flex-1 p-5 space-y-8 overflow-y-auto">
            {/* Active Campaigns */}
            <div>
              <div className="text-[#8B5CF6] text-xs font-black tracking-[1px] mb-4">ACTIVE CAMPAIGNS</div>
              <div className="space-y-3">
                <div className="bg-white/5 border border-white/10 p-4 rounded-2xl text-xs text-[#E0E7FF]/40">
                  <EmptyState message="Your campaigns are managed in one place." href="/campaigns" action="Open Campaigns" />
                </div>
              </div>
            </div>

            {/* Quick Tools */}
            <div>
              <div className="text-[#8B5CF6] text-xs font-black tracking-[1px] mb-4">EXECUTION TOOLS</div>
              <div className="grid grid-cols-2 gap-3">
                <Panel className="text-center hover:border-[#8B5CF6]/40 cursor-pointer">
                  <Target size={28} className="mx-auto mb-2 text-[#8B5CF6]" />
                  <div className="text-sm font-bold text-[#F8FAFC]">Ad Sets</div>
                </Panel>
                <Panel className="text-center hover:border-[#8B5CF6]/40 cursor-pointer">
                  <Zap size={28} className="mx-auto mb-2 text-[#8B5CF6]" />
                  <div className="text-sm font-bold text-[#F8FAFC]">Launch Pad</div>
                </Panel>
              </div>
            </div>

            {/* Root Controls */}
            <Card title="ROOT EXECUTION CONTROLS">
              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between hover:bg-white/10 p-3 rounded-xl cursor-pointer transition-all">
                  <span className="flex items-center gap-2 text-[#E0E7FF]/80"><Activity size={16} /> Force Sync All</span>
                </div>
                <div className="flex items-center justify-between hover:bg-white/10 p-3 rounded-xl cursor-pointer transition-all">
                  <span className="flex items-center gap-2 text-[#E0E7FF]/80"><TrendingUp size={16} /> Real-time ROAS Monitor</span>
                </div>
              </div>
            </Card>
          </div>

          <div className="p-4 border-t border-white/20 text-[10px] font-mono text-[#E0E7FF]/50 flex justify-between">
            <span>NEURAL CORE v1.02</span>
            <span className="flex items-center gap-1.5">
              <div className="w-2 h-2 bg-white/20 rounded-full" />
              Nothing here yet
            </span>
          </div>
        </div>

        {/* 3. MAIN CONTENT AREA */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Header */}
          <div className="h-20 border-b border-white/20 px-8 flex items-center justify-between bg-white/10 backdrop-blur-[2px]">
            <div>
              <h1 className="text-4xl font-black tracking-tighter text-[#F8FAFC] flex items-center gap-4">
                EXECUTION HUB <span className="text-[#8B5CF6] text-5xl">🚀</span>
              </h1>
              <p className="text-[#E0E7FF]/60 text-sm">Live deployment • Real-time campaign orchestration</p>
            </div>

            <div className="flex items-center gap-6">
              <TrafficMix />
              <ExecuteButton />
            </div>
          </div>

          {/* Content Grid */}
          <div className="flex-1 p-8 overflow-auto">
            <div className="grid grid-cols-12 gap-6">
              {/* KPI Cards */}
              <div className="col-span-12 lg:col-span-8 grid grid-cols-3 gap-4">
                <MetricCard label="ACTIVE AD SETS" value="Nothing here yet" trend="" color="rose" />
                <MetricCard label="TOTAL SPEND" value="Nothing here yet" trend="" color="rose" />
                <MetricCard label="AVG ROAS" value="Nothing here yet" trend="" color="rose" />
              </div>

              {/* Brain Status / Intelligence */}
              <div className="col-span-12 lg:col-span-4">
                <Panel className="text-center">
                  <div className="text-center py-6">
                    <div className="inline-flex items-center gap-3 text-4xl font-black text-white/30 tracking-tighter">
                      Nothing here yet
                    </div>
                    <p className="text-xs text-[#E0E7FF]/60 uppercase tracking-widest mt-1">Optimization Confidence</p>
                  </div>
                </Panel>
              </div>

              {/* Main Campaign Area */}
              <div className="col-span-12">
                <Card title="CAMPAIGN STREAM">
                  <div className="bg-white/5 border border-white/15 rounded-2xl p-6 h-96 flex items-center justify-center text-[#E0E7FF]/50 text-sm font-mono">
                    <EmptyState message="Create and manage campaigns here." href="/campaigns" action="Open Campaigns" />
                  </div>
                </Card>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}