// The capabilities each wave B industry must show, kept apart from the code under test so the demo cannot drift.
import fs from 'node:fs';
import path from 'node:path';

const rows: Record<string, string[]> = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../../ordi/fixtures/wave_b_capabilities.json'), 'utf8'),
);

/** The capabilities listed for a wave B industry, sorted. */
export function planRow(slug: string): string[] {
  if (!rows[slug]) throw new Error(`No capability row for ${slug}`);
  return [...rows[slug]].sort();
}
