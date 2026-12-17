import { PRODUCT_NAME } from "@/lib/brand";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: `FAQ — ${PRODUCT_NAME} by Marketing As Art AI LLC`,
  description:
    "Answers for users, investors and partners: what the platform does, how ecosystem connections and publishing work, plans, security, data protection and partnerships.",
  alternates: { canonical: "https://www.biaaai.com/faq" },
};

export default function FaqLayout({ children }: { children: React.ReactNode }) {
  return children;
}
