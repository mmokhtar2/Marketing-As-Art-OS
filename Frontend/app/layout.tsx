'use client';

import React, { useEffect, useRef } from 'react';
import Script from 'next/script';
import './globals.css';
// Side-effect import: registers the self-hosted @font-face rules for Sora,
// IBM Plex Mono and IBM Plex Sans Arabic. See app/fonts.ts.
import './fonts';
import { BrandContextProvider } from '@/components/brand/BrandContextProvider';
import CookieConsent from '@/components/CookieConsent';

const SITE_URL = 'https://www.marketingasart.art';
const LOGO_URL =
  'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo-mark.jpg';

const ORGANIZATION_JSONLD = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'Marketing As Art',
  legalName: 'Marketing As Art AI LLC',
  url: `${SITE_URL}/`,
  logo: LOGO_URL,
  email: 'contact@marketingasart.art',
};

const GA_MEASUREMENT_ID =
  process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? 'G-SHKJ7H01K6';

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);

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
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(ORGANIZATION_JSONLD) }}
        />
      </head>
      <body className="relative bg-transparent text-[#e9ecf3] min-h-screen overflow-x-hidden">
        
        {/* ── Global Cinematic Ambient Background Engine ── */}
        <iframe
          ref={iframeRef}
          src="/maa-cinema.html"
          title="MAA Cinema Ambient Layer"
          className="fixed inset-0 w-full h-full border-0 pointer-events-none -z-10"
          style={{ background: 'transparent', backgroundColor: 'transparent' }}
          scrolling="no"
        />

        <BrandContextProvider>
          <div className="relative z-10 flex min-h-screen bg-transparent">
            {children}
          </div>
        </BrandContextProvider>

        {GA_MEASUREMENT_ID ? <CookieConsent /> : null}
        {GA_MEASUREMENT_ID ? (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
              strategy="afterInteractive"
            />
            <Script id="ga4-init" strategy="afterInteractive">
              {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
var __maaConsent = 'denied';
try { if (localStorage.getItem('maa_cookie_consent') === 'granted') __maaConsent = 'granted'; } catch (e) {}
gtag('consent', 'default', { analytics_storage: __maaConsent, ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
gtag('js', new Date());
gtag('config', '${GA_MEASUREMENT_ID}');`}
            </Script>
          </>
        ) : null}
      </body>
    </html>
  );
}