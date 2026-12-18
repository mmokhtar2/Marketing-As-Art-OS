"use client";

import { PRODUCT_NAME } from "@/lib/brand";
import { useMemo, useState } from "react";

type QA = { q: string; a: string };
type Group = { id: string; label: string; blurb: string; items: QA[] };

const CONTACT = "mmokhtar@biaaai.com";
const SUPPORT = "support@biaaai.com";
const BOOK = "https://cal.boardy.ai/mohamed-mokhtarr";

const GROUPS: Group[] = [
  {
    id: "start",
    label: "Getting started",
    blurb: "What the platform is and how you begin.",
    items: [
      { q: `What is ${PRODUCT_NAME}?`, a: `${PRODUCT_NAME}, operated by Marketing As Art AI LLC, is an AI operating system for marketing and business intelligence. It connects to your real accounts, learns your brand, and turns that knowledge into governed research, strategy, content and publishing. Its loop is: Understand, Discover, Decide, Create, Learn, Succeed.` },
      { q: "Who is it for?", a: "SMEs and mid-market companies, agencies and enterprise marketing teams, with a focus on the UAE, Saudi Arabia and the wider MENA region. It also supports global teams working in 12 native languages." },
      { q: "How do I get started?", a: "Create an account, connect the platforms you use in Ecosystem Connect, and tell us about your brand. We build your workspace and brand profile, then send your login and dedicated workspace link, usually within 12 to 24 hours, so you never open an empty dashboard." },
      { q: "Do I need a credit card to try it?", a: "No. Requesting early access needs no card. It lasts 3 days, each output type can be generated once, and it is a limited-time offer. Choosing a paid plan's 3-day free trial does require card details." },
      { q: "Is the platform live?", a: `Yes. ${PRODUCT_NAME} has been in public beta since 1 July 2026. Features are shipped continuously, and we say plainly in the product when something is still in review or rolling out.` },
      { q: "Which languages are supported?", a: "12 native languages with global localization, including Arabic and English. Content is generated natively in the target language, not machine-translated afterwards." },
    ],
  },
  {
    id: "features",
    label: "Platform features",
    blurb: "What you can do once you are inside.",
    items: [
      { q: "What is Brand DNA?", a: "Your brand's identity captured as structured data: positioning, voice, values, visual identity and audience. It is the shared reference (the Brand Brain) every other module reads, so outputs stay consistent." },
      { q: "What does audience intelligence cover?", a: "Segments, personas, needs, channels and behaviour, built from your connected data and evidence-based research rather than guesses." },
      { q: "What other analysis modules are there?", a: "Market and competitor analysis, SWOT and strategic frameworks, campaign and content strategy, KPI tracking and recommendations. Each output is objective-specific and cites the evidence it relies on." },
      { q: "Can it create content?", a: "Yes. It drafts posts, captions, ads, emails and long-form content aligned to your Brand DNA and objective, in your chosen language, ready for your review." },
      { q: "Can it publish and schedule for me?", a: "Yes, where the platform allows it. Connect an account with read and write permission and you can publish immediately or schedule from the content calendar. Which networks are live depends on each platform's own app approval; the Ecosystem Connect page shows the real status of every connection." },
      { q: "Does it learn from results?", a: "Yes. Performance data flows back from connected platforms, and the learning layer updates recommendations so each cycle is better informed than the last." },
      { q: "Is there a dashboard for reporting?", a: "Yes. Dashboards combine ads, social, web analytics and CRM data in one place, with KPIs tied to your stated objectives." },
    ],
  },
  {
    id: "ecosystem",
    label: "Ecosystem & integrations",
    blurb: "Connecting your accounts safely.",
    items: [
      { q: "Which platforms can I connect?", a: "Ads: Meta Ads, Google Ads, TikTok Ads, LinkedIn Ads. Social: Instagram, Facebook, TikTok, YouTube, LinkedIn, X (Twitter), Pinterest. Commerce: SHOPLINE. Analytics and search: Google Analytics 4, Google Search Console. CRM and messaging: HubSpot, Salesforce, Zoho, WhatsApp Business." },
      { q: "How does connecting work?", a: "You sign in on the platform's own official consent screen (OAuth) and approve the permissions. We never see or store your password. You can disconnect at any time from Ecosystem Connect or from the platform's own app settings." },
      { q: "What permissions do you request?", a: "Read access to analyse performance, and write access to publish and schedule. We request only the scopes needed for the features you use, and each platform shows you exactly what you are approving." },
      { q: "Why is a connection marked 'pending review'?", a: "Some platforms (for example TikTok, LinkedIn and Meta) require each app to pass their review before publishing is enabled for all users. Until then, that connection is limited by the platform, not by us. The status is shown honestly in the product." },
      { q: "Can I connect more than one account per platform?", a: "Yes, for supported platforms. Agencies can manage multiple client brands, each with its own workspace and permissions." },
      { q: "Is WhatsApp supported?", a: "Yes, through the WhatsApp Business Platform, for engagement and lead capture. It runs through Meta's official API and follows Meta's messaging policies." },
      { q: "Does it work with Shopify or other stores?", a: "SHOPLINE is supported through our signed partnership. Other commerce platforms are on the roadmap; contact us if you need one." },
    ],
  },
  {
    id: "ai",
    label: "AI & governance",
    blurb: "How the intelligence works and why you can trust it.",
    items: [
      { q: "Which AI models does it use?", a: "A multi-model orchestration layer built on NVIDIA-hosted models as primary, with automatic fallbacks so outputs keep flowing if a provider is slow or rate-limited. Model choice per task is handled by the platform." },
      { q: "How is this different from a general chatbot?", a: `General LLMs guess. ${PRODUCT_NAME} grounds outputs in a Scientific Knowledge Base of evidence-based marketing research, and passes them through validation gates before you see them. The aim is governed marketing science, not generic text.` },
      { q: "What are the validation gates?", a: "A 10-gate quality and evidence check on outputs: relevance to the objective, evidence support, consistency with Brand DNA, factual and compliance checks, and more. Gates currently enhance outputs and are being extended in later phases." },
      { q: "Can I see why it recommended something?", a: "Yes. Recommendations are designed to be explainable: you can see the objective, the evidence and the reasoning behind them." },
      { q: "Will the AI post without my approval?", a: "No. You choose between review-first and auto-schedule workflows. Nothing is published to your accounts unless you have connected them and approved the content or the schedule." },
      { q: "Is my data used to train public models?", a: "No. Your data is used only to serve your workspace. It is not sold and is not used to train public foundation models." },
    ],
  },
  {
    id: "plans",
    label: "Plans & billing",
    blurb: "What it costs and how billing works.",
    items: [
      { q: "What are the plans?", a: "Growth at $799 per month, Pro at $1,899 per month, and Enterprise from $5,000 to $15,000+ per month depending on scope. Each paid plan includes a 3-day free trial with card details." },
      { q: "What is included in the free early access?", a: "A 3-day limited trial with no card, where each output type can be generated once, so you can judge quality before committing." },
      { q: "How do I pay?", a: "Payments are handled by a third-party payment provider. We do not store your card details." },
      { q: "Can I cancel anytime?", a: "Yes. Cancel from your account, or email " + SUPPORT + ". Your plan stays active until the end of the paid period." },
      { q: "Do you offer pilots for larger companies?", a: "Yes. Design-partner pilots are offered at 50% of list price, and a Liability Index audit is free for the first five accounts, with a 10-working-day turnaround. Contact us to discuss scope." },
    ],
  },
  {
    id: "security",
    label: "Security & privacy",
    blurb: "How your data is protected.",
    items: [
      { q: "Where is my data stored?", a: "In managed, access-controlled cloud databases (Supabase on major cloud infrastructure), with each workspace isolated from others." },
      { q: "How are connection tokens protected?", a: "OAuth tokens are kept server-side only, never exposed to the browser, and can be revoked by you at any time." },
      { q: "Which regulations do you follow?", a: "We design for the UAE Personal Data Protection Law and GDPR principles: purpose limitation, minimisation, user rights and deletion on request. See our Privacy Policy and Terms for the binding detail." },
      { q: "Can I delete my data?", a: "Yes. Email " + SUPPORT + " and we will delete your workspace data and disconnect all integrations." },
      { q: "Do you have SOC 2 or ISO 27001?", a: "Not yet. We are a young company and do not claim certifications we do not hold. Security questionnaires are answered on request, and enterprise customers can discuss requirements with us directly." },
      { q: "How do I report a security issue?", a: "Email " + CONTACT + " with details. We acknowledge reports promptly." },
    ],
  },
  {
    id: "investors",
    label: "For investors",
    blurb: "Straight answers about the company.",
    items: [
      { q: "What is the company?", a: "Marketing As Art AI LLC, a New Mexico LLC with operations in Dubai, UAE. Our public tagline is 'Science Leads. Intelligence Decides. Technology Executes.'" },
      { q: "What stage are you at?", a: "Product built and live in beta since 1 July 2026, pre-revenue and pre-seed. We are converting early usage into our first paying customers and design-partner pilots." },
      { q: "What is the moat?", a: "The governance layer: a Scientific Knowledge Base, validation gates and an orchestration engine that stop LLMs guessing with brand budgets, plus deep MENA and multilingual execution." },
      { q: "What is the market?", a: "MENA digital marketing is a $12B+ market within a far larger global marketing technology market. Many MENA enterprises run fragmented marketing stacks; a survey of 10 UAE companies found all of them spending significantly on fragmentation." },
      { q: "What is the business model?", a: "Direct SaaS subscriptions (Growth, Pro, Enterprise), plus a revenue share through SHOPLINE for the merchant app. See Plans & billing for pricing." },
      { q: "Are you raising?", a: "We are raising a pre-seed round. Terms, use of funds and the data room are shared directly. Book a call or email " + CONTACT + "." },
      { q: "How do I book time with the founder?", a: "Use the booking link on this page or email " + CONTACT + ". Materials such as the pitch deck and evidence dossier are available publicly on this site." },
    ],
  },
  {
    id: "partners",
    label: "For partners",
    blurb: "Who we work with and how to join.",
    items: [
      { q: "Who are your current partners?", a: "Meta Verified Tech Provider, Google Cloud Partner (Marketplace tech vendor), OpenAI partner, Snowflake technology partner, NVIDIA Inception member, and a signed SHOPLINE agreement to serve its merchants." },
      { q: "What kinds of partnerships do you want?", a: "Technology and cloud partners, agencies and resellers, commerce platforms, regional distributors and data providers. We favour integrations that deliver measurable customer outcomes." },
      { q: "Can agencies white-label or resell?", a: "Agency and reseller arrangements are available on Enterprise terms, by agreement. Contact us for the current programme." },
      { q: "How do I integrate my product?", a: "We build on official OAuth and public APIs. Tell us what you offer and which user outcomes it improves, and we will scope an integration." },
      { q: "Who do I contact?", a: "Email " + CONTACT + " or book a call using the link on this page." },
    ],
  },
  {
    id: "support",
    label: "Support",
    blurb: "When something is not working.",
    items: [
      { q: "How do I get help?", a: "Email " + SUPPORT + ". Include your account email and what you were doing, and we will respond as quickly as we can." },
      { q: "A connection failed. What should I do?", a: "Open Ecosystem Connect and reconnect that platform. If it still fails, check that you have admin rights on the account (for example, a Page or ad account) and contact support with the platform name." },
      { q: "Where can I learn how to use it?", a: "The User Guide walks through each module step by step, and the support team can arrange a walkthrough on request." },
      { q: "Can I suggest a feature?", a: "Please do. Email " + SUPPORT + " with the problem you want solved. We read every request." },
    ],
  },
];

function Chevron({ open }: { open: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 16 16" fill="none" className={`shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`}>
      <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function FaqPage() {
  const [active, setActive] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GROUPS.filter((g) => active === "all" || g.id === active)
      .map((g) => ({
        ...g,
        items: g.items.filter((i) => !q || i.q.toLowerCase().includes(q) || i.a.toLowerCase().includes(q)),
      }))
      .filter((g) => g.items.length > 0);
  }, [active, query]);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: GROUPS.flatMap((g) =>
      g.items.map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } }))
    ),
  };

  return (
    <div className="min-h-screen text-slate-200" style={{ fontFamily: "var(--font-sora, Sora, system-ui, sans-serif)" }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <header className="sticky top-0 z-40 border-b border-white/[0.06] backdrop-blur-md" style={{ background: "rgba(10,14,24,0.8)" }}>
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <a href="/" className="flex items-center gap-2 text-sm text-slate-400 transition-colors hover:text-[#f6cd7d]">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M10 3L5 8L10 13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            Home
          </a>
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold uppercase tracking-[0.2em] text-[#f0c574]">{PRODUCT_NAME}</span>
            <span className="text-slate-600">|</span>
            <span className="text-slate-500">FAQ</span>
          </div>
          <a href="/login" className="maa-cta px-4 py-2 text-xs font-semibold">Get started</a>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-14">
        <section className="mb-10 text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#e8b04b]/25 bg-[#e8b04b]/[0.06] px-3 py-1">
            <span className="h-1.5 w-1.5 rounded-full bg-[#e8b04b]" />
            <span className="text-xs text-[#f0c574]">Open to everyone — no sign-in needed</span>
          </div>
          <h1 className="mb-3 text-4xl font-bold tracking-tight text-white sm:text-5xl">Frequently asked questions</h1>
          <p className="mx-auto max-w-2xl text-sm leading-relaxed text-slate-400">
            Everything users, investors and partners ask about <span className="text-[#f0c574]">{PRODUCT_NAME}</span>: what it does, how connections and publishing work, plans, security, and how to work with us.
          </p>
          <div className="mx-auto mt-7 max-w-xl">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search questions…"
              aria-label="Search FAQ"
              className="maa-field w-full rounded-[11px] border border-white/10 bg-[rgba(15,23,42,0.72)] px-4 py-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-[#e8b04b]/50"
            />
          </div>
        </section>

        <nav className="mb-10 flex flex-wrap justify-center gap-2" aria-label="FAQ categories">
          {[{ id: "all", label: "All" }, ...GROUPS].map((g) => (
            <button
              key={g.id}
              onClick={() => setActive(g.id)}
              className={`rounded-full border px-4 py-1.5 text-xs transition-colors ${
                active === g.id
                  ? "border-[#e8b04b]/60 bg-[#e8b04b]/15 text-[#f6cd7d]"
                  : "border-white/10 text-slate-400 hover:border-[#e8b04b]/40 hover:text-slate-200"
              }`}
            >
              {g.label}
            </button>
          ))}
        </nav>

        <div className="space-y-12">
          {visible.length === 0 && (
            <p className="text-center text-sm text-slate-500">
              No match. Email <a className="text-[#f0c574] underline" href={`mailto:${SUPPORT}`}>{SUPPORT}</a> and we will answer.
            </p>
          )}
          {visible.map((g) => (
            <section key={g.id} id={g.id} className="scroll-mt-24">
              <h2 className="text-lg font-semibold text-white">{g.label}</h2>
              <p className="mb-4 text-xs text-slate-500">{g.blurb}</p>
              <div className="space-y-2.5">
                {g.items.map((i) => {
                  const key = `${g.id}:${i.q}`;
                  const isOpen = open === key || query.trim().length > 0;
                  return (
                    <div key={key} className="rounded-[15px] border border-white/[0.07] transition-colors hover:border-[#e8b04b]/30" style={{ background: "var(--maa-bg-glass, rgba(30,41,59,0.45))" }}>
                      <button
                        onClick={() => setOpen(open === key ? null : key)}
                        aria-expanded={isOpen}
                        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-medium text-slate-100"
                      >
                        <span>{i.q}</span>
                        <span className="text-[#e8b04b]"><Chevron open={isOpen} /></span>
                      </button>
                      {isOpen && <p className="px-5 pb-5 text-sm leading-relaxed text-slate-400">{i.a}</p>}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>

        <section className="mt-16 rounded-[15px] border border-[#e8b04b]/20 bg-[#e8b04b]/[0.05] p-8 text-center">
          <h2 className="mb-2 text-xl font-semibold text-white">Still have a question?</h2>
          <p className="mb-5 text-sm text-slate-400">Talk to the team directly.</p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <a href={BOOK} target="_blank" rel="noopener noreferrer" className="maa-cta px-5 py-2.5 text-sm font-semibold">Book a call</a>
            <a href={`mailto:${CONTACT}`} className="maa-ghost px-5 py-2.5 text-sm">Email {CONTACT}</a>
          </div>
          <p className="mt-6 text-xs text-slate-600">
            <a href="/privacy" className="hover:text-slate-400">Privacy</a> · <a href="/terms" className="hover:text-slate-400">Terms</a> · © {new Date().getFullYear()} Marketing As Art AI LLC · Dubai, UAE
          </p>
        </section>
      </main>
    </div>
  );
}
