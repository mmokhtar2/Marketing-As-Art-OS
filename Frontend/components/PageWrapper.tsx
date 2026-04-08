'use client';
import React from 'react';
import { motion } from 'framer-motion';

interface PageWrapperProps {
  children: React.ReactNode;
  className?: string;
  bg?: string;
}

export default function PageWrapper({ children, className, bg }: PageWrapperProps) {
  return (
    <div className="relative min-h-screen w-full bg-black overflow-hidden">
      
      {/* 1. BACKGROUND LAYER - Forced to z-0 */}
      {bg && (
        <div 
          className="fixed inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-40 grayscale-[0.3]"
          style={{ backgroundImage: `url('${bg}')` }}
        />
      )}

      {/* 2. STARFIELD/ANIMATION OVERLAY - Forced to z-1 */}
      <div className="fixed inset-0 z-[1] pointer-events-none bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-transparent via-black/20 to-black" />

      {/* 3. CONTENT LAYER - Forced to z-10 (Highest) */}
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, ease: "easeOut" }}
        className={`relative z-10 w-full h-full ${className || ''}`} 
      >
        {children}
      </motion.div>

    </div>
  );
}