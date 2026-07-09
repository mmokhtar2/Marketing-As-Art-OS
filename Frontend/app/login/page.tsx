'use client';
import React, { useEffect, useState, useMemo, useTransition, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { login, signup, signupEarlyAccess } from './actions';
import { Mail, Lock, Sparkles } from 'lucide-react';
import { createBrowserClient } from '@supabase/ssr';
import type { Provider } from '@supabase/supabase-js';

// --- OAuth helper ---
function OAuthButton({
  provider, redirectTo, children, disabled,
}: {
  provider: Provider; redirectTo: string; children: React.ReactNode; disabled?: boolean;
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
    <button type="button" onClick={handleOAuth} disabled={disabled || pending}
      className="disabled:opacity-50 disabled:cursor-not-allowed">
      {children}
    </button>
  );
}

// --- Error banner ---
function ErrorBanner() {
  const searchParams = useSearchParams();
  const errorMsg = searchParams.get('error');
  if (!errorMsg) return null;
  return (
    <div className="w-full max-w-2xl mx-auto mb-2 px-4 py-2 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-[10px] text-center">
      {decodeURIComponent(errorMsg)}
    </div>
  );
}

// --- useIsEarlyAccess ---
function useIsEarlyAccess() {
  const searchParams = useSearchParams();
  return searchParams.get('earlyAccess') === '1';
}

// --- Main Page ---
export default function LoginPage() {
  const [mounted, setMounted] = useState(false);
  const [loginPending,       startLoginTransition]       = useTransition();
  const [signupPending,      startSignupTransition]      = useTransition();
  const [earlyAccessPending, startEarlyAccessTransition] = useTransition();

  useEffect(() => { setMounted(true); }, []);

  const stars = useMemo(() =>
    Array.from({ length: 40 }).map((_, i) => ({
      id: i,
      left: `${Math.random() * 100}%`,
      top: `${Math.random() * 100}%`,
      size: `${Math.random() * 2 + 1}px`,
      duration: `${10 + Math.random() * 20}s`,
      delay: `-${Math.random() * 20}s`,
    })), []
  );

  return (
    <div className="relative min-h-screen w-screen overflow-x-hidden bg-black text-white font-sans flex flex-col items-center justify-center pb-8">
      <style dangerouslySetInnerHTML={{ __html: `
        @keyframes drift {
          0%   { transform: translateY(0) translateX(0) scale(1); opacity: 0; }
          20%  { opacity: 0.8; }
          80%  { opacity: 0.8; }
          100% { transform: translateY(-200px) translateX(100px) scale(1.5); opacity: 0; }
        }
        @keyframes shimmer {
          0%   { background-position: -200% center; }
          100% { background-position: 200% center; }
        }
        .content-scaler {
          transform: scale(0.7);
          transform-origin: center center;
          width: 100%;
          max-width: 1400px;
          display: flex;
          flex-direction: column;
          justify-content: center;
          align-items: center;
          transition: transform 0.3s ease;
        }
        @media (min-height: 800px) { .content-scaler { transform: scale(0.8); } }
        @media (min-width: 1440px) and (min-height: 900px) { .content-scaler { transform: scale(0.9); } }
        .ea-shimmer {
          background: linear-gradient(90deg, #C9A84C, #f0cc70, #C9A84C);
          background-size: 200% auto;
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          animation: shimmer 3s linear infinite;
        }
      `}} />

      {/* Background */}
      <div className="fixed inset-0 z-0" style={{
        backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/1.jpg')",
        backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat',
      }} />

      {/* Stars */}
      {mounted && (
        <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
          {stars.map((star) => (
            <div key={star.id} className="absolute bg-white rounded-full" style={{
              left: star.left, top: star.top,
              width: star.size, height: star.size,
              animation: `drift ${star.duration} linear infinite`,
              animationDelay: star.delay,
              boxShadow: '0 0 8px 1px rgba(165, 243, 252, 0.4)',
            }} />
          ))}
        </div>
      )}

      <div className="content-scaler relative z-10">
        <div className="w-full px-8 flex flex-col items-center">

          {/* Title */}
          <div className="text-center mb-10 flex flex-col items-center gap-2">
            <div className="flex items-center gap-3">
              <img
                src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo88.jpg"
                alt="Logo"
                className="w-10 h-10 object-contain rounded-full shadow-[0_0_12px_rgba(0,209,255,0.4)]"
              />
              <h1 className="text-2xl md:text-3xl lg:text-4xl font-bold tracking-wide text-transparent bg-clip-text bg-gradient-to-r from-white to-[#A5F3FC]">
                Marketing As Art
              </h1>
            </div>
            <p className="text-xs text-[#A5F3FC]/80 tracking-wide font-light max-w-lg">
              The Art of Marketing, Mastered by Intelligence and Measured by Results.
            </p>
            <p className="text-xs text-white/70 tracking-wide font-light max-w-lg mt-3 leading-relaxed">
              Marketing As Art OS (MAA OS) is an AI-powered marketing platform that helps brands and
              marketers plan, create, and optimize marketing campaigns and social-media content. Sign in
              to build your Brand DNA, generate and evaluate campaigns, and grow your brand across channels.
            </p>
          </div>

          <Suspense fallback={null}><ErrorBanner /></Suspense>

          {/* Two main cards */}
          <div className="flex flex-col lg:flex-row w-full justify-between items-center gap-10 lg:gap-20">

            {/* LOGIN CARD */}
            <div className="w-full max-w-[360px] transition-all duration-500 hover:scale-[1.05]"
              style={{ transform: 'perspective(1200px) rotateY(10deg)' }}>
              <div className="bg-white/5 backdrop-blur-2xl border border-white/20 rounded-2xl p-6 shadow-2xl flex flex-col h-full">
                <form action={(formData) => startLoginTransition(() => login(formData))} className="flex flex-col h-full">
                  <h2 className="text-xl font-semibold mb-6 text-center tracking-wide text-white">Enter Your War Room</h2>
                  <div className="space-y-4 mb-6">
                    <div className="relative group">
                      <input name="email" type="email" required placeholder="commander@marketingasart.com"
                        className="w-full bg-white/5 border border-white/10 rounded-xl pl-10 pr-4 py-3 text-xs focus:outline-none focus:border-[#00E5FF]/50 transition-all text-white placeholder:text-white/20" />
                      <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30 group-focus-within:text-[#00E5FF]" />
                    </div>
                    <div className="relative group">
                      <input name="password" type="password" required placeholder="••••••••"
                        className="w-full bg-white/5 border border-white/10 rounded-xl pl-10 pr-4 py-3 text-xs focus:outline-none focus:border-[#00E5FF]/50 transition-all text-white placeholder:text-white/20" />
                      <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30 group-focus-within:text-[#00E5FF]" />
                    </div>
                  </div>
                  <button type="submit" disabled={loginPending}
                    className="w-full bg-gradient-to-r from-[#00E5FF] to-[#0082FF] py-3 rounded-xl text-white text-[10px] font-black uppercase tracking-[0.2em] shadow-lg mb-6 hover:shadow-[#00E5FF]/20 transition-all disabled:opacity-60">
                    {loginPending ? 'Authenticating...' : 'Login'}
                  </button>
                  <div className="relative flex items-center justify-center mb-6">
                    <div className="absolute w-full h-[1px] bg-white/10" />
                    <span className="relative bg-black/40 px-3 text-[8px] font-black text-white/20 uppercase tracking-[0.3em]">SECURE ACCESS</span>
                  </div>
                  <div className="flex justify-center gap-5">
                    <OAuthButton provider="google" redirectTo="/dashboard" disabled={loginPending}>
                      <img src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/Icon%20google-.jpg" className="w-8 h-8 opacity-80 hover:opacity-100 hover:scale-110 transition-all" alt="Google" />
                    </OAuthButton>
                    <OAuthButton provider="linkedin_oidc" redirectTo="/dashboard" disabled={loginPending}>
                      <img src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/icon%20linkedin-.jpg" className="w-8 h-8 opacity-80 hover:opacity-100 hover:scale-110 transition-all" alt="LinkedIn" />
                    </OAuthButton>
                    <OAuthButton provider="slack" redirectTo="/dashboard" disabled={loginPending}>
                      <img src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/icon-slack-.jpg" className="w-8 h-8 opacity-80 hover:opacity-100 hover:scale-110 transition-all" alt="Slack" />
                    </OAuthButton>
                    <OAuthButton provider="azure" redirectTo="/dashboard" disabled={loginPending}>
                      <img src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/azure-color.png" className="w-8 h-8 opacity-80 hover:opacity-100 hover:scale-110 transition-all" alt="Azure" />
                    </OAuthButton>
                  </div>
                </form>
              </div>
            </div>

            {/* SIGNUP CARD */}
            <div className="w-full max-w-[360px] transition-all duration-500 hover:scale-[1.05]"
              style={{ transform: 'perspective(1200px) rotateY(-10deg)' }}>
              <div className="bg-white/5 backdrop-blur-2xl border border-[#A5F3FC]/20 rounded-2xl p-6 shadow-2xl flex flex-col h-full">
                <form action={(formData) => startSignupTransition(() => signup(formData))} className="flex flex-col h-full">
                  <h2 className="text-xl font-semibold mb-6 text-center tracking-wide text-white">Start The Art</h2>
                  <div className="space-y-4 mb-6">
                    <input name="email" type="email" required placeholder="you@company.com"
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-xs focus:outline-none focus:border-[#A5F3FC]/50 text-white transition-all placeholder:text-white/20" />
                    <input name="password" type="password" required placeholder="Create Password"
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-xs focus:outline-none focus:border-[#A5F3FC]/50 text-white transition-all placeholder:text-white/20" />
                  </div>
                  <button type="submit" disabled={signupPending}
                    className="w-full bg-gradient-to-r from-[#A5F3FC] to-[#00E5FF] py-3 rounded-xl text-[#1a1a1a] text-[10px] font-black uppercase tracking-[0.2em] mb-6 hover:shadow-[#A5F3FC]/20 transition-all disabled:opacity-60">
                    {signupPending ? 'Creating Account...' : 'Sign Up'}
                  </button>
                  <div className="relative flex items-center justify-center mb-6">
                    <div className="absolute w-full h-[1px] bg-white/10" />
                    <span className="relative bg-black/40 px-3 text-[8px] font-black text-white/20 uppercase tracking-[0.3em]">NEW COMMANDER</span>
                  </div>
                  <div className="flex justify-center gap-5">
                    <OAuthButton provider="google" redirectTo="/auth/signup/plan-selection" disabled={signupPending}>
                      <img src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/Icon%20google-.jpg" className="w-8 h-8 opacity-80 hover:opacity-100 hover:scale-110 transition-all" alt="Google" />
                    </OAuthButton>
                    <OAuthButton provider="linkedin_oidc" redirectTo="/auth/signup/plan-selection" disabled={signupPending}>
                      <img src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/icon%20linkedin-.jpg" className="w-8 h-8 opacity-80 hover:opacity-100 hover:scale-110 transition-all" alt="LinkedIn" />
                    </OAuthButton>
                    <OAuthButton provider="slack" redirectTo="/auth/signup/plan-selection" disabled={signupPending}>
                      <img src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/icon-slack-.jpg" className="w-8 h-8 opacity-80 hover:opacity-100 hover:scale-110 transition-all" alt="Slack" />
                    </OAuthButton>
                    <OAuthButton provider="azure" redirectTo="/auth/signup/plan-selection" disabled={signupPending}>
                      <img src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/azure-color.png" className="w-8 h-8 opacity-80 hover:opacity-100 hover:scale-110 transition-all" alt="Azure" />
                    </OAuthButton>
                  </div>
                </form>
              </div>
            </div>

          </div>

          {/* EARLY ACCESS CARD */}
          <Suspense fallback={null}>
            <EarlyAccessCard
              earlyAccessPending={earlyAccessPending}
              startEarlyAccessTransition={startEarlyAccessTransition}
            />
          </Suspense>

          {/* Privacy Policy */}
          <div className="mt-8 flex items-center gap-4 text-white/20 text-[9px] uppercase tracking-[0.3em]">
            <a href="https://www.marketingasart.art/privacy" target="_blank" rel="noopener noreferrer"
              className="hover:text-[#C9A84C] transition-colors">
              Privacy Policy
            </a>
            <span>·</span>
            <a href="/terms" className="hover:text-white/50 transition-colors">Terms</a>
          </div>

        </div>
      </div>
    </div>
  );
}

// --- Early Access Card (needs Suspense for useSearchParams) ---
function EarlyAccessCard({
  earlyAccessPending,
  startEarlyAccessTransition,
}: {
  earlyAccessPending: boolean;
  startEarlyAccessTransition: React.TransitionStartFunction;
}) {
  const isEarlyAccess = useIsEarlyAccess();

  return (
    <div className={`w-full max-w-[780px] mt-8 transition-all duration-700 ${isEarlyAccess ? 'opacity-100 scale-100' : 'opacity-80 scale-[0.98] hover:opacity-100 hover:scale-100'}`}>
      {/* Badge header */}
      <div className="flex items-center justify-center gap-2 mb-4">
        <div className="h-[1px] flex-1 bg-gradient-to-r from-transparent to-[#C9A84C]/40" />
        <div className="flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#C9A84C]/10 border border-[#C9A84C]/30">
          <Sparkles size={11} className="text-[#C9A84C] animate-pulse" />
          <span className="ea-shimmer text-[10px] font-black uppercase tracking-[0.4em]">Early Access</span>
          <Sparkles size={11} className="text-[#C9A84C] animate-pulse" />
        </div>
        <div className="h-[1px] flex-1 bg-gradient-to-l from-transparent to-[#C9A84C]/40" />
      </div>

      <div className="bg-gradient-to-br from-[#C9A84C]/10 to-[#8B6914]/5 backdrop-blur-2xl border border-[#C9A84C]/30 rounded-2xl p-6 shadow-[0_0_40px_rgba(201,168,76,0.1)]">
        <div className="flex flex-col lg:flex-row items-center gap-8">

          {/* Description */}
          <div className="flex-1 text-center lg:text-left">
            <h3 className="text-lg font-black tracking-wide text-[#C9A84C] mb-2">Join the Founding Circle</h3>
            <p className="text-white/50 text-xs leading-relaxed max-w-xs">
              Skip plan selection — get instant access to the full MAA OS. Build your Brand DNA, define your audience, and start dominating your market today.
            </p>
            <div className="mt-3 flex flex-wrap gap-2 justify-center lg:justify-start">
              {['Full Platform Access', 'Brand DNA Setup', 'No Plan Required'].map(tag => (
                <span key={tag} className="px-2 py-0.5 rounded-full bg-[#C9A84C]/10 border border-[#C9A84C]/20 text-[#C9A84C]/80 text-[9px] font-bold uppercase tracking-wider">
                  &#10003; {tag}
                </span>
              ))}
            </div>
          </div>

          {/* Form */}
          <div className="w-full lg:w-[320px]">
            <form
              action={(formData) => startEarlyAccessTransition(() => signupEarlyAccess(formData))}
              className="space-y-3"
            >
              <div className="relative group">
                <input name="email" type="email" required placeholder="you@company.com"
                  className="w-full bg-black/30 border border-[#C9A84C]/30 rounded-xl pl-10 pr-4 py-3 text-xs focus:outline-none focus:border-[#C9A84C]/70 text-white transition-all placeholder:text-white/20" />
                <Mail size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#C9A84C]/40 group-focus-within:text-[#C9A84C]" />
              </div>
              <div className="relative group">
                <input name="password" type="password" required placeholder="Create Password"
                  className="w-full bg-black/30 border border-[#C9A84C]/30 rounded-xl pl-10 pr-4 py-3 text-xs focus:outline-none focus:border-[#C9A84C]/70 text-white transition-all placeholder:text-white/20" />
                <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#C9A84C]/40 group-focus-within:text-[#C9A84C]" />
              </div>
              <button type="submit" disabled={earlyAccessPending}
                className="w-full py-3 rounded-xl text-[10px] font-black uppercase tracking-[0.2em] transition-all disabled:opacity-60 flex items-center justify-center gap-2"
                style={{
                  background: 'linear-gradient(135deg, #C9A84C, #f0cc70, #C9A84C)',
                  backgroundSize: '200% auto',
                  color: '#000',
                  boxShadow: '0 4px 20px rgba(201,168,76,0.3)',
                }}
              >
                <Sparkles size={13} />
                {earlyAccessPending ? 'Activating Access...' : 'Activate Early Access'}
              </button>
            </form>

            <div className="relative flex items-center justify-center my-4">
              <div className="absolute w-full h-[1px] bg-[#C9A84C]/15" />
              <span className="relative bg-black/40 px-3 text-[8px] font-black text-[#C9A84C]/30 uppercase tracking-[0.3em]">OR CONTINUE WITH</span>
            </div>
            <div className="flex justify-center gap-5">
              <OAuthButton provider="google" redirectTo="/auth/signup/brand-dna" disabled={earlyAccessPending}>
                <img src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/Icon%20google-.jpg" className="w-8 h-8 opacity-80 hover:opacity-100 hover:scale-110 transition-all" alt="Google" />
              </OAuthButton>
              <OAuthButton provider="linkedin_oidc" redirectTo="/auth/signup/brand-dna" disabled={earlyAccessPending}>
                <img src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/icon%20linkedin-.jpg" className="w-8 h-8 opacity-80 hover:opacity-100 hover:scale-110 transition-all" alt="LinkedIn" />
              </OAuthButton>
              <OAuthButton provider="slack" redirectTo="/auth/signup/brand-dna" disabled={earlyAccessPending}>
                <img src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/icon-slack-.jpg" className="w-8 h-8 opacity-80 hover:opacity-100 hover:scale-110 transition-all" alt="Slack" />
              </OAuthButton>
              <OAuthButton provider="azure" redirectTo="/auth/signup/brand-dna" disabled={earlyAccessPending}>
                <img src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/azure-color.png" className="w-8 h-8 opacity-80 hover:opacity-100 hover:scale-110 transition-all" alt="Azure" />
              </OAuthButton>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
