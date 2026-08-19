'use client';

import React from "react";
import Sidebar from "@/components/Sidebar";
import EntitlementsProvider from "@/components/entitlements/EntitlementsProvider";
import BrandContextProvider from "@/components/brand/BrandContextProvider";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <EntitlementsProvider>
    <BrandContextProvider>
    <div className="relative min-h-screen w-full bg-maa-bg text-white flex overflow-hidden">

      {/* Sidebar */}
      <div className="relative z-30">
        <Sidebar />
      </div>

      {/* Content area — fixed height, no scroll here */}
      <div className="flex-1 relative z-20 flex flex-col h-screen overflow-hidden">
        {/*
          KEY CHANGE:
          Old → overflow-y-auto  ← this div scrolled, fighting the chat page's own scroll
          New → overflow-hidden + flex flex-col h-full
                Each page now owns its own scroll via overflow-y-auto on its
                message list only (with min-h-0 to prevent flex blowout).
        */}
        <main className="flex-1 overflow-hidden flex flex-col h-full p-0">
          {children}
        </main>
      </div>

    </div>
    </BrandContextProvider>
    </EntitlementsProvider>
  );
}