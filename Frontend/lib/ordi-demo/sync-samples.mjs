// Copies the demo samples from ordi/fixtures/samples into this folder and writes generated.ts, the list the app imports.
// Wave A industries show every stored sample. Wave B industries show the capabilities of their row in plan section 6.
// The refusals of ordi/fixtures/refusals are all copied too; they are checked with the samples but shown on no page yet.
// Run from anywhere:   node Frontend/lib/ordi-demo/sync-samples.mjs
// Check only:          node Frontend/lib/ordi-demo/sync-samples.mjs --check   (exit 1 if the copies are stale)
// The copies are committed, so a build needs nothing outside Frontend/. __tests__/ordi-demo-data.test.ts fails
// when they differ from the fixtures.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WAVE_A = ['financial_services', 'ecommerce_retail', 'logistics_supply_chain'];
const WAVE_B = {
  insurance: ['forecast', 'schedule', 'predict'],
  saas_technology: ['forecast', 'allocate', 'causal'],
  manufacturing: ['schedule', 'allocate', 'simulate'],
  healthcare_operations: ['forecast', 'schedule', 'simulate'],
  energy_utilities: ['forecast', 'schedule', 'simulate'],
  real_estate: ['forecast', 'allocate', 'schedule'],
  marketing_advertising: ['forecast', 'allocate', 'causal'],
};
const here = path.dirname(fileURLToPath(import.meta.url));
const source = path.resolve(here, '../../../ordi/fixtures/samples');
const target = path.join(here, 'samples');
const refusalSource = path.resolve(here, '../../../ordi/fixtures/refusals');
const refusalTarget = path.join(here, 'refusals');
const check = process.argv.includes('--check');
const unix = (text) => text.replace(/\r\n/g, '\n');

const capabilityOf = (file) => JSON.parse(fs.readFileSync(path.join(source, file), 'utf8')).result?.capability;
const all = fs.readdirSync(source).filter((f) => f.endsWith('.json')).sort();
const of = (slug) => all.filter((f) => f.startsWith(`${slug}__`));

const chosen = [];
for (const slug of WAVE_A) {
  if (!of(slug).length) throw new Error(`No samples for ${slug} in ${source}`);
  chosen.push(...of(slug));
}
for (const [slug, row] of Object.entries(WAVE_B)) {
  const shown = of(slug).filter((f) => row.includes(capabilityOf(f)));
  const missing = row.filter((capability) => !shown.some((f) => capabilityOf(f) === capability));
  if (missing.length) throw new Error(`No ${missing.join(', ')} sample for ${slug} in ${source}`);
  chosen.push(...shown);
}
const files = chosen.sort();

const refusals = fs.readdirSync(refusalSource).filter((f) => f.endsWith('.json')).sort();
if (!refusals.length) throw new Error(`No refusals in ${refusalSource}`);

const names = files.map((f) => f.replace(/\.json$/, ''));
const refused = refusals.map((f) => f.replace(/\.json$/, ''));
const generated = [
  '// Written by sync-samples.mjs. Do not edit by hand.',
  ...names.map((name, i) => `import s${i} from './samples/${name}.json';`),
  '',
  'export const SAMPLE_FILES: ReadonlyArray<readonly [string, unknown]> = [',
  ...names.map((name, i) => `  ['${name}', s${i}],`),
  '];',
  '',
  ...refused.map((name, i) => `import r${i} from './refusals/${name}.json';`),
  '',
  'export const REFUSAL_FILES: ReadonlyArray<readonly [string, unknown]> = [',
  ...refused.map((name, i) => `  ['${name}', r${i}],`),
  '];',
  '',
].join('\n');

const copy = (from, to, f) => [path.join(to, f), unix(fs.readFileSync(path.join(from, f), 'utf8'))];
const wanted = new Map([
  ...files.map((f) => copy(source, target, f)),
  ...refusals.map((f) => copy(refusalSource, refusalTarget, f)),
]);
wanted.set(path.join(here, 'generated.ts'), generated);

const present = [target, refusalTarget].flatMap(
  (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).map((f) => path.join(dir, f)) : []));
const extra = present.filter((file) => !wanted.has(file));
const changed = [...wanted].filter(([file, text]) => !fs.existsSync(file) || unix(fs.readFileSync(file, 'utf8')) !== text);

if (check) {
  const stale = [...changed.map(([file]) => file), ...extra];
  if (stale.length) {
    console.error(`Stale demo samples:\n${stale.join('\n')}\nRun: node Frontend/lib/ordi-demo/sync-samples.mjs`);
    process.exit(1);
  }
  console.log(`${files.length} demo samples and ${refusals.length} refusals are up to date.`);
} else {
  fs.mkdirSync(target, { recursive: true });
  fs.mkdirSync(refusalTarget, { recursive: true });
  for (const [file, text] of changed) fs.writeFileSync(file, text);
  for (const file of extra) fs.rmSync(file);
  console.log(`${files.length} demo samples, ${refusals.length} refusals; ${changed.length} file(s) written, ` +
    `${extra.length} removed.`);
}
