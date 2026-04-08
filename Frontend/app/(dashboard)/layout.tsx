'use client';

import React from "react";

// Temporary inline Sidebar (safe fallback)
const Sidebar = () => (
  <div className="w-72 bg-black/90 border-r border-white/10 h-full overflow-y-auto flex-shrink-0 p-6">
    <div className="text-emerald-500 font-black text-2xl tracking-tighter mb-12">MAA</div>
    <div className="space-y-8 text-sm">
      <div className="text-white/60 font-medium">DASHBOARD</div>
      <div className="text-white font-medium">The War Room</div>
      <div className="text-white/60 font-medium">Strategy Engine</div>
      <div className="text-white/60 font-medium">Intelligence</div>
      <div className="text-white/60 font-medium">Content Calendar</div>
      <div className="text-white/60 font-medium">Funnel</div>
    </div>
  </div>
);

export default function DashboardLayout({ 
  children 
}: { 
  children: React.ReactNode 
}) {
  return (
    <div className="flex h-screen w-full overflow-hidden bg-transparent">
      {/* Sidebar */}
      <Sidebar />

      {/* Main Content Area */}
      <div className="flex flex-col flex-1 min-w-0 relative h-full overflow-hidden">
        <main className="flex-1 overflow-y-auto custom-scrollbar flex items-center justify-center p-6">
          {/* Global zoom effect for cinematic look */}
          <div className="w-full h-full scale-[0.9] origin-center max-w-[1800px] mx-auto">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}