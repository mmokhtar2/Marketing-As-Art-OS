'use client';
import { PRODUCT_NAME } from "@/lib/brand";
import React, { useEffect, useState, useTransition, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { login, signup, signupEarlyAccess } from './actions';
import { Sparkles } from 'lucide-react';
import { createBrowserClient } from '@supabase/ssr';
import type { Provider } from '@supabase/supabase-js';
import { MaaButton, MaaField, MaaCard, FigureNote, NotComputed } from '@/components/maa';
import WorkEmailField from '@/components/auth/WorkEmailField';

// --- OAuth helper ---
// UNCHANGED functional core: createBrowserClient + supabase.auth.signInWithOAuth.
// Only addition is `label`, used for the accessible name of the icon-only button.
function OAuthButton({
  provider, redirectTo, children, disabled, label,
}: {
  provider: Provider; redirectTo: string; children: React.ReactNode; disabled?: boolean; label: string;
}) {
  const [pending, setPending] = useState(false);

  const handleOAuth = async () => {
    setPending(true);
    try {
      const supabase = createBrowserClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { auth: { flowType: 'pkce' } }
      );
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(redirectTo)}`,
        },
      });
      if (error) throw error;
      if (data?.url) window.location.href = data.url;
    } catch {
      window.location.href = `/login?error=${encodeURIComponent('OAuth sign-in failed. Please try again.')}`;
    } finally {
      setPending(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleOAuth}
      disabled={disabled || pending}
      aria-label={label}
      title={label}
      className="maa-lift inline-flex h-11 w-11 items-center justify-center rounded-maa-control border border-maa bg-[rgba(255,255,255,0.02)] transition-colors hover:border-maa-strong disabled:cursor-not-allowed disabled:opacity-50"
    >
      {children}
    </button>
  );
}

const OAUTH_PROVIDERS: { provider: Provider; label: string; src: string }[] = [
  { provider: 'google', label: 'Continue with Google', src: 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/Icon%20google-.jpg' },
  { provider: 'linkedin_oidc', label: 'Continue with LinkedIn', src: 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/icon%20linkedin-.jpg' },
  // Fixed 2026-09-03: this was provider 'slack'. Supabase retired that provider
  // in favour of 'slack_oidc' (Sign in with Slack / OpenID Connect), and the old
  // name is no longer accepted -- /auth/v1/authorize?provider=slack answers 400,
  // so the Slack button on the sign-in page could never complete a login. Verified
  // live against the project's own auth endpoint: 'slack' -> 400, 'slack_oidc' ->
  // redirect to Slack.
  { provider: 'slack_oidc', label: 'Continue with Slack', src: 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/icon-slack-.jpg' },
  { provider: 'azure', label: 'Continue with Microsoft Azure', src: 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/azure-color.png' },
];

// One primary form, two providers: the rest stay configured server-side but are not offered here.
const SHOWN_PROVIDERS: Provider[] = ['google', 'azure'];

function OAuthRow({ redirectTo, disabled }: { redirectTo: string; disabled?: boolean }) {
  return (
    <div className="flex justify-center gap-3">
      {OAUTH_PROVIDERS.filter((p) => SHOWN_PROVIDERS.includes(p.provider)).map(({ provider, label, src }) => (
        <OAuthButton key={provider} provider={provider} redirectTo={redirectTo} disabled={disabled} label={label}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="" aria-hidden="true" className="h-7 w-7 rounded-maa-chip object-contain" />
        </OAuthButton>
      ))}
    </div>
  );
}

function Divider({ children }: { children: React.ReactNode }) {
  return (
    <div className="my-5 flex items-center gap-3">
      <span className="h-px flex-1 bg-[rgba(255,255,255,0.08)]" />
      <span className="font-mono text-[9px] uppercase tracking-[0.3em] text-maa-38">{children}</span>
      <span className="h-px flex-1 bg-[rgba(255,255,255,0.08)]" />
    </div>
  );
}

// --- Error banner (useSearchParams — must stay inside Suspense) ---
function ErrorBanner() {
  const searchParams = useSearchParams();
  const errorMsg = searchParams.get('error');
  if (!errorMsg) return null;
  return (
    <div
      role="alert"
      className="mx-auto mb-6 w-full max-w-2xl rounded-maa-control border border-red-500/30 bg-red-500/10 px-4 py-3 text-center text-[11px] text-red-300"
    >
      {decodeURIComponent(errorMsg)}
    </div>
  );
}

// --- useIsEarlyAccess ---
function useIsEarlyAccess() {
  const searchParams = useSearchParams();
  return searchParams.get('earlyAccess') === '1';
}

// --- Gateway flow strip (static onboarding sequence label, NOT live state) ---
const GATEWAY_STEPS = [
  'AUTH',
  'SESSION CLASS',
  'BRAND MEMORY PRELOAD',
  'PERSONAS',
  'CAMPAIGN HISTORY',
  '/WAR-ROOM',
];

function GatewayStrip() {
  return (
    <div className="mt-12 w-full max-w-5xl">
      <div className="mb-3 flex items-center justify-center gap-3">
        <span className="font-mono text-[10px] uppercase tracking-[0.32em] text-maa-45">Gateway</span>
        <FigureNote kind="local-demo" prefix="SEQUENCE LABEL" />
      </div>
      <ol className="flex flex-wrap items-center justify-center gap-x-2 gap-y-2">
        {GATEWAY_STEPS.map((step, i) => (
          <li key={step} className="flex items-center gap-2">
            <span className="rounded-maa-chip border border-maa px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.16em] text-maa-55">
              {step}
            </span>
            {i < GATEWAY_STEPS.length - 1 ? (
              <span aria-hidden="true" className="font-mono text-[10px] text-maa-38">→</span>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

// --- 3-column context row. No real data source exists in the app for these,
// so each renders NotComputed + a FigureNote rather than a fabricated number. ---
const CONTEXT_STATS = [
  { label: 'Operators Onboarded', caption: 'Requires a live account-count endpoint.' },
  { label: 'Brand Memories Indexed', caption: 'Requires a live SKB index endpoint.' },
  { label: 'Campaigns Orchestrated', caption: 'Requires a live campaign-history endpoint.' },
];

function ContextRow() {
  return (
    <div className="mt-10 grid w-full max-w-5xl grid-cols-3 gap-4 maa-md:grid-cols-1">
      {CONTEXT_STATS.map((s) => (
        <MaaCard key={s.label} as="div" className="text-center">
          <div className="font-sora text-2xl text-maa-accent-light">
            <NotComputed />
          </div>
          <div className="mt-2 font-mono text-[10px] uppercase tracking-[0.18em] text-maa-55">{s.label}</div>
          <div className="mt-3 flex justify-center">
            <FigureNote kind="not-connected" />
          </div>
          <p className="mt-2 text-[11px] text-maa-45">{s.caption}</p>
        </MaaCard>
      ))}
    </div>
  );
}

// --- Main Page ---
export default function LoginPage() {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('mode');
    if (q === 'signup') setMode('signup');
  }, []);
  const [loginPending,       startLoginTransition]       = useTransition();
  const [signupPending,      startSignupTransition]      = useTransition();
  const [earlyAccessPending, startEarlyAccessTransition] = useTransition();

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-maa-bg text-white">
      {/* Radial-gradient hero (amber + violet) over grid-line texture */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          backgroundImage:
            'radial-gradient(60% 45% at 18% 12%, rgba(232,176,75,0.16), transparent 70%), radial-gradient(55% 45% at 84% 8%, rgba(139,92,246,0.14), transparent 72%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 opacity-[0.35]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px)',
          backgroundSize: '64px 64px',
        }}
      />

      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-col items-center px-6 py-16 maa-sm:px-4 maa-sm:py-10">

        {/* Brand lockup */}
        <header className="mb-10 flex flex-col items-center gap-3 text-center">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/Brand%20Logo.jpg"
              alt={`${PRODUCT_NAME} logo`}
              className="h-10 w-10 rounded-full object-contain"
            />
            <h1 className="font-sora text-3xl font-semibold tracking-wide text-white maa-sm:text-2xl">
              {PRODUCT_NAME}
            </h1>
          </div>
          <p className="max-w-lg text-xs text-maa-55">
            The Art of Marketing, Mastered by Intelligence and Measured by Results.
          </p>
        </header>

        <Suspense fallback={null}><ErrorBanner /></Suspense>

        {/* Login + Signup. Early Access replaces this block: two password forms
            on one screen read as a duplicate. */}
        <Suspense fallback={null}><StandardAccess>
        <div className="mx-auto w-full max-w-md">
          <div role="tablist" aria-label="Log in or create an account" className="mb-4 grid grid-cols-2 gap-2">
            {([['login', 'Log in'], ['signup', 'Create account']] as const).map(([m, label]) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => setMode(m)}
                className={`maa-focus rounded-maa-control border px-3 py-2 font-mono text-[11px] uppercase tracking-[0.14em] transition-colors ${mode === m ? 'border-maa-accent text-white' : 'border-maa text-maa-55 hover:text-white'}`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* LOGIN CARD */}
          {mode === 'login' && (
          <MaaCard as="section" className="w-full">
            <form action={(formData) => startLoginTransition(() => login(formData))} className="flex flex-col">
              <h2 className="mb-6 text-center font-sora text-lg tracking-wide text-white">Enter Your War Room</h2>
              <div className="flex flex-col gap-4">
                <MaaField
                  label="Email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="commander@marketingasart.com"
                />
                <MaaField
                  label="Password"
                  name="password"
                  type="password"
                  required
                  autoComplete="current-password"
                  placeholder="••••••••"
                />
              </div>
              <MaaButton type="submit" variant="cta" size="md" disabled={loginPending} className="mt-6 w-full">
                {loginPending ? 'Authenticating…' : 'Login'}
              </MaaButton>
              <a
                href="/forgot-password"
                className="mt-3 text-center font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45 transition-colors hover:text-maa-accent"
              >
                Forgot password?
              </a>
              <Divider>Secure Access</Divider>
              <OAuthRow redirectTo="/dashboard" disabled={loginPending} />
            </form>
          </MaaCard>
          )}

          {/* SIGNUP CARD */}
          {mode === 'signup' && (
          <MaaCard as="section" className="w-full">
            <form action={(formData) => startSignupTransition(() => signup(formData))} className="flex flex-col">
              <h2 className="mb-6 text-center font-sora text-lg tracking-wide text-white">Start The Art</h2>
              <div className="flex flex-col gap-4">
                <WorkEmailField entryPoint="signup" />
                <MaaField
                  label="Password"
                  name="password"
                  type="password"
                  required
                  autoComplete="new-password"
                  placeholder="Create Password"
                />
              </div>
              <MaaButton type="submit" variant="cta" size="md" disabled={signupPending} className="mt-6 w-full">
                {signupPending ? 'Creating Account…' : 'Sign Up'}
              </MaaButton>
              <Divider>New Commander</Divider>
              <OAuthRow redirectTo="/plan-selection" disabled={signupPending} />
            </form>
          </MaaCard>
          )}

          <a href="/login?earlyAccess=1" className="mt-4 block text-center font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45 hover:text-maa-accent">
            Request early access
          </a>
        </div>
        </StandardAccess></Suspense>

        {/* EARLY ACCESS CARD (uses useSearchParams — Suspense required) */}
        <Suspense fallback={null}>
          <EarlyAccessCard
            earlyAccessPending={earlyAccessPending}
            startEarlyAccessTransition={startEarlyAccessTransition}
          />
        </Suspense>

        <ContextRow />
        <GatewayStrip />

        {/* Privacy Policy */}
        <nav aria-label="Legal" className="mt-12 flex items-center gap-4 font-mono text-[9px] uppercase tracking-[0.3em] text-maa-38">
          <a
            href="https://www.biaaai.com/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className="transition-colors hover:text-maa-accent"
          >
            Privacy Policy
          </a>
          <span aria-hidden="true">·</span>
          <a href="/terms" className="transition-colors hover:text-maa-accent">Terms</a>
        </nav>

      </main>
    </div>
  );
}

function StandardAccess({ children }: { children: React.ReactNode }) {
  return useIsEarlyAccess() ? null : <>{children}</>;
}

// --- Early Access Card (needs Suspense for useSearchParams) ---
function EarlyAccessCard({
  earlyAccessPending,
  startEarlyAccessTransition,
}: {
  earlyAccessPending: boolean;
  startEarlyAccessTransition: React.TransitionStartFunction;
}) {
  if (!useIsEarlyAccess()) return null;

  return (
    <div className="w-full max-w-4xl">
      <div className="mb-4 flex items-center justify-center gap-3">
        <span className="h-px flex-1 bg-[rgba(232,176,75,0.25)]" />
        <span className="inline-flex items-center gap-2 rounded-maa-chip border border-maa-accent bg-[rgba(232,176,75,0.08)] px-3 py-1.5">
          <Sparkles size={11} className="text-maa-accent" aria-hidden="true" />
          <span className="font-mono text-[10px] uppercase tracking-[0.32em] text-maa-accent-label">Early Access</span>
        </span>
        <span className="h-px flex-1 bg-[rgba(232,176,75,0.25)]" />
      </div>

      <MaaCard as="section" highlighted>
        <div className="flex items-center gap-8 maa-md:flex-col maa-md:items-stretch">

          <div className="flex-1">
            <h2 className="font-sora text-lg tracking-wide text-maa-accent-light">Join the Founding Circle</h2>
            <p className="mt-2 max-w-sm text-xs leading-relaxed text-maa-55">
              Skip plan selection — get instant access to the full {PRODUCT_NAME}. Build your Brand DNA, define your audience, and start dominating your market today.
            </p>
            <ul className="mt-4 flex flex-wrap gap-2">
              {['Full Platform Access', 'Brand DNA Setup', 'No Plan Required'].map((tag) => (
                <li
                  key={tag}
                  className="rounded-maa-chip border border-maa bg-[rgba(232,176,75,0.06)] px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.14em] text-maa-accent-label"
                >
                  {tag}
                </li>
              ))}
            </ul>
          </div>

          <div className="w-[320px] maa-md:w-full">
            <form
              action={(formData) => startEarlyAccessTransition(() => signupEarlyAccess(formData))}
              className="flex flex-col gap-4"
            >
              <WorkEmailField entryPoint="signup" />
              <MaaField
                label="Password"
                name="password"
                type="password"
                required
                autoComplete="new-password"
                placeholder="Create Password"
              />
              <MaaButton type="submit" variant="cta" size="md" disabled={earlyAccessPending} className="w-full">
                <Sparkles size={13} aria-hidden="true" />
                {earlyAccessPending ? 'Activating Access…' : 'Activate Early Access'}
              </MaaButton>
            </form>

            <a href="/login" className="mt-3 block text-center font-mono text-[10px] uppercase tracking-[0.16em] text-maa-45 hover:text-maa-accent">
              Already have an account? Log in
            </a>

            <Divider>Or continue with</Divider>
            <OAuthRow redirectTo="/brand-dna" disabled={earlyAccessPending} />
          </div>

        </div>
      </MaaCard>
    </div>
  );
}
