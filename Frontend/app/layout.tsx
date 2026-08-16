import type { Metadata } from 'next';
import './globals.css';
import { BrandContextProvider } from '@/components/brand/BrandContextProvider';

export const metadata: Metadata = {
  title: 'Marketing As Art — Neural OS',
  description: 'AI-native marketing operating system.',
};

// Minimal root layout. Next.js App Router requires exactly one root
// app/layout.tsx providing the <html>/<body> wrapper. Individual dashboard
// pages already render their own full-page backgrounds (fixed inset-0
// wrappers) and fonts via inline styles, so this layout intentionally does
// not add any additional chrome, fonts, or providers beyond the required
// document shell and the global stylesheet.
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <BrandContextProvider>{children}</BrandContextProvider>
      </body>
    </html>
  );
}
