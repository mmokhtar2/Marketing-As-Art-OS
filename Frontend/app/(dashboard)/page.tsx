'use client';

import React from "react";
import Sidebar from "@/components/Sidebar";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen w-full bg-maa-bg text-white flex overflow-hidden">
      {/* 1. NAVIGATION LAYER (Top Level) */}
      <div className="relative z-30">
        <Sidebar />
      </div>

      {/* 2. CONTENT VIEWPORT (Clear of hardcoded backgrounds) */}
      <div className="flex-1 relative z-20 flex flex-col h-screen overflow-hidden">
        <main className="flex-1 overflow-y-auto custom-scrollbar p-8">
          <div className="w-full max-w-[1600px] mx-auto">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}