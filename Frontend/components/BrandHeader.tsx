'use client';

import { PRODUCT_NAME } from "@/lib/brand";
import { useState, useEffect } from 'react';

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
  /* PURITY FIX: both of these called Math.random() during render.
     `slogan` was inside useMemo, which does not make it pure — the server
     rendered one slogan and the client rendered another, so this was a real
     hydration mismatch on every page that mounts the header. `icon` was worse:
     computed on every render, so the logo changed whenever anything re-rendered.
     Randomness is a side effect, so it now happens once after mount. The first
     paint is deterministic (index 0), which is also what the server renders. */
  const [pick, setPick] = useState(0);
  useEffect(() => { setPick(Math.floor(Math.random() * 1000)); }, []);

  const slogan = slogans[pick % slogans.length];
  const icon = `/assets/icons/${(pick % 5) + 1}.png`;

  return (
    <div className="absolute top-6 left-6 z-50">
      <div className="flex items-center gap-3">
        <img src={icon} className="w-8 h-8 rounded" />
        <h1 className="text-lg font-bold tracking-widest">{PRODUCT_NAME}</h1>
      </div>
      <p className="text-[10px] text-white/40 mt-1">{slogan}</p>
    </div>
  );
}