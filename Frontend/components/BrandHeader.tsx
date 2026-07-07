'use client';

import { useMemo } from "react";

const slogans = [
"Grow Like Art. Think Like AI.",
"The Art of Knowing When to Act",
"Right Move. Right Time. Every Time.",
"We don’t spray and pray. We paint with numbers and win.",
"AI leads. Numbers decide. You only grow — never guess.",
"The art of marketing, mastered by intelligence and measured by results.",
"Where Marketing Becomes Art, and Results Become Certain.",
"One Hub. Infinite Canvases. Perfectly Composed.",
"Modular by design. Masterful by intelligence.",
"Where every card becomes a campaign. Every preview, a masterpiece.",
"Build content like art. Deploy it like strategy."
];

export default function BrandHeader() {
  const slogan = useMemo(() => slogans[Math.floor(Math.random()*slogans.length)], []);

  const icon = `/assets/icons/${Math.floor(Math.random()*5)+1}.png`;

  return (
    <div className="absolute top-6 left-6 z-50">
      <div className="flex items-center gap-3">
        <img src={icon} className="w-8 h-8 rounded" />
        <h1 className="text-lg font-bold tracking-widest">MAA OS</h1>
      </div>
      <p className="text-[10px] text-white/40 mt-1">{slogan}</p>
    </div>
  );
}