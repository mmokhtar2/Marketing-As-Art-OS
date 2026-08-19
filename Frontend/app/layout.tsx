import type { Metadata } from 'next';
import './globals.css';
// Side-effect import: registers the self-hosted @font-face rules for Sora,
// IBM Plex Mono and IBM Plex Sans Arabic. See app/fonts.ts.
import './fonts';
import { BrandContextProvider } from '@/components/brand/BrandContextProvider';

export const metadata: Metadata = {
  title: 'Marketing As Art — Neural OS',
  description: 'AI-native marketing operating system.',
};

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
      </body>
    </html>
  );
}
