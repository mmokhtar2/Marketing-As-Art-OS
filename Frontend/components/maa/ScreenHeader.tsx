'use client';

import * as React from 'react';

/**
 * The Family-B screen header cluster (§02 "Screen header pattern").
 *
 * Layout: a mono-caps eyebrow reading `SYSTEM NAME · /route`, a 22px Sora
 * title 7px beneath it, and — pushed to the far side of a flex row — the
 * language toggle and live-status pill.
 *
 * The prototype had no heading elements at all (§11: "no h1"); hierarchy was
 * faked with inline `font` shorthand. This renders a real <h1> per screen so
 * the document outline is navigable.
 */

export interface LiveStatus {
  /** e.g. "1,284 SIGNALS · 6 CLASSES" — per §02 these counts are always mock. */
  text: string;
  tone?: 'success' | 'warning' | 'neutral';
}

export interface ScreenHeaderProps {
  /** e.g. "INTELLIGENCE SYSTEM" */
  system: string;
  /** e.g. "/intelligence" — rendered after the middot, verbatim from §02. */
  route: string;
  title: string;
  status?: LiveStatus;
  /** Set false on screens the design shows without the EN/AR pill. */
  showLanguageToggle?: boolean;
  className?: string;
}

const TONE_COLOR: Record<NonNullable<LiveStatus['tone']>, string> = {
  success: 'var(--maa-success)',
  warning: 'var(--maa-warning)',
  neutral: 'var(--maa-text-55)',
};

export function ScreenHeader({
  system,
  route,
  title,
  status,
  showLanguageToggle = true,
  className = '',
}: ScreenHeaderProps) {
  return (
    <header
      className={`flex flex-wrap items-start justify-between gap-4 ${className}`}
    >
      <div>
        <p className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-maa-45">
          {system} · {route}
        </p>
        <h1 className="mt-[7px] font-sora text-[22px] font-normal leading-tight text-white">
          {title}
        </h1>
      </div>

      <div className="flex items-center gap-3">
        {status ? <LiveStatusPill {...status} /> : null}
        {showLanguageToggle ? <LanguageToggle /> : null}
      </div>
    </header>
  );
}

/**
 * LiveStatusPill — pulsing dot + mono-caps status text.
 * Counts shown here are demonstration content per §02; screens should pair
 * this with a FigureNote when the underlying number has no live source.
 */
export function LiveStatusPill({ text, tone = 'success' }: LiveStatus) {
  return (
    <span className="inline-flex items-center gap-2 rounded-maa-chip border border-maa px-2.5 py-1.5">
      <span
        aria-hidden="true"
        className="maa-pulse inline-block h-1.5 w-1.5 rounded-full"
        style={{ background: TONE_COLOR[tone] }}
      />
      <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-maa-62">
        {text}
      </span>
    </span>
  );
}

/**
 * LanguageToggle — the per-screen EN/AR control.
 *
 * Per §23.4 the relationship between this and the Settings language card was
 * left open by the design. Resolved per the migration skill's default: they
 * are genuinely independent — this switches the *current screen's* content
 * language, Settings sets the account default and generated-content dialect.
 * That is the conservative reading and doesn't foreclose merging them later.
 * Logged as MIGRATION_LOG.md D-006.
 *
 * State is local for now; it will be lifted to the real i18n context when the
 * localisation mechanism is wired (§10 requires a real i18n switch, explicitly
 * NOT the prototype's DOM text mutation).
 */
export function LanguageToggle({
  value,
  onChange,
}: {
  value?: 'en' | 'ar';
  onChange?: (lang: 'en' | 'ar') => void;
}) {
  const [internal, setInternal] = React.useState<'en' | 'ar'>('en');
  const active = value ?? internal;

  const set = (lang: 'en' | 'ar') => {
    if (onChange) onChange(lang);
    else setInternal(lang);
  };

  return (
    <div
      role="group"
      aria-label="Content language"
      className="inline-flex items-center rounded-maa-chip border border-maa p-0.5"
    >
      {(['en', 'ar'] as const).map((lang) => (
        <button
          key={lang}
          type="button"
          onClick={() => set(lang)}
          aria-pressed={active === lang}
          className={`maa-focus rounded-[6px] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] transition-colors ${
            active === lang
              ? 'bg-[rgba(232,176,75,0.16)] text-maa-accent-label'
              : 'text-maa-45 hover:text-maa-72'
          }`}
        >
          {lang.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
