// The industry table of plan section 6, read from the plan itself so the demo cannot drift from it.
import fs from 'node:fs';
import path from 'node:path';

const NAMES: Record<string, string> = {
  insurance: 'Insurance',
  saas_technology: 'SaaS & Technology',
  manufacturing: 'Manufacturing',
  healthcare_operations: 'Healthcare Operations',
  energy_utilities: 'Energy & Utilities',
  real_estate: 'Real Estate',
  marketing_advertising: 'Marketing & Advertising',
};

const plan = fs.readFileSync(path.resolve(__dirname, '../../docs/ORDI_CLAUDE_CODE_PLAN.md'), 'utf8');

/** The capabilities the plan lists for a wave B industry, sorted. */
export function planRow(slug: string): string[] {
  const row = plan.split(/\r?\n/).find((line) => line.startsWith(`| ${NAMES[slug]} |`));
  if (!row) throw new Error(`No plan row for ${slug}`);
  return row.split('|')[2].split('(')[0].split('+').map((word) => word.trim()).sort();
}
