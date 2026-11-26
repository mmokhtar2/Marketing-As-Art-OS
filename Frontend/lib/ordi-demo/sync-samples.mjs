// Copies the Wave A samples from docs/ordi/samples into this folder and writes generated.ts, the list the app imports.
// Run from anywhere:   node Frontend/lib/ordi-demo/sync-samples.mjs
// Check only:          node Frontend/lib/ordi-demo/sync-samples.mjs --check   (exit 1 if the copies are stale)
// The copies are committed, so a build needs nothing outside Frontend/. __tests__/ordi-demo-data.test.ts fails
// when they differ from docs/.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const WAVE_A = ['financial_services', 'ecommerce_retail', 'logistics_supply_chain'];
const here = path.dirname(fileURLToPath(import.meta.url));
const source = path.resolve(here, '../../../docs/ordi/samples');
const target = path.join(here, 'samples');
const check = process.argv.includes('--check');
const unix = (text) => text.replace(/\r\n/g, '\n');

const files = fs.readdirSync(source).filter((f) => WAVE_A.some((slug) => f.startsWith(`${slug}__`))).sort();
if (!files.length) throw new Error(`No Wave A samples found in ${source}`);

const names = files.map((f) => f.replace(/\.json$/, ''));
const generated = [
  '// Written by sync-samples.mjs. Do not edit by hand.',
  ...names.map((name, i) => `import s${i} from './samples/${name}.json';`),
  '',
  'export const SAMPLE_FILES: ReadonlyArray<readonly [string, unknown]> = [',
  ...names.map((name, i) => `  ['${name}', s${i}],`),
  '];',
  '',
].join('\n');

const wanted = new Map(files.map((f) => [path.join(target, f), unix(fs.readFileSync(path.join(source, f), 'utf8'))]));
wanted.set(path.join(here, 'generated.ts'), generated);

const present = fs.existsSync(target) ? fs.readdirSync(target).map((f) => path.join(target, f)) : [];
const extra = present.filter((file) => !wanted.has(file));
const changed = [...wanted].filter(([file, text]) => !fs.existsSync(file) || unix(fs.readFileSync(file, 'utf8')) !== text);

if (check) {
  const stale = [...changed.map(([file]) => file), ...extra];
  if (stale.length) {
    console.error(`Stale demo samples:\n${stale.join('\n')}\nRun: node Frontend/lib/ordi-demo/sync-samples.mjs`);
    process.exit(1);
  }
  console.log(`${files.length} demo samples are up to date.`);
} else {
  fs.mkdirSync(target, { recursive: true });
  for (const [file, text] of changed) fs.writeFileSync(file, text);
  for (const file of extra) fs.rmSync(file);
  console.log(`${files.length} demo samples; ${changed.length} file(s) written, ${extra.length} removed.`);
}
