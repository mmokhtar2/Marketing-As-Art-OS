import type { Metadata } from 'next';
import Script from 'next/script';
import './globals.css';
// Side-effect import: registers the self-hosted @font-face rules for Sora,
// IBM Plex Mono and IBM Plex Sans Arabic. See app/fonts.ts.
import './fonts';
import { BrandContextProvider } from '@/components/brand/BrandContextProvider';
import CookieConsent from '@/components/CookieConsent';

const SITE_URL = 'https://www.marketingasart.art';
const LOGO_URL =
  'https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo-mark.jpg';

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

const ORGANIZATION_JSONLD = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'Marketing As Art',
  legalName: 'Marketing As Art AI LLC',
  url: `${SITE_URL}/`,
  logo: LOGO_URL,
  email: 'contact@marketingasart.art',
};

const GA_MEASUREMENT_ID =
  process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? 'G-SHKJ7H01K6';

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
          dangerouslySetInnerHTML={{ __html: JSON.stringify(ORGANIZATION_JSONLD) }}
        />
      </head>
      <body className="relative bg-[#060a13] text-[#e9ecf3] min-h-screen overflow-x-hidden" style={{ background: '#060a13' }}>
        
        {/* ── Global Cinematic Ambient Background Engine ── */}
        <iframe
          src="/maa-cinema.html"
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
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
              strategy="afterInteractive"
            />
            <Script id="ga4-init" strategy="afterInteractive">
              {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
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