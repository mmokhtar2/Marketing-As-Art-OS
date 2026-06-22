// app/page.tsx — MAA OS Coming Soon Page
'use client';

import React, { useEffect, useState } from 'react';

const BG = 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/social.jpg';

// Image native size: 940 × 706 px
// Icon row in image: y ≈ 87%–94% from top
// Icon centers (left→right): LinkedIn 26%, X 33%, Instagram 39.5%, [logo 50%], YouTube 60.5%, TikTok 67%, Facebook 74%
// Each circle ≈ 4.5% wide — hit zone: center minus 3%, width 6%, height 8%
const SOCIAL_ZONES = [
  { name: 'LinkedIn',  href: 'https://linkedin.com/company/marketting-as-art-ai',                        cx: 26.0 },
  { name: 'X',         href: 'https://x.com/marketingasart?s=11',                                        cx: 33.0 },
  { name: 'Instagram', href: 'https://www.instagram.com/marketingasartai?igsh=MXAyNnQ4OXQ4dXBhNw==',    cx: 39.5 },
  { name: 'YouTube',   href: 'https://www.youtube.com/channel/UCY8cUGJHGUMYDiZeiOwfJjA',                 cx: 60.5 },
  { name: 'TikTok',   href: 'https://www.tiktok.com/@marketingasart?_r=1&_t=ZS-97Dd6gnUnYn',            cx: 67.0 },
  { name: 'Facebook',  href: 'https://www.facebook.com/share/1CGSjfmHgD/?mibextid=wwXIfr',              cx: 74.0 },
];

const HIT_W = 6;   // % width of each clickable zone
const HIT_H = 8;   // % height
const HIT_TOP = 87; // % from top of image

export default function ComingSoonPage() {
  const [mounted, setMounted] = useState(false);
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => { setMounted(true); }, []);
  if (!mounted) return null;

  return (
    // Outer: full screen, black background
    <div style={{ position: 'fixed', inset: 0, background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>

      {/* Inner: aspect-ratio-locked to 940:706 — overlays % here map exactly to image pixels */}
      <div style={{
        position: 'relative',
        // Fill screen while preserving image ratio
        width: 'min(100vw, calc(100vh * 940 / 706))',
        height: 'min(100vh, calc(100vw * 706 / 940))',
      }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={BG}
          alt="Marketing As Art"
          style={{ width: '100%', height: '100%', display: 'block' }}
        />

        {/* Transparent hit zones over the gold social icons */}
        {SOCIAL_ZONES.map(({ name, href, cx }) => (
          <a
            key={name}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={name}
            title={name}
            style={{
              position: 'absolute',
              left: `${cx - HIT_W / 2}%`,
              top: `${HIT_TOP}%`,
              width: `${HIT_W}%`,
              height: `${HIT_H}%`,
              cursor: 'pointer',
              // Debug: uncomment to see zones
              // background: 'rgba(255,0,0,0.35)',
            }}
          />
        ))}

        {/* Notify Me — bottom right of the image */}
        <div style={{ position: 'absolute', bottom: '2%', right: '2%' }}>
          {!submitted ? (
            <form
              onSubmit={e => { e.preventDefault(); if (email) setSubmitted(true); }}
              style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
            >
              <input
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="Your email"
                style={{
                  width: '180px',
                  background: 'rgba(0,0,0,0.55)',
                  backdropFilter: 'blur(8px)',
                  border: '1px solid rgba(201,168,76,0.4)',
                  borderRadius: '10px',
                  padding: '8px 14px',
                  fontSize: '13px',
                  color: '#fff',
                  outline: 'none',
                }}
              />
              <button
                type="submit"
                style={{
                  padding: '8px 16px',
                  background: '#C9A84C',
                  color: '#000',
                  fontSize: '12px',
                  fontWeight: 900,
                  textTransform: 'uppercase',
                  letterSpacing: '0.1em',
                  borderRadius: '10px',
                  border: 'none',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                Notify Me
              </button>
            </form>
          ) : (
            <div style={{
              padding: '8px 16px',
              background: 'rgba(0,0,0,0.55)',
              backdropFilter: 'blur(8px)',
              border: '1px solid rgba(201,168,76,0.4)',
              borderRadius: '10px',
              color: '#C9A84C',
              fontSize: '13px',
              fontWeight: 900,
            }}>
              ✓ You&apos;re on the list!
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
