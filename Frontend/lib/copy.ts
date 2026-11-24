/**
 * Display helpers shared by the engine pages. The backend already strips these at the source; the UI strips them
 * again so a dash, asterisk or bullet is never shown at the start of a list item, whatever an older saved result holds.
 */
const LEADING_BULLET = /^\s*(?:[-*•·▪◦‣–—]|\d+[.)])\s+/;

export function stripBullet(text: unknown): string {
  let out = typeof text === 'string' ? text : String(text ?? '');
  for (let i = 0; i < 4 && LEADING_BULLET.test(out); i++) out = out.replace(LEADING_BULLET, '');
  return out.trim();
}

/** One source line per item: the URL, or "Inferred: reason". Never blank, never bare. */
export function sourceLine(item: { source_url?: string; source?: string; reasoning?: string; inferred?: boolean } | null | undefined): string {
  if (!item) return 'Inferred: judged from your brand inputs';
  if (item.source_url) return item.source_url;
  const m = typeof item.source === 'string' ? item.source.match(/https?:\/\/[^\s)]+/) : null;
  if (m) return m[0];
  const reason = (item.reasoning || '').trim() || "judged from your brand inputs; no outside source was read";
  return `Inferred: ${stripBullet(reason).replace(/^inferred:?\s*/i, '')}`;
}

export const KEPT_PREVIOUS_NOTE =
  'We kept your previous analysis; a fresh one is not available right now. Try again later.';
