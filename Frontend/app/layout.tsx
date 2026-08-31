import type { Metadata } from 'next';
import Script from 'next/script';
import './globals.css';
// Side-effect import: registers the self-hosted @font-face rules for Sora,
// IBM Plex Mono and IBM Plex Sans Arabic. See app/fonts.ts.
import './fonts';
import { BrandContextProvider } from '@/components/brand/BrandContextProvider';

export const metadata: Metadata = {
  title: 'Marketing As Art — Neural OS',
  description: 'AI-native marketing operating system.',
};

// ── Google Analytics 4 ────────────────────────────────────────────────────────
//
// Added 2026-08-30. The GA4 property (544281876) had been reporting
// "No data received from your website yet" since it was created, and a check of
// the live site confirmed why: no gtag script, no dataLayer and no measurement
// id anywhere in the document. The property itself was correctly configured --
// both service accounts already hold Viewer -- but nothing had ever sent it an
// event. So once the credentials were fixed, /api/analytics/ga4/report would
// have returned real, authenticated, entirely EMPTY results: the worst kind of
// failure, because it looks like a broken integration when the integration is
// fine and the data simply does not exist.
//
// The id comes from NEXT_PUBLIC_GA_MEASUREMENT_ID so staging and production can
// report separately, falling back to this property's own measurement id.
// Setting the variable to an empty string suppresses the tag entirely, which is
// how a preview deployment avoids polluting production data.
const GA_MEASUREMENT_ID =
  process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? 'G-SHKJ7H01K6';

// Root layout. Next.js App Router requires exactly one app/layout.tsx
// providing the <html>/<body> wrapper.
//
// UI migration (2026-08-19): the three design-system font families are
// attached here as CSS variables (see app/fonts.ts) so every route — the
// full-bleed screens and the sidebar shell alike — can reference them
// through Tailwind's font-sora / font-mono / font-arabic utilities. They are
// variables rather than a hard `className` font so a screen rendering Arabic
// content inside an LTR page (the mixed inline-bilingual pattern in
// SCREEN_EXTRACTION.md §09) can switch family per block.
//
// `dir` is declared explicitly on <html>. The design's RTL support is a
// per-content-block concern (§09) rather than a whole-page flip, so this
// stays "ltr" and individual Arabic blocks set dir="rtl" themselves.
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" dir="ltr">
      <body>
        <BrandContextProvider>{children}</BrandContextProvider>
        {GA_MEASUREMENT_ID ? (
          <>
            {/* afterInteractive: the tag must not block first paint, but must
                still run across client-side route changes -- next/script
                handles the SPA navigation case a raw <script> would miss. */}
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
              strategy="afterInteractive"
            />
            <Script id="ga4-init" strategy="afterInteractive">
              {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', '${GA_MEASUREMENT_ID}');`}
            </Script>
          </>
        ) : null}
      </body>
    </html>
  );
}
