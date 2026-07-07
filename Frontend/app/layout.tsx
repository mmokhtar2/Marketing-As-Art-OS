import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "./globals.css";
import PageWrapper from "@/components/PageWrapper";

// GA4 client-side measurement ID (new business-account property, July 2026 rotation).
// Falls back to the known property's measurement ID if the env var isn't set.
const GA_MEASUREMENT_ID =
  process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || "G-SHKJ7H01K6";

export const metadata: Metadata = {
  title: "Marketing As Art",
  description: "The Art of Marketing, Mastered by Intelligence.",
  icons: {
    icon: "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/logo90.jpg",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      {GA_MEASUREMENT_ID && (
        <>
          <Script
            strategy="afterInteractive"
            src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
          />
          <Script id="ga4-init" strategy="afterInteractive">
            {`
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              gtag('js', new Date());
              gtag('config', '${GA_MEASUREMENT_ID}');
            `}
          </Script>
        </>
      )}
      <body className="min-h-screen w-full antialiased overflow-x-hidden flex justify-center">
        
        {/* 🔥 GLOBAL WIDTH CONTROL (CINEMATIC FIX) */}
        <div className="w-full">
          <PageWrapper>
            {children}
          </PageWrapper>
        </div>

      </body>
    </html>
  );
}