'use client';

import React from "react";
import Sidebar from "@/components/Sidebar";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen w-full bg-black text-white flex overflow-hidden">
      
      {/* Sidebar - Shows on all dashboard pages */}
      <div className="relative z-30">
        <Sidebar />
      </div>

      {/* Content Area */}
      <div className="flex-1 relative z-20 flex flex-col h-screen overflow-hidden">
        <main className="flex-1 overflow-y-auto overflow-x-hidden p-0">
          {/* ✅ This {children} is what makes every page different! */}
          {children} 
        </main>
      </div>
    </div>
  );
}