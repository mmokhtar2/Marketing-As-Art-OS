/** @type {import('tailwindcss').Config} */
//
// MAA design system — Tailwind surface over the CSS variables defined once in
// app/globals.css (:root). Utilities map onto those variables rather than
// re-declaring the palette here, so there is exactly one definition of each
// colour. See MIGRATION_LOG.md decision D-001.
//
// NOTE: a second config file, tailwind.config.ts, previously existed and was
// DEAD — Tailwind v3 resolves tailwind.config.js first, so the .ts file (and
// its `gold` colour) never compiled. Verified empirically, then deleted.
// See MIGRATION_LOG.md finding F-003 / decision D-002.
module.exports = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './lib/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        maa: {
          bg: 'var(--maa-bg)',
          panel: 'var(--maa-bg-panel)',
          cell: 'var(--maa-bg-cell)',
          glass: 'var(--maa-bg-glass)',
          'glass-soft': 'var(--maa-bg-glass-soft)',
          'glass-deep': 'var(--maa-bg-glass-deep)',
          accent: 'var(--maa-accent)',
          'accent-light': 'var(--maa-accent-light)',
          'accent-label': 'var(--maa-accent-label)',
          success: 'var(--maa-success)',
          warning: 'var(--maa-warning)',
          violet: 'var(--maa-violet)',
          'violet-text': 'var(--maa-violet-text)',
          cyan: 'var(--maa-cyan)',
        },
      },
      textColor: {
        'maa-38': 'var(--maa-text-38)',
        'maa-45': 'var(--maa-text-45)',
        'maa-55': 'var(--maa-text-55)',
        'maa-62': 'var(--maa-text-62)',
        'maa-72': 'var(--maa-text-72)',
      },
      borderColor: {
        maa: 'var(--maa-border)',
        'maa-soft': 'var(--maa-border-soft)',
        'maa-strong': 'var(--maa-border-strong)',
        'maa-accent': 'var(--maa-border-accent)',
        'maa-accent-strong': 'var(--maa-border-accent-strong)',
      },
      borderRadius: {
        'maa-chip': 'var(--maa-radius-chip)',
        'maa-control': 'var(--maa-radius-control)',
        'maa-card': 'var(--maa-radius-card)',
      },
      fontFamily: {
        // Wired to next/font CSS variables — see app/fonts.ts.
        sora: ['var(--font-sora)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-plex-mono)', 'ui-monospace', 'monospace'],
        arabic: ['var(--font-plex-arabic)', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        'maa-cta': 'var(--maa-glow-cta)',
      },
      transitionTimingFunction: {
        maa: 'var(--maa-ease)',
      },
      // Confirmed from the source's actual @media blocks (§01), not guessed.
      screens: {
        'maa-lg': { max: '1180px' },
        'maa-md': { max: '900px' },
        'maa-sm': { max: '520px' },
      },
    },
  },
  plugins: [],
};
