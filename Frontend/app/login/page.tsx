'use client';
import React, { useEffect, useState } from 'react';
// IMPORT the actions we created earlier
import { login, signup } from './actions';

export default function LoginPage() {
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
      
      <div
        className="absolute inset-0 z-0"
        style={{
          backgroundImage: "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/1.jpg')",
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
        }}
      />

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
                animation: `drift ${star.animationDuration} linear infinite`,
                animationDelay: star.animationDelay,
                boxShadow: "0 0 10px 2px rgba(165, 243, 252, 0.4)",
              }}
            />
          ))}
          <div
            className="absolute top-[-10%] left-[-10%] w-[500px] h-[500px] rounded-full blur-[150px] mix-blend-screen"
            style={{ background: 'radial-gradient(circle, rgba(0, 209, 255, 0.25) 0%, rgba(255,255,255,0) 70%)', animation: 'pulse-slow 8s ease-in-out infinite' }}
          />
        </div>
      )}

      <div className="relative z-10 w-full max-w-[1280px] px-8 flex flex-col items-center justify-center scale-[0.92] origin-center">
        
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

        <div className="flex flex-col md:flex-row items-stretch justify-between w-full max-w-[1100px] gap-6 md:gap-[10vw]">
          
          {/* LEFT CARD: LOGIN FORM */}
          <div className="flex-1 w-full max-w-[420px] bg-[#FFFFFF]/10 backdrop-blur-md border border-[#00D1FF]/30 rounded-[2rem] p-6 shadow-[0_0_40px_rgba(0,209,255,0.25)] flex flex-col justify-between">
            <form action={login}>
              <h2 className="text-2xl font-semibold mb-6 text-center tracking-wide text-[#FFFFFF]">
                Enter Your War Room
              </h2>
              <div className="space-y-5">
                <div className="relative group">
                  <div className="absolute left-4 top-1/2 -translate-y-1/2 text-[#A5F3FC]/50 group-focus-within:text-[#00D1FF] transition-colors">
                    <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                    </svg>
                  </div>
                  <input
                    name="email"
                    type="email"
                    required
                    placeholder="commander@marketingasart.com"
                    className="w-full bg-[#FFFFFF]/10 border border-[#A5F3FC]/20 rounded-xl pl-12 pr-5 py-4 text-sm focus:outline-none focus:border-[#00D1FF] transition-all placeholder:text-[#FFFFFF]/40"
                  />
                </div>
                <div className="relative group">
                  <div className="absolute left-4 top-1/2 -translate-y-1/2 text-[#A5F3FC]/50 group-focus-within:text-[#00D1FF] transition-colors">
                    <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                  </div>
                  <input
                    name="password"
                    type="password"
                    required
                    placeholder="••••••••"
                    className="w-full bg-[#FFFFFF]/10 border border-[#A5F3FC]/20 rounded-xl pl-12 pr-5 py-4 text-sm focus:outline-none focus:border-[#00D1FF] transition-all placeholder:text-[#FFFFFF]/40"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full mt-4 bg-gradient-to-r from-[#00D1FF] to-[#A5F3FC] border border-[#FFFFFF]/30 py-4 rounded-xl text-[#475569] text-sm font-semibold tracking-wide hover:shadow-[0_0_20px_rgba(0,209,255,0.5)] transition-all transform hover:-translate-y-0.5"
                >
                  Login
                </button>
              </div>
            </form>
          </div>

          {/* RIGHT CARD: SIGNUP FORM */}
          <div className="flex-1 w-full max-w-[420px] bg-[#FFFFFF]/10 backdrop-blur-md border border-[#A5F3FC]/30 rounded-[2rem] p-6 shadow-[0_0_40px_rgba(165,243,252,0.25)] flex flex-col justify-between">
            <form action={signup}>
              <h2 className="text-2xl font-semibold mb-6 text-center tracking-wide text-[#FFFFFF]">
                Start The Art
              </h2>
              <div className="space-y-5">
                <div className="relative group">
                  <div className="absolute left-4 top-1/2 -translate-y-1/2 text-[#A5F3FC]/50 group-focus-within:text-[#00D1FF] transition-colors">
                    <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                    </svg>
                  </div>
                  <input
                    name="email"
                    type="email"
                    required
                    placeholder="you@company.com"
                    className="w-full bg-[#FFFFFF]/10 border border-[#A5F3FC]/20 rounded-xl pl-12 pr-5 py-4 text-sm focus:outline-none focus:border-[#00D1FF] transition-all placeholder:text-[#FFFFFF]/40"
                  />
                </div>
                <div className="relative group">
                  <div className="absolute left-4 top-1/2 -translate-y-1/2 text-[#A5F3FC]/50 group-focus-within:text-[#00D1FF] transition-colors">
                    <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                  </div>
                  <input
                    name="password"
                    type="password"
                    required
                    placeholder="••••••••"
                    className="w-full bg-[#FFFFFF]/10 border border-[#A5F3FC]/20 rounded-xl pl-12 pr-5 py-4 text-sm focus:outline-none focus:border-[#00D1FF] transition-all placeholder:text-[#FFFFFF]/40"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full mt-4 bg-gradient-to-r from-[#A5F3FC] to-[#00D1FF] border border-[#FFFFFF]/30 py-4 rounded-xl text-[#475569] text-sm font-semibold tracking-wide hover:shadow-[0_0_20px_rgba(165,243,252,0.5)] transition-all transform hover:-translate-y-0.5"
                >
                  Sign Up
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}