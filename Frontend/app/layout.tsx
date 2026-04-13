import type { Metadata, Viewport } from "next";
import "./globals.css";
import PageWrapper from "@/components/PageWrapper";

export const metadata: Metadata = {
  title: "Marketing As Art",
  description: "The Art of Marketing, Mastered by Intelligence.",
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