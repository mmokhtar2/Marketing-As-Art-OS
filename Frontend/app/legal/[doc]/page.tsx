import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MaaButton, MaaCard } from '@/components/maa';

/**
 * /privacy and /terms — legal document routes.
 *
 * WHY THIS EXISTS: the navigation audit found `/privacy` and `/terms` linked
 * from the signup form (app/login/page.tsx) and the coming-soon page, with NO
 * matching route — every click 404'd. Those links sit next to a signup button,
 * which is exactly where a user checks them before creating an account, so a
 * 404 there is a real conversion and trust defect.
 *
 * WHY THE PAGES SAY WHAT THEY SAY: a privacy policy and terms of service are
 * legally binding documents. Generating plausible-sounding legal text would be
 * fabricating a commitment the business has not actually made — the same class
 * of error as fabricating a metric, but with legal consequence. So these routes
 * render an honest "not yet published" state with a real contact address that
 * already exists in the codebase, rather than invented clauses.
 *
 * TO COMPLETE: replace `body` for each doc with the real reviewed copy. The
 * route, linking, and layout are already correct — only the text needs
 * swapping. See MIGRATION_LOG.md D-010.
 */

const DOCS = {
  privacy: {
    title: 'Privacy Policy',
    eyebrow: 'LEGAL · /privacy',
    body:
      'Our privacy policy is being finalised with counsel and is not yet published. ' +
      'We would rather show you nothing than show you a policy we have not actually committed to.',
  },
  terms: {
    title: 'Terms of Service',
    eyebrow: 'LEGAL · /terms',
    body:
      'Our terms of service are being finalised with counsel and are not yet published. ' +
      'We would rather show you nothing than show you terms we have not actually committed to.',
  },
} as const;

type DocKey = keyof typeof DOCS;

export function generateStaticParams() {
  return (Object.keys(DOCS) as DocKey[]).map((doc) => ({ doc }));
}

export async function generateMetadata({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  const entry = DOCS[doc as DocKey];
  return { title: entry ? `${entry.title} — Marketing As Art` : 'Marketing As Art' };
}

export default async function LegalDocPage({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  const entry = DOCS[doc as DocKey];
  if (!entry) notFound();

  return (
    <div className="maa-on min-h-screen w-full bg-maa-bg px-6 py-16 maa-sm:px-3">
      <main className="mx-auto flex max-w-[720px] flex-col gap-6">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-45">
          {entry.eyebrow}
        </p>
        <h1 className="font-sora text-[32px] font-light leading-tight text-white maa-sm:text-[26px]">
          {entry.title}
        </h1>

        <MaaCard as="section" className="flex flex-col gap-4">
          <p className="text-[14px] leading-relaxed text-maa-72">{entry.body}</p>
          <p className="text-[13px] leading-relaxed text-maa-55">
            If you need this document before signing up — for a procurement review, a DPA, or
            anything else — email{' '}
            <a
              href="mailto:contact@marketingasart.art"
              className="text-maa-accent-light underline underline-offset-2"
            >
              contact@marketingasart.art
            </a>{' '}
            and we will send the current draft directly.
          </p>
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
