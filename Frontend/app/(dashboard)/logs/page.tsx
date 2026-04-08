'use client';

import { motion } from 'framer-motion';
import React from 'react';

export default function Logs() {
  return (
    <div className="min-h-screen w-full bg-black relative overflow-hidden">
      {/* Background Image */}
      <div 
        className="fixed inset-0 bg-cover bg-center bg-no-repeat opacity-40"
        style={{ backgroundImage: `url('/assets/logs.jpg')` }}
      />

      {/* Content Container */}
      <div className="relative z-10 p-8 min-h-screen flex items-center justify-center">
        <motion.div 
          initial={{ opacity: 0, y: 30 }} 
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="w-full max-w-5xl space-y-8"
        >
          <div className="text-center">
            <h1 className="text-5xl md:text-6xl font-black tracking-widest text-white">
              MISSION LOGS
            </h1>
            <p className="text-white/60 mt-3 text-lg">Neural Core Activity • Live Feed</p>
          </div>

          {/* Log Feed */}
          <div className="bg-black/80 border border-white/10 rounded-2xl p-8 backdrop-blur-xl min-h-[520px] font-mono text-sm overflow-hidden">
            <div className="flex items-center gap-3 mb-8 text-emerald-400">
              <div className="w-3 h-3 bg-emerald-500 rounded-full animate-pulse" />
              <span className="uppercase tracking-[2px] text-xs">NEURAL OS ONLINE • REAL-TIME</span>
            </div>

            <div className="space-y-6 text-white/90">
              <div className="pl-5 border-l-2 border-emerald-500">
                <span className="text-emerald-500">[14:22:09]</span> Strategy Engine initialized for TikTok campaign optimization
              </div>
              <div className="pl-5 border-l-2 border-emerald-500">
                <span className="text-emerald-500">[14:22:15]</span> Detected competitor B reducing Google Ads spend on "Premium Wellness"
              </div>
              <div className="pl-5 border-l-2 border-amber-500">
                <span className="text-amber-500">[14:23:02]</span> WARNING: Checkout funnel leak detected — 82% drop-off at payment stage
              </div>
              <div className="pl-5 border-l-2 border-emerald-500">
                <span className="text-emerald-500">[14:23:45]</span> Recommendation: Reallocate $2,000 from Facebook to TikTok ads
              </div>
              <div className="pl-5 border-l-2 border-white/30 opacity-70">
                <span className="text-white/50">[14:24:10]</span> A/B Test Variant A deployed on landing page hero section
              </div>
              <div className="pl-5 border-l-2 border-emerald-500">
                <span className="text-emerald-500">[14:24:55]</span> Content calendar synced with Brand DNA parameters
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
}