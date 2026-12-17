"use client";

/**
 * BIAA AI OS — Gated UI state (Day 1, step 1.5 | WS1).
 * Wrap any tier-gated surface:
 *
 *   <GatedFeature featureKey="deep_research" requiredTier="growth">
 *     <DeepResearchPanel />
 *   </GatedFeature>
 *
 * Renders children when entitled; otherwise a locked state with a precise
 * upgrade prompt (same {feature, required_tier} shape as the backend 403).
 */
import React from "react";
import { useRouter } from "next/navigation";
import { Lock, Sparkles } from "lucide-react";
import { useEntitlements } from "@/components/entitlements/EntitlementsProvider";
import { TIER_LABELS, Tier } from "@/lib/entitlements";

interface GatedFeatureProps {
  featureKey: string;
  requiredTier?: Tier;
  title?: string;
  description?: string;
  children: React.ReactNode;
}

export default function GatedFeature({
  featureKey,
  requiredTier = "growth",
  title,
  description,
  children,
}: GatedFeatureProps) {
  const { loading, can, tier } = useEntitlements();
  const router = useRouter();

  if (loading) {
    return (
      <div className="w-full h-40 rounded-2xl border border-white/10 bg-white/5 animate-pulse" />
    );
  }

  if (can(featureKey)) return <>{children}</>;

  const requiredLabel = TIER_LABELS[requiredTier] ?? requiredTier;
  const currentLabel = tier ? TIER_LABELS[tier] ?? tier : "your current plan";

  return (
    <div className="relative w-full rounded-2xl border border-cyan-500/20 bg-gradient-to-b from-white/[0.04] to-transparent p-8 text-center overflow-hidden">
      <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(60%_50%_at_50%_0%,rgba(34,211,238,0.08),transparent)]" />
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-cyan-400/30 bg-cyan-400/10">
        <Lock className="h-5 w-5 text-cyan-300" />
      </div>
      <h3 className="text-lg font-semibold text-white">
        {title ?? `${requiredLabel} feature`}
      </h3>
      <p className="mx-auto mt-2 max-w-md text-sm text-white/60">
        {description ??
          `This capability is part of the ${requiredLabel} plan. You are on ${currentLabel}.`}
      </p>
      <button
        onClick={() =>
          router.push(
            `/upgrade?feature=${encodeURIComponent(featureKey)}&required_tier=${requiredTier}`
          )
        }
        className="mt-5 inline-flex items-center gap-2 rounded-xl border border-cyan-400/40 bg-cyan-400/10 px-5 py-2.5 text-sm font-medium text-cyan-200 transition hover:bg-cyan-400/20"
      >
        <Sparkles className="h-4 w-4" />
        Upgrade to {requiredLabel}
      </button>
      <p className="mt-3 text-xs text-white/35">
        feature: {featureKey} · required_tier: {requiredTier}
      </p>
    </div>
  );
}
