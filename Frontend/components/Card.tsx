// components/Card.tsx
import React from 'react';

interface CardProps {
  title?: string;
  children: React.ReactNode;
  className?: string;
}

export function Card({ title, children, className }: CardProps) {
  return (
    <div className={`bg-black/40 backdrop-blur-md border border-white/10 rounded-[30px] p-6 ${className}`}>
      {title && <h3 className="text-[10px] font-black uppercase tracking-[0.4em] text-white/40 mb-6">{title}</h3>}
      {children}
    </div>
  );
}