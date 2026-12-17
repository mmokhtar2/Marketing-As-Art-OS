import { PRODUCT_NAME } from "@/lib/brand";
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MaaButton, MaaCard } from '@/components/maa';

/**
 * /privacy and /terms — legal document routes.
 *
 * WHY THIS EXISTS: the navigation audit found `/privacy` and `/terms` linked
 * from the signup form (app/login/page.tsx) and the coming-soon page, with NO
 * matching route — every click 404'd.
 *
 * 2026-08-31 — REAL COPY PUBLISHED. These pages previously rendered an honest
 * "being finalised with counsel" placeholder. That placeholder became a hard
 * blocker: Google OAuth verification for the four sensitive scopes requires a
 * published privacy policy that specifically describes how Google user data is
 * accessed, used, stored and shared, and carries the Limited Use disclosure.
 * A reviewer reads the page; Google's automated check only confirms the URL
 * resolves, so the placeholder would have passed the machine check and failed
 * the human one.
 *
 * The copy below describes what this codebase ACTUALLY does — the specific
 * scopes requested in GOOGLE_OAUTH_SCOPES, the Meta permissions in
 * META_SCOPES_*, the real sub-processors, and the real deletion behaviour of
 * DELETE /api/auth/{provider}/disconnect. It is written to be accurate rather
 * than boilerplate, because an inaccurate policy is worse than none.
 *
 * NOT LEGAL ADVICE: this is a factual description of the product's data
 * handling, drafted for review. Have counsel check it before relying on it,
 * particularly the governing-law, liability and consumer-rights sections.
 */

const COMPANY = 'Marketing As Art AI LLC';
const CONTACT = 'contact@biaaai.com';
const EFFECTIVE = '16 December 2026';

/** Renders plain text, turning any http(s) URL into a real hyperlink. */
function renderRich(text: string) {
  return text.split(/(https?:\/\/[^\s]*[^\s.,;:)])/g).map((part, i) =>
    i % 2 === 1 ? (
      <a
        key={i}
        href={part}
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-2"
      >
        {part}
      </a>
    ) : (
      part
    ),
  );
}

type Section = {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
  /** Paragraphs rendered AFTER the bullet list, where the closing sentence only
   *  makes sense once the list has been read. */
  paragraphsAfter?: string[];
};

const PRIVACY: Section[] = [
  {
    heading: 'Who we are',
    paragraphs: [
      `We, ${COMPANY}, developed and operate ${PRODUCT_NAME} (Business Intelligence OS) at https://www.biaaai.com/. We are the data controller for the personal data described in this policy. You can reach us at ${CONTACT}.`,
      `This policy explains what we collect, why, who we share it with, and how to get it deleted. It applies to the web application, our API, and the integrations you choose to connect.`,
    ],
  },
  {
    heading: 'Information we collect',
    paragraphs: ['We collect four kinds of information, and no more than we need to run the features you use.'],
    bullets: [
      'Account information — your email address and name, and authentication metadata handled by our authentication provider. If you sign in with Google, LinkedIn, Microsoft or Slack, we receive your email address, name and profile picture from that provider; we never receive your password.',
      'Business and brand information you give us — the brand positioning, audience, competitor and strategy inputs you enter, and any files you upload. This is your content.',
      'Data from platforms you connect — described in detail in the next two sections. We only receive what the permissions you grant allow, and only for the accounts you select during connection.',
      'Usage and technical data — pages viewed, features used, approximate location derived from IP address, browser and device type, and error diagnostics. We use Google Analytics 4 for this; see "Analytics on our own site" below.',
    ],
  },
  {
    heading: 'Google user data — what we access and why',
    paragraphs: [
      "When you connect a Google account, we request only the scopes listed below, and we only receive access after you have granted explicit OAuth 2.0 consent on Google's own consent screen. Each scope maps to a specific feature; we do not request a scope we do not use.",
    ],
    bullets: [
      'Google Analytics (analytics.readonly) — read-only. We read GA4 reporting metrics (traffic, conversions, channel and campaign performance) for the property you select, to measure campaigns and leads and to power your own decision views. We cannot change your Analytics configuration.',
      'Google Calendar (calendar.events) — we list upcoming events and create content-calendar and holiday-campaign events that you schedule inside our product. We deliberately request calendar.events rather than full calendar access, so we cannot delete or share your calendars.',
      'YouTube (youtube.readonly) — read-only. The YouTube features use YouTube API Services to read publicly available YouTube data, such as video search results and public channel information, for content and competitor research. We never post, upload, edit or delete anything on a YouTube account. See "YouTube API Services" below.',
      'Sign-in (openid, email, profile) — we read your name, email address and profile picture to identify your account and personalise your workspace.',
    ],
  },
  {
    heading: 'Limited Use disclosure',
    paragraphs: [
      `${PRODUCT_NAME}'s use and transfer of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements.`,
      'Specifically: we use Google user data only to provide and improve the features you have enabled; we never sell Google user data; we do not use it, or transfer it to others, for advertising purposes of any kind; we do not transfer it to others except as necessary to provide the features you have enabled, to comply with applicable law, or as part of a merger or acquisition; and we do not allow humans to read it, except where you have given explicit consent for specific messages, where it is necessary for security purposes or to comply with applicable law, or where the data has been aggregated and de-identified.',
      'We do not use Google user data to train generalised artificial intelligence or machine-learning models, including any model that serves customers other than you.',
    ],
  },
  {
    heading: 'YouTube API Services',
    paragraphs: [
      `${PRODUCT_NAME} uses YouTube API Services. By using these features you are also agreeing to be bound by the YouTube Terms of Service (https://www.youtube.com/t/terms). Google\u2019s Privacy Policy (https://policies.google.com/privacy) applies to data handled through YouTube API Services.`,
      'We do not offer an API, MCP server, connector or AI-agent interface that gives access to YouTube data or to functionality from YouTube API Services. No external API (including the Neural OS API), MCP connector or outside AI agent can read YouTube data through our application.',
      'We do not publish to YouTube or take actions on your channel. If that ever changes, we will ask for your specific, express consent before each action, and you will keep final control over what is published.',
      `We delete all stored YouTube data within 7 calendar days of any of the following: you disconnect Google from the Ecosystem Connect screen; you delete your account; or you ask us to delete your data by emailing ${CONTACT}. You can also revoke our access at any time at https://myaccount.google.com/permissions.`,
    ],
  },
  {
    heading: 'Meta, and other connected platforms',
    paragraphs: [
      'When you connect Meta (Facebook, Instagram, WhatsApp Business), we access only the assets you select during the connection dialog. Depending on the permissions you grant, this may include: the list of Facebook Pages you manage; Page engagement and post metrics; the Instagram professional account linked to a selected Page, its media and metrics; ad accounts, campaigns and delivery metrics; leads submitted through lead ad forms you own; product catalogs; and WhatsApp Business conversations with people who have messaged your business.',
      'We may also process data from other services you connect, including LinkedIn, TikTok, X, Pinterest, HubSpot, Salesforce, Zoho, Mailchimp, Klaviyo, SEMrush, Shopify and WooCommerce. In every case we access only the accounts you select and only the permissions you grant.',
      'Each platform has its own terms and privacy policy, which continue to govern your relationship with them.',
    ],
  },
  {
    heading: 'How we use your information',
    bullets: [
      'To provide the features you have enabled — generating strategy, building and reporting on campaigns, publishing content you have approved, and surfacing analytics.',
      'To operate your account, including authentication, subscriptions and billing.',
      'To send service communications: security notices, billing notices, and changes to this policy. Marketing emails are separate and you can opt out at any time.',
      'To keep the service secure and to investigate abuse, fraud or violations of our terms.',
      'To comply with legal obligations.',
    ],
    paragraphs: [
      'We do not sell your personal data, and we do not sell or share data received from any connected platform. We do not use your data or your connected-platform data to train generalised AI models.',
    ],
  },
  {
    heading: 'Artificial intelligence processing',
    paragraphs: [
      'The product generates strategy, copy and analysis using third-party AI model providers. To do that, the specific content you submit for a given task — for example a brand brief or campaign prompt — is sent to those providers for processing and the result is returned to you.',
      'Our AI providers process this content to serve the request only. We do not permit them to use it to train their models. We do not send connected-platform credentials or access tokens to AI providers.',
    ],
  },
  {
    heading: 'Who we share it with',
    paragraphs: ['We share personal data only with service providers that help us run the platform, each bound by contract to protect it:'],
    bullets: [
      'Supabase — database, authentication and file storage.',
      'Render and Vercel — application hosting.',
      'NVIDIA, OpenRouter and Anthropic — AI model inference.',
      'Payment processor — subscription billing. Card details are handled by the payment processor; we never see or store full card numbers.',
      'Resend and SendGrid — transactional email delivery.',
      'Google Analytics — analytics on our own website.',
    ],
  },
  {
    heading: 'Where data is stored, and for how long',
    paragraphs: [
      'Data is stored on infrastructure operated by the providers above, which may process it outside your country of residence. Where data leaves the EEA or UK, we rely on the transfer mechanisms offered by those providers, including Standard Contractual Clauses.',
      'We keep your account data for as long as your account is active. When you delete your account, we delete or irreversibly anonymise your personal data within 30 days, except where we must retain records to meet legal, tax or accounting obligations. Backups are purged on their normal rotation. YouTube API data is the exception: we delete it within 7 calendar days of an account deletion.',
      'Data from a connected platform is deleted when you disconnect that platform, as described below. YouTube data is deleted within 7 calendar days of disconnection at the latest.',
    ],
  },
  {
    heading: 'Isolation between customers',
    paragraphs: [
      "Every record is stored against the account that created it and is subject to row-level access control. One customer's data is never combined with another's, never pooled into a shared dataset, and never exposed to another customer.",
    ],
  },
  {
    heading: 'Disconnecting and deleting',
    paragraphs: [
      'You can disconnect any platform at any time from the in-app Ecosystem Connect screen. Disconnecting a platform there immediately revokes our access and deletes the stored OAuth tokens and cached asset data we held for that connection. Stored YouTube data is deleted within 7 calendar days at the latest.',
      'For Google specifically, you can also revoke our access at any time directly from your Google Account, at https://myaccount.google.com/permissions, without needing to use our product. For Meta, you can do the same from Meta Business Settings. Revoking access on the provider\'s side immediately invalidates the connection; we still recommend also disconnecting from the Ecosystem Connect screen so the corresponding stored tokens and cached data are removed from our systems straight away rather than on their normal refresh cycle.',
      `To delete your entire account and all associated data, email ${CONTACT} from your account address. We will confirm and complete the deletion within 30 days, and we delete any stored YouTube data within 7 calendar days of your request.`,
    ],
  },
  {
    heading: 'Your rights',
    paragraphs: [
      'Depending on where you live, you may have the right to access the personal data we hold about you, correct it, delete it, restrict or object to how we process it, receive a portable copy, and withdraw consent at any time. You also have the right to complain to your local data protection authority.',
      `To exercise any of these, email ${CONTACT}. We will respond within 30 days and will not charge you or degrade your service for asking. Requests to delete YouTube data are completed within 7 calendar days.`,
    ],
  },
  {
    heading: 'Analytics on our own site',
    paragraphs: [
      'We use Google Analytics 4 to understand how our website and application are used. It sets cookies and collects usage and approximate location data. This is separate from the Google Analytics data you may connect from your own property — that data is yours and we only read it.',
      'You can opt out using the Google Analytics opt-out browser add-on, or by blocking cookies in your browser.',
    ],
  },
  {
    heading: 'Security',
    paragraphs: [
      'We protect data in transit with TLS, and store OAuth access and refresh tokens — including the tokens for a connected Google account — encrypted at rest. We restrict internal access to those who need it, and never store API keys in plain text — keys entered in the product are stored as a hash with a short display preview only. No system is perfectly secure; if a breach affects your personal data we will notify you and the relevant authority as required by law.',
    ],
  },
  {
    heading: "Children's data",
    paragraphs: [
      'The service is for businesses and is not directed at anyone under 18. We do not knowingly collect personal data from children. If you believe a child has provided us data, contact us and we will delete it.',
    ],
  },
  {
    heading: 'Changes to this policy',
    paragraphs: [
      'If we make a material change we will notify you by email or in the product before it takes effect. The effective date at the top of this page always reflects the current version.',
    ],
  },
];

const TERMS: Section[] = [
  {
    heading: 'Agreement',
    paragraphs: [
      `We, ${COMPANY}, developed and operate ${PRODUCT_NAME} (Business Intelligence OS) at https://www.biaaai.com/. These Terms of Service are an agreement between you and us ("we", "us") governing your use of ${PRODUCT_NAME}, our API, and related services.`,
      'By creating an account or using the service you accept these terms. If you are accepting on behalf of a company, you confirm you have authority to bind it.',
    ],
  },
  {
    heading: 'What the service does',
    paragraphs: [
      `${PRODUCT_NAME} is a marketing intelligence and automation platform. It helps you research markets and competitors, build brand and audience strategy, generate content, connect your existing marketing accounts, publish and schedule campaigns you approve, and report on results.`,
      'We may add, change or remove features. If we remove something material to a paid plan, we will tell you in advance.',
    ],
  },
  {
    heading: 'Eligibility and your account',
    paragraphs: [
      'You must be at least 18 and able to enter a contract. You are responsible for the accuracy of your account information, for keeping your credentials secure, and for everything done under your account. Tell us promptly at ' + CONTACT + ' if you suspect unauthorised access.',
      'One account is for one business. Do not share credentials with people outside your organisation.',
    ],
  },
  {
    heading: 'Plans, trials and payment',
    bullets: [
      'Paid plans are billed in advance on the cycle shown at checkout, and renew automatically until cancelled.',
      'Where a free trial is offered, its length and terms are shown at signup. We may withdraw or change trials at any time. One trial per business.',
      'Payments are processed by our payment provider. You authorise recurring charges to your chosen method until you cancel.',
      'You may cancel at any time; cancellation takes effect at the end of the current billing period and you keep access until then.',
      'Fees are non-refundable except where required by law or where we have explicitly agreed otherwise in writing.',
      'We may change prices with at least 30 days notice before your next renewal.',
      'Prices exclude taxes unless stated. You are responsible for any applicable taxes other than taxes on our income.',
    ],
  },
  {
    heading: 'Your content',
    paragraphs: [
      'You keep all rights to the content, data and materials you submit, and to the data we access from platforms you connect. We claim no ownership of it.',
      'You grant us a limited, non-exclusive licence to host, process, transmit and display that content solely to provide the service to you. That licence ends when you delete the content or close your account.',
      'You are responsible for having the rights to everything you submit, and for it not infringing anyone else or breaking any law.',
    ],
  },
  {
    heading: 'AI-generated output',
    paragraphs: [
      'The service produces strategy, copy, analysis and recommendations using AI models. Output can be wrong, incomplete, biased, or not suitable for your circumstances. It is a starting point, not professional advice — and never a substitute for legal, financial, medical or regulatory advice.',
      'You are responsible for reviewing output before you publish it, act on it, or send it to anyone. Similar prompts can produce similar output for different customers, so we cannot promise output is unique to you, and we make no representation about its ownership or copyright status.',
    ],
  },
  {
    heading: 'Connected platforms',
    paragraphs: [
      'The service connects to third-party platforms including Google, Meta, LinkedIn, TikTok, X, Pinterest, HubSpot, Salesforce, Zoho and others. Your use of each remains governed by that platform’s own terms and policies, and you must comply with them, including their advertising and content rules.',
      'Some features use YouTube API Services. By using the service you agree to be bound by the YouTube Terms of Service (https://www.youtube.com/t/terms). Google\u2019s Privacy Policy (https://policies.google.com/privacy) applies to data you connect from Google.',
      'When you authorise a connection you are instructing us to act on those accounts on your behalf, within the permissions you grant. You are responsible for the campaigns, posts and messages published through the service, including any ad spend they incur.',
      'A platform may change or withdraw its API, or suspend your account there, at any time. That can disable features here, and it is outside our control.',
    ],
  },
  {
    heading: 'Acceptable use',
    paragraphs: ['You agree not to:'],
    bullets: [
      'Break any law, or infringe anyone’s intellectual property, privacy or other rights.',
      'Send spam or unsolicited messages, or contact people who have not consented where consent is required.',
      'Generate or publish content that is deceptive, defamatory, harassing, hateful, or sexually explicit, or that impersonates a real person or organisation.',
      'Upload malware, probe or attack our systems, bypass authentication or rate limits, or access another customer’s data.',
      'Reverse engineer the service, resell it, or use it to build a competing product.',
      'Scrape or extract data at a scale or in a manner that breaches a connected platform’s terms.',
    ],
    paragraphsAfter: [
      'We may suspend or terminate an account that breaches this section, and where we reasonably believe there is a risk to people or systems we may act immediately.',
    ],
  },
  {
    heading: 'Availability',
    paragraphs: [
      'We work to keep the service available but do not guarantee uninterrupted or error-free operation. We may take it down for maintenance, and will give notice for planned downtime where practical. Unless we have signed a separate service level agreement with you, the service is provided without any uptime commitment.',
    ],
  },
  {
    heading: 'Warranties and disclaimers',
    paragraphs: [
      'The service is provided "as is" and "as available". To the fullest extent permitted by law we disclaim all warranties, express or implied, including merchantability, fitness for a particular purpose, and non-infringement.',
      'We do not warrant that the service will meet your requirements, that results or recommendations will be accurate, or that using it will improve any business outcome. Nothing in these terms excludes liability that cannot lawfully be excluded, and if you are a consumer your statutory rights are unaffected.',
    ],
  },
  {
    heading: 'Limitation of liability',
    paragraphs: [
      'To the fullest extent permitted by law, neither party is liable for indirect, incidental, special, consequential or punitive damages, or for lost profits, revenue, data, goodwill or business opportunity, however caused.',
      'Our total aggregate liability arising out of or relating to the service is limited to the greater of the fees you paid us in the twelve months before the event giving rise to the claim, or one hundred US dollars.',
      'These limits do not apply to liability for fraud, wilful misconduct, death or personal injury caused by negligence, or anything else that cannot lawfully be limited.',
    ],
  },
  {
    heading: 'Indemnity',
    paragraphs: [
      'You will defend and indemnify us against third-party claims arising from your content, your use of the service in breach of these terms or of a connected platform’s terms, or your violation of any law or third-party right.',
    ],
  },
  {
    heading: 'Termination',
    paragraphs: [
      `You may stop using the service and close your account at any time by emailing ${CONTACT}. We may suspend or terminate your account for breach of these terms, non-payment, or where required by law.`,
      'On termination your right to use the service ends. You can export your data before you close the account; after closure we handle deletion as set out in the Privacy Policy. Sections that by their nature should survive — content ownership, disclaimers, liability, indemnity and governing law — survive termination.',
    ],
  },
  {
    heading: 'Changes to these terms',
    paragraphs: [
      'We may update these terms. For material changes we will give at least 30 days notice by email or in the product. Continuing to use the service after the change takes effect means you accept the new terms; if you do not, you may cancel before then.',
    ],
  },
  {
    heading: 'Governing law',
    paragraphs: [
      'These terms are governed by the laws of the United Arab Emirates, and the courts of Dubai have exclusive jurisdiction, except where mandatory consumer protection law in your country of residence gives you the right to bring proceedings locally.',
    ],
  },
  {
    heading: 'General',
    paragraphs: [
      'These terms, together with the Privacy Policy, are the entire agreement between us about the service. If a provision is found unenforceable, the rest stays in force. Our not enforcing a right is not a waiver of it. You may not assign this agreement without our consent; we may assign it as part of a merger, acquisition or sale of assets.',
      `Questions about these terms: ${CONTACT}.`,
    ],
  },
];

const DOCS = {
  privacy: { title: 'Privacy Policy', eyebrow: 'LEGAL · /privacy', sections: PRIVACY },
  terms: { title: 'Terms of Service', eyebrow: 'LEGAL · /terms', sections: TERMS },
} as const;

type DocKey = keyof typeof DOCS;

export function generateStaticParams() {
  return (Object.keys(DOCS) as DocKey[]).map((doc) => ({ doc }));
}

export async function generateMetadata({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  const entry = DOCS[doc as DocKey];
  return {
    title: entry ? `${entry.title} — ${PRODUCT_NAME}` : PRODUCT_NAME,
    description: entry
      ? `${entry.title} for the ${PRODUCT_NAME} marketing intelligence platform.`
      : undefined,
  };
}

export default async function LegalDocPage({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  const entry = DOCS[doc as DocKey];
  if (!entry) notFound();

  return (
    <div className="maa-on min-h-screen w-full bg-maa-bg px-6 py-16 maa-sm:px-3">
      <main className="mx-auto flex max-w-[760px] flex-col gap-6">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-45">
          {entry.eyebrow}
        </p>
        <h1 className="font-sora text-[32px] font-light leading-tight text-white maa-sm:text-[26px]">
          {entry.title}
        </h1>
        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-maa-45">
          Effective {EFFECTIVE} · {COMPANY}
        </p>

        <MaaCard as="article" className="flex flex-col gap-8">
          {entry.sections.map((section) => (
            <section key={section.heading} className="flex flex-col gap-3">
              <h2 className="font-sora text-[17px] font-normal leading-snug text-white">
                {section.heading}
              </h2>
              {section.paragraphs?.map((p, i) => (
                <p key={i} className="text-[14px] leading-relaxed text-maa-72">
                  {renderRich(p)}
                </p>
              ))}
              {section.bullets ? (
                <ul className="flex list-disc flex-col gap-2 pl-5 text-[14px] leading-relaxed text-maa-72">
                  {section.bullets.map((b, i) => (
                    <li key={i}>{renderRich(b)}</li>
                  ))}
                </ul>
              ) : null}
              {section.paragraphsAfter?.map((p, i) => (
                <p key={`a${i}`} className="text-[14px] leading-relaxed text-maa-72">
                  {renderRich(p)}
                </p>
              ))}
            </section>
          ))}

          <section className="flex flex-col gap-3 border-t border-white/10 pt-6">
            <h2 className="font-sora text-[17px] font-normal leading-snug text-white">Contact</h2>
            <p className="text-[14px] leading-relaxed text-maa-72">
              {COMPANY} —{' '}
              <a
                href={`mailto:${CONTACT}`}
                className="underline underline-offset-2"
              >
                {CONTACT}
              </a>
            </p>
          </section>
        </MaaCard>

        <div className="flex flex-wrap gap-3">
          <MaaButton variant="ghost" href="/login">
            Back to sign in
          </MaaButton>
          <Link
            href={doc === 'privacy' ? '/terms' : '/privacy'}
            className="maa-focus inline-flex items-center px-2 font-mono text-[11px] uppercase tracking-[0.14em] text-maa-55 hover:text-maa-accent-light"
          >
            {doc === 'privacy' ? 'Terms of Service' : 'Privacy Policy'}
          </Link>
        </div>
      </main>
    </div>
  );
}
