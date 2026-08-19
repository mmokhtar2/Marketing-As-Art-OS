/**
 * MAA typography — the three families confirmed in the design source
 * (SCREEN_EXTRACTION.md §01, README §04):
 *   Sora                 — primary UI/headings (200–600)
 *   IBM Plex Mono        — eyebrows, labels, numeric data (uppercase, tracked)
 *   IBM Plex Sans Arabic — RTL body/headline copy (real MSA, not placeholder)
 *
 * WHY NOT next/font/google:
 * The migration skill correctly says not to use the prototype's Google Fonts
 * <link> tags. The first implementation here used `next/font/google`, which
 * fixes the render-blocking problem but introduces a different one: it fetches
 * from fonts.googleapis.com *at build time*, so `next build` fails outright in
 * any environment without egress to Google. That was not hypothetical — it
 * failed exactly that way here.
 *
 * Self-hosting via @fontsource ships the .woff2 files inside node_modules, so
 * the build has no network dependency at all and the browser never contacts a
 * third party. Same end state next/font aims for, without the build-time
 * fetch. Logged as MIGRATION_LOG.md D-007.
 *
 * The weight imports below are deliberately limited to the weights the design
 * actually uses — pulling all 9 Sora weights would ship ~1MB of unused font.
 *
 * The CSS variables themselves are declared in globals.css so Tailwind's
 * font-sora / font-mono / font-arabic utilities resolve to these families.
 */

// Sora — design uses 200/300/400/500/600.
import '@fontsource/sora/200.css';
import '@fontsource/sora/300.css';
import '@fontsource/sora/400.css';
import '@fontsource/sora/500.css';
import '@fontsource/sora/600.css';

// IBM Plex Mono — labels/data only need regular + medium.
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';

// IBM Plex Sans Arabic — RTL copy.
import '@fontsource/ibm-plex-sans-arabic/300.css';
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/500.css';
import '@fontsource/ibm-plex-sans-arabic/600.css';

/**
 * Kept as an exported constant so app/layout.tsx has a single, greppable
 * place to attach font classes if a future change needs them. The families
 * themselves are wired through CSS variables in globals.css, so this is
 * intentionally empty rather than removed — removing it would mean editing
 * layout.tsx again the moment a class is needed.
 */
export const fontVariables = '';
