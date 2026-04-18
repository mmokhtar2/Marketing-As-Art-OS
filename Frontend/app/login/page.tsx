'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { login, signup, signInWithOAuth } from './actions';
import { Mail, Lock } from 'lucide-react';

export default function LoginPage() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const stars = useMemo(
    () =>
      Array.from({ length: 40 }).map((_, i) => ({
        id: i,
        left: `${Math.random() * 100}%`,
        top: `${Math.random() * 100}%`,
        size: `${Math.random() * 2 + 1}px`,
        duration: `${10 + Math.random() * 20}s`,
        delay: `-${Math.random() * 20}s`,
      })),
    []
  );

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-black text-white font-sans">
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @keyframes drift {
              0% { transform: translateY(0) translateX(0) scale(1); opacity: 0; }
              20% { opacity: 0.8; }
              80% { opacity: 0.8; }
              100% { transform: translateY(-200px) translateX(100px) scale(1.5); opacity: 0; }
            }
            html, body {
              overflow: hidden !important;
              height: 100%;
              width: 100%;
              margin: 0;
            }
            .content-scaler {
              transform: scale(0.85);
              transform-origin: center center;
              width: 100%;
              height: 100%;
              display: flex;
              flex-direction: column;
              justify-content: center;
              align-items: center;
            }
            @media (min-width: 1024px) {
              .content-scaler { transform: scale(0.9); }
            }
            @media (min-width: 1440px) {
              .content-scaler { transform: scale(1); }
            }
          `,
        }}
      />

      {/* Background Image */}
      <div
        className="absolute inset-0 z-0"
        style={{
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/1.jpg')",
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
        }}
      />

      {/* Particles */}
      {mounted && (
        <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden">
          {stars.map((star) => (
            <div
              key={star.id}
              className="absolute bg-white rounded-full"
              style={{
                left: star.left,
                top: star.top,
                width: star.size,
                height: star.size,
                animation: `drift ${star.duration} linear infinite`,
                animationDelay: star.delay,
                boxShadow: '0 0 8px 1px rgba(165, 243, 252, 0.4)',
              }}
            />
          ))}
        </div>
      )}

      <div className="content-scaler">
        <div className="w-full px-4 flex flex-col items-center">
          <div className="text-center mb-4 flex flex-col items-center gap-2">
            <div className="flex items-center gap-3">
              <img
                src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo88.jpg"
                alt="Logo"
                className="w-8 h-8 md:w-10 md:h-10 object-contain rounded-full shadow-[0_0_12px_rgba(0,209,255,0.4)]"
              />
              <h1 className="text-xl md:text-2xl lg:text-3xl font-bold tracking-wide text-transparent bg-clip-text bg-gradient-to-r from-white to-[#A5F3FC]">
                Marketing As Art
              </h1>
            </div>
            <p className="text-[10px] md:text-xs text-[#A5F3FC]/80 tracking-wide font-light max-w-lg">
              The Art of Marketing, Mastered by Intelligence and Measured by Results.
            </p>
          </div>

          <div className="flex flex-col lg:flex-row w-full justify-between items-stretch gap-6 lg:gap-12 xl:gap-20">
            {/* LOGIN CARD - faces right */}
            <div
              className="w-full lg:w-[360px] xl:w-[380px] mx-auto lg:mx-0 transition-all duration-300 hover:scale-[1.02]"
              style={{ transform: 'perspective(1000px) rotateY(5deg)', transformOrigin: 'center right' }}
            >
              <div className="bg-white/5 backdrop-blur-xl border border-[#00D1FF]/20 rounded-2xl p-5 md:p-6 shadow-xl flex flex-col h-full">
                <form action={login} className="flex flex-col h-full">
                  <h2 className="text-lg md:text-xl font-semibold mb-4 text-center tracking-wide text-white">Enter Your War Room</h2>
                  
                  <div className="space-y-3 mb-4">
                    <div className="relative group">
                      <input name="email" type="email" required placeholder="commander@marketingasart.com" className="w-full bg-white/5 border border-white/10 rounded-xl pl-9 pr-4 py-2.5 text-xs focus:outline-none focus:border-[#00D1FF]/50 transition-all text-white placeholder:text-white/20" />
                      <Mail size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30 group-focus-within:text-[#00D1FF]" />
                    </div>
                    <div className="relative group">
                      <input name="password" type="password" required placeholder="••••••••" className="w-full bg-white/5 border border-white/10 rounded-xl pl-9 pr-4 py-2.5 text-xs focus:outline-none focus:border-[#00D1FF]/50 transition-all text-white placeholder:text-white/20" />
                      <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30 group-focus-within:text-[#00D1FF]" />
                    </div>
                  </div>

                  <button type="submit" className="w-full bg-gradient-to-r from-[#00D1FF] to-[#0082FF] py-2.5 rounded-xl text-white text-[10px] font-black uppercase tracking-[0.2em] shadow-lg mb-5 hover:scale-[1.02] transition-all">
                    Login
                  </button>

                  <div className="relative flex items-center justify-center mb-5">
                    <div className="absolute w-full h-[1px] bg-white/10"></div>
                    <span className="relative bg-black/40 px-3 text-[8px] font-black text-white/20 uppercase tracking-[0.3em]">OR CONNECT</span>
                  </div>

                  <div className="flex justify-center gap-4">
                    <button
                      type="button"
                      onClick={() => signInWithOAuth('google')}
                      title="Google"
                      className="hover:opacity-80 transition-opacity"
                    >
                      <img
                        src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/Icon%20google-.jpg"
                        alt="Google"
                        className="w-8 h-8 object-contain"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => signInWithOAuth('linkedin_oidc')}
                      title="LinkedIn"
                      className="hover:opacity-80 transition-opacity"
                    >
                      <img
                        src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/icon%20linkedin-.jpg"
                        alt="LinkedIn"
                        className="w-8 h-8 object-contain"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => signInWithOAuth('slack')}
                      title="Slack"
                      className="hover:opacity-80 transition-opacity"
                    >
                      <img
                        src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/icon-slack-.jpg"
                        alt="Slack"
                        className="w-8 h-8 object-contain"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => signInWithOAuth('azure' as any)}
                      title="Azure"
                      className="hover:opacity-80 transition-opacity"
                    >
                      <img
                        src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/icons8-azure-48.jpg"
                        alt="Azure"
                        className="w-8 h-8 object-contain"
                      />
                    </button>
                  </div>
                </form>
              </div>
            </div>

            {/* SIGNUP CARD - faces left */}
            <div
              className="w-full lg:w-[360px] xl:w-[380px] mx-auto lg:mx-0 transition-all duration-300 hover:scale-[1.02]"
              style={{ transform: 'perspective(1000px) rotateY(-5deg)', transformOrigin: 'center left' }}
            >
              <div className="bg-white/5 backdrop-blur-xl border border-[#A5F3FC]/20 rounded-2xl p-5 md:p-6 shadow-xl flex flex-col h-full">
                <form action={signup} className="flex flex-col h-full">
                  <h2 className="text-lg md:text-xl font-semibold mb-4 text-center tracking-wide text-white">Start The Art</h2>
                  
                  <div className="space-y-3 mb-5">
                    <input name="email" type="email" required placeholder="you@company.com" className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-xs focus:outline-none focus:border-[#A5F3FC]/50 text-white transition-all placeholder:text-white/20" />
                    <input name="password" type="password" required placeholder="Create Password" className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-xs focus:outline-none focus:border-[#A5F3FC]/50 text-white transition-all placeholder:text-white/20" />
                  </div>

                  <button type="submit" className="w-full bg-gradient-to-r from-[#A5F3FC] to-[#00D1FF] py-2.5 rounded-xl text-[#1a1a1a] text-[10px] font-black uppercase tracking-[0.2em] mb-6 hover:scale-[1.02] transition-all">
                    Sign Up
                  </button>

                  <div className="relative flex items-center justify-center mb-5">
                    <div className="absolute w-full h-[1px] bg-white/10"></div>
                    <span className="relative bg-black/40 px-3 text-[8px] font-black text-white/20 uppercase tracking-[0.3em]">SOCIAL INITIALIZATION</span>
                  </div>

                  <div className="flex justify-center gap-4">
                    <button
                      type="button"
                      onClick={() => signInWithOAuth('google')}
                      title="Google"
                      className="hover:opacity-80 transition-opacity"
                    >
                      <img
                        src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/Icon%20google-.jpg"
                        alt="Google"
                        className="w-8 h-8 object-contain"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => signInWithOAuth('linkedin_oidc')}
                      title="LinkedIn"
                      className="hover:opacity-80 transition-opacity"
                    >
                      <img
                        src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/icon%20linkedin-.jpg"
                        alt="LinkedIn"
                        className="w-8 h-8 object-contain"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => signInWithOAuth('slack')}
                      title="Slack"
                      className="hover:opacity-80 transition-opacity"
                    >
                      <img
                        src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/icon-slack-.jpg"
                        alt="Slack"
                        className="w-8 h-8 object-contain"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => signInWithOAuth('azure' as any)}
                      title="Azure"
                      className="hover:opacity-80 transition-opacity"
                    >
                      <img
                        src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/icons8-azure-48.jpg"
                        alt="Azure"
                        className="w-8 h-8 object-contain"
                      />
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}