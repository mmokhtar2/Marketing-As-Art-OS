"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

const LAST_UPDATED = "December 6, 2026";

const sections = [
  {
    id: "acceptance",
    title: "1. Acceptance of Terms",
    content: `By accessing or using Marketing as Art (including our web interface and backend APIs hosted at https://marketing-as-art-backend.onrender.com), you agree to be bound by these Terms of Service ("Terms") and our Privacy Policy at https://www.biaaai.com/privacy. If you are using the service on behalf of a business or organization, you represent that you have authority to bind that entity.`,
  },
  {
    id: "eligibility",
    title: "2. Eligibility & Accounts",
    content: `You must be legally capable of entering into a binding agreement and meet applicable minimum age requirements. You are responsible for maintaining the security of your account credentials and connected third-party accounts, and for all activity occurring under your account.`,
  },
  {
    id: "thirdparty",
    title: "3. Third-Party Services (Google & Meta)",
    content: `Marketing as Art may allow you to sign in or connect third-party platforms such as Google and Meta. Your use of third-party services is governed by their respective terms and policies (including the Google APIs Terms of Service and Meta Terms). We are not responsible for outages, API changes, or actions taken by third-party platforms outside our control.`,
  },
  {
    id: "content",
    title: "4. User Content & Acceptable Use",
    content: `You retain ownership of the content, prompts, assets, and materials you submit or generate through Marketing as Art, subject to the license needed for us to operate and display the service to you. You agree not to:

- Violate any applicable laws, intellectual property rights, publicity/privacy rights, or third-party platform rules.
- Upload or distribute malware, spam, deceptive/misleading material, or unlawful/harmful content.
- Probe, scan, overload, reverse-engineer, or bypass security or rate limits of the service.
- Use automated scraping or unauthorized bulk access against our endpoints.`,
  },
  {
    id: "ai",
    title: "5. AI & Creative Output Disclaimer",
    content: `Where Marketing as Art assists with generating or drafting marketing copy, ideas, or creative assets, outputs are provided for your review and editorial judgment. You are solely responsible for reviewing outputs for accuracy, brand compliance, copyright/trademark clearance, and platform advertising policies before publishing or launching campaigns.`,
  },
  {
    id: "availability",
    title: "6. Availability, Modifications & Termination",
    content: `We may update, modify, suspend, or discontinue features or hosting environments at any time without liability. We may suspend or terminate access if you breach these Terms, create security or legal risk, or if required by law or platform rules.`,
  },
  {
    id: "liability",
    title: "7. Disclaimers & Limitation of Liability",
    content: `TO THE MAXIMUM EXTENT PERMITTED BY LAW, MARKETING AS ART IS PROVIDED "AS IS" AND "AS AVAILABLE" WITHOUT WARRANTIES OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, AND NON-INFRINGEMENT.

TO THE MAXIMUM EXTENT PERMITTED BY LAW, IN NO EVENT WILL MARKETING AS ART OR ITS OPERATORS BE LIABLE FOR INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES, OR ANY LOSS OF PROFITS, REVENUE, DATA, OR GOODWILL ARISING OUT OF OR RELATED TO YOUR USE OF THE SERVICE. OUR TOTAL LIABILITY FOR ANY CLAIM RELATING TO THE SERVICE WILL NOT EXCEED THE AMOUNT YOU PAID (IF ANY) FOR THE SERVICE IN THE THREE (3) MONTHS PRECEDING THE CLAIM, OR USD $100 IF FREE.`,
  },
  {
    id: "indemnity",
    title: "8. Indemnification",
    content: `You agree to indemnify and hold harmless Marketing as Art and its operators from claims, damages, liabilities, and reasonable expenses arising from your user content, your violation of these Terms, or your violation of applicable law or third-party rights.`,
  },
  {
    id: "law",
    title: "9. Governing Law & Contact",
    content: `These Terms are governed by the laws of the United Arab Emirates, excluding conflict-of-law principles. For questions or notices, contact contact@biaaai.com.`,
  },
];

// Turn bare URLs and email addresses in plain section text into real links.
function linkify(text: string): ReactNode[] {
  const re = /(https?:\/\/[^\s)]*[^\s).,]|[\w.+-]+@[\w-]+\.[\w.-]*\w)/g;
  return text.split(re).map((part, i) => {
    if (i % 2 === 0) return part;
    const href = part.includes("@") && !part.startsWith("http") ? `mailto:${part}` : part;
    return (
      <a
        key={i}
        href={href}
        target={href.startsWith("mailto:") ? undefined : "_blank"}
        rel="noopener noreferrer"
        className="text-[#C8A96E] underline underline-offset-2 hover:text-[#E8C97E]"
      >
        {part}
      </a>
    );
  });
}

export default function TermsOfService() {
  const router = useRouter();
  const [activeSection, setActiveSection] = useState<string>("");
  const [scrollProgress, setScrollProgress] = useState(0);

  useEffect(() => {
    const handleScroll = () => {
      const total = document.documentElement.scrollHeight - window.innerHeight;
      setScrollProgress(total > 0 ? (window.scrollY / total) * 100 : 0);
      const offsets = sections.map((s) => {
        const el = document.getElementById(s.id);
        return { id: s.id, top: el ? el.getBoundingClientRect().top : Infinity };
      });
      const visible = offsets.filter((o) => o.top <= 120);
      if (visible.length > 0) {
        setActiveSection(visible[visible.length - 1].id);
      }
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-gray-200 font-sans">
      <div
        className="fixed top-0 left-0 z-50 h-[2px] bg-gradient-to-r from-[#C8A96E] to-[#E8C97E] transition-all duration-150"
        style={{ width: `${scrollProgress}%` }}
      />

      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#0A0A0A]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <button
            onClick={() => router.push("/")}
            className="flex items-center gap-2 text-sm text-gray-400 hover:text-[#C8A96E] transition-colors"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M10 3L5 8L10 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Back to Home
          </button>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold tracking-[0.2em] uppercase text-[#C8A96E]">Marketing as Art</span>
            <span className="text-gray-600">|</span>
            <span className="text-xs text-gray-500">Terms of Service</span>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-6 py-16">
        <div className="lg:grid lg:grid-cols-[280px_1fr] lg:gap-16">
          <aside className="hidden lg:block">
            <div className="sticky top-24">
              <p className="mb-4 text-xs font-semibold uppercase tracking-widest text-[#C8A96E]">
                Terms Content
              </p>
              <nav className="space-y-1">
                {sections.map((s) => (
                  <a
                    key={s.id}
                    href={`#${s.id}`}
                    className={`block rounded-md px-3 py-1.5 text-xs transition-all duration-200 ${
                      activeSection === s.id
                        ? "bg-[#C8A96E]/10 text-[#C8A96E] font-medium"
                        : "text-gray-500 hover:text-gray-300"
                    }`}
                  >
                    {s.title}
                  </a>
                ))}
              </nav>
            </div>
          </aside>

          <main>
            <div className="mb-14 border-b border-white/[0.06] pb-12">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#C8A96E]/20 bg-[#C8A96E]/5 px-3 py-1">
                <span className="h-1.5 w-1.5 rounded-full bg-[#C8A96E]" />
                <span className="text-xs text-[#C8A96E]">Legal</span>
              </div>
              <h1 className="mb-3 text-4xl font-bold tracking-tight text-white">Terms of Service</h1>
              <p className="text-sm text-gray-500">
                Last updated: <span className="text-gray-400">{LAST_UPDATED}</span>
              </p>
              <p className="mt-4 max-w-2xl text-sm leading-relaxed text-gray-400">The terms that govern your use of Marketing as Art.</p>
            </div>

            <div className="space-y-12">
              {sections.map((s) => (
                <section key={s.id} id={s.id} className="scroll-mt-28">
                  <h2 className="mb-4 text-lg font-semibold text-white">{s.title}</h2>
                  <div className="rounded-xl border border-white/[0.05] bg-white/[0.02] p-6">
                    <p className="whitespace-pre-line text-sm leading-relaxed text-gray-400">
                      {linkify(s.content)}
                    </p>
                  </div>
                </section>
              ))}
            </div>

            <div className="mt-16 rounded-xl border border-[#C8A96E]/10 bg-[#C8A96E]/5 p-6 text-center">
              <p className="text-xs text-gray-600">
                &copy; {new Date().getFullYear()} Marketing As Art AI LLC. All rights reserved.
              </p>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
