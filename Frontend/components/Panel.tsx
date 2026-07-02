"use client";
import React from "react";

export default function Panel({ children, className = "", title }: { children: React.ReactNode, className?: string, title?: string }) {
  return (
    <div className={`glass-panel p-5 flex flex-col transition-all duration-300 hover:border-white/10 ${className}`}>
      {title && (
        <div className="flex items-center gap-3 mb-4 pb-3 border-b border-white/5">
          {/* Optional glowing dot next to title, common in the design */}
          <div className="w-1.5 h-1.5 rounded-full bg-blue-500 shadow-[0_0_10px_rgba(59,130,246,0.8)]" />
          <h3 className="text-[13px] font-neural font-bold text-white tracking-wide">
            {title}
          </h3>
        </div>
      )}
      <div className="flex-1 w-full relative z-10">
        {children}
      </div>
    </div>
  );
}