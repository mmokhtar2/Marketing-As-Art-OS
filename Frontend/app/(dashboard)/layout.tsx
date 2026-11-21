'use client';

import React from "react";
import Sidebar from "@/components/Sidebar";
import EntitlementsProvider from "@/components/entitlements/EntitlementsProvider";
import BrandContextProvider from "@/components/brand/BrandContextProvider";
import AccessBanner from "@/components/entitlements/AccessBanner";
import MfaGate from "@/components/MfaGate";
import ReviewGate from "@/components/ReviewGate";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <MfaGate>
    <ReviewGate>
    <EntitlementsProvider>
    <BrandContextProvider>
    <div className="relative h-screen w-full bg-maa-bg text-white flex flex-col md:flex-row overflow-hidden">

      {/* Sidebar — on mobile this wrapper only ever holds the collapsed
          top bar (the desktop <aside> is display:none below md), so its
          height on mobile is just the top bar's height; on desktop it's
          the full-height w-72 column, exactly as before. */}
      <div className="relative z-30 shrink-0">
        <Sidebar />
      </div>

      {/* Content area — fills whatever height remains under the mobile
          top bar (flex-1 + min-h-0 on a flex-col parent); on desktop the
          flex-row parent gives it the full h-screen. No scroll here —
          each page owns its own scroll via overflow-y-auto internally. */}
      <div className="flex-1 min-w-0 min-h-0 relative z-20 flex flex-col overflow-hidden">
        {/*
          KEY CHANGE:
          Old → overflow-y-auto  ← this div scrolled, fighting the chat page's own scroll
          New → overflow-hidden + flex flex-col h-full
                Each page now owns its own scroll via overflow-y-auto on its
                message list only (with min-h-0 to prevent flex blowout).
        */}
        {/* Plan state + plan refusals from the server (see AccessBanner). */}
        <AccessBanner />
        <main className="flex-1 min-h-0 overflow-hidden flex flex-col p-0">
          {children}
        </main>
      </div>

    </div>
    </BrandContextProvider>
    </EntitlementsProvider>
    </ReviewGate>
    </MfaGate>
  );
}