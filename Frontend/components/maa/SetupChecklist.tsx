"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { authedFetch } from "@/lib/api/authedFetch";

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "https://marketing-as-art-backend.onrender.com";

const STEPS: Record<string, { label: string; href: string; action: string }> = {
  brand: { label: "Describe your brand", href: "/brand-dna", action: "Add brand" },
  connect: { label: "Connect a channel or data source", href: "/ecosystem-connect", action: "Connect" },
  first_run: { label: "Run your first analysis", href: "/strategy-engine", action: "Run it" },
};

type Step = { id: string; done: boolean | null };

/** Shown until every step has a matching record in the database. */
export function SetupChecklist() {
  const [steps, setSteps] = useState<Step[]>([]);

  useEffect(() => {
    authedFetch(`${BACKEND_URL}/api/account/checklist`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setSteps(Array.isArray(d?.steps) ? d.steps : []))
      .catch(() => setSteps([]));
  }, []);

  if (!steps.length || steps.every((s) => s.done)) return null;
  const done = steps.filter((s) => s.done).length;

  return (
    <section aria-label="Getting started" className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-6">
      <h2 className="font-mono text-[11px] uppercase tracking-[0.16em] text-white/55">
        Getting started · {done} of {steps.length} done
      </h2>
      <ol className="mt-3 flex flex-col gap-2">
        {steps.map((s) => {
          const meta = STEPS[s.id];
          if (!meta) return null;
          return (
            <li key={s.id} className="flex items-center justify-between gap-3 rounded-lg border border-white/10 px-4 py-3">
              <span className={`text-[13px] ${s.done ? "text-white/45 line-through" : "text-white/85"}`}>{meta.label}</span>
              {s.done ? (
                <span className="font-mono text-[10px] uppercase tracking-widest text-green-400">Done</span>
              ) : s.done === null ? (
                <span className="font-mono text-[10px] uppercase tracking-widest text-white/40">Could not check</span>
              ) : (
                <Link href={meta.href} className="rounded-md border border-white/20 px-3 py-1.5 text-[12px] text-white/80 hover:text-white">
                  {meta.action}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
