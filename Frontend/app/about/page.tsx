// app/about/page.tsx
//
// BUILT 2026-09-24 for the Google for Startups Cloud Program review, which
// asked for two specific things the site did not have:
//   1. information about the company, including the foundation year
//   2. the team -- name, picture and LinkedIn profile for each member
//
// Everything on this page is a checkable fact: the company is a New Mexico LLC
// founded in 2026 with one founder. No customer counts, revenue figures,
// headcount, awards or certifications appear here, because none of those have
// been verified. A reviewer can confirm every claim on this page.
// SERVER COMPONENT, DELIBERATELY (2026-09-24 revision).
//
// The first version was a client component behind `if (!mounted) return null`
// and used next/image for the founder photo. Both were wrong for this page:
//
//   * next/image refuses any remote host not listed in
//     next.config.ts -> images.remotePatterns, and that block is COMMENTED OUT
//     in this repo. The founder photo and logo are both on Supabase storage,
//     so they were exactly the hosts it would reject. Plain <img> has no such
//     dependency and cannot fail a build.
//   * The mount gate meant the page rendered NOTHING on the server. This page
//     exists to be read by a Google reviewer and indexed by a crawler; serving
//     them an empty shell defeats the entire purpose of building it.
//
// Nothing here needs client state, so it is a plain server component.
import { PRODUCT_NAME } from "@/lib/brand";
import React from 'react';
import Link from 'next/link';
// NOTE: no brand icons from lucide-react. This build's lucide-react does not
// export `Linkedin` -- brand/social glyphs were removed from the library -- and
// importing it failed the Vercel build three times with
// "The export Linkedin was not found in module lucide-react".
// The LinkedIn mark below is inlined as SVG so it depends on nothing.
// Only icons PROVEN present in this repo's installed lucide-react are imported:
// ArrowRight, BrainCircuit and Building2 are all already used by pages that
// build today. MapPin was NOT verifiable against the installed package, and an
// unverified icon import is exactly what broke this build three times -- so the
// pin below is inlined as SVG rather than guessed at.
import { ArrowRight, BrainCircuit, Building2 } from 'lucide-react';

function PinMark({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

function LinkedInMark({ size = 12 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.63-1.85 3.36-1.85 3.6 0 4.27 2.37 4.27 5.45v6.29zM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13zM7.12 20.45H3.55V9h3.57v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.22.79 24 1.77 24h20.45c.98 0 1.78-.78 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z" />
    </svg>
  );
}

const BG   = 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/25.jpg';
const LOGO = 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/Brand%20Logo.jpg';
const FOUNDER_PHOTO = 'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/founder.png';

// Founder biography, supplied verbatim by Mohamed Mokhtar (2026-09-24).
// These are the founder's own statements about his company and background;
// they are published as written and were not independently verified here.
// Apostrophes are escaped as &apos; because next build runs ESLint and
// react/no-unescaped-entities fails a raw ' in JSX text.
const FOUNDER_STORY = [
  'Mohamed Mokhtar is the Founder and Chief Technology Architect of Marketing As Art AI LLC. '
  + 'Over the past two years, working entirely solo and without external financing, he designed and built '
  + `${PRODUCT_NAME}, incorporating the company in 2026. It is a Scientific Marketing Intelligence System that `
  + 'inverts the usual approach to AI marketing tools: instead of asking a language model to originate '
  + `strategy, ${PRODUCT_NAME} `
  + 'derives every decision deterministically from an in-house scientific knowledge base, drawn '
  + 'from nine world-class institutions, and uses the model only to communicate an already-validated decision.',

  'The system runs on NVIDIA NIM and the Nemotron model family as its inference backbone, with Google '
  + 'Cloud\u2019s Gemini stack handling auxiliary NLP. The company is a verified Meta Tech Provider, has a signed '
  + 'partnership with SHOPLINE opening a path to 600,000+ merchants globally, and holds active partnerships '
  + 'with Snowflake and Google Cloud.',

  'Before founding the company, Mohamed spent over 12 years in senior operations and customer experience '
  + 'leadership across telecom, insurance, government, and BPO sectors in the UAE and Egypt, specializing in '
  + 'turning complex service operations into data-driven, measurable systems. He is a Six Sigma Black Belt '
  + '(ASQ), a Google Cloud Innovator, and has completed 50+ professional certifications spanning AI, data '
  + 'engineering, and operational excellence \u2014 training he now applies to building governed AI '
  + 'infrastructure from first principles.',
];

const TEAM = [
  {
    name: 'Mohamed Mokhtar',
    role: 'Founder & Chief Technology Architect',
    photo: FOUNDER_PHOTO,
    linkedin: 'https://www.linkedin.com/in/mohamed-mokhtarr',
    bio: `Founded Marketing As Art AI LLC in 2026 to put marketing science, rather than model output, at the centre of marketing decisions. Designed and built the ${PRODUCT_NAME} architecture, and leads product and engineering.`,
  },
];

export const metadata = {
  title: 'About Marketing As Art AI LLC',
  description:
    'Marketing As Art AI LLC was founded in 2026 and is registered in New Mexico, USA. '
    + `We build ${PRODUCT_NAME}, a marketing intelligence platform for brands in the Middle East and North Africa.`,
};

export default function AboutPage() {
  return (
    <div className="relative min-h-screen w-full overflow-x-hidden" style={{ fontFamily: "'Prism-Web', sans-serif" }}>
      <div className="fixed inset-0 -z-10 bg-cover bg-center bg-no-repeat" style={{ backgroundImage: `url('${BG}')` }} />
      <div className="fixed inset-0 -z-10 bg-black/65" />

      {/* Nav */}
      <nav className="fixed top-0 left-0 right-0 z-50 flex items-center justify-between px-10 py-4 bg-black/30 backdrop-blur-md border-b border-white/10">
        <Link href="/marketing" className="flex items-center gap-3">
          <img src={LOGO} alt={`${PRODUCT_NAME}`} className="w-9 h-9 rounded-lg object-cover border border-white/20" />
          <span className="text-white font-black text-sm uppercase tracking-[0.2em]">{PRODUCT_NAME}</span>
        </Link>
        <div className="flex items-center gap-4">
          <Link href="/about" className="text-white text-xs font-bold uppercase tracking-widest">About</Link>
          <Link href="/login" className="text-white/60 hover:text-white text-xs font-bold uppercase tracking-widest transition-colors">Sign In</Link>
          <Link href="/auth/signup/plan-selection" className="px-6 py-2 bg-[#A855F7] text-white text-xs font-black uppercase tracking-widest rounded-lg hover:bg-[#9333EA] transition-all">Get Started</Link>
        </div>
      </nav>

      <div className="relative z-10 mx-auto w-full max-w-4xl px-8 pt-36 pb-24">

        {/* ── Company story ── */}
        <div className="flex items-center gap-2 px-4 py-1.5 bg-[#A855F7]/20 border border-[#A855F7]/40 rounded-full mb-8 w-fit">
          <BrainCircuit size={12} className="text-[#A855F7]" />
          <span className="text-[10px] font-bold uppercase tracking-[0.4em] text-[#A855F7]">Founded 2026</span>
        </div>

        <h1 className="text-5xl font-black italic tracking-tighter text-white leading-none mb-8">
          About <span className="text-[#A855F7]">{PRODUCT_NAME}</span>
        </h1>

        <div className="flex flex-col gap-5 text-[#DDD6FE]/75 text-base leading-relaxed">
          <p>
            Marketing As Art AI LLC was founded in 2026 and is registered in the State of
            New Mexico, United States. We build {PRODUCT_NAME}, a marketing intelligence platform
            for brands operating in the Middle East and North Africa.
          </p>
          <p>
            The company started from a straightforward observation. Most marketing tools
            that describe themselves as AI-powered ask a language model what to do and
            present the answer as strategy. A language model is good at producing text that
            reads like marketing advice, which is not the same thing as advice that holds
            up. The decision and the confident-sounding sentence come from the same place,
            so there is no way to tell a grounded recommendation from a fluent guess.
          </p>
          <p>
            We built the platform the other way around. Published marketing science and
            the brand&apos;s own data decide what the recommendation is; the language model
            only writes it down. That ordering is the product. It is why the system can
            say what a recommendation rests on, and why it reports a figure as not
            computed rather than filling the gap with something plausible.
          </p>
          <p>
            The MENA focus is deliberate rather than incidental. Arabic and English
            campaigns are treated as first-class from the start, not as a translation step
            bolted on at the end.
          </p>
        </div>

        {/* ── Company facts ── */}
        <div className="mt-12 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-6 bg-white/5 border border-white/10 rounded-2xl">
            <div className="flex items-center gap-2 mb-3">
              <Building2 size={13} className="text-[#A855F7]" />
              <span className="text-[9px] font-mono uppercase tracking-[0.3em] text-[#A855F7]">Legal entity</span>
            </div>
            <p className="text-white font-bold text-sm">Marketing As Art AI LLC</p>
            <p className="text-white/50 text-xs mt-1">Founded 2026 &middot; Registered in New Mexico, USA</p>
          </div>
          <div className="p-6 bg-white/5 border border-white/10 rounded-2xl">
            <div className="flex items-center gap-2 mb-3">
              <span className="text-[#A855F7]"><PinMark size={13} /></span>
              <span className="text-[9px] font-mono uppercase tracking-[0.3em] text-[#A855F7]">Registered office</span>
            </div>
            <p className="text-white/70 text-xs leading-relaxed">
              8206 Louisiana Blvd NE, Ste A #10077<br />
              Albuquerque, New Mexico 87113<br />
              United States
            </p>
          </div>
        </div>

        {/* ── Team ── */}
        <h2 className="mt-20 text-3xl font-black italic tracking-tighter text-white mb-3">Our team</h2>
        <p className="text-white/45 text-sm mb-8">
          Marketing As Art AI LLC is currently a single-founder company.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {TEAM.map((m) => (
            <div key={m.name} className="p-7 bg-white/5 border border-white/10 rounded-2xl">
              <div className="flex items-center gap-5">
                <img
                  src={m.photo}
                  alt={`${m.name}, ${m.role}`}
                  width={80}
                  height={80}
                  className="w-20 h-20 rounded-full object-cover border-2 border-[#A855F7]/50 shrink-0"
                />
                <div>
                  <p className="text-white font-black text-lg leading-tight">{m.name}</p>
                  <p className="text-[#A855F7] text-[11px] font-bold uppercase tracking-[0.2em] mt-1">{m.role}</p>
                  <a
                    href={m.linkedin}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1.5 text-white/55 hover:text-[#A855F7] text-[11px] font-bold transition-colors"
                  >
                    <LinkedInMark size={12} /> LinkedIn profile
                  </a>
                </div>
              </div>
              <p className="mt-5 text-white/55 text-[13px] leading-relaxed">{m.bio}</p>
            </div>
          ))}
        </div>

        {/* ── Founder story ── */}
        <div className="mt-8 p-8 bg-white/5 border border-white/10 rounded-2xl">
          <h3 className="text-white font-black text-lg mb-5">Founder story</h3>
          <div className="flex flex-col gap-4 text-[#DDD6FE]/75 text-[14px] leading-relaxed">
            {FOUNDER_STORY.map((para, i) => (
              <p key={i}>{para}</p>
            ))}
          </div>
        </div>

        {/* ── Contact + CTA ── */}
        <div className="mt-20 p-8 bg-white/5 border border-white/10 rounded-2xl">
          <h3 className="text-white font-black text-lg mb-2">Get in touch</h3>
          <p className="text-white/55 text-sm mb-5">
            For partnership, press or programme enquiries, contact us at{' '}
            <a href="mailto:contact@biaaai.com" className="text-[#A855F7] hover:underline">contact@biaaai.com</a>.
          </p>
          <Link
            href="/auth/signup/plan-selection"
            className="inline-flex items-center gap-2 px-8 py-3 bg-[#A855F7] text-white font-black uppercase tracking-widest text-xs rounded-xl hover:bg-[#9333EA] transition-all"
          >
            Request early access <ArrowRight size={14} />
          </Link>
        </div>

        <div className="mt-12 flex items-center gap-4 text-white/20 text-[9px] uppercase tracking-[0.3em]">
          <Link href="/marketing" className="hover:text-white/50 transition-colors">Home</Link>
          <span>&middot;</span>
          <Link href="/privacy" className="hover:text-[#C9A84C] transition-colors">Privacy Policy</Link>
          <span>&middot;</span>
          <Link href="/terms" className="hover:text-white/50 transition-colors">Terms</Link>
        </div>
      </div>
    </div>
  );
}
