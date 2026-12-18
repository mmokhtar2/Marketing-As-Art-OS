'use client';

import BackendWarmup from '@/components/BackendWarmup';
import { BRAND_LOGO_URL } from '@/lib/brandLogo';
import { PRODUCT_NAME } from "@/lib/brand";
import React, { useEffect, useRef, useState } from 'react';
import './globals.css';
// Side-effect import: registers the self-hosted @font-face rules for Sora,
// IBM Plex Mono and IBM Plex Sans Arabic. See app/fonts.ts.
import './fonts';
import { BrandContextProvider } from '@/components/brand/BrandContextProvider';
import CookieConsent from '@/components/CookieConsent';
import { ANALYTICS_LOADER } from '@/lib/analytics';

const SITE_URL = 'https://www.biaaai.com';
const LOGO_URL = BRAND_LOGO_URL;

const ORGANIZATION_JSONLD = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: PRODUCT_NAME,
  legalName: 'Marketing As Art AI LLC',
  url: `${SITE_URL}/`,
  logo: LOGO_URL,
  email: 'contact@biaaai.com',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  // Motion: off by default for people who asked their OS for reduced motion; a saved choice wins.
  const [motionOff, setMotionOff] = useState(false);
  useEffect(() => {
    const saved = window.localStorage.getItem('maa-motion');
    setMotionOff(saved ? saved === 'off' : window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, []);
  const toggleMotion = () => {
    const next = !motionOff;
    setMotionOff(next);
    window.localStorage.setItem('maa-motion', next ? 'off' : 'on');
  };

  // Relay mouse movement and click pulses from main window to background canvas iframe
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.postMessage(
          { type: 'CANVAS_POINTER_MOVE', x: e.clientX, y: e.clientY },
          '*'
        );
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.postMessage(
          { type: 'CANVAS_POINTER_DOWN', x: e.clientX, y: e.clientY },
          '*'
        );
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerdown', handlePointerDown);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  }, []);

  return (
    <html lang="en" dir="ltr" className="dark bg-transparent">
      <head>
        {/* Google Tag Manager (lib/analytics.ts): first in <head>; loads the container only once analytics is allowed. */}
        <script dangerouslySetInnerHTML={{ __html: ANALYTICS_LOADER }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(ORGANIZATION_JSONLD) }}
        />
      </head>
      <body className="relative bg-transparent text-[#e9ecf3] min-h-screen overflow-x-hidden">
        
        {/* ── Global Cinematic Ambient Background Engine ── */}
        {!motionOff && <iframe
          ref={iframeRef}
          src="/maa-cinema.html"
          title="MAA Cinema Ambient Layer"
          className="fixed inset-0 w-full h-full border-0 pointer-events-none -z-10"
          style={{ background: 'transparent', backgroundColor: 'transparent' }}
          scrolling="no"
        />}

        <BrandContextProvider>
          <div className="relative z-10 flex min-h-screen bg-transparent">
            {children}
          </div>
        </BrandContextProvider>

        <button
          type="button"
          onClick={toggleMotion}
          aria-pressed={motionOff}
          aria-label={motionOff ? 'Turn background motion on' : 'Turn background motion off'}
          className="fixed bottom-3 right-3 z-40 rounded-full border border-white/10 bg-black/40 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-white/60 backdrop-blur hover:text-white"
        >
          Motion: {motionOff ? 'off' : 'on'}
        </button>

        <CookieConsent />
        <BackendWarmup />
      </body>
    </html>
  );
}