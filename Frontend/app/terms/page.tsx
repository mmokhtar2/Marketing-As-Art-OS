"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const LAST_UPDATED = "June 7, 2026";
const COMPANY_NAME = "Marketing As Art OS";
const COMPANY_SHORT = "MAA OS";
const COMPANY_EMAIL = "contact@marketingasart.online";
const COMPANY_PHONE = "+971 58 585 5297";
const COMPANY_WEBSITE = "https://marketing-as-art-os.vercel.app";
const JURISDICTION = "Dubai, United Arab Emirates";

const sections = [
  {
    id: "acceptance",
    title: "1. Acceptance of Terms",
    content: `By accessing or using ${COMPANY_NAME} ("${COMPANY_SHORT}", "the Platform", "we", "our", or "us") at ${COMPANY_WEBSITE}, you agree to be bound by these Terms of Service ("Terms"). If you do not agree to all of these Terms, you may not access or use the Platform.

These Terms apply to all visitors, registered users, enterprise clients, and any other party who accesses or uses the Platform in any capacity.`,
  },
  {
    id: "description",
    title: "2. Platform Description",
    content: `${COMPANY_SHORT} is an Arabic-native autonomous marketing operating system ("OS") designed for MENA enterprises, SMEs, and digital agencies. The Platform provides AI-powered marketing automation, content generation (including Arabic-native content), campaign orchestration, lead generation, CRM integration, and analytics — powered by a proprietary 17-model NVIDIA AI stack.

The Platform is operated by ${COMPANY_NAME}, headquartered in ${JURISDICTION}.`,
  },
  {
    id: "eligibility",
    title: "3. Eligibility & Account Registration",
    content: `3.1 You must be at least 18 years of age and legally capable of entering binding contracts to use the Platform.

3.2 By registering an account, you represent that all information you provide is accurate, current, and complete, and that you will maintain it as such.

3.3 You are responsible for maintaining the confidentiality of your account credentials and for all activity that occurs under your account. Notify us immediately at ${COMPANY_EMAIL} of any unauthorized use.

3.4 We reserve the right to refuse service, suspend, or terminate accounts at our sole discretion.`,
  },
  {
    id: "license",
    title: "4. License & Permitted Use",
    content: `4.1 Subject to your compliance with these Terms, ${COMPANY_SHORT} grants you a limited, non-exclusive, non-transferable, revocable license to access and use the Platform solely for your internal business or personal marketing purposes.

4.2 You may not:
    (a) Sublicense, resell, or commercially exploit the Platform or its outputs without prior written authorization;
    (b) Reverse-engineer, decompile, disassemble, or attempt to extract the source code of any Platform component;
    (c) Use the Platform to build a competing product or service;
    (d) Scrape, crawl, or systematically extract data from the Platform;
    (e) Use automated scripts or bots to interact with the Platform beyond authorized API usage;
    (f) Circumvent any rate-limiting, authentication, or security measures.`,
  },
  {
    id: "ai_content",
    title: "5. AI-Generated Content & Outputs",
    content: `5.1 The Platform uses large language models (LLMs) and generative AI to produce marketing content, campaign copy, Arabic-language assets, analytics insights, and related outputs ("AI Outputs").

5.2 You acknowledge that AI Outputs are generated algorithmically and may occasionally be inaccurate, incomplete, or not suitable for your specific context. You are solely responsible for reviewing, editing, and approving all AI Outputs before publication or distribution.

5.3 ${COMPANY_SHORT} does not guarantee that AI Outputs are free of errors, bias, or third-party rights. You must not publish AI Outputs that violate applicable laws, regulations, or third-party intellectual property rights.

5.4 Subject to Section 6 (Intellectual Property), you retain ownership of AI Outputs generated from your own input data and brand assets. ${COMPANY_SHORT} retains ownership of the underlying models, algorithms, and platform infrastructure.`,
  },
  {
    id: "ip",
    title: "6. Intellectual Property",
    content: `6.1 All Platform technology, including but not limited to the five-layer ML architecture, 17-model NVIDIA stack, NemotronScoringClient, ModelRouter, BrandMemoryManager, and all associated software, designs, trademarks, and documentation are the exclusive intellectual property of ${COMPANY_NAME}.

6.2 You retain all rights to your own data, brand assets, and materials that you upload to or process through the Platform ("User Content"). By uploading User Content, you grant ${COMPANY_SHORT} a limited, non-exclusive, royalty-free license to process that content solely to deliver the Platform's services to you.

6.3 ${COMPANY_SHORT} may use anonymized, aggregated, and de-identified usage data to improve its models and services.

6.4 You must not use ${COMPANY_SHORT}'s name, logo, trademarks, or branding without prior written consent.`,
  },
  {
    id: "data_privacy",
    title: "7. Data & Privacy",
    content: `7.1 Our collection and use of personal data is governed by our Privacy Policy, which is incorporated into these Terms by reference.

7.2 By using the Platform, you consent to the processing of your data in ${JURISDICTION} and any other jurisdictions where ${COMPANY_SHORT} operates infrastructure.

7.3 We implement industry-standard security measures to protect your data. However, no system is completely secure and we cannot guarantee absolute security.

7.4 You are responsible for ensuring that any personal data you upload to the Platform is done so in compliance with applicable data protection laws, including UAE Federal Decree-Law No. 45 of 2021 on Personal Data Protection (PDPL) and, where applicable, the GDPR.`,
  },
  {
    id: "payment",
    title: "8. Subscriptions, Fees & Billing",
    content: `8.1 Certain features of the Platform are available only through paid subscription plans ("Plans"). Plan details, pricing, and features are as described on the Platform's pricing page and may be updated from time to time.

8.2 Fees are charged in advance on a monthly or annual basis, as selected. All fees are exclusive of applicable taxes (including UAE VAT at the prevailing rate).

8.3 You authorize ${COMPANY_SHORT} to charge your designated payment method on each renewal date. Failure to pay may result in suspension or termination of your access.

8.4 Refunds are issued at ${COMPANY_SHORT}'s sole discretion. We do not provide pro-rated refunds for unused portions of a subscription period, except as required by applicable law.

8.5 ${COMPANY_SHORT} reserves the right to change pricing with 30 days' written notice. Continued use of the Platform after a price change constitutes acceptance.`,
  },
  {
    id: "prohibited",
    title: "9. Prohibited Conduct",
    content: `You agree not to use the Platform to:

    (a) Generate content that is defamatory, discriminatory, obscene, or violates any applicable law;
    (b) Produce spam, phishing campaigns, or deceptive advertising;
    (c) Violate the intellectual property rights of any third party;
    (d) Harass, threaten, or harm any individual or group;
    (e) Conduct disinformation campaigns or generate intentionally misleading content;
    (f) Engage in any activity that disrupts or degrades Platform performance for other users;
    (g) Violate any applicable export control or sanctions laws, including those enforced by the UAE and applicable international bodies.`,
  },
  {
    id: "disclaimers",
    title: "10. Disclaimers & Warranties",
    content: `10.1 THE PLATFORM IS PROVIDED ON AN "AS IS" AND "AS AVAILABLE" BASIS WITHOUT WARRANTIES OF ANY KIND, EITHER EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, OR NON-INFRINGEMENT.

10.2 ${COMPANY_SHORT} DOES NOT WARRANT THAT: (A) THE PLATFORM WILL BE UNINTERRUPTED, ERROR-FREE, OR SECURE; (B) ANY AI OUTPUTS WILL BE ACCURATE, COMPLETE, OR SUITABLE FOR YOUR PURPOSES; (C) THE PLATFORM WILL MEET YOUR SPECIFIC BUSINESS REQUIREMENTS.

10.3 YOU ASSUME ALL RISK FOR YOUR USE OF AI OUTPUTS AND ANY RELIANCE THEREON.`,
  },
  {
    id: "liability",
    title: "11. Limitation of Liability",
    content: `11.1 TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW, ${COMPANY_SHORT.toUpperCase()}, ITS OFFICERS, DIRECTORS, EMPLOYEES, AND AGENTS SHALL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES ARISING OUT OF OR RELATING TO YOUR USE OF THE PLATFORM.

11.2 IN NO EVENT SHALL ${COMPANY_SHORT.toUpperCase()}'S TOTAL CUMULATIVE LIABILITY TO YOU EXCEED THE GREATER OF (A) THE FEES PAID BY YOU TO ${COMPANY_SHORT.toUpperCase()} IN THE THREE (3) MONTHS PRECEDING THE CLAIM, OR (B) AED 500.

11.3 SOME JURISDICTIONS DO NOT ALLOW THE EXCLUSION OF CERTAIN WARRANTIES OR LIMITATION OF LIABILITY, SO THE ABOVE LIMITATIONS MAY NOT APPLY TO YOU IN FULL.`,
  },
  {
    id: "indemnification",
    title: "12. Indemnification",
    content: `You agree to indemnify, defend, and hold harmless ${COMPANY_NAME} and its officers, directors, employees, agents, and successors from and against any claims, damages, losses, liabilities, costs, and expenses (including reasonable legal fees) arising from: (a) your use of the Platform; (b) your User Content; (c) your violation of these Terms; or (d) your violation of any applicable law or third-party rights.`,
  },
  {
    id: "termination",
    title: "13. Termination",
    content: `13.1 You may terminate your account at any time by contacting us at ${COMPANY_EMAIL}.

13.2 ${COMPANY_SHORT} may suspend or terminate your access immediately, without prior notice, if you breach these Terms or if we determine your use poses a risk to the Platform or other users.

13.3 Upon termination, your license to use the Platform ceases immediately. Sections 6, 10, 11, 12, 14, and 15 survive termination.`,
  },
  {
    id: "governing_law",
    title: "14. Governing Law & Dispute Resolution",
    content: `14.1 These Terms are governed by and construed in accordance with the laws of the UAE, specifically the laws of the Emirate of Dubai and applicable federal UAE law, without regard to conflict of law principles.

14.2 Any dispute arising out of or in connection with these Terms shall first be attempted to be resolved through good-faith negotiation. If unresolved within 30 days, disputes shall be submitted to the exclusive jurisdiction of the courts of Dubai, UAE.

14.3 Nothing in this Section prevents ${COMPANY_SHORT} from seeking interim or injunctive relief in any court of competent jurisdiction to protect its intellectual property or confidential information.`,
  },
  {
    id: "changes",
    title: "15. Changes to These Terms",
    content: `${COMPANY_SHORT} reserves the right to modify these Terms at any time. Material changes will be communicated via email or a prominent notice on the Platform at least 14 days before taking effect. Your continued use of the Platform after the effective date constitutes your acceptance of the updated Terms. If you do not agree to the revised Terms, you must discontinue use and may terminate your account.`,
  },
  {
    id: "general",
    title: "16. General Provisions",
    content: `16.1 Entire Agreement: These Terms, together with the Privacy Policy and any applicable Order Forms, constitute the entire agreement between you and ${COMPANY_SHORT} regarding the Platform and supersede all prior agreements.

16.2 Severability: If any provision of these Terms is found to be unenforceable, the remaining provisions will remain in full force.

16.3 No Waiver: Failure to enforce any right or provision does not constitute a waiver of that right or provision.

16.4 Assignment: You may not assign your rights or obligations under these Terms without prior written consent. ${COMPANY_SHORT} may assign its rights to any successor or acquirer.

16.5 Force Majeure: ${COMPANY_SHORT} is not liable for any delay or failure resulting from causes beyond its reasonable control, including natural disasters, government actions, cyberattacks, or infrastructure failures.`,
  },
  {
    id: "contact",
    title: "17. Contact Us",
    content: `For any questions, concerns, or notices regarding these Terms, please contact us:

    ${COMPANY_NAME}
    Email: ${COMPANY_EMAIL}
    Phone: ${COMPANY_PHONE}
    Address: Dubai, United Arab Emirates
    Website: ${COMPANY_WEBSITE}`,
  },
];

export default function TermsOfService() {
  const router = useRouter();
  const [activeSection, setActiveSection] = useState<string>("");
  const [scrollProgress, setScrollProgress] = useState(0);

  useEffect(() => {
    const handleScroll = () => {
      const total = document.documentElement.scrollHeight - window.innerHeight;
      setScrollProgress(total > 0 ? (window.scrollY / total) * 100 : 0);

      // Highlight active TOC item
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
      {/* Scroll progress bar */}
      <div className="fixed top-0 left-0 z-50 h-[2px] bg-gradient-to-r from-[#C8A96E] to-[#E8C97E] transition-all duration-150"
        style={{ width: `${scrollProgress}%` }} />

      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-[#0A0A0A]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <button
            onClick={() => router.push("/")}
            className="flex items-center gap-2 text-sm text-gray-400 hover:text-[#C8A96E] transition-colors"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M10 3L5 8L10 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            Back to Home
          </button>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold tracking-[0.2em] uppercase text-[#C8A96E]">MAA OS</span>
            <span className="text-gray-600">|</span>
            <span className="text-xs text-gray-500">Terms of Service</span>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-6 py-16">
        <div className="lg:grid lg:grid-cols-[280px_1fr] lg:gap-16">

          {/* Sidebar TOC */}
          <aside className="hidden lg:block">
            <div className="sticky top-24">
              <p className="mb-4 text-xs font-semibold uppercase tracking-widest text-[#C8A96E]">
                Contents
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

          {/* Main content */}
          <main>
            {/* Hero */}
            <div className="mb-14 border-b border-white/[0.06] pb-12">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#C8A96E]/20 bg-[#C8A96E]/5 px-3 py-1">
                <span className="h-1.5 w-1.5 rounded-full bg-[#C8A96E]" />
                <span className="text-xs text-[#C8A96E]">Legal Document</span>
              </div>
              <h1 className="mb-3 text-4xl font-bold tracking-tight text-white">
                Terms of Service
              </h1>
              <p className="text-sm text-gray-500">
                Last updated: <span className="text-gray-400">{LAST_UPDATED}</span>
              </p>
              <p className="mt-4 max-w-2xl text-sm leading-relaxed text-gray-400">
                These Terms of Service govern your access to and use of the{" "}
                <span className="text-[#C8A96E]">Marketing As Art OS</span> platform.
                Please read them carefully before using the platform.
              </p>
            </div>

            {/* Sections */}
            <div className="space-y-12">
              {sections.map((s) => (
                <section key={s.id} id={s.id} className="scroll-mt-28">
                  <h2 className="mb-4 flex items-center gap-3 text-lg font-semibold text-white">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#C8A96E]/10 text-xs font-bold text-[#C8A96E]">
                      {s.title.split(".")[0]}
                    </span>
                    <span>{s.title.split(". ").slice(1).join(". ")}</span>
                  </h2>
                  <div className="rounded-xl border border-white/[0.05] bg-white/[0.02] p-6">
                    <p className="whitespace-pre-line text-sm leading-relaxed text-gray-400">
                      {s.content}
                    </p>
                  </div>
                </section>
              ))}
            </div>

            {/* Footer note */}
            <div className="mt-16 rounded-xl border border-[#C8A96E]/10 bg-[#C8A96E]/5 p-6 text-center">
              <p className="text-sm text-gray-400">
                By using <span className="text-[#C8A96E] font-medium">Marketing As Art OS</span>, you acknowledge
                that you have read, understood, and agree to be bound by these Terms of Service.
              </p>
              <p className="mt-2 text-xs text-gray-600">
                © {new Date().getFullYear()} Marketing As Art OS. All rights reserved. Dubai, UAE.
              </p>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}