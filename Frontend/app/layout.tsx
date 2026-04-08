import "./globals.css";
import type { Metadata } from "next";
import React from "react";
import DynamicBackground from "../components/DynamicBackground";
import MAAWrapper from "../components/MAAWrapper";

export const metadata: Metadata = {
  title: "Marketing-As-Art OS",
  description: "Neural Marketing Operating System",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased bg-black selection:bg-emerald-500/30">
        {/* Render background as a standalone layer */}
        <DynamicBackground />

        <MAAWrapper>
          <main className="relative z-10 min-h-screen w-full">
            {children}
          </main>
        </MAAWrapper>
      </body>
    </html>
  );
}