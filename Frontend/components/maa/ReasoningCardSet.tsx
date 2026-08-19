import * as React from 'react';
import { MaaCard } from './Card';
import { FigureNote, type FigureNoteKind } from './FigureNote';

/**
 * ReasoningCardSet — the recurring explanatory card triad/quad (§02).
 *
 * Appears on `intel`, `changed`, `oppdetail` and `dashboard` as
 * WHAT HAPPENED / WHY IT MATTERS / WHAT WE RECOMMEND (and a 4-card variant on
 * `oppdetail` that inserts WHAT IT MEANS). §02 asks for one reusable
 * component with per-screen content rather than re-embedding the markup.
 *
 * Cards carry an optional FigureNote because §03 records that on `intel` two
 * of the three cards are explicitly tagged NOT CONNECTED in the source.
 */
export interface ReasoningCard {
  /** Mono-caps kicker, e.g. "WHAT HAPPENED". */
  kicker: string;
  body: string;
  note?: FigureNoteKind;
}

export function ReasoningCardSet({
  cards,
  className = '',
}: {
  cards: ReasoningCard[];
  className?: string;
}) {
  const cols =
    cards.length >= 4
      ? 'grid-cols-4 maa-lg:grid-cols-2 maa-md:grid-cols-1'
      : 'grid-cols-3 maa-md:grid-cols-1';

  return (
    <ul className={`grid gap-3.5 ${cols} ${className}`}>
      {cards.map((card) => (
        <MaaCard as="li" key={card.kicker} className="flex flex-col gap-2.5">
          <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-maa-accent-label">
            {card.kicker}
          </p>
          <p className="text-[13px] leading-relaxed text-maa-72">{card.body}</p>
          {card.note ? (
            <div className="mt-auto pt-1">
              <FigureNote kind={card.note} />
            </div>
          ) : null}
        </MaaCard>
      ))}
    </ul>
  );
}
