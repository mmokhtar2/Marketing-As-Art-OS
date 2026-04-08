'use client';

import { motion } from 'framer-motion';

export default function Account() {
  return (
    <div className="min-h-screen w-full bg-black relative overflow-hidden">
      {/* Background Image */}
      <div 
        className="fixed inset-0 bg-cover bg-center bg-no-repeat opacity-40"
        style={{ backgroundImage: `url('/assets/account.jpg')` }}
      />

      {/* Content */}
      <div className="relative z-10 p-8 min-h-screen flex items-center justify-center">
        <motion.div 
          initial={{ opacity: 0, x: -30 }} 
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.6 }}
          className="space-y-8 text-center"
        >
          <h1 className="text-5xl md:text-6xl font-black tracking-widest text-white">
            ACCOUNT
          </h1>
          
          <p className="text-white/60 text-lg max-w-md mx-auto">
            Manage your profile, subscription, and neural preferences.
          </p>
        </motion.div>
      </div>
    </div>
  );
}