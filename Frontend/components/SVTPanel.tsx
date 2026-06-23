'use client';

import React from 'react';

export default function MAAWrapper({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-black text-white selection:bg-[#FFB800]/30 font-sans antialiased">
      {/* Global Background Elements */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-[-10%] right-[-10%] w-[50%] h-[50%] bg-[#FFB800]/5 blur-[120px] rounded-full" />
        <div className="absolute bottom-[-10%] left-[-10%] w-[40%] h-[40%] bg-white/5 blur-[100px] rounded-full" />
      </div>
      
      <div className="relative z-10">
        {children}
      </div>
    </div>
  );
}