/**
 * File: app/auth/signup/page.tsx
 *
 * Restyled to match the gateway design language extracted from the frozen
 * design reference (Frontend/final Marketing as Art platform design/
 * Marketing As Art Platform.dc.html, data-screen="login") — same background,
 * header, and glass-panel card treatment as app/auth/login/page.tsx.
 *
 * The mockup itself has no distinct signup screen (new-account flow there is
 * login -> data-screen="plan" (pricing) -> payment -> data-screen="brand-dna").
 * Building that multi-step flow is out of scope for this pass per explicit
 * product direction; this page stays a single-step email/password signup form
 * dressed in the same visual system, with its existing real Supabase
 * signUp() logic and "check your email" branch left untouched.
 */

'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

const FONT_SORA = "Sora, system-ui, sans-serif";
const FONT_MONO = "'IBM Plex Mono', monospace";

function GatewayBackground() {
  return (
    <>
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
    </>
  );
}

function GatewayHeader() {
  return (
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
        {/* brand/logo-mark.png does not exist anywhere in this repo (no
            Frontend/public dir) — using a monogram placeholder, see login page. */}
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
      <a
        href="/auth/login"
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
        }}
      >
        Back to login
      </a>
    </div>
  );
}

function GatewayShellStyles() {
  return (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Sora:wght@200;300;400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap');
      .maa-field::placeholder { color: rgba(255,255,255,.42); }
      .maa-field { transition: border-color .2s ease, background .2s ease; }
      .maa-field:hover, .maa-field:focus { border-color: rgba(232,176,75,.35) !important; }
      .maa-cta { transition: transform .25s ease, box-shadow .25s ease, background .25s ease; }
      .maa-cta:hover:not(:disabled) { transform: translateY(-2px); box-shadow: 0 14px 40px rgba(232,176,75,.28); }
      .maa-ghost { transition: border-color .25s ease, color .25s ease; }
      .maa-ghost:hover { border-color: rgba(232,176,75,.5); color: #f6cd7d !important; }
    `}</style>
  );
}

export default function SignupPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
    });

    setLoading(false);

    if (signUpError) {
      setError(signUpError.message);
      return;
    }

    // Supabase project settings determine whether a session is returned
    // immediately (email confirmation OFF) or whether the user must
    // confirm their email first (session is null, user exists but is
    // unconfirmed). Handle both honestly instead of assuming one.
    if (data.session) {
      router.push('/dashboard');
      router.refresh();
      return;
    }

    setCheckEmail(true);
  }

  if (checkEmail) {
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
        <GatewayBackground />
        <GatewayHeader />
        <div
          style={{
            position: 'relative',
            display: 'flex',
            justifyContent: 'center',
            padding: '80px 48px',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 420,
              padding: 30,
              border: '1px solid rgba(255,255,255,.1)',
              borderRadius: 18,
              background: 'linear-gradient(180deg, rgba(255,255,255,.05), rgba(255,255,255,.012))',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
            }}
          >
            <div style={{ font: `500 11px ${FONT_MONO}`, letterSpacing: '.16em', color: 'rgba(255,255,255,.5)' }}>
              CHECK YOUR EMAIL
            </div>
            <h1
              style={{
                margin: '18px 0 0',
                font: `200 32px/1.2 ${FONT_SORA}`,
                letterSpacing: '-.02em',
              }}
            >
              Confirm your account
            </h1>
            <p
              style={{
                margin: '16px 0 0',
                font: `300 14px/1.7 ${FONT_SORA}`,
                color: 'rgba(255,255,255,.6)',
              }}
            >
              We sent a confirmation link to <strong style={{ color: '#fff' }}>{email}</strong>. Click it to
              activate your account, then enter the war room.
            </p>
            <a
              href="/auth/login"
              className="maa-cta"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: 24,
                padding: '15px 20px',
                borderRadius: 10,
                background: 'linear-gradient(120deg,#f0c574,#e8b04b)',
                color: '#1a1204',
                font: `600 13.5px ${FONT_SORA}`,
                textDecoration: 'none',
              }}
            >
              Back to login
            </a>
          </div>
        </div>
        <GatewayShellStyles />
      </div>
    );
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
      <GatewayBackground />
      <GatewayHeader />

      <div
        style={{
          position: 'relative',
          display: 'flex',
          justifyContent: 'center',
          padding: '56px 48px 0',
        }}
      >
        <form
          onSubmit={handleSubmit}
          style={{
            width: '100%',
            maxWidth: 420,
            padding: 30,
            border: '1px solid rgba(255,255,255,.1)',
            borderRadius: 18,
            background: 'linear-gradient(180deg, rgba(255,255,255,.05), rgba(255,255,255,.012))',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
          }}
        >
          <div style={{ font: `500 11px ${FONT_MONO}`, letterSpacing: '.16em', color: 'rgba(255,255,255,.5)' }}>
            START THE ART
          </div>
          <h1
            style={{
              margin: '18px 0 0',
              font: `200 32px/1.2 ${FONT_SORA}`,
              letterSpacing: '-.02em',
            }}
          >
            Create your account
          </h1>
          <p
            style={{
              margin: '12px 0 0',
              font: `300 13.5px/1.6 ${FONT_SORA}`,
              color: 'rgba(255,255,255,.55)',
            }}
          >
            Set your credentials to open a new war room.
          </p>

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
              minLength={6}
              autoComplete="new-password"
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
            <p style={{ marginTop: 12, font: `400 12.5px ${FONT_SORA}`, color: '#ff8a8a' }}>{error}</p>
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
              background: loading ? 'rgba(232,176,75,.4)' : 'linear-gradient(120deg,#f0c574,#e8b04b)',
              color: '#1a1204',
              font: `600 13.5px ${FONT_SORA}`,
              cursor: loading ? 'not-allowed' : 'pointer',
            }}
          >
            {loading ? 'Creating account…' : 'Start the art — new account'}
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '22px 0' }}>
            <span style={{ flex: 1, height: 1, background: 'rgba(255,255,255,.1)' }} />
            <span style={{ font: `400 10px ${FONT_MONO}`, color: 'rgba(255,255,255,.35)' }}>OR</span>
            <span style={{ flex: 1, height: 1, background: 'rgba(255,255,255,.1)' }} />
          </div>

          <a
            href="/auth/login"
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
            Already have an account? Enter the war room
          </a>
        </form>
      </div>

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

      <GatewayShellStyles />
    </div>
  );
}
