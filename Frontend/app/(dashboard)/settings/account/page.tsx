'use client';

import React from 'react';
import { Menu } from 'lucide-react';
import { motion } from 'framer-motion';

export default function Account() {
  return (
    <div
      className="fixed inset-0 h-screen w-full overflow-hidden bg-transparent"
      style={{ 
        fontFamily: "'Danger-Close', sans-serif",
        transform: 'scale(0.78)',
        transformOrigin: 'top left',
        width: 'calc(100% / 0.78)',
        height: 'calc(100% / 0.78)'
      }}
    >
      {/* Background - Full frame cover */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/23.jpg')",
          backgroundSize: 'cover',
        }}
      />

      {/* Sidebar Placeholder - Left Side */}
      <div className="absolute left-0 top-0 bottom-0 w-20 z-20 flex flex-col items-center justify-center gap-8">
        <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-[2px] border border-white/20 flex items-center justify-center">
          <Menu size={20} className="text-[#EF4444]" />
        </div>
      </div>

      {/* Centered Content */}
      <div className="absolute inset-0 z-10 flex items-center justify-center">
        <div className="relative z-10 p-8 w-full max-w-4xl">
          <motion.div 
            initial={{ opacity: 0, x: -30 }} 
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6 }}
            className="space-y-6 text-center"
          >
            <h1 className="text-5xl md:text-6xl font-black tracking-widest text-[#FFFFFF]">
              ACCOUNT
            </h1>
            <p className="text-[#FECACA]/70 text-lg max-w-md mx-auto">
              Manage your profile, subscription, and neural preferences.
            </p>
          </motion.div>
        </div>
      </div>
    </div>
  );
}