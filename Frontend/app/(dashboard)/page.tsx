'use client';

import PageWrapper from '@/components/PageWrapper';
import { motion } from 'framer-motion';
// FIXED: Aliased Settings to SettingsIcon to stop the infinite loop crash
import { Settings as SettingsIcon, User, Link as LinkIcon, Bell, Shield, Activity } from 'lucide-react';

export default function Settings() {
  return (
    <PageWrapper bg="/assets/settings.jpg">
      <div className="max-w-6xl mx-auto pt-12">
        {/* Header */}
        <motion.div
          initial={{ y: -40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.8, ease: "easeOut" }}
          className="flex justify-between items-center mb-12"
        >
          <h1 className="text-5xl font-black tracking-[0.6em] uppercase text-white">
            SYSTEM CONFIG
          </h1>
          <motion.div
            animate={{ rotate: 360 }}
            transition={{ duration: 30, repeat: Infinity, ease: "linear" }}
            className="w-12 h-12 border border-[#FFB800]/30 rounded-2xl flex items-center justify-center"
          >
            <Activity className="text-[#FFB800]" size={28} />
          </motion.div>
        </motion.div>

        {/* Content Area */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Sidebar */}
          <motion.div
            initial={{ x: -50, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            transition={{ delay: 0.2 }}
            className="lg:col-span-3 space-y-2"
          >
            {[
              { icon: User, label: "Account" },
              { icon: LinkIcon, label: "Integrations" },
              { icon: Bell, label: "Notifications" },
              { icon: Shield, label: "Security" },
              { icon: SettingsIcon, label: "API Health" }, // FIXED: Using SettingsIcon here
            ].map((item, i) => (
              <motion.button
                key={i}
                whileHover={{ scale: 1.03, x: 8 }}
                whileTap={{ scale: 0.97 }}
                className="w-full flex items-center gap-4 px-6 py-5 rounded-3xl bg-black/40 backdrop-blur-xl border border-white/10 hover:border-[#FFB800]/40 text-left group"
              >
                <item.icon className="w-5 h-5 text-gray-400 group-hover:text-[#FFB800] transition-colors" />
                <span className="font-medium text-white">{item.label}</span>
              </motion.button>
            ))}
          </motion.div>

          {/* Main Content */}
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4 }}
            className="lg:col-span-9"
          >
            <div className="neural-panel p-8 rounded-3xl bg-black/40 backdrop-blur-xl border border-white/10 min-h-[400px]">
              <p className="text-white/60 text-center py-20">
                Main settings content will go here (Account, Integrations, etc.)
              </p>
            </div>
          </motion.div>
        </div>
      </div>
    </PageWrapper>
  );
}