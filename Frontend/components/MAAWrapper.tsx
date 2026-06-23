'use client';

import React, { ReactNode } from 'react';

interface MAAWrapperProps {
  children: ReactNode;
}

export default function MAAWrapper({ children }: MAAWrapperProps) {
  return (
    <div className="min-h-screen bg-black text-white selection:bg-gold/30">
      {children}
    </div>
  );
}