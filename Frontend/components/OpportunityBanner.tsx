'use client';
import React, { useState } from 'react';

export default function OpportunityBanner() {
  const [isDeploying, setIsDeploying] = useState(false);

  const handleDeploy = async () => {
    setIsDeploying(true);
    // Artificial delay to simulate "Neural Deployment"
    setTimeout(() => {
      setIsDeploying(false);
      alert("DEPLOYMENT_SUCCESS: Campaign #AD-490 is now live with 12.5% ROAS lift.");
    }, 2000);
  };

  return (
    <div className="w-full bg-slate-900/50 border border-white/5 rounded-2xl p-4 flex items-center justify-between backdrop-blur-md">
      <div className="flex items-center gap-4">
        <div className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
        <div>
          <p className="text-[10px] text-blue-500 font-black uppercase tracking-[0.2em]">Immediate Opportunity</p>
          <p className="text-xs text-white font-bold">Scale Campaign #AD-490 for 12.5% expected ROAS lift</p>
        </div>
      </div>
      <button 
        onClick={handleDeploy}
        disabled={isDeploying}
        className="bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-black uppercase px-6 py-2 rounded-lg transition-all shadow-[0_0_15px_rgba(37,99,235,0.3)]"
      >
        {isDeploying ? 'DEPLOYING...' : 'DEPLOY NOW'}
      </button>
    </div>
  );
}