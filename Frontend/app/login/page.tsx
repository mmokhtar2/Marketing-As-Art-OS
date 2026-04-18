'use client';

import React, { useEffect, useState } from 'react';
import { login, signup, signInWithOAuth } from './actions';

export default function LoginPage() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const stars = Array.from({ length: 80 }).map((_, i) => ({
    id: i,
    left: `${Math.random() * 100}%`,
    top: `${Math.random() * 100}%`,
    size: `${Math.random() * 4 + 1}px`,
    duration: `${15 + Math.random() * 25}s`,
    delay: `-${Math.random() * 25}s`,
  }));

  return (
    <div className="relative h-screen w-full overflow-hidden bg-transparent text-white flex items-center justify-center font-sans">
      {/* CSS Animations */}
      <style dangerouslySetInnerHTML={{
        __html: `
          @keyframes drift { 0% { transform: translateY(0) translateX(0) scale(1); opacity: 0; } 
                             20% { opacity: 0.9; } 80% { opacity: 0.9; } 
                             100% { transform: translateY(-220px) translateX(120px) scale(1.6); opacity: 0; } }
          @keyframes pulse { 0%,100% { transform: scale(1); opacity: 0.25; } 50% { transform: scale(1.15); opacity: 0.55; } }
        `
      }} />

      {/* BACKGROUND — now using your local assets folder (change filename if needed) */}
      <div
        className="absolute inset-0 z-0"
        style={{
          backgroundImage: "url('/assets/maa-background-main.jpg')", // ← put your main space image here
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
        }}
      />

      {/* Animated stars + nebulae */}
      {mounted && (
        <div className="absolute inset-0 z-10 pointer-events-none overflow-hidden">
          {stars.map(star => (
            <div
              key={star.id}
              className="absolute bg-white rounded-full shadow-[0_0_12px_#67e8f9]"
              style={{
                left: star.left,
                top: star.top,
                width: star.size,
                height: star.size,
                animation: `drift ${star.duration} linear infinite`,
                animationDelay: star.delay,
              }}
            />
          ))}
          {/* Nebula orbs */}
          <div className="absolute top-[-15%] left-[-15%] w-[700px] h-[700px] rounded-full blur-[180px] mix-blend-screen"
               style={{ background: 'radial-gradient(circle, rgba(103,232,249,0.35) 0%, transparent 70%)', animation: 'pulse 9s ease-in-out infinite' }} />
          <div className="absolute bottom-[-10%] right-[-10%] w-[650px] h-[650px] rounded-full blur-[160px] mix-blend-screen"
               style={{ background: 'radial-gradient(circle, rgba(165,243,252,0.25) 0%, transparent 70%)', animation: 'pulse 13s ease-in-out infinite 1.5s' }} />
        </div>
      )}

      {/* Main Content */}
      <div className="relative z-20 w-full max-w-[1280px] px-6 flex flex-col items-center">
        {/* Logo + Header */}
        <div className="text-center mb-12">
          <img src="/Icons/11.jpg" alt="MAA Logo" className="w-16 h-16 mx-auto mb-4 drop-shadow-2xl" />
          <h1 className="text-5xl md:text-6xl font-black tracking-tighter bg-gradient-to-r from-white to-[#67e8f9] bg-clip-text text-transparent">
            Marketing As Art
          </h1>
          <p className="text-[#67e8f9]/80 mt-2 text-lg">The Art of Marketing, Mastered by Intelligence</p>
        </div>

        <div className="flex flex-col lg:flex-row gap-8 w-full max-w-5xl">
          {/* LEFT CARD — War Room (Login) */}
          <div className="flex-1 max-w-md bg-white/10 backdrop-blur-2xl border border-[#67e8f9]/30 rounded-3xl p-8 shadow-2xl">
            <form action={login} className="space-y-6">
              <h2 className="text-2xl font-semibold text-center">Enter Your War Room</h2>
              <input name="email" type="email" required placeholder="commander@marketingasart.com"
                     className="w-full bg-white/10 border border-[#67e8f9]/30 rounded-2xl px-6 py-5 text-white placeholder:text-white/40 focus:outline-none focus:border-[#67e8f9]" />
              <input name="password" type="password" required placeholder="••••••••"
                     className="w-full bg-white/10 border border-[#67e8f9]/30 rounded-2xl px-6 py-5 text-white placeholder:text-white/40 focus:outline-none focus:border-[#67e8f9]" />
              <button type="submit"
                      className="w-full bg-gradient-to-r from-[#00d1ff] to-[#67e8f9] text-black font-bold py-5 rounded-2xl hover:shadow-[0_0_30px_#67e8f9] transition-all">
                LOGIN
              </button>
            </form>
          </div>

          {/* RIGHT CARD — Start The Art (Signup) */}
          <div className="flex-1 max-w-md bg-white/10 backdrop-blur-2xl border border-[#67e8f9]/30 rounded-3xl p-8 shadow-2xl">
            <form action={signup} className="space-y-6">
              <h2 className="text-2xl font-semibold text-center">Start The Art</h2>
              <input name="email" type="email" required placeholder="you@company.com"
                     className="w-full bg-white/10 border border-[#67e8f9]/30 rounded-2xl px-6 py-5 text-white placeholder:text-white/40 focus:outline-none focus:border-[#67e8f9]" />
              <input name="password" type="password" required placeholder="••••••••"
                     className="w-full bg-white/10 border border-[#67e8f9]/30 rounded-2xl px-6 py-5 text-white placeholder:text-white/40 focus:outline-none focus:border-[#67e8f9]" />
              <button type="submit"
                      className="w-full bg-gradient-to-r from-[#67e8f9] to-[#00d1ff] text-black font-bold py-5 rounded-2xl hover:shadow-[0_0_30px_#67e8f9] transition-all">
                SIGN UP
              </button>
            </form>
          </div>
        </div>

        {/* Social Buttons */}
        <div className="mt-10 text-center">
          <p className="text-xs uppercase tracking-widest text-[#67e8f9]/70 mb-4">Or connect with</p>
          <div className="flex justify-center gap-4">
            <button onClick={() => signInWithOAuth('google')} className="w-12 h-12 bg-white/10 hover:bg-white/20 rounded-2xl flex items-center justify-center transition-all">G</button>
            <button onClick={() => signInWithOAuth('linkedin_oidc')} className="w-12 h-12 bg-white/10 hover:bg-white/20 rounded-2xl flex items-center justify-center transition-all">in</button>
            <button onClick={() => signInWithOAuth('azure')} className="w-12 h-12 bg-white/10 hover:bg-white/20 rounded-2xl flex items-center justify-center transition-all">A</button>
            <button onClick={() => signInWithOAuth('slack')} className="w-12 h-12 bg-white/10 hover:bg-white/20 rounded-2xl flex items-center justify-center transition-all">S</button>
          </div>
        </div>
      </div>
    </div>
  );
}