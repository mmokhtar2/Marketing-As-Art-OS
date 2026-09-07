import { MaaCard, ScreenHeader, FigureNote, NotComputed } from '@/components/maa';

/**
 * /voice-of-customer — NEW screen (design handoff §03 `voc`).
 *
 * NO BACKEND EXISTS. There is no sentiment-mining or theme-extraction service.
 * Every frequency and sentiment slot renders <NotComputed />.
 *
 * ON THE ARABIC QUOTE BLOCK: the handoff includes a verbatim customer quote in
 * Modern Standard Arabic. Rendering invented customer speech as a real verbatim
 * would be fabricating evidence — arguably the most misleading thing this
 * screen could do, because a quote reads as primary source material. It is
 * therefore rendered as an explicitly-labelled EXAMPLE FORMAT block whose text
 * describes the format rather than impersonating a customer, and it carries a
 * disclosure chip.
 *
 * The RTL/`font-arabic` treatment is real and correct (handoff §09: Arabic
 * content blocks carry their own dir="rtl" inside an LTR shell), so the layout
 * is ready for genuine verbatims.
 *
 * Server Component: static display only.
 */

/** Shape a real theme-mining endpoint must return. */
export interface ThemeRecord {
  id: string;
  label: string;
  /** 'positive' | 'negative' | 'mixed' — null until measured. */
  sentiment: string | null;
  /** Mention count. null = not measured; never substitute a number. */
  frequency: number | null;
}

const THEMES: ThemeRecord[] = [
  { id: 'lead-time', label: 'Lead time', sentiment: null, frequency: null },
  { id: 'craft', label: 'Craft quality', sentiment: null, frequency: null },
  { id: 'price', label: 'Price', sentiment: null, frequency: null },
  { id: 'arabic', label: 'Arabic support', sentiment: null, frequency: null },
];

export default function VoiceOfCustomerPage() {
  return (
    <div className="maa-on flex h-full min-h-0 flex-col overflow-y-auto bg-maa-bg px-8 py-8 maa-md:px-4 maa-md:py-6">
      <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-7">
        <ScreenHeader
          system="VOICE OF CUSTOMER"
          route="/voice-of-customer"
          title="Voice of customer"
          showLanguageToggle={false}
        />

        <MaaCard as="section" className="flex flex-wrap items-center gap-3">
          <FigureNote kind="not-connected" prefix="SENTIMENT MINING" />
          <p className="flex-1 text-[13px] leading-relaxed text-maa-62">
            No review, ticket or message source is connected for theme extraction. No
            customer verbatims have been ingested, so none are shown.
          </p>
        </MaaCard>

        <div className="grid grid-cols-[2fr_1fr] gap-5 maa-lg:grid-cols-1">
          <div className="flex flex-col gap-4">
            <MaaCard as="section" className="flex flex-col gap-4">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Themes
              </h2>
              <ul className="flex flex-col gap-3.5">
                {THEMES.map((t) => (
                  <li key={t.id} className="flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-sora text-[14px] text-white">{t.label}</span>
                      <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-45">
                        sentiment{' '}
                        <span className="text-white">
                          {t.sentiment === null ? <NotComputed /> : t.sentiment}
                        </span>
                        {'  ·  mentions '}
                        <span className="text-white">
                          {t.frequency === null ? <NotComputed /> : t.frequency}
                        </span>
                      </span>
                    </div>
                    {/* Empty track: a filled bar would imply a measured frequency. */}
                    <div
                      className="h-1.5 w-full rounded-full bg-[rgba(255,255,255,0.06)]"
                      role="img"
                      aria-label={`${t.label}: frequency not computed`}
                    />
                  </li>
                ))}
              </ul>
              <FigureNote kind="not-computed" prefix="ALL THEME FREQUENCIES" />
            </MaaCard>

            <MaaCard as="section" className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                  Verbatim quote
                </h2>
                <FigureNote kind="local-demo" prefix="EXAMPLE FORMAT, NOT A REAL CUSTOMER" />
              </div>

              <blockquote
                dir="rtl"
                lang="ar"
                className="rounded-maa-card border border-maa bg-maa-cell p-4 font-arabic text-[15px] leading-loose text-maa-72"
              >
                نص التعليق الوارد من العميل يظهر هنا باللغة العربية.
              </blockquote>

              <p className="text-[12px] leading-relaxed text-maa-55">
                English translation appears here. This block shows the bilingual
                presentation format only — it is not a real customer comment, and no
                customer comments have been collected. Real verbatims will replace it
                once a review or messaging source is connected.
              </p>

              <div className="flex flex-wrap gap-2">
                {['intent tag', 'intent tag'].map((tag, i) => (
                  <span
                    key={i}
                    className="rounded-maa-chip border border-maa px-2 py-[3px] font-mono text-[9px] uppercase tracking-[0.14em] text-maa-45"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </MaaCard>
          </div>

          <div className="flex flex-col gap-4">
            <MaaCard as="section" className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Insight
              </h2>
              <p className="text-[13px] leading-relaxed text-maa-72">
                <NotComputed />
              </p>
              <FigureNote kind="not-connected" />
            </MaaCard>

            <MaaCard as="section" className="flex flex-col gap-2.5">
              <h2 className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
                Recommendation
              </h2>
              <p className="text-[13px] leading-relaxed text-maa-72">
                <NotComputed />
              </p>
              <p className="text-[12px] leading-relaxed text-maa-55">
                Recommendations here are derived from theme sentiment and frequency.
                Without either, any recommendation would be invented.
              </p>
              <FigureNote kind="not-connected" />
            </MaaCard>
          </div>
        </div>
      </div>
    </div>
  );
}
