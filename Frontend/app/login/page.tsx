'use client';
import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  // Generate random stars for the background animation
  const stars = Array.from({ length: 50 }).map((_, i) => ({
    id: i,
    left: `${Math.random() * 100}%`,
    top: `${Math.random() * 100}%`,
    size: `${Math.random() * 3}px`,
    animationDuration: `${10 + Math.random() * 20}s`,
    animationDelay: `-${Math.random() * 20}s`,
  }));

  return (
    <div className="relative h-screen w-full overflow-hidden bg-transparent text-[#FFFFFF] flex flex-col items-center justify-center font-sans">
      
      {/* CSS ANIMATIONS */}
      <style dangerouslySetInnerHTML={{__html: `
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
      `}} />
      
      {/* BACKGROUND IMAGE - FULLY VISIBLE, NO DARKNESS, COVERS ENTIRE FRAME */}
      <div
        className="absolute inset-0 z-0"
        style={{
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/1.jpg')",
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
        }}
      />

      {/* ANIMATED SPACE LAYER (Stars & Planets/Nebulas) */}
      {mounted && (
        <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden">
          {/* Animated Stars */}
          {stars.map((star) => (
            <div
              key={star.id}
              className="absolute bg-white rounded-full"
              style={{
                left: star.left,
                top: star.top,
                width: star.size,
                height: star.size,
                animation: `drift ${star.animationDuration} linear infinite`,
                animationDelay: star.animationDelay,
                boxShadow: "0 0 10px 2px rgba(165, 243, 252, 0.4)",
              }}
            />
          ))}
          
          {/* Glowing Planetary / Nebula Orbs - Cyber-Industrial tones only */}
          <div
            className="absolute top-[-10%] left-[-10%] w-[500px] h-[500px] rounded-full blur-[150px] mix-blend-screen"
            style={{ background: 'radial-gradient(circle, rgba(0, 209, 255, 0.25) 0%, rgba(255,255,255,0) 70%)', animation: 'pulse-slow 8s ease-in-out infinite' }}
          />
          <div
            className="absolute bottom-[-10%] right-[-10%] w-[600px] h-[600px] rounded-full blur-[150px] mix-blend-screen"
            style={{ background: 'radial-gradient(circle, rgba(165, 243, 252, 0.2) 0%, rgba(255,255,255,0) 70%)', animation: 'pulse-slow 12s ease-in-out infinite 2s' }}
          />
        </div>
      )}

      {/* CONTENT WRAPPER - ZOOMED OUT + PERFECTLY CENTERED + NO SCROLL */}
      <div className="relative z-10 w-full max-w-[1280px] px-8 flex flex-col items-center justify-center scale-[0.92] origin-center">
        
        {/* HEADER (Centered above cards) */}
        <div className="text-center mb-10 flex flex-col items-center gap-3">
          <div className="flex items-center gap-4">
            <img src="/Icons/11.jpg" alt="Marketing As Art Logo" className="w-12 h-12 object-contain rounded-full shadow-[0_0_15px_rgba(0,209,255,0.4)]" />
            <h1 className="text-4xl md:text-5xl font-bold tracking-wide text-transparent bg-clip-text bg-gradient-to-r from-[#FFFFFF] to-[#A5F3FC]">
              Marketing As Art
            </h1>
          </div>
          <p className="text-sm md:text-base text-[#A5F3FC]/80 tracking-wide font-light max-w-xl">
            The Art of Marketing, Mastered by Intelligence and Measured by Results.
          </p>
        </div>

        {/* CARDS CONTAINER - COMPRESSED FOR FULL VISIBILITY */}
        <div className="flex flex-col md:flex-row items-stretch justify-between w-full max-w-[1100px] gap-6 md:gap-[10vw]">
          
          {/* LEFT CARD: Enter Your War Room - CYBER-INDUSTRIAL GLASS */}
          <div className="flex-1 w-full max-w-[420px] bg-[#FFFFFF]/10 backdrop-blur-md border border-[#00D1FF]/30 rounded-[2rem] p-6 shadow-[0_0_40px_rgba(0,209,255,0.25)] flex flex-col justify-between">
            <div>
              <h2 className="text-2xl font-semibold mb-6 text-center tracking-wide text-[#FFFFFF]">
                Enter Your War Room
              </h2>
              <div className="space-y-5">
                {/* Email Input */}
                <div className="relative group">
                  <div className="absolute left-4 top-1/2 -translate-y-1/2 text-[#A5F3FC]/50 group-focus-within:text-[#00D1FF] transition-colors">
                    <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                    </svg>
                  </div>
                  <input
                    type="email"
                    placeholder="commander@marketingasart.com"
                    className="w-full bg-[#FFFFFF]/10 border border-[#A5F3FC]/20 rounded-xl pl-12 pr-5 py-4 text-sm focus:outline-none focus:border-[#00D1FF] focus:ring-1 focus:ring-[#00D1FF]/50 transition-all placeholder:text-[#FFFFFF]/40"
                  />
                </div>
                {/* Password Input */}
                <div className="relative group">
                  <div className="absolute left-4 top-1/2 -translate-y-1/2 text-[#A5F3FC]/50 group-focus-within:text-[#00D1FF] transition-colors">
                    <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                  </div>
                  <input
                    type="password"
                    placeholder="••••••••"
                    className="w-full bg-[#FFFFFF]/10 border border-[#A5F3FC]/20 rounded-xl pl-12 pr-5 py-4 text-sm focus:outline-none focus:border-[#00D1FF] focus:ring-1 focus:ring-[#00D1FF]/50 transition-all placeholder:text-[#FFFFFF]/40"
                  />
                </div>
                {/* Extras Row */}
                <div className="flex items-center justify-between text-xs text-[#A5F3FC]/70 px-1">
                  <label className="flex items-center gap-2 cursor-pointer hover:text-[#FFFFFF] transition-colors">
                    <input type="checkbox" className="w-4 h-4 rounded border-[#A5F3FC]/30 bg-[#FFFFFF]/10 focus:ring-[#00D1FF] accent-[#00D1FF]" />
                    Remember me
                  </label>
                  <a href="#" className="hover:text-[#00D1FF] transition-colors">Forgot password?</a>
                </div>
                {/* Button */}
                <button
                  onClick={() => router.push('/dashboard')}
                  className="w-full mt-4 bg-gradient-to-r from-[#00D1FF] to-[#A5F3FC] border border-[#FFFFFF]/30 py-4 rounded-xl text-[#475569] text-sm font-semibold tracking-wide hover:shadow-[0_0_20px_rgba(0,209,255,0.5)] transition-all transform hover:-translate-y-0.5"
                >
                  Login
                </button>
              </div>
            </div>
            
            <div className="mt-6">
              <div className="relative flex items-center justify-center mb-6">
                <div className="absolute inset-x-0 h-[1px] bg-[#A5F3FC]/20"></div>
                <span className="relative bg-[#FFFFFF]/10 px-4 text-xs text-[#A5F3FC]/70 tracking-widest uppercase">Or</span>
              </div>
              <div className="flex justify-between items-center text-xs text-[#A5F3FC]/70">
                <span className="flex items-center gap-2 border border-[#A5F3FC]/20 px-4 py-2 rounded-lg bg-[#FFFFFF]/10 w-full justify-between">
                  Log in with passkey
                  <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                </span>
              </div>
            </div>
          </div>

          {/* RIGHT CARD: Start The Art - CYBER-INDUSTRIAL GLASS */}
          <div className="flex-1 w-full max-w-[420px] bg-[#FFFFFF]/10 backdrop-blur-md border border-[#A5F3FC]/30 rounded-[2rem] p-6 shadow-[0_0_40px_rgba(165,243,252,0.25)] flex flex-col justify-between">
            <div>
              <h2 className="text-2xl font-semibold mb-6 text-center tracking-wide text-[#FFFFFF]">
                Start The Art
              </h2>
              <div className="space-y-5">
                {/* Email Input */}
                <div className="relative group">
                  <div className="absolute left-4 top-1/2 -translate-y-1/2 text-[#A5F3FC]/50 group-focus-within:text-[#00D1FF] transition-colors">
                    <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                    </svg>
                  </div>
                  <input
                    type="email"
                    placeholder="you@company.com"
                    className="w-full bg-[#FFFFFF]/10 border border-[#A5F3FC]/20 rounded-xl pl-12 pr-5 py-4 text-sm focus:outline-none focus:border-[#00D1FF] focus:ring-1 focus:ring-[#00D1FF]/50 transition-all placeholder:text-[#FFFFFF]/40"
                  />
                </div>
                {/* Password Input */}
                <div className="relative group">
                  <div className="absolute left-4 top-1/2 -translate-y-1/2 text-[#A5F3FC]/50 group-focus-within:text-[#00D1FF] transition-colors">
                    <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                  </div>
                  <input
                    type="password"
                    placeholder="••••••••"
                    className="w-full bg-[#FFFFFF]/10 border border-[#A5F3FC]/20 rounded-xl pl-12 pr-5 py-4 text-sm focus:outline-none focus:border-[#00D1FF] focus:ring-1 focus:ring-[#00D1FF]/50 transition-all placeholder:text-[#FFFFFF]/40"
                  />
                </div>
                {/* Button */}
                <button
                  onClick={() => router.push('/auth/signup/plan-selection')}
                  className="w-full mt-4 bg-gradient-to-r from-[#A5F3FC] to-[#00D1FF] border border-[#FFFFFF]/30 py-4 rounded-xl text-[#475569] text-sm font-semibold tracking-wide hover:shadow-[0_0_20px_rgba(165,243,252,0.5)] transition-all transform hover:-translate-y-0.5"
                >
                  Sign Up
                </button>
              </div>
            </div>
            
            {/* Social Logins */}
            <div className="mt-6">
              <div className="relative flex items-center justify-center mb-6">
                <div className="absolute inset-x-0 h-[1px] bg-[#A5F3FC]/20"></div>
                <span className="relative bg-[#FFFFFF]/10 px-4 text-xs text-[#A5F3FC]/70 tracking-widest uppercase">Or</span>
              </div>
              
              <div className="flex justify-center gap-4">
                {[
                  { name: 'Google', d: "M12.545,10.239v3.821h5.445c-0.712,2.315-2.647,3.972-5.445,3.972c-3.332,0-6.033-2.701-6.033-6.032s2.701-6.032,6.033-6.032c1.498,0,2.866,0.549,3.921,1.453l2.814-2.814C17.503,2.988,15.139,2,12.545,2C7.021,2,2.543,6.477,2.543,12s4.478,10,10.002,10c8.396,0,10.249-7.85,9.426-11.761H12.545z", color: "#4285F4" },
                  { name: 'Facebook', d: "M15.12,5.32H17V2.14A26.11,26.11,0,0,0,14.26,2C11.54,2,9.68,3.66,9.68,6.7V9.32H6.61v3.56H9.68V22h3.68V12.88h3.06l0.46-3.56H13.36V7.05C13.36,6.02,13.64,5.32,15.12,5.32Z", color: "#1877F2" },
                  { name: 'Apple', d: "M16.338 12.385c-.015-2.618 2.13-3.877 2.228-3.935-1.218-1.78-3.116-2.022-3.794-2.046-1.61-.161-3.14.95-3.961.95-.82 0-2.073-.935-3.414-.91-1.737.025-3.336.953-4.232 2.518-1.815 3.14-.464 7.788 1.304 10.347.865 1.254 1.884 2.651 3.238 2.602 1.306-.05 1.8-.84 3.32-.84 1.517 0 1.983.84 3.336.815 1.385-.025 2.261-1.272 3.12-2.525 1.002-1.464 1.415-2.885 1.436-2.957-.03-.016-2.76-1.059-2.781-4.019zM14.28 4.296c.725-.879 1.213-2.103 1.08-3.323-1.053.042-2.322.702-3.07 1.6-.67.801-1.256 2.048-1.103 3.251 1.173.091 2.373-.647 3.093-1.528z", color: "#ffffff" },
                  { name: 'LinkedIn', d: "M19,3A2,2 0 0,1 21,5V19A2,2 0 0,1 19,21H5A2,2 0 0,1 3,19V5A2,2 0 0,1 5,3H19M18.5,18.5V13.2A3.26,3.26 0 0,0 15.24,9.94C14,9.94 13.4,10.6 13.06,11.12V10.13H10.8V18.5H13.06V13.83C13.06,13.58 13.11,13.33 13.19,13.15C13.4,12.63 13.88,12.09 14.65,12.09C15.68,12.09 16.1,12.87 16.1,14V18.5H18.5M7.12,8.68C7.88,8.68 8.44,8.06 8.44,7.31C8.44,6.56 7.88,5.95 7.12,5.95C6.35,5.95 5.8,6.56 5.8,7.31C5.8,8.06 6.35,8.68 7.12,8.68M6,18.5H8.25V10.13H6V18.5Z", color: "#0A66C2" }
                ].map((social) => (
                  <button key={social.name} className="bg-[#FFFFFF]/10 hover:bg-[#FFFFFF]/20 border border-[#A5F3FC]/30 p-3 rounded-xl transition-colors">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill={social.color}>
                      <path d={social.d} />
                    </svg>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* FOOTER LINK */}
        <div className="mt-8 text-sm text-[#A5F3FC]/60 tracking-wide">
        </div>
      </div>
    </div>
  );
}