/**
 * File: app/auth/login/page.tsx
 *
 * Visual design extracted verbatim from the frozen design reference:
 *   Frontend/final Marketing as Art platform design/Marketing As Art Platform.dc.html
 *   -> data-screen="login" (lines ~81-133)
 *
 * Auth logic (Supabase email/password sign-in, loading/error state, redirect
 * on success) is unchanged from the previous working version of this file —
 * only the JSX markup layer was replaced to match the approved gateway design.
 *
 * Design notes / gaps:
 *  - The mockup references `brand/logo-mark.png` as a 46px circular avatar.
 *    No such asset exists anywhere in this repo (no Frontend/public directory
 *    at all). Rather than ship a broken <img src>, the logo mark is rendered
 *    as a styled gold monogram ("M") matching the mockup's circular slot —
 *    swap in the real asset once it's added to Frontend/public/brand/.
 *  - Fonts: the mockup loads Sora + IBM Plex Mono from Google Fonts and uses
 *    inline `font:` shorthand throughout (no Tailwind font-family plugin is
 *    configured in this repo, and other dashboard pages such as
 *    the-war-room/page.tsx also fall back to inline styles for typography).
 *    This page follows that same established convention.
 */

'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

const FONT_SORA = "Sora, system-ui, sans-serif";
const FONT_MONO = "'IBM Plex Mono', monospace";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    setLoading(false);

    if (signInError) {
      setError(signInError.message);
      return;
    }

    if (data.session) {
      router.push('/dashboard');
      router.refresh();
      return;
    }

    setError('Sign in did not return a session. Please try again.');
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        width: '100%',
        background: '#06070a',
        color: '#fff',
        fontFamily: FONT_SORA,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* Ambient gradient + grid background, extracted 1:1 from data-screen="login" */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(ellipse 55% 50% at 50% 42%, rgba(232,176,75,.16), transparent 68%), radial-gradient(ellipse 45% 45% at 15% 85%, rgba(123,107,214,.14), transparent 70%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage:
            'linear-gradient(rgba(255,255,255,.022) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.022) 1px, transparent 1px)',
          backgroundSize: '72px 72px',
          maskImage:
            'radial-gradient(ellipse 75% 65% at 50% 45%, #000, transparent 78%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 75% 65% at 50% 45%, #000, transparent 78%)',
        }}
      />

      {/* Header */}
      <div
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '26px 48px',
          flexWrap: 'wrap',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flex: 'none' }}>
          {/* Brand mark: brand/logo-mark.png does not exist in this repo (no
              Frontend/public dir). Rendered as a gold monogram placeholder
              matching the mockup's 46x46 circular slot. */}
          <div
            aria-label="Marketing As Art logo"
            style={{
              width: 46,
              height: 46,
              borderRadius: '50%',
              flex: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'linear-gradient(135deg, #f0c574, #e8b04b)',
              color: '#1a1204',
              font: `600 18px ${FONT_SORA}`,
            }}
          >
            M
          </div>
          <div style={{ width: 1, height: 36, background: 'rgba(255,255,255,.16)' }} />
          <div style={{ flex: 'none' }}>
            <div style={{ font: `500 15px ${FONT_SORA}`, letterSpacing: '.13em', whiteSpace: 'nowrap' }}>
              MARKETING AS ART
            </div>
            <div
              style={{
                marginTop: 4,
                font: `400 9.5px ${FONT_MONO}`,
                letterSpacing: '.17em',
                color: '#c79a45',
                whiteSpace: 'nowrap',
              }}
            >
              THE ART OF KNOWING
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <a
            href="/auth/signup"
            className="maa-ghost"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              padding: '9px 18px',
              border: '1px solid rgba(255,255,255,.16)',
              borderRadius: 8,
              font: `400 12.5px ${FONT_SORA}`,
              whiteSpace: 'nowrap',
              color: '#fff',
              textDecoration: 'none',
              transition: 'border-color .25s ease, color .25s ease',
            }}
          >
            Create account
          </a>
        </div>
      </div>

      {/* Hero + login card */}
      <div
        style={{
          position: 'relative',
          display: 'grid',
          gridTemplateColumns: '1fr 420px',
          gap: 60,
          padding: '56px 48px 0',
          alignItems: 'center',
        }}
        className="maa-login-grid"
      >
        <div>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              padding: '7px 15px',
              border: '1px solid rgba(123,107,214,.35)',
              borderRadius: 999,
              background: 'rgba(123,107,214,.09)',
              font: `500 10.5px ${FONT_MONO}`,
              letterSpacing: '.16em',
              color: '#c3b8f5',
              whiteSpace: 'nowrap',
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: '#8d7ce8',
              }}
            />
            ZERO COLD START · BRAND MEMORY PRELOADED
          </div>
          <h1
            style={{
              margin: '24px 0 0',
              maxWidth: 600,
              font: `200 58px/1.06 ${FONT_SORA}`,
              letterSpacing: '-.035em',
            }}
          >
            Welcome back to the war room
          </h1>
          <p
            style={{
              margin: '22px 0 0',
              maxWidth: 460,
              font: `300 16px/1.7 ${FONT_SORA}`,
              color: 'rgba(255,255,255,.6)',
            }}
          >
            The system restores your brand memory, personas and campaign history before the
            first screen loads. Nothing is asked twice.
          </p>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3,1fr)',
              gap: 14,
              marginTop: 44,
              maxWidth: 600,
            }}
          >
            <div
              style={{
                padding: '16px 18px',
                border: '1px solid rgba(255,255,255,.09)',
                borderRadius: 12,
                background: 'rgba(255,255,255,.025)',
              }}
            >
              <div style={{ font: `400 10px ${FONT_MONO}`, letterSpacing: '.14em', color: 'rgba(255,255,255,.42)' }}>
                MEMORY
              </div>
              <div style={{ marginTop: 9, font: `500 18px ${FONT_MONO}`, color: '#e8b04b' }}>restored</div>
            </div>
            <div
              style={{
                padding: '16px 18px',
                border: '1px solid rgba(255,255,255,.09)',
                borderRadius: 12,
                background: 'rgba(255,255,255,.025)',
              }}
            >
              <div style={{ font: `400 10px ${FONT_MONO}`, letterSpacing: '.14em', color: 'rgba(255,255,255,.42)' }}>
                SIGNALS QUEUED
              </div>
              <div style={{ marginTop: 9, font: `500 18px ${FONT_MONO}`, color: '#fff' }}>1,284</div>
            </div>
            <div
              style={{
                padding: '16px 18px',
                border: '1px solid rgba(255,255,255,.09)',
                borderRadius: 12,
                background: 'rgba(255,255,255,.025)',
              }}
            >
              <div style={{ font: `400 10px ${FONT_MONO}`, letterSpacing: '.14em', color: 'rgba(255,255,255,.42)' }}>
                DECISIONS PENDING
              </div>
              <div style={{ marginTop: 9, font: `500 18px ${FONT_MONO}`, color: '#c3b8f5' }}>3</div>
            </div>
          </div>
        </div>

        {/* Glass panel login card */}
        <form
          onSubmit={handleSubmit}
          style={{
            padding: 30,
            border: '1px solid rgba(255,255,255,.1)',
            borderRadius: 18,
            background: 'linear-gradient(180deg, rgba(255,255,255,.05), rgba(255,255,255,.012))',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
          }}
        >
          <div style={{ font: `500 11px ${FONT_MONO}`, letterSpacing: '.16em', color: 'rgba(255,255,255,.5)' }}>
            ENTER YOUR WAR ROOM
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 11, marginTop: 22 }}>
            <input
              type="email"
              required
              autoComplete="email"
              placeholder="Work email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="maa-field"
              style={{
                padding: '14px 16px',
                border: '1px solid rgba(255,255,255,.12)',
                borderRadius: 10,
                font: `300 13.5px ${FONT_SORA}`,
                color: '#fff',
                background: 'transparent',
                outline: 'none',
                width: '100%',
                boxSizing: 'border-box',
              }}
            />
            <input
              type="password"
              required
              autoComplete="current-password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="maa-field"
              style={{
                padding: '14px 16px',
                border: '1px solid rgba(255,255,255,.12)',
                borderRadius: 10,
                font: `300 13.5px ${FONT_SORA}`,
                color: '#fff',
                background: 'transparent',
                outline: 'none',
                width: '100%',
                boxSizing: 'border-box',
              }}
            />
          </div>

          {error && (
            <p
              style={{
                marginTop: 12,
                font: `400 12.5px ${FONT_SORA}`,
                color: '#ff8a8a',
              }}
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="maa-cta"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '100%',
              marginTop: 16,
              padding: '15px 20px',
              border: 'none',
              borderRadius: 10,
              background: loading
                ? 'rgba(232,176,75,.4)'
                : 'linear-gradient(120deg,#f0c574,#e8b04b)',
              color: '#1a1204',
              font: `600 13.5px ${FONT_SORA}`,
              cursor: loading ? 'not-allowed' : 'pointer',
            }}
          >
            {loading ? 'Entering the war room…' : 'Enter the war room'}
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '22px 0' }}>
            <span style={{ flex: 1, height: 1, background: 'rgba(255,255,255,.1)' }} />
            <span style={{ font: `400 10px ${FONT_MONO}`, color: 'rgba(255,255,255,.35)' }}>OR</span>
            <span style={{ flex: 1, height: 1, background: 'rgba(255,255,255,.1)' }} />
          </div>

          <a
            href="/auth/signup"
            className="maa-ghost"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '14px 20px',
              border: '1px solid rgba(255,255,255,.16)',
              borderRadius: 10,
              font: `400 13px ${FONT_SORA}`,
              color: '#fff',
              textDecoration: 'none',
            }}
          >
            Start the art — new account
          </a>

          <div
            style={{
              marginTop: 20,
              font: `400 10.5px ${FONT_MONO}`,
              color: 'rgba(255,255,255,.32)',
              textAlign: 'center',
            }}
          >
            SESSION CLASSIFIED IN 40MS · MEMORY INJECTED BEFORE ROUTING
          </div>
        </form>
      </div>

      {/* Gateway status bar */}
      <div
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          margin: '64px 48px 0',
          padding: '22px 26px',
          borderTop: '1px solid rgba(255,255,255,.08)',
          borderBottom: '1px solid rgba(255,255,255,.08)',
          font: `400 11px ${FONT_MONO}`,
          letterSpacing: '.1em',
          color: 'rgba(255,255,255,.4)',
          flexWrap: 'wrap',
        }}
      >
        <span style={{ color: '#e8b04b' }}>GATEWAY</span>
        <span>AUTH → SESSION CLASS → BRAND MEMORY PRELOAD → PERSONAS → CAMPAIGN HISTORY → /WAR-ROOM</span>
      </div>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Sora:wght@200;300;400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap');
        .maa-field::placeholder {
          color: rgba(255, 255, 255, 0.42);
        }
        .maa-field {
          transition: border-color 0.2s ease, background 0.2s ease;
        }
        .maa-field:hover,
        .maa-field:focus {
          border-color: rgba(232, 176, 75, 0.35) !important;
        }
        .maa-cta {
          transition: transform 0.25s ease, box-shadow 0.25s ease, background 0.25s ease;
        }
        .maa-cta:hover:not(:disabled) {
          transform: translateY(-2px);
          box-shadow: 0 14px 40px rgba(232, 176, 75, 0.28);
        }
        .maa-ghost {
          transition: border-color 0.25s ease, color 0.25s ease;
        }
        .maa-ghost:hover {
          border-color: rgba(232, 176, 75, 0.5);
          color: #f6cd7d !important;
        }
        @media (max-width: 900px) {
          .maa-login-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
}
