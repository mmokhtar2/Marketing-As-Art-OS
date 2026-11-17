import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "FAQ — BIAAAIOS by As Art AI",
  description:
    "Answers for users, investors and partners: what the platform does, how ecosystem connections and publishing work, plans, security, data protection and partnerships.",
  alternates: { canonical: "https://www.biaaai.com/faq" },
};

export default function FaqLayout({ children }: { children: React.ReactNode }) {
  return children;
}
