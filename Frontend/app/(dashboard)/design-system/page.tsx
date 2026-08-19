'use client';

import * as React from 'react';
import {
  MaaButton,
  MaaCard,
  MaaField,
  ScreenHeader,
  FigureNote,
  NotComputed,
  MetricWall,
  SteppedTimeline,
  ReasoningCardSet,
  PipelineStrip,
} from '@/components/maa';

/**
 * Design-system reference page — every Phase 1 shared component on one screen.
 *
 * Added during the UI migration (MIGRATION_LOG.md D-008). This is not one of
 * the design's 35 screens; it exists so token drift and component regressions
 * are visible in one place while 35 screens are restyled onto this system. It
 * sits inside the (dashboard) group, so middleware already requires auth — it
 * is not publicly reachable.
 *
 * Every value below is obviously synthetic and labelled as such; nothing here
 * should ever be mistaken for product data.
 */
export default function DesignSystemPage() {
  const [email, setEmail] = React.useState('');

  return (
    <div className="maa-on h-full overflow-y-auto p-8 maa-sm:p-3">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-10">
        <ScreenHeader
          system="DESIGN SYSTEM"
          route="/design-system"
          title="MAA component reference"
          status={{ text: '11 COMPONENTS · PHASE 1', tone: 'success' }}
        />

        <Section title="Buttons">
          <div className="flex flex-wrap items-center gap-3">
            <MaaButton variant="cta">Primary CTA</MaaButton>
            <MaaButton variant="ghost">Ghost</MaaButton>
            <MaaButton variant="cta" size="sm">
              Small
            </MaaButton>
            <MaaButton variant="cta" disabled>
              Disabled
            </MaaButton>
            <MaaButton variant="ghost" href="/war-room">
              Link button
            </MaaButton>
          </div>
        </Section>

        <Section title="Form field (real label + input)">
          <div className="grid max-w-xl gap-4 maa-md:grid-cols-1">
            <MaaField
              label="Email address"
              type="email"
              placeholder="you@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <MaaField
              label="Card number"
              inputMode="numeric"
              placeholder="0000 0000 0000 0000"
              hint="Never stored — payment provider is not yet integrated."
            />
            <MaaField label="Workspace" defaultValue="bad value" error="That workspace name is taken." />
          </div>
        </Section>

        <Section title="Truthfulness chips (§08 — must not be dropped)">
          <div className="flex flex-wrap items-center gap-2.5">
            <FigureNote kind="not-connected" />
            <FigureNote kind="local-demo" />
            <FigureNote kind="local-simulation" />
            <FigureNote kind="forecast-input" />
            <FigureNote kind="not-computed" />
            <FigureNote kind="not-connected" prefix="MARKETING AS ART INTELLIGENCE" />
          </div>
          <p className="mt-3 text-[13px] text-maa-55">
            Uncomputed value renders as <NotComputed className="text-white" /> — never a
            fabricated number.
          </p>
        </Section>

        <Section title="Metric wall">
          <MetricWall
            columns={4}
            cells={[
              { label: 'Revenue 30d', value: 'AED 3.42M', valueTone: 'default', caption: 'Demo value', note: 'local-demo' },
              { label: 'ROAS', value: '4.28×', valueTone: 'success', caption: 'Demo value', note: 'local-demo' },
              { label: 'Qualified pipeline', value: 'AED 1.1M', valueTone: 'accent', note: 'local-demo' },
              { label: 'Cache hit rate', value: null, caption: 'No model has run' },
            ]}
          />
        </Section>

        <Section title="Pipeline strip">
          <PipelineStrip reachedThrough="RECOMMENDATION" />
        </Section>

        <Section title="Stepped timeline (shared by initialize + strategy)">
          <MaaCard className="max-w-xl">
            <SteppedTimeline
              steps={[
                { id: '1', label: 'Data structured', state: 'done' },
                { id: '2', label: 'Signals ingested', state: 'done' },
                { id: '3', label: 'Reasoning over the market', state: 'running', progressPercent: 64, detail: 'Comparing competitors across eight dimensions.' },
                { id: '4', label: 'First insights formed', state: 'pending' },
                { id: '5', label: 'Dashboard personalised', state: 'pending' },
              ]}
            />
          </MaaCard>
        </Section>

        <Section title="Reasoning card set">
          <ReasoningCardSet
            cards={[
              { kicker: 'WHAT HAPPENED', body: 'Cost per lead rose 21% week over week in the Riyadh segment.', note: 'not-connected' },
              { kicker: 'WHY IT MATTERS', body: 'That segment carries the highest average order value in the account.' },
              { kicker: 'WHAT WE RECOMMEND', body: 'Shift 15% of Meta retargeting budget into Reels for two weeks.', note: 'not-connected' },
            ]}
          />
        </Section>

        <Section title="Cards">
          <div className="grid grid-cols-3 gap-3.5 maa-md:grid-cols-1">
            <MaaCard>
              <p className="font-sora text-sm text-white">Default card</p>
              <p className="mt-2 text-[13px] text-maa-55">Hover lifts 3px. Disabled on touch and under reduced motion.</p>
            </MaaCard>
            <MaaCard highlighted>
              <p className="font-sora text-sm text-maa-accent-label">Highlighted</p>
              <p className="mt-2 text-[13px] text-maa-55">Recommended / primary treatment.</p>
            </MaaCard>
            <MaaCard muted>
              <p className="font-sora text-sm text-white">Muted</p>
              <p className="mt-2 text-[13px] text-maa-55">Rejected or completed, shown for transparency.</p>
            </MaaCard>
          </div>
        </Section>

        <Section title="Typography">
          <div className="flex flex-col gap-3">
            <p className="font-sora text-[32px] font-light text-white">Sora — display</p>
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-45">
              IBM PLEX MONO · EYEBROW LABEL
            </p>
            <p dir="rtl" lang="ar" className="font-arabic text-lg text-maa-72">
              التسويق فن — نظام ذكاء تسويقي
            </p>
          </div>
        </Section>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-maa-accent-label">
        {title}
      </h2>
      {children}
    </section>
  );
}
