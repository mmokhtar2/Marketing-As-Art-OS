"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

const LAST_UPDATED = "December 6, 2026";

const sections = [
  {
    id: "introduction",
    title: "1. Introduction & Scope",
    content: `Marketing as Art ("we," "our," or "us"), operated by Marketing As Art AI LLC, provides creative marketing, content, and campaign workflows. This Privacy Policy explains how we collect, access, use, store, share, and delete information when you visit our website or use our application, including when you authenticate or connect third-party services such as Google and Meta.

Service / Application: Marketing as Art
Backend / OAuth callback host: https://marketing-as-art-backend.onrender.com
Contact email: contact@biaaai.com`,
  },
  {
    id: "collect",
    title: "2. Information We Collect",
    content: `- Account & Profile Information: Name, email address, profile picture, and authentication identifiers provided when you create an account or sign in via OAuth.
- User-Provided Content & Campaign Data: Marketing briefs, prompts, creative assets, drafts, schedules, and configuration settings you create or upload inside Marketing as Art.
- Third-Party OAuth & API Data (Google & Meta): When you explicitly authorize a connection, we access only the specific data permitted by the scopes you approve, such as basic profile/email identity for sign-in, or permitted marketing/account data needed to execute features you initiate in the app.
- Technical, Diagnostic & Usage Data: IP address, browser/device type, request timestamps, error logs, and security telemetry used to keep the service reliable and secure.`,
  },
  {
    id: "use",
    title: "3. How We Use Information",
    content: `We use collected information solely to:

- Authenticate users, maintain sessions, and deliver core Marketing as Art features.
- Execute user-initiated actions (such as generating or managing marketing content and connected workflows).
- Monitor uptime, debug errors, prevent abuse/fraud, and comply with legal obligations.
- Communicate essential service, security, or policy updates.`,
  },
  {
    id: "google",
    title: "4. Google API Services User Data Policy & Limited Use Disclosure",
    content: `Marketing as Art's use and transfer to any other app of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements:

- We only request the narrowest scopes necessary to power visible, user-facing features in Marketing as Art.
- We do not use Google user data to serve advertisements (including retargeting, personalized, or interest-based advertising).
- We do not allow humans to read Google user data unless you give affirmative consent for a specific purpose (such as troubleshooting a support ticket you opened), or where required for security, legal compliance, or aggregated/anonymized internal operations permitted by policy.
- We do not use Google user data to train generalized (non-personalized) AI or machine-learning models.`,
  },
  {
    id: "meta",
    title: "5. Meta Platform Data Handling",
    content: `When you interact with Meta features or sign in/connect via Meta, we process data in accordance with applicable privacy laws and Meta's platform rules. You can review or revoke app permissions in your Meta account settings and request deletion of your data as described in our Data Deletion Instructions at https://www.biaaai.com/data-delete.`,
  },
  {
    id: "sharing",
    title: "6. Data Sharing, Storage & Security",
    content: `- Service Providers / Subprocessors: We may share data with infrastructure and hosting providers (such as cloud hosting, database, and email/logging providers) strictly to operate Marketing as Art under confidentiality and data-protection obligations. We do not sell your personal information.
- Security: We use HTTPS/TLS encryption in transit and apply access controls and standard security safeguards appropriate to the data processed. No internet transmission or storage system is 100% immune to risk.
- Retention: We retain data only as long as needed to provide your account and services, resolve disputes, enforce agreements, or meet legal/security obligations, unless deleted earlier upon request.`,
  },
  {
    id: "rights",
    title: "7. Your Rights, Revoking Access & Deletion",
    content: `Depending on your location, you may have rights to access, correct, export, or delete your personal data, or object to/restrict certain processing.

- Revoke Google Access: Visit your Google Account permissions page at https://myaccount.google.com/permissions at any time to revoke Marketing as Art's access.
- Revoke Meta Access: Visit your Facebook Apps and Websites settings at https://www.facebook.com/settings?tab=applications to remove access.
- Delete Your Data: Follow the steps on our Data Deletion page at https://www.biaaai.com/data-delete or email contact@biaaai.com.`,
  },
  {
    id: "children",
    title: "8. Children's Privacy",
    content: `Marketing as Art is not intended for children under 13 (or the minimum age of digital consent in your jurisdiction), and we do not knowingly collect personal data from children.`,
  },
  {
    id: "changes",
    title: "9. Changes to This Policy",
    content: `We may update this Privacy Policy from time to time. When we make material changes, we will update the "Last Updated" date and, where required (including for changes to how Google user data is used), provide notice or request renewed consent.`,
  },
  {
    id: "contact",
    title: "10. Contact Us",
    content: `Questions or privacy requests can be sent to contact@biaaai.com with the subject line "Privacy Request - Marketing as Art".`,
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

export default function PrivacyPolicy() {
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
            <span className="text-xs text-gray-500">Privacy Policy</span>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-6 py-16">
        <div className="lg:grid lg:grid-cols-[280px_1fr] lg:gap-16">
          <aside className="hidden lg:block">
            <div className="sticky top-24">
              <p className="mb-4 text-xs font-semibold uppercase tracking-widest text-[#C8A96E]">
                Privacy Content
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
                <span className="text-xs text-[#C8A96E]">Data Protection</span>
              </div>
              <h1 className="mb-3 text-4xl font-bold tracking-tight text-white">Privacy Policy</h1>
              <p className="text-sm text-gray-500">
                Last updated: <span className="text-gray-400">{LAST_UPDATED}</span>
              </p>
              <p className="mt-4 max-w-2xl text-sm leading-relaxed text-gray-400">How Marketing as Art collects, uses, stores, shares and deletes information, including data received from Google and Meta.</p>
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
