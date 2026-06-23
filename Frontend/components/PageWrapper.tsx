'use client';

import { useEffect } from "react";
import { usePathname } from "next/navigation";

const BASE_URL = "https://ftqbsvzwcwnvonyobgmn.supabase.co/storage/v1/object/public/maa-images/";

const PAGE_SCHEDULE: Record<string, {
  bg: string;
  primary: string;
  secondary: string;
  accent: string;
  muted: string;
}> = {
  "/": { bg: "1.jpg", primary: "#FFFFFF", secondary: "#A5F3FC", accent: "#00D1FF", muted: "#475569" },
  "/login": { bg: "7.jpg", primary: "#FFFFFF", secondary: "#CBD5E1", accent: "#00D1FF", muted: "#334155" },
  "/signup": { bg: "1.jpg", primary: "#FFFFFF", secondary: "#A5F3FC", accent: "#00D1FF", muted: "#475569" },
  "/dashboard": { bg: "19.jpg", primary: "#FFFFFF", secondary: "#FEF08A", accent: "#FFD700", muted: "#71717A" },
  "/vision-lab": { bg: "4.jpg", primary: "#FFFFFF", secondary: "#F5D0FE", accent: "#D946EF", muted: "#701A75" },
  "/intelligence": { bg: "33.jpg", primary: "#F8FAFC", secondary: "#E0E7FF", accent: "#8B5CF6", muted: "#4338CA" },
  "/campaigns": { bg: "23.jpg", primary: "#FFFFFF", secondary: "#FECACA", accent: "#EF4444", muted: "#7F1D1D" },
  "/automation": { bg: "13.jpg", primary: "#FFFFFF", secondary: "#ECFCCB", accent: "#84CC16", muted: "#365314" },
  "/content-calendar": { bg: "10.jpg", primary: "#F1F5F9", secondary: "#BAE6FD", accent: "#0EA5E9", muted: "#075985" },
  "/evolution": { bg: "8.jpg", primary: "#FFFFFF", secondary: "#CFFAFE", accent: "#06B6D4", muted: "#164E63" },
  "/forecast": { bg: "9.jpg", primary: "#F8FAFC", secondary: "#D1FAE5", accent: "#10B981", muted: "#064E3B" },
  "/sentiment": { bg: "21.jpg", primary: "#FFFFFF", secondary: "#FCE7F3", accent: "#EC4899", muted: "#831843" },
};

export default function PageWrapper({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const config = PAGE_SCHEDULE[pathname] || PAGE_SCHEDULE["/dashboard"];

  const bgUrl = `${BASE_URL}${config.bg}`;

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--page-primary', config.primary);
    root.style.setProperty('--page-secondary', config.secondary);
    root.style.setProperty('--page-accent', config.accent);
    root.style.setProperty('--page-muted', config.muted);
  }, [config]);

  return (
    <>
      {/* ✅ TRUE BACKGROUND LAYER (NOT A CONTAINER) */}
      <div
        className="fixed inset-0 -z-10"
        style={{
          backgroundImage: `url(${bgUrl})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      />

      {/* OPTIONAL DARK OVERLAY */}
      <div className="fixed inset-0 bg-black/60 -z-10" />

      {/* ✅ CONTENT PASSES THROUGH (NO WRAPPING FRAME) */}
      {children}
    </>
  );
}