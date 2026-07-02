"use client";
import React from "react";
import { Maximize, Minimize } from "lucide-react";

export default function FullscreenControl() {
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen();
    } else {
      document.exitFullscreen();
    }
  };

  return (
    <button 
      onClick={toggleFullscreen}
      className="p-4 bg-white/5 border border-white/10 rounded-2xl hover:bg-[#f59e0b] hover:text-black transition-all group"
    >
      <Maximize size={16} className="group-hover:scale-125 transition-transform" />
    </button>
  );
}