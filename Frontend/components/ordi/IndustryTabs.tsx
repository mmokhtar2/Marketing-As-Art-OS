'use client';
// Dashboard | Decisions | Report | What-If. The tab lives in ?tab=, so a link opens it. All four panels are in the
// page; the inactive ones are hidden.
import React, { useEffect, useSyncExternalStore } from 'react';
import { TabShown } from './tab-context';

export const TABS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'decisions', label: 'Decisions' },
  { id: 'report', label: 'Report' },
  { id: 'what-if', label: 'What-If' },
] as const;
export type TabId = (typeof TABS)[number]['id'];
const CHANGED = 'ordi-tab';

/** Which tab an address asks for. A bare #section of the report keeps opening the report, as it did before tabs. */
export function tabFor(search: string, hash: string): TabId {
  const wanted = new URLSearchParams(search).get('tab');
  const known = TABS.find((t) => t.id === wanted);
  if (known) return known.id;
  const anchor = hash.replace(/^#/, '');
  if (!anchor || anchor.startsWith('dash-')) return 'dashboard';
  if (anchor.startsWith('wi-')) return 'what-if';
  return anchor.startsWith('dec-') ? 'decisions' : 'report';
}

/** The index a key moves to, or null if the key is not one the tab list handles. */
export function nextTab(index: number, key: string, count: number): number | null {
  if (key === 'ArrowRight') return (index + 1) % count;
  if (key === 'ArrowLeft') return (index - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

function subscribe(onChange: () => void) {
  const events = ['popstate', 'hashchange', CHANGED];
  events.forEach((name) => window.addEventListener(name, onChange));
  return () => events.forEach((name) => window.removeEventListener(name, onChange));
}

interface Props { dashboard: React.ReactNode; decisions: React.ReactNode; report: React.ReactNode; whatIf: React.ReactNode }

export default function IndustryTabs({ whatIf, ...others }: Props) {
  const panels: Record<TabId, React.ReactNode> = { ...others, 'what-if': whatIf };
  const active = useSyncExternalStore(
    subscribe, () => tabFor(window.location.search, window.location.hash), () => 'dashboard' as TabId);

  // A section named in the address was hidden when the browser looked for it.
  useEffect(() => {
    const anchor = window.location.hash.slice(1);
    if (anchor) document.getElementById(anchor)?.scrollIntoView();
  }, [active]);

  const select = (id: TabId) => {
    const url = new URL(window.location.href);
    url.searchParams.set('tab', id);
    url.hash = '';
    window.history.replaceState(window.history.state, '', url);
    window.dispatchEvent(new Event(CHANGED));
  };

  const onKeyDown = (event: React.KeyboardEvent, index: number) => {
    const next = nextTab(index, event.key, TABS.length);
    if (next === null) return;
    event.preventDefault();
    select(TABS[next].id);
    document.getElementById(`ordi-tab-${TABS[next].id}`)?.focus();
  };

  return (
    <>
      <nav aria-label="Demo views" className="mx-auto w-full max-w-5xl px-4">
        <div role="tablist" aria-label="Demo views" className="flex gap-1 rounded-maa-card border px-1 sm:px-2">
          {TABS.map((tab, index) => (
            <button key={tab.id} type="button" role="tab" id={`ordi-tab-${tab.id}`} aria-selected={active === tab.id}
              aria-controls={`ordi-panel-${tab.id}`} tabIndex={active === tab.id ? 0 : -1}
              onClick={() => select(tab.id)} onKeyDown={(e) => onKeyDown(e, index)}
              className={`min-w-0 flex-auto whitespace-nowrap border-b-2 px-1 py-3 text-xs sm:text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 sm:flex-none sm:px-6 ${
                active === tab.id ? 'ordi-tab-active text-maa-accent-light' : 'border-transparent text-maa-72'}`}>
              {tab.label}
            </button>
          ))}
        </div>
      </nav>
      {TABS.map((tab) => (
        <div key={tab.id} role="tabpanel" id={`ordi-panel-${tab.id}`} aria-labelledby={`ordi-tab-${tab.id}`}
          hidden={active !== tab.id} tabIndex={0}
          className="focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2">
          <TabShown.Provider value={active === tab.id}>{panels[tab.id]}</TabShown.Provider>
        </div>
      ))}
    </>
  );
}
