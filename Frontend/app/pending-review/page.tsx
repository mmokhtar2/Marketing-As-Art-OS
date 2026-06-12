// app/pending-review/page.tsx
// Shown to new users after completing onboarding — no auth required.

import React from 'react';
import Image from 'next/image';
import { CheckCircle } from 'lucide-react';

export const metadata = {
  title: 'Account Submitted | Marketing As Art',
  description: 'Your account has been submitted for review.',
};

export default function PendingReviewPage() {
  return (
    <div
      className="relative min-h-screen w-full flex flex-col items-center justify-center"
      style={{ fontFamily: "'Violet-Void', sans-serif" }}
    >
      {/* Full-screen background image */}
      <div
        className="fixed inset-0 -z-10 bg-cover bg-center"
        style={{
          backgroundImage:
            "url('https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/24.jpg')",
        }}
      />
      {/* Dark overlay */}
      <div className="fixed inset-0 -z-10 bg-black/70" />

      {/* Top-left logo — matches ecosystem-connect */}
      <div className="fixed top-5 left-6 z-50 flex items-center gap-3">
        <div className="w-10 h-10 rounded-full overflow-hidden border border-white/30 shadow-lg">
          <Image
            src="https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo88.jpg"
            alt="MAA Logo"
            width={40}
            height={40}
            className="object-cover"
          />
        </div>
        <div>
          <h2 className="text-sm font-black uppercase tracking-wider text-[#F8FAFC]">
            Marketing As Art
          </h2>
          <p className="text-[8px] font-mono text-[#C4B5FD] tracking-wide">
            OS Platform
          </p>
        </div>
      </div>

      {/* Main card */}
      <div className="relative z-10 flex flex-col items-center text-center px-6 max-w-lg w-full">

        {/* Success icon */}
        <div className="mb-8 flex items-center justify-center w-20 h-20 rounded-full bg-[#8B5CF6]/15 border border-[#8B5CF6]/40 shadow-[0_0_40px_rgba(139,92,246,0.25)]">
          <CheckCircle size={40} className="text-[#8B5CF6]" />
        </div>

        {/* Heading */}
        <h1 className="text-4xl font-black tracking-[0.2em] uppercase text-[#F8FAFC] mb-3">
          You&apos;re on the list.
        </h1>

        {/* Subheading */}
        <p className="text-[#8B5CF6] text-xs tracking-[0.35em] uppercase font-mono mb-8">
          Your application has been submitted.
        </p>

        {/* Divider */}
        <div className="w-16 h-px bg-[#8B5CF6]/40 mb-8" />

        {/* Body */}
        <p className="text-[#C4B5FD] text-sm leading-relaxed mb-10 font-mono">
          We&apos;re reviewing your details and personalizing your MAA OS experience.
          You&apos;ll receive a confirmation email within{' '}
          <span className="text-[#F8FAFC] font-bold">24 hours</span> once your
          account is activated.
        </p>

        {/* Contact note */}
        <p className="text-white/30 text-[10px] font-mono tracking-wider">
          Questions? Reach us at{' '}
          <a
            href="mailto:hello@marketing-as-art.com"
            className="text-[#8B5CF6] hover:text-[#C4B5FD] transition-colors underline underline-offset-2"
          >
            hello@marketing-as-art.com
          </a>
        </p>
      </div>
    </div>
  );
}
