'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { login, signup } from './actions';
import { Fingerprint, Mail, Lock } from 'lucide-react';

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
            @keyframes pulse-slow {
              0%, 100% { transform: scale(1); opacity: 0.3; }
              50% { transform: scale(1.1); opacity: 0.5; }
            }
            /* Ensure no scrollbars anywhere */
            html, body {
              overflow: hidden !important;
              height: 100%;
              width: 100%;
              margin: 0;
              padding: 0;
            }
            /* Scale the entire content to fit perfectly without zoom */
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
              .content-scaler {
                transform: scale(0.9);
              }
            }
            @media (min-width: 1440px) {
              .content-scaler {
                transform: scale(1);
              }
            }
          `,
        }}
      />

      {/* Background Image */}
      <div
        className="absolute inset-0 z-0"
        style={{
          backgroundImage:
            "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/1.jpg')",
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
        }}
      />

      {/* Particles & Glow */}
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
          <div
            className="absolute top-[-10%] left-[-10%] w-[500px] h-[500px] rounded-full blur-[150px] mix-blend-screen"
            style={{
              background:
                'radial-gradient(circle, rgba(0, 209, 255, 0.25) 0%, rgba(255,255,255,0) 70%)',
              animation: 'pulse-slow 8s ease-in-out infinite',
            }}
          />
        </div>
      )}

      {/* Scaled wrapper – ensures everything fits without scroll */}
      <div className="content-scaler">
        <div className="w-full px-4 flex flex-col items-center">
          {/* Header - compact */}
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

          {/* Cards container: extreme sides with massive gap */}
          <div className="flex flex-col lg:flex-row w-full justify-between items-stretch gap-6 lg:gap-12 xl:gap-20">
            {/* LEFT CARD - Login (faces right) */}
            <div
              className="w-full lg:w-[360px] xl:w-[380px] mx-auto lg:mx-0 transition-all duration-300 hover:scale-[1.02]"
              style={{
                transform: 'perspective(1000px) rotateY(5deg)',
                transformOrigin: 'center right',
              }}
            >
              <div className="bg-white/5 backdrop-blur-xl border border-[#00D1FF]/20 rounded-2xl p-5 md:p-6 shadow-xl flex flex-col h-full">
                <form action={login} className="flex flex-col h-full">
                  <h2 className="text-lg md:text-xl font-semibold mb-4 text-center tracking-wide text-white">
                    Enter Your War Room
                  </h2>

                  <div className="space-y-3 mb-4">
                    <div className="relative group">
                      <input
                        name="email"
                        type="email"
                        required
                        placeholder="commander@marketingasart.com"
                        className="w-full bg-white/5 border border-white/10 rounded-xl pl-9 pr-4 py-2.5 text-xs focus:outline-none focus:border-[#00D1FF]/50 transition-all placeholder:text-white/20"
                      />
                      <div className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30 group-focus-within:text-[#00D1FF]">
                        <Mail size={14} />
                      </div>
                    </div>
                    <div className="relative group">
                      <input
                        name="password"
                        type="password"
                        required
                        placeholder="••••••••"
                        className="w-full bg-white/5 border border-white/10 rounded-xl pl-9 pr-4 py-2.5 text-xs focus:outline-none focus:border-[#00D1FF]/50 transition-all placeholder:text-white/20"
                      />
                      <div className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30 group-focus-within:text-[#00D1FF]">
                        <Lock size={14} />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between px-1 mb-4 text-[9px] text-white/40 uppercase tracking-wider font-bold">
                    <label className="flex items-center gap-1.5 cursor-pointer hover:text-white transition-colors">
                      <input type="checkbox" className="rounded border-white/10 bg-white/5 w-3 h-3" /> Remember Me
                    </label>
                    <button type="button" className="hover:text-[#00D1FF] transition-colors">
                      Forgot Password?
                    </button>
                  </div>

                  <button
                    type="submit"
                    className="w-full bg-gradient-to-r from-[#00D1FF] to-[#0082FF] py-2.5 rounded-xl text-white text-[10px] font-black uppercase tracking-[0.2em] shadow-lg shadow-[#00D1FF]/20 hover:scale-[1.02] transition-all active:scale-95 mb-5"
                  >
                    Login
                  </button>

                  <div className="relative flex items-center justify-center mb-5">
                    <div className="absolute w-full h-[1px] bg-white/10"></div>
                    <span className="relative bg-black/40 backdrop-blur-sm px-3 text-[8px] font-black text-white/20 uppercase tracking-[0.3em]">
                      OR
                    </span>
                  </div>

                  <button
                    type="button"
                    className="w-full bg-white/5 border border-white/10 py-2.5 rounded-xl flex items-center justify-between px-4 hover:bg-white/10 transition-all group"
                  >
                    <span className="text-[8px] font-black uppercase tracking-widest text-white/40 group-hover:text-white">
                      Log in with Passkey
                    </span>
                    <Fingerprint size={14} className="text-white/20 group-hover:text-[#00D1FF]" />
                  </button>
                </form>
              </div>
            </div>

            {/* RIGHT CARD - Signup (faces left) */}
            <div
              className="w-full lg:w-[360px] xl:w-[380px] mx-auto lg:mx-0 transition-all duration-300 hover:scale-[1.02]"
              style={{
                transform: 'perspective(1000px) rotateY(-5deg)',
                transformOrigin: 'center left',
              }}
            >
              <div className="bg-white/5 backdrop-blur-xl border border-[#A5F3FC]/20 rounded-2xl p-5 md:p-6 shadow-xl flex flex-col h-full">
                <form action={signup} className="flex flex-col h-full">
                  <h2 className="text-lg md:text-xl font-semibold mb-4 text-center tracking-wide text-white">
                    Start The Art
                  </h2>

                  <div className="space-y-3 mb-5">
                    <input
                      name="email"
                      type="email"
                      required
                      placeholder="you@company.com"
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-xs focus:outline-none focus:border-[#A5F3FC]/50 transition-all placeholder:text-white/20"
                    />
                    <input
                      name="password"
                      type="password"
                      required
                      placeholder="Create Password"
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-xs focus:outline-none focus:border-[#A5F3FC]/50 transition-all placeholder:text-white/20"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full bg-gradient-to-r from-[#A5F3FC] to-[#00D1FF] py-2.5 rounded-xl text-[#1a1a1a] text-[10px] font-black uppercase tracking-[0.2em] shadow-lg shadow-[#A5F3FC]/20 hover:scale-[1.02] transition-all active:scale-95 mb-6"
                  >
                    Sign Up
                  </button>

                  <div className="text-center mt-2">
                    <p className="text-[8px] text-white/20 uppercase tracking-[0.2em]">
                      By signing up, you agree to our Terms of Service
                    </p>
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