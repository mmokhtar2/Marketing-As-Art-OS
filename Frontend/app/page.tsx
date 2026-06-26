// app/page.tsx -- MAA OS Coming Soon Page
'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@supabase/ssr';

const BG = 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/social.jpg';

const SOCIAL_ZONES = [
  { name: 'LinkedIn',  href: 'https://linkedin.com/company/marketting-as-art-ai',                     cx: 26.0 },
  { name: 'X',         href: 'https://x.com/marketingasart?s=11',                                     cx: 33.0 },
  { name: 'Instagram', href: 'https://www.instagram.com/marketingasartai?igsh=MXAyNnQ4OXQ4dXBhNw==', cx: 39.5 },
  { name: 'YouTube',   href: 'https://www.youtube.com/channel/UCY8cUGJHGUMYDiZeiOwfJjA',              cx: 60.5 },
  { name: 'TikTok',    href: 'https://www.tiktok.com/@marketingasart?_r=1&_t=ZS-97Dd6gnUnYn',         cx: 67.0 },
  { name: 'Facebook',  href: 'https://www.facebook.com/share/1CGSjfmHgD/?mibextid=wwXIfr',            cx: 74.0 },
];

const HIT_W = 6;
const HIT_H = 8;
const HIT_TOP = 87;

export default function ComingSoonPage() {
  const [mounted, setMounted] = useState(false);
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const router = useRouter();

  useEffect(() => {
    setMounted(true);
    // If a user lands here after OAuth (Supabase redirects to Site URL when
    // redirectTo isn't in the allowlist), catch them and send them to brand-dna.
    const supabase = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        router.replace('/auth/signup/brand-dna');
      }
    });
  }, [router]);

  if (!mounted) return null;

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{
        position: 'relative',
        width: 'min(100vw, calc(100vh * 940 / 706))',
        height: 'min(100vh, calc(100vw * 706 / 940))',
      }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={BG} alt="Marketing As Art" style={{ width: '100%', height: '100%', display: 'block' }} />

        {SOCIAL_ZONES.map(({ name, href, cx }) => (
          <a key={name} href={href} target="_blank" rel="noopener noreferrer" aria-label={name} title={name}
            style={{
              position: 'absolute',
              left: `${cx - HIT_W / 2}%`,
              top: `${HIT_TOP}%`,
              width: `${HIT_W}%`,
              height: `${HIT_H}%`,
              cursor: 'pointer',
            }}
          />
        ))}

        {/* Privacy Policy + Early Access -- bottom left, stacked */}
        <div style={{ position: 'absolute', bottom: '2%', left: '2%', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '6px' }}>
          <a href="https://www.marketingasart.art/privacy" target="_blank" rel="noopener noreferrer"
            style={{
              color: 'rgba(201,168,76,0.5)', fontSize: '9px', fontWeight: 600,
              letterSpacing: '0.2em', textTransform: 'uppercase' as const,
              textDecoration: 'none', whiteSpace: 'nowrap' as const,
              paddingLeft: '4px',
            }}>
            Privacy Policy
          </a>
          <a href="/login?earlyAccess=1" style={{
            display: 'inline-flex', alignItems: 'center', gap: '8px',
            padding: '10px 22px',
            background: 'linear-gradient(135deg, rgba(201,168,76,0.95), rgba(180,140,40,0.95))',
            backdropFilter: 'blur(8px)',
            border: '1px solid rgba(201,168,76,0.6)',
            borderRadius: '12px',
            color: '#000', fontSize: '11px', fontWeight: 900,
            textTransform: 'uppercase' as const, letterSpacing: '0.15em',
            cursor: 'pointer', textDecoration: 'none',
            boxShadow: '0 4px 24px rgba(201,168,76,0.35)',
            whiteSpace: 'nowrap' as const,
          }}>
            &#10022; Early Access
          </a>
        </div>

        {/* Notify Me -- bottom right */}
        <div style={{ position: 'absolute', bottom: '2%', right: '2%' }}>
          {!submitted ? (
            <form onSubmit={e => { e.preventDefault(); if (email) setSubmitted(true); }}
              style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input
                type="email" required value={email} onChange={e => setEmail(e.target.value)}
                placeholder="Your email"
                style={{
                  width: '180px', background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(8px)',
                  border: '1px solid rgba(201,168,76,0.4)', borderRadius: '10px',
                  padding: '8px 14px', fontSize: '13px', color: '#fff', outline: 'none',
                }}
              />
              <button type="submit" style={{
                padding: '8px 16px', background: '#C9A84C', color: '#000',
                fontSize: '12px', fontWeight: 900, textTransform: 'uppercase',
                letterSpacing: '0.1em', borderRadius: '10px', border: 'none',
                cursor: 'pointer', whiteSpace: 'nowrap',
              }}>
                Notify Me
              </button>
            </form>
          ) : (
            <div style={{
              padding: '8px 16px', background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(8px)',
              border: '1px solid rgba(201,168,76,0.4)', borderRadius: '10px',
              color: '#C9A84C', fontSize: '13px', fontWeight: 900,
            }}>
              &#10003; You&apos;re on the list!
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
