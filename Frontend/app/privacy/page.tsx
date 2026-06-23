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
    id: "introduction",
    title: "1. Introduction & Scope",
    content: `Welcome to ${COMPANY_NAME} ("${COMPANY_SHORT}", "we", "our", or "us"). We are committed to protecting your privacy and ensuring the security of your personal data and corporate assets. 

This Privacy Policy explains how we collect, use, disclose, and safeguard your information when you visit and utilize our autonomous marketing operating system at ${COMPANY_WEBSITE} (the "Platform"). This policy applies to all visitors, registered users, enterprise clients, and data processed via our infrastructure.`,
  },
  {
    id: "compliance",
    title: "2. Regulatory Compliance (UAE PDPL & GDPR)",
    content: `As a company headquartered in ${JURISDICTION}, we process personal data in strict compliance with:
    
    (a) UAE Federal Decree-Law No. 45 of 2021 on Personal Data Protection (PDPL);
    (b) General Data Protection Regulation (GDPR) rules for international users utilizing our proprietary 17-model NVIDIA AI stack.

For the purpose of these regulations, ${COMPANY_NAME} acts as a Data Processor regarding the information uploaded by our enterprise clients ("User Content"), and a Data Controller regarding registration, billing, and system logs.`,
  },
  {
    id: "data_collection",
    title: "3. Information We Collect",
    content: `We collect information that you directly provide to us, as well as data automatically generated through your platform operations:

3.1 Account & Identity Data: Full name, business email address, corporate phone number, company name, billing address, and account passwords.

3.2 Operational Content & Inputs: Marketing copy, brand assets, target audience datasets, CRM schemas, and any text inputs routed to our ModelRouter or BrandMemoryManager for content orchestration.

3.3 Telemetry & Machine Learning Logs: IP addresses, browser types, interaction logs with our AI agents, and diagnostic data processed via the NemotronScoringClient to track platform optimizations.`,
  },
  {
    id: "data_usage",
    title: "4. How We Use Your Data",
    content: `We use your data strictly to power our Arabic-native autonomous marketing workflows and maintain system stability:

    - To deliver, manage, and optimize automated marketing outputs and lead generation funnels.
    - To power contextual machine learning pipelines via the BrandMemoryManager (ensuring your brand voice remains consistent without bleeding into other client ecosystems).
    - To process payments, handle subscriptions, and prevent platform exploitation.
    - To comply with local UAE financial, export control, and cybersecurity laws.
    
We do not sell, rent, or trade your corporate information or brand assets to any third-party data brokers.`,
  },
  {
    id: "ai_processing",
    title: "5. AI Pipelines & Brand Isolation",
    content: `5.1 Processing Boundaries: Inputs processed through our five-layer ML architecture are strictly segregated. Your enterprise brand assets and localized datasets are completely isolated.

5.2 Model Training Disclosures: We do not utilize your proprietary raw business inputs or personal data to train public models. Anonymized, aggregated system telemetry may be used solely to balance model routing parameters across our infrastructure cluster.`,
  },
  {
    id: "data_sharing",
    title: "6. Data Sharing & Third Parties",
    content: `We only share personal data or system data with external entities under the following clear conditions:

6.1 Essential Sub-processors: Specialized cloud hosting layers, secure billing channels (VAT-compliant aggregators), and foundational infrastructure nodes running our AI workloads.
6.2 Legal Requirements: When compelled by the regulatory authorities or courts of Dubai, United Arab Emirates, or applicable international data privacy mandates.
6.3 Corporate Transitions: In connection with any merger, sale of company assets, or financing acquisitions where user data is transferred as a fundamental business asset.`,
  },
  {
    id: "security",
    title: "7. Data Security & Encryption",
    content: `7.1 We employ industry-standard logical and physical security protocols tailored to enterprise software architectures. All transit layers are wrapped in advanced encryption protocols, and storage spaces feature isolated access permissions.

7.2 While we enforce comprehensive guardrails across our systems, no digital transmission or dynamic storage environment can provide a absolute guarantee of security. You are directly responsible for keeping your structural account passwords and API keys secure.`,
  },
  {
    id: "retention",
    title: "8. Data Retention & Deletion",
    content: `8.1 Account Lifecycles: We retain your account data and configurations for as long as your enterprise subscription is active, or as long as necessary to fulfill the specific operational targets highlighted in this policy.

8.2 Purge Timelines: If you terminate your account, cached files and operational configurations within our BrandMemoryManager systems are marked for deletion and purged securely within 30 days, save for transaction summaries required by UAE tax frameworks.`,
  },
  {
    id: "user_rights",
    title: "9. Your Data Rights",
    content: `Depending on your geographic location or legal entity status under the UAE PDPL or GDPR, you possess the following rights regarding your personal data:

    - Right of Access: The right to request copies of your stored data records.
    - Right to Correction: The right to amend incorrect or incomplete personal elements.
    - Right to Erasure: The right to demand deletion of specific processing logs.
    - Right to Restriction: The right to request that we freeze certain handling actions.
    - Right to Data Portability: The right to export structural account information in standard formats.

To execute any of these operational controls, please initiate contact with our legal inbox at ${COMPANY_EMAIL}.`,
  },
  {
    id: "cookies",
    title: "10. Cookies & Tracking Technologies",
    content: `We use cookies and active local tokens to handle authorization sessions, preserve user theme adjustments, and review general platform metrics. You can choose to reject non-essential functional tokens via your local web browser adjustments, though doing so might disrupt certain automated actions on your dashboard.`,
  },
  {
    id: "policy_changes",
    title: "11. Changes to This Privacy Policy",
    content: `${COMPANY_SHORT} preserves the authority to adjust or restructure this Privacy Policy at any point. When material changes are made, we will notify you by updating the timestamp at the top of this document or via a localized platform alert 14 days prior to implementation. Ongoing use of our platform post updates stands as structural consent to the revised terms.`,
  },
  {
    id: "contact_privacy",
    title: "12. Privacy Contact Information",
    content: `For any privacy-centric concerns, data requests, or compliance inquiries, please coordinate with our local compliance team:

    ${COMPANY_NAME}
    Attention: Privacy & Compliance Desk
    Email: ${COMPANY_EMAIL}
    Phone: ${COMPANY_PHONE}
    Address: ${JURISDICTION}
    Website: ${COMPANY_WEBSITE}`,
  },
];

export default function PrivacyPolicy() {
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
      <div 
        className="fixed top-0 left-0 z-50 h-[2px] bg-gradient-to-r from-[#C8A96E] to-[#E8C97E] transition-all duration-150"
        style={{ width: `${scrollProgress}%` }} 
      />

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
            <span className="text-xs text-gray-500">Privacy Policy</span>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-6 py-16">
        <div className="lg:grid lg:grid-cols-[280px_1fr] lg:gap-16">

          {/* Sidebar TOC */}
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

          {/* Main content */}
          <main>
            {/* Hero */}
            <div className="mb-14 border-b border-white/[0.06] pb-12">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#C8A96E]/20 bg-[#C8A96E]/5 px-3 py-1">
                <span className="h-1.5 w-1.5 rounded-full bg-[#C8A96E]" />
                <span className="text-xs text-[#C8A96E]">Data Protection</span>
              </div>
              <h1 className="mb-3 text-4xl font-bold tracking-tight text-white">
                Privacy Policy
              </h1>
              <p className="text-sm text-gray-500">
                Last updated: <span className="text-gray-400">{LAST_UPDATED}</span>
              </p>
              <p className="mt-4 max-w-2xl text-sm leading-relaxed text-gray-400">
                This Privacy Policy establishes clear definitions regarding data collection, isolation safeguards, and processing compliance variables across the{" "}
                <span className="text-[#C8A96E]">Marketing As Art OS</span> infrastructure.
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
                By interacting with <span className="text-[#C8A96E] font-medium">Marketing As Art OS</span>, you affirm 
                that you acknowledge and agree to the data handling methodologies detailed in this Privacy Policy.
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