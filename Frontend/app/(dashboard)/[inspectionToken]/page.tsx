// Private, unlisted inspection route: renders the EXACT existing MAA page
// component for a given high-entropy token (see lib/inspectionRoutes.ts —
// the single source of truth for the token → product mapping). An unknown
// token 404s via notFound(), same as any other unmatched route.
//
// This file intentionally contains NO hardcoded tokens and NO NVIDIA
// wording in anything a reviewer's URL bar would show — the token is an
// opaque path segment, and the mapping lives entirely in the registry.
import { notFound } from 'next/navigation';
import { getInspectionRoute } from '@/lib/inspectionRoutes';
import NvidiaInspectionBanner from '@/components/nvidia/NvidiaInspectionBanner';

import StrategyEngine from '../strategy-engine/page';
import WarRoom from '../the-war-room/page';
import MarketOpportunityPage from '../market-opportunity/page';
import IntelligencePage from '../intelligence/page';
import CampaignsPage from '../campaigns/page';
import VisionLab from '../vision-lab/page';

// Most of these six real page components take no props today, so the
// generic type below is `React.ComponentType` (zero-arg). Campaigns is the
// one exception — it accepts an optional `inspectionMode` prop (added
// alongside the backend guard in Backend/main.py) that disables its three
// consequential write actions: create, reschedule, and launch. The
// authoritative block is server-side; this is defense in depth so the
// button never even appears to succeed.
const COMPONENT_BY_SLUG: Record<string, React.ComponentType<{ inspectionMode?: boolean }>> = {
  'strategy-engine': StrategyEngine,
  'the-war-room': WarRoom,
  'market-opportunity': MarketOpportunityPage,
  'intelligence': IntelligencePage,
  'campaigns': CampaignsPage,
  'vision-lab': VisionLab,
};

export default async function InspectionRoutePage({
  params,
}: {
  params: Promise<{ inspectionToken: string }>;
}) {
  const { inspectionToken } = await params;
  const route = getInspectionRoute(inspectionToken);
  if (!route) {
    notFound();
  }

  const ProductComponent = COMPONENT_BY_SLUG[route.slug];
  if (!ProductComponent) {
    notFound();
  }

  return (
    <div className="flex flex-col h-full">
      <NvidiaInspectionBanner productName={route.productName} />
      <div className="flex-1 min-h-0 overflow-hidden">
        <ProductComponent inspectionMode />
      </div>
    </div>
  );
}
