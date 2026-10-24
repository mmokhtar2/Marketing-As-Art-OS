import type { Metadata } from 'next';
import Script from 'next/script';
import './globals.css';
// Side-effect import: registers the self-hosted @font-face rules for Sora,
// IBM Plex Mono and IBM Plex Sans Arabic. See app/fonts.ts.
import './fonts';
import { BrandContextProvider } from '@/components/brand/BrandContextProvider';
import CookieConsent from '@/components/CookieConsent';

// Brand mark. `metadataBase` makes the icon and og:image URLs absolute, which
// crawlers require -- a relative og:image is ignored by most of them.
const SITE_URL = 'https://www.marketingasart.art';
const LOGO_URL =
  'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo-mark.jpg';

// Icons fixed 2026-08-31. The root layout declared NO icon at all, so every
// application route -- /login, /dashboard, /ecosystem-connect and the rest --
// rendered with a blank browser tab icon. Only the static landing page carried
// one, because it ships its own <link rel="icon">. Next resolves app/icon.png
// and app/apple-icon.png automatically, and public/favicon.ico covers the
// bare /favicon.ico request that browsers and Google's crawler make before
// they have parsed any HTML -- that path was returning 404.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'Marketing As Art — Neural OS',
  description: 'AI-native marketing operating system.',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icon.png', type: 'image/png', sizes: '192x192' },
    ],
    apple: '/apple-icon.png',
  },
  openGraph: {
    type: 'website',
    url: SITE_URL,
    siteName: 'Marketing As Art',
    title: 'Marketing As Art — Neural OS',
    description: 'AI-native marketing operating system.',
    images: [{ url: LOGO_URL }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Marketing As Art — Neural OS',
    description: 'AI-native marketing operating system.',
    images: [LOGO_URL],
  },
};

// Organization structured data. Google uses this to associate a logo with the
// site in search results and the knowledge panel. The static landing page
// already carried it; the application routes did not, so the signal was coming
// from exactly one page. `sameAs` is intentionally omitted rather than filled
// with guessed profile URLs.
const ORGANIZATION_JSONLD = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'Marketing As Art',
  legalName: 'Marketing As Art AI LLC',
  url: `${SITE_URL}/`,
  logo: LOGO_URL,
  email: 'contact@marketingasart.art',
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
    <html lang="en" dir="ltr" className="dark bg-[#060a13]" style={{ background: '#060a13' }}>
      <head>
        <script
          type="application/ld+json"
          // Serialised server-side from a literal object we control, so there is
          // no user input in this string and nothing to escape.
          dangerouslySetInnerHTML={{ __html: JSON.stringify(ORGANIZATION_JSONLD) }}
        />
      </head>
      <body className="relative bg-[#060a13] text-[#e9ecf3] min-h-screen overflow-x-hidden" style={{ background: '#060a13' }}>
        
        {/* ── Global Cinematic Ambient Background Engine ── */}
        <iframe
          src="/Cinema%20%E2%80%93%20Ambient%20Layer%20.html"
          title="MAA Cinema Ambient Layer"
          className="fixed inset-0 w-full h-full border-0 pointer-events-auto -z-10"
          style={{ background: 'transparent', backgroundColor: 'transparent' }}
          scrolling="no"
        />

        <BrandContextProvider>
          <div className="relative z-10 flex min-h-screen">
            {children}
          </div>
        </BrandContextProvider>

        {GA_MEASUREMENT_ID ? <CookieConsent /> : null}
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
// Consent Mode: nothing is stored until the visitor allows analytics
// (components/CookieConsent.tsx). A choice made earlier is honoured at once.
var __maaConsent = 'denied';
try { if (localStorage.getItem('maa_cookie_consent') === 'granted') __maaConsent = 'granted'; } catch (e) {}
gtag('consent', 'default', { analytics_storage: __maaConsent, ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
gtag('js', new Date());
gtag('config', '${GA_MEASUREMENT_ID}');`}
            </Script>
          </>
        ) : null}
      </body>
    </html>
  );
}