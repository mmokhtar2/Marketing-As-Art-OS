'use client'
import React, { useState } from 'react'
import { ChevronDown, Shield } from 'lucide-react'

export default function BrandSwitcher() {
  const [activeBrand, setActiveBrand] = useState("Alpha Brand")
  
  return (
    <div className="relative group px-4 py-2 bg-white/5 border border-white/10 rounded-sm cursor-pointer hover:bg-white/10 transition-all">
      <div className="flex items-center gap-3">
        <div className="w-6 h-6 bg-emerald-500/20 flex items-center justify-center rounded-full">
           <Shield size={12} className="text-emerald-500" />
        </div>
        <div className="flex flex-col">
          <span className="text-[8px] text-zinc-500 uppercase font-black tracking-widest leading-none">Identity</span>
          <span className="text-[10px] text-white font-bold uppercase tracking-tighter">{activeBrand}</span>
        </div>
        <ChevronDown size={14} className="text-zinc-500 ml-2" />
      </div>
    </div>
  )
}