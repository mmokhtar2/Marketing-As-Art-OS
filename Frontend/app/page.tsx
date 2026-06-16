// app/page.tsx — MAA OS Coming Soon Page
'use client';

import React, { useEffect, useState } from 'react';

const BG = 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/social.jpg';

// Transparent hit-zones over the gold icons in the image
// Positions are % of the image container (image aspect ~940:706 = 4:3)
// Icons row sits at roughly y=86%-97%, spread across x=22%-77%
const SOCIAL_ZONES = [
  { name: 'LinkedIn',   href: 'https://linkedin.com/company/marketting-as-art-ai',            left: '22%', top: '86%', width: '5%', height: '11%' },
  { name: 'X',         href: 'https://x.com/marketingasart',                                  left: '29%', top: '86%', width: '5%', height: '11%' },
  { name: 'Instagram',  href: 'https://www.instagram.com/marketingasartai',                    left: '36%', top: '86%', width: '5%', height: '11%' },
  { name: 'YouTube',    href: 'https://www.youtube.com/channel/UCY8cUGJHGUMYDiZeiOwfJjA',     left: '57%', top: '86%', width: '5%', height: '11%' },
  { name: 'TikTok',    href: 'https://www.tiktok.com/@marketingasart',                         left: '64%', top: '86%', width: '5%', height: '11%' },
  { name: 'Facebook',   href: 'https://www.facebook.com/share/1CGSjfmHgD/?mibextid=wwXIfr',  left: '71%', top: '86%', width: '5%', height: '11%' },
];

export default function ComingSoonPage() {
  const [mounted, setMounted] = useState(false);
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => { setMounted(true); }, []);
  if (!mounted) return null;

  return (
    <div className="fixed inset-0 w-full h-full overflow-hidden bg-black flex items-center justify-center">

      {/* Image container — maintains aspect ratio, fills screen */}
      <div className="relative w-full h-full">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={BG}
          alt="Marketing As Art"
          className="w-full h-full"
          style={{ objectFit: 'contain', objectPosition: 'center' }}
        />

        {/* Invisible clickable zones over each gold social icon in the image */}
        {SOCIAL_ZONES.map(({ name, href, left, top, width, height }) => (
          <a
            key={name}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={name}
            title={name}
            style={{
              position: 'absolute',
              left,
              top,
              width,
              height,
              cursor: 'pointer',
              // Uncomment to debug hit zones: background: 'rgba(255,0,0,0.3)'
            }}
          />
        ))}
      </div>

      {/* Notify Me — bottom right, always visible */}
      <div className="absolute bottom-6 right-6 z-20">
        {!submitted ? (
          <form
            onSubmit={e => { e.preventDefault(); if (email) setSubmitted(true); }}
            className="flex items-center gap-2"
          >
            <input
              type="email"
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="Your email"
              className="w-48 bg-black/50 backdrop-blur-md border border-white/20 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-white/40 outline-none focus:border-[#C9A84C]/60 transition-colors"
            />
            <button
              type="submit"
              className="px-4 py-2.5 text-white text-sm font-black uppercase tracking-wider rounded-xl transition-all whitespace-nowrap"
              style={{ background: '#C9A84C' }}
            >
              Notify Me
            </button>
          </form>
        ) : (
          <div className="flex items-center gap-2 px-4 py-2.5 bg-black/50 backdrop-blur-md border rounded-xl" style={{ borderColor: '#C9A84C55' }}>
            <span className="text-sm font-black" style={{ color: '#C9A84C' }}>✓ You&apos;re on the list!</span>
          </div>
        )}
      </div>
    </div>
  );
}
