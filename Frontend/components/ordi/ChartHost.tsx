'use client';
// Shows the server's drawing of a chart until the Dashboard tab is on screen, then loads the interactive one in its
// place. On the other tabs, and without scripts, the interactive code is never asked for.
import React, { useContext, useEffect, useState } from 'react';
import type { ChartSpec } from '@/lib/ordi-demo/chart-view';
import { tabFor } from './IndustryTabs';
import { TabShown } from './tab-context';

type Live = React.ComponentType<{ spec: ChartSpec }>;

export default function ChartHost({ spec, children }: { spec: ChartSpec; children: React.ReactNode }) {
  const shown = useContext(TabShown);
  const [Interactive, setInteractive] = useState<Live | null>(null);

  useEffect(() => {
    // The address is read too: on the first render the tabs still report the default.
    if (!shown || tabFor(window.location.search, window.location.hash) !== 'dashboard') return undefined;
    let wanted = true;
    import('./ChartInteractive').then(
      (module) => { if (wanted) setInteractive(() => module.default); },
      () => { /* The server's drawing stays. */ });
    return () => { wanted = false; };
  }, [shown]);

  return Interactive ? <Interactive spec={spec} /> : <>{children}</>;
}
