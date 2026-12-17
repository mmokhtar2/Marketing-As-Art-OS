"use client";

import { PRODUCT_NAME } from "@/lib/brand";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

const LAST_UPDATED = "December 6, 2026";

const sections = [
  {
    id: "how",
    title: "How to Request Deletion of Your Data",
    content: `Users of ${PRODUCT_NAME} (including users who signed in or connected accounts via Google or Meta) can request deletion of their account and associated data at any time using the methods below.

1. Email request (primary method). Send an email to contact@biaaai.com with:
   - Subject line: Data Deletion Request - ${PRODUCT_NAME}
   - Details to include: the email address associated with your ${PRODUCT_NAME} account, the connected provider (for example Google or Meta, if applicable), and confirmation that you want your account and associated data deleted.

2. In-app account removal (if available). If your account dashboard includes an account or data deletion option, you can start deletion directly from your settings and follow up with contact@biaaai.com if you need confirmation.

3. Disconnect a connected platform. In the Ecosystem Connect screen, disconnecting a platform revokes our access and deletes the stored OAuth tokens and cached data we held for that connection.

4. Revoke third-party permissions.
   - Google: revoke access at https://myaccount.google.com/permissions
   - Meta: remove the app at https://www.facebook.com/settings?tab=applications`,
  },
  {
    id: "after",
    title: "What Happens After You Submit a Request",
    content: `- Verification: We may ask you to confirm control of the account/email address so we do not delete data on an unauthorized request.
- Timeline: We process deletion requests promptly and aim to complete deletion of active account and application data within 30 days (or sooner where required by applicable law).
- What is deleted vs. retained: Associated profile records, stored OAuth tokens, and user-generated workspace data tied to your account are deleted or anonymized, except where limited retention is strictly required for security/fraud logs, legal compliance, or encrypted backups that cycle out on a fixed schedule. You will receive a confirmation reply once your request is completed.`,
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

export default function DataDeletion() {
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
            <span className="text-xs font-semibold tracking-[0.2em] uppercase text-[#C8A96E]">{PRODUCT_NAME}</span>
            <span className="text-gray-600">|</span>
            <span className="text-xs text-gray-500">Data Deletion Instructions</span>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-6 py-16">
        <div className="lg:grid lg:grid-cols-[280px_1fr] lg:gap-16">
          <aside className="hidden lg:block">
            <div className="sticky top-24">
              <p className="mb-4 text-xs font-semibold uppercase tracking-widest text-[#C8A96E]">
                Data Deletion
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
                <span className="text-xs text-[#C8A96E]">Your Data</span>
              </div>
              <h1 className="mb-3 text-4xl font-bold tracking-tight text-white">Data Deletion Instructions</h1>
              <p className="text-sm text-gray-500">
                Last updated: <span className="text-gray-400">{LAST_UPDATED}</span>
              </p>
              <p className="mt-4 max-w-2xl text-sm leading-relaxed text-gray-400">How to request deletion of your {PRODUCT_NAME} account and associated data, including data from connected Google and Meta accounts.</p>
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
