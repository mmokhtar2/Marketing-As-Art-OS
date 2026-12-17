// app/coming-soon/page.tsx -- BIAA AI OS Coming Soon Page
//
// Moved off "/" (2026-08-19): the real marketing landing page now serves the
// root. It is a self-contained static page at Frontend/public/landing.html,
// routed to "/" by a beforeFiles rewrite in next.config.ts. There is
// deliberately no app/page.tsx any more, so if that rewrite is ever removed
// or broken, "/" 404s loudly instead of silently falling back to this
// placeholder. This file is kept only so the Coming Soon page isn't lost.
'use client';

import { PRODUCT_NAME } from "@/lib/brand";
import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@supabase/ssr';

const ZPRO_IMG =
  'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/zpro.png';

const SOCIAL_LINKS = [
  {
    name: 'LinkedIn',
    href: 'https://linkedin.com/company/marketting-as-art-ai',
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" width="22" height="22" aria-hidden="true">
        <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
      </svg>
    ),
  },
  {
    name: 'X (Twitter)',
    href: 'https://x.com/marketingasart?s=11',
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" width="22" height="22" aria-hidden="true">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.73-8.835L1.254 2.25H8.08l4.253 5.622zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    ),
  },
  {
    name: 'Instagram',
    href: 'https://www.instagram.com/marketingasartai',
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" width="22" height="22" aria-hidden="true">
        <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z" />
      </svg>
    ),
  },
  {
    name: 'YouTube',
    href: 'https://www.youtube.com/channel/UCY8cUGJHGUMYDiZeiOwfJjA',
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" width="22" height="22" aria-hidden="true">
        <path d="M23.498 6.186a3.016 3.016 0 00-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 00.502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 002.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 002.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
      </svg>
    ),
  },
  {
    name: 'TikTok',
    href: 'https://www.tiktok.com/@marketingasart?_r=1&_t=ZS-97Dd6gnUnYn',
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" width="22" height="22" aria-hidden="true">
        <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" />
      </svg>
    ),
  },
  {
    name: 'Facebook',
    href: 'https://www.facebook.com/share/1CGSjfmHgD/?mibextid=wwXIfr',
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" width="22" height="22" aria-hidden="true">
        <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
      </svg>
    ),
  },
];

export default function ComingSoonPage() {
  const [mounted, setMounted] = useState(false);
  const [hoveredIcon, setHoveredIcon] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    setMounted(true);
    // Redirect authenticated users to the app
    const supabase = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        router.replace('/brand-dna');
      }
    });
  }, [router]);

  if (!mounted) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'radial-gradient(ellipse at 50% 0%, #0d0d1f 0%, #000000 65%)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        color: '#fff',
        overflow: 'hidden',
      }}
    >
      {/* Grid overlay */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          opacity: 0.025,
          backgroundImage:
            'linear-gradient(rgba(201,168,76,1) 1px, transparent 1px), linear-gradient(90deg, rgba(201,168,76,1) 1px, transparent 1px)',
          backgroundSize: '60px 60px',
          pointerEvents: 'none',
        }}
      />

      {/* Ambient glow */}
      <div
        style={{
          position: 'absolute',
          top: '-10%',
          left: '50%',
          transform: 'translateX(-50%)',
          width: 700,
          height: 700,
          background:
            'radial-gradient(circle, rgba(201,168,76,0.07) 0%, transparent 70%)',
          pointerEvents: 'none',
        }}
      />

      {/* ── Header ── */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '28px 40px',
          zIndex: 10,
        }}
      >
        {/* Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              fontSize: 26,
              fontWeight: 900,
              color: '#C9A84C',
              letterSpacing: '-0.01em',
              lineHeight: 1,
            }}
          >
            MA
            <span style={{ color: '#C9A84C', fontSize: 10, verticalAlign: 'super', marginLeft: 1 }}>
              ·
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.2em',
                color: '#C9A84C',
                textTransform: 'uppercase' as const,
              }}
            >
              {PRODUCT_NAME}
            </span>
            <span
              style={{
                fontSize: 8,
                letterSpacing: '0.14em',
                color: 'rgba(201,168,76,0.45)',
                textTransform: 'uppercase' as const,
              }}
            >
              Grow Like Art. Think Like AI.
            </span>
          </div>
        </div>

        {/* Early Access button */}
        <a
          href="/login?earlyAccess=1"
          style={{
            padding: '10px 26px',
            background: 'linear-gradient(135deg, #C9A84C 0%, #A87930 100%)',
            color: '#000',
            fontSize: 11,
            fontWeight: 900,
            letterSpacing: '0.2em',
            textTransform: 'uppercase' as const,
            textDecoration: 'none',
            borderRadius: 8,
            border: '1px solid rgba(201,168,76,0.5)',
            boxShadow: '0 4px 24px rgba(201,168,76,0.3)',
            whiteSpace: 'nowrap' as const,
          }}
        >
          Early Access
        </a>
      </div>

      {/* ── Main content ── */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          zIndex: 1,
          padding: '0 24px',
          maxWidth: 860,
          width: '100%',
        }}
      >
        {/* Eyebrow */}
        <div
          style={{
            fontSize: 11,
            letterSpacing: '0.4em',
            color: 'rgba(201,168,76,0.65)',
            textTransform: 'uppercase' as const,
            marginBottom: 32,
          }}
        >
          Where Marketing Becomes Art
        </div>

        {/* Hero image */}
        <div style={{ position: 'relative', marginBottom: 32 }}>
          <div
            style={{
              position: 'absolute',
              inset: -60,
              background:
                'radial-gradient(circle, rgba(201,168,76,0.18) 0%, transparent 65%)',
              pointerEvents: 'none',
            }}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={ZPRO_IMG}
            alt={`${PRODUCT_NAME} — Intelligence in Motion`}
            style={{
              width: 'clamp(180px, 28vw, 280px)',
              height: 'clamp(180px, 28vw, 280px)',
              objectFit: 'contain',
              filter:
                'drop-shadow(0 0 32px rgba(201,168,76,0.45)) drop-shadow(0 0 80px rgba(201,168,76,0.2))',
              position: 'relative',
            }}
          />
        </div>

        {/* Headline */}
        <h1
          style={{
            margin: 0,
            fontSize: 'clamp(24px, 4.5vw, 50px)',
            fontWeight: 900,
            lineHeight: 1.1,
            letterSpacing: '-0.02em',
            textTransform: 'uppercase' as const,
          }}
        >
          <span style={{ color: '#fff' }}>And Results&nbsp;</span>
          <span style={{ color: '#C9A84C' }}>Become Certain.</span>
        </h1>

        {/* Gold rule */}
        <div
          style={{
            width: 72,
            height: 1,
            background: 'linear-gradient(90deg, transparent, #C9A84C, transparent)',
            margin: '28px 0',
          }}
        />

        {/* Coming soon copy */}
        <p
          style={{
            margin: '0 0 10px',
            fontSize: 'clamp(11px, 1.4vw, 13px)',
            letterSpacing: '0.32em',
            color: 'rgba(255,255,255,0.45)',
            textTransform: 'uppercase' as const,
          }}
        >
          Stay Tuned For The Future Of Marketing
        </p>

        <p
          style={{
            margin: 0,
            fontSize: 'clamp(20px, 3.2vw, 34px)',
            fontWeight: 900,
            letterSpacing: '0.04em',
          }}
        >
          We Are{' '}
          <span style={{ color: '#C9A84C' }}>Live Soon!</span>
        </p>

        {/* Social section */}
        <div style={{ marginTop: 36 }}>
          {/* Divider + label */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              justifyContent: 'center',
              marginBottom: 24,
            }}
          >
            <div
              style={{
                width: 48,
                height: 1,
                background: 'rgba(201,168,76,0.3)',
              }}
            />
            <span
              style={{
                fontSize: 10,
                letterSpacing: '0.28em',
                color: 'rgba(201,168,76,0.5)',
                textTransform: 'uppercase' as const,
                whiteSpace: 'nowrap' as const,
              }}
            >
              Follow us for updates
            </span>
            <div
              style={{
                width: 48,
                height: 1,
                background: 'rgba(201,168,76,0.3)',
              }}
            />
          </div>

          {/* Icon row */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 'clamp(10px, 2vw, 18px)',
              flexWrap: 'wrap' as const,
            }}
          >
            {SOCIAL_LINKS.map(({ name, href, icon }) => (
              <a
                key={name}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={name}
                title={name}
                onMouseEnter={() => setHoveredIcon(name)}
                onMouseLeave={() => setHoveredIcon(null)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: 46,
                  height: 46,
                  borderRadius: '50%',
                  background:
                    hoveredIcon === name
                      ? 'rgba(201,168,76,0.18)'
                      : 'rgba(201,168,76,0.07)',
                  border:
                    hoveredIcon === name
                      ? '1px solid rgba(201,168,76,0.65)'
                      : '1px solid rgba(201,168,76,0.22)',
                  color:
                    hoveredIcon === name
                      ? '#C9A84C'
                      : 'rgba(201,168,76,0.65)',
                  boxShadow:
                    hoveredIcon === name
                      ? '0 0 18px rgba(201,168,76,0.28)'
                      : 'none',
                  textDecoration: 'none',
                  transition: 'all 0.2s ease',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                {icon}
              </a>
            ))}
          </div>
        </div>
      </div>

      {/* ── Footer ── */}
      <div
        style={{
          position: 'absolute',
          bottom: 20,
          left: 0,
          right: 0,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          gap: 24,
        }}
      >
        <a
          href="/privacy"
          target="_blank"
          rel="noopener noreferrer"
          style={{
            color: 'rgba(201,168,76,0.35)',
            fontSize: 9,
            letterSpacing: '0.22em',
            textTransform: 'uppercase' as const,
            textDecoration: 'none',
          }}
        >
          Privacy Policy
        </a>
        <span style={{ color: 'rgba(201,168,76,0.2)', fontSize: 9 }}>·</span>
        <span
          style={{
            color: 'rgba(201,168,76,0.25)',
            fontSize: 9,
            letterSpacing: '0.18em',
            textTransform: 'uppercase' as const,
          }}
        >
          © {new Date().getFullYear()} {PRODUCT_NAME}
        </span>
      </div>
    </div>
  );
}
