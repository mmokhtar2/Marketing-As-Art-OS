"use client";
import React, { useState } from "react";
import { Rocket, ShieldCheck, Zap, Loader2 } from "lucide-react";

export default function AutomationPage() {
  const [status, setStatus] = useState("READY");

  const initiateLaunch = () => {
    setStatus("LAUNCHING");
    setTimeout(() => setStatus("LIVE"), 3000);
  };

  return (
    <div className="h-full flex flex-col items-center justify-center space-y-20">
      
      {/* CENTER LAUNCH BUTTON */}
      <div className="relative group">
        <div className={`absolute -inset-10 bg-[#f59e0b] rounded-full blur-3xl opacity-20 transition-all duration-1000 ${status === 'LAUNCHING' ? 'animate-pulse opacity-60' : 'group-hover:opacity-40'}`} />
        
        <button 
          onClick={initiateLaunch}
          disabled={status !== "READY"}
          className={`relative w-80 h-80 rounded-full border-2 border-white/10 flex flex-col items-center justify-center transition-all duration-500 overflow-hidden ${status === 'READY' ? 'hover:border-[#f59e0b] hover:scale-105' : ''}`}
        >
          {status === "READY" && (
            <>
              <Rocket className="text-[#f59e0b] mb-4" size={64} />
              <span className="text-xl font-black italic uppercase tracking-[0.3em]">Launch</span>
            </>
          )}
          {status === "LAUNCHING" && <Loader2 className="text-[#f59e0b] animate-spin" size={64} />}
          {status === "LIVE" && <ShieldCheck className="text-emerald-500" size={64} />}
        </button>
      </div>

      {/* STATUS CARDS */}
      <div className="grid grid-cols-3 gap-8 w-full max-w-6xl">
        {[
          { label: "Neural Validation", value: status === "LIVE" ? "Passed" : "Standby", color: "emerald-500" },
          { label: "Market Sync", value: "Verified", color: "sky-500" },
          { label: "API Handshake", value: "0 ms Delay", color: "f59e0b" }
        ].map((stat, i) => (
          <div key={i} className="bg-black/60 border border-white/10 p-10 rounded-[2.5rem] backdrop-blur-3xl text-center">
             <p className="text-[10px] font-black uppercase text-white/20 tracking-[0.5em] mb-2">{stat.label}</p>
             <p className={`text-2xl font-black italic uppercase text-${stat.color}`}>{stat.value}</p>
          </div>
        ))}
      </div>

    </div>
  );
}