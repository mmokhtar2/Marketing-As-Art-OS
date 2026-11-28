// Public ORDI demo, plan phase 5. Static: every page is built in advance from stored synthetic samples, so
// there is no API route, no worker call, no sign-in and nothing to rate-limit.
import React from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Dashboard from '@/components/ordi/Dashboard';
import Decisions from '@/components/ordi/Decisions';
import IndustryDemo from '@/components/ordi/IndustryDemo';
import IndustryTabs from '@/components/ordi/IndustryTabs';
import MotionControl from '@/components/ordi/MotionControl';
import PrecomputedBar from '@/components/ordi/PrecomputedBar';
import WhatIf from '@/components/ordi/WhatIf';
import { INDUSTRIES, WAVE_A, WAVE_B, isIndustry } from '@/lib/ordi-demo/industries';
import '@/components/ordi/ordi-theme.css';

type Props = { params: Promise<{ industry: string }> };

// Any other address is a 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return [...WAVE_A, ...WAVE_B].map((industry) => ({ industry }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { industry } = await params;
  return {
    title: isIndustry(industry) ? `${INDUSTRIES[industry].title} demo (synthetic data)` : 'Demo not found',
    robots: { index: false, follow: false },
  };
}

export default async function Page({ params }: Props) {
  const { industry } = await params;
  if (!isIndustry(industry)) notFound();
  return (
    <div className="ordi-demo flex w-full min-w-0 flex-col pb-14">
      <PrecomputedBar />
      <IndustryTabs
        dashboard={<Dashboard slug={industry} />}
        decisions={<Decisions slug={industry} />}
        report={<IndustryDemo slug={industry} />}
        whatIf={<WhatIf slug={industry} />}
      />
      <MotionControl />
    </div>
  );
}
