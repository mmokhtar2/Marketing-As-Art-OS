// app/(dashboard)/layout.tsx
'use client';

import React, { useEffect, useRef } from 'react';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    // ... paste your improved particle canvas code from previous response here ...
    // (the one with 280 particles, better visibility, etc.)
  }, []);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-black text-white">
      {/* Background Image */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center"
        style={{ backgroundImage: "url('/assets/11.jpg')" }}
      />

      {/* Dark Overlay */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/80 via-black/60 to-black/90 z-10" />

      {/* Particle Canvas */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 z-20 pointer-events-none"
        style={{ mixBlendMode: 'screen', opacity: 0.75 }}
      />

      {/* Main Layout Content */}
      <div className="relative z-30 h-full w-full flex">
        {/* Sidebar + Main Content - your existing sidebar code */}
        {/* ... paste your sidebar + header here ... */}
        <main className="flex-1 overflow-auto">
          {children}
        </main>
      </div>
    </div>
  );
}