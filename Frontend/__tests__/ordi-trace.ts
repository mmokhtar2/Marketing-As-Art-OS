// Reads rendered markup back and traces every number on it to a stored result. It reads the files of docs/ordi
// itself and recomputes each figure with its own arithmetic, so it does not take the view model's word for anything.
import fs from 'node:fs';
import path from 'node:path';

export interface Node { tag: string; attrs: Record<string, string>; children: (Node | string)[] }

const REPO = path.resolve(__dirname, '../..');
const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#x27;': "'" };
export const decode = (text: string) => text.replace(/&(amp|lt|gt|quot|#x27);/g, (m) => ENTITIES[m]);
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

/** The markup React writes: quoted attributes, every non-void element closed. */
export function parse(html: string): Node {
  const root: Node = { tag: '#root', attrs: {}, children: [] };
  const open: Node[] = [root];
  const token = /<!--[\s\S]*?-->|<\/([a-zA-Z][\w-]*)>|<([a-zA-Z][\w-]*)((?:\s+[^\s=/>]+(?:="[^"]*")?)*)\s*(\/?)>|([^<]+)/g;
  let consumed = 0;
  for (const match of html.matchAll(token)) {
    if (match.index !== consumed) throw new Error(`Unreadable markup at ${consumed}`);
    consumed += match[0].length;
    const [, closing, tag, attributes, selfClosed, text] = match;
    const parent = open[open.length - 1];
    if (text !== undefined) {
      // Adjacent pieces of one text are separated by React's empty comments; joined again here.
      const last = parent.children.length - 1;
      if (typeof parent.children[last] === 'string') parent.children[last] += decode(text);
      else parent.children.push(decode(text));
    } else if (closing) {
      if (parent.tag !== closing) throw new Error(`</${closing}> closes <${parent.tag}>`);
      open.pop();
    } else if (tag) {
      const node: Node = { tag, attrs: {}, children: [] };
      for (const found of attributes.matchAll(/([^\s=/>]+)(?:="([^"]*)")?/g)) node.attrs[found[1]] = decode(found[2] ?? '');
      parent.children.push(node);
      if (!selfClosed && !VOID.has(tag)) open.push(node);
    }
  }
  if (consumed !== html.length || open.length !== 1) throw new Error('The markup did not close');
  return root;
}

export function all(node: Node, match: (n: Node) => boolean): Node[] {
  return node.children.flatMap((child) =>
    typeof child === 'string' ? [] : [...(match(child) ? [child] : []), ...all(child, match)]);
}
export const textOf = (node: Node): string =>
  node.children.map((c) => (typeof c === 'string' ? c : textOf(c))).join('');

/** The inner markup of one tab panel, exactly as rendered. */
export function panelHtml(html: string, tab: string): string {
  const at = html.indexOf(`id="ordi-panel-${tab}"`);
  if (at < 0) throw new Error(`No panel ${tab}`);
  const start = html.indexOf('>', at) + 1;
  const tags = /<div\b[^>]*>|<\/div>/g;
  tags.lastIndex = start;
  let depth = 1;
  for (let found = tags.exec(html); found; found = tags.exec(html)) {
    depth += found[0] === '</div>' ? -1 : 1;
    if (depth === 0) return html.slice(start, found.index);
  }
  throw new Error(`Panel ${tab} does not close`);
}

const stored = new Map<string, any>();
export function storedResult(id: string, refusal: boolean): any {
  const file = path.join(REPO, 'ordi/fixtures', refusal ? 'refusals' : 'samples', `${id}.json`);
  if (!stored.has(file)) {
    const sample = JSON.parse(fs.readFileSync(file, 'utf8'));
    // The What-If runs sit beside the result; their figures name paths under `what_if`.
    stored.set(file, sample.what_if ? { ...sample.result, what_if: sample.what_if } : sample.result);
  }
  return stored.get(file);
}

const at = (result: any, dotted: string): any =>
  dotted.split('.').reduce((node, key) => (node === null || node === undefined ? node : node[key]), result);

/** The arithmetic of each kind of figure, written here a second time. */
export function derive(result: any, op: string, paths: string[]): number {
  const values = paths.map((p) => at(result, p));
  if (op === 'count') {
    if (!Array.isArray(values[0])) throw new Error(`${paths[0]} is not a stored list`);
    return values[0].length;
  }
  if (!values.length || values.some((v) => typeof v !== 'number')) throw new Error(`no stored number at ${paths.join()}`);
  if (op === 'diff' && values.length === 2) return values[0] - values[1];
  if (op === 'value' && values.length === 1) return values[0];
  if (op === 'percent' && values.length === 1) return values[0] * 100;
  if (op === 'min') return values.reduce((a, b) => (b < a ? b : a));
  if (op === 'max') return values.reduce((a, b) => (b > a ? b : a));
  if (op === 'key') {
    const digits = /^p(\d+)$/.exec(paths[0].split('.').pop()!);
    if (!digits) throw new Error(`${paths[0]} is not a percentile field`);
    return Number(digits[1]);
  }
  throw new Error(`unknown derivation ${op}`);
}

/** Is `text` the number `value`, rounded to the places it shows (and to no fewer than three significant)? */
export function shows(text: string, value: number): boolean {
  if (!/^-?\d{1,3}(,\d{3})*(\.\d+)?$/.test(text)) return false;
  const places = text.split('.')[1]?.length ?? 0;
  const shown = Number(text.replace(/,/g, ''));
  const half = 0.5 * 10 ** -places;
  const tight = Math.abs(value) >= 1 ? 0.5 : Math.abs(value) * 0.006;
  return Math.abs(shown - value) <= Math.min(half, tight) * (1 + 1e-9) + 1e-12;
}

const SPOKEN = ['aria-label', 'aria-description', 'aria-valuenow', 'aria-valuetext', 'title', 'alt', 'placeholder', 'value'];

function sliderComplaints(result: any, lever: number, attrs: Record<string, string>): string[] {
  const stored = result.what_if?.levers?.[lever];
  if (!stored) return [`no stored lever ${lever}`];
  const values: number[] = stored.steps.map((s: any) => s.value);
  const found: string[] = [];
  const at = Number(attrs.value);
  if (Number(attrs.min) !== values[0] || Number(attrs.max) !== values[values.length - 1]) {
    found.push(`the ends of slider ${lever} are not the first and last stored values`);
  }
  if (!(at >= values[0] && at <= values[values.length - 1])) found.push(`slider ${lever} is outside its stored values`);
  const spoken = (attrs['aria-valuetext'] ?? '').replace(/,/g, '');
  if (spoken !== `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 6, useGrouping: false }).format(at)} ${stored.unit}`) {
    found.push(`slider ${lever} says "${attrs['aria-valuetext']}"`);
  }
  return found;
}

/**
 * Every complaint about the numbers of a rendered tab: a digit that is not inside a traced figure or a stored text, a
 * figure that does not follow from the stored result, a text that is not the stored one, a digit in a spoken attribute.
 */
export function untraced(html: string): string[] {
  const found: string[] = [];
  function walk(node: Node, sample: { id: string; refusal: boolean } | null) {
    const here = node.attrs['data-sample'] !== undefined
      ? { id: node.attrs['data-sample'], refusal: node.attrs['data-refusal'] !== undefined } : sample;
    const lever = node.tag === 'input' && node.attrs.type === 'range' ? node.attrs['data-lever'] : undefined;
    if (lever !== undefined) {
      // A slider says its position and ends in figures: each must be a stored value of its lever, or lie between two.
      found.push(...(here ? sliderComplaints(storedResult(here.id, here.refusal), Number(lever), node.attrs)
        : ['a slider outside any sample']));
    } else {
      for (const name of SPOKEN) {
        if (/\d/.test(node.attrs[name] ?? '')) found.push(`digits in ${name}: ${node.attrs[name]}`);
      }
    }
    const num = node.attrs['data-num'];
    const text = node.attrs['data-text'];
    if (num !== undefined || text !== undefined) {
      const written = textOf(node);
      if (!here) {
        found.push(`a figure outside any sample: ${written}`);
        return;
      }
      try {
        const result = storedResult(here.id, here.refusal);
        if (num !== undefined) {
          const [op, paths] = JSON.parse(num);
          const value = derive(result, op, paths);
          if (!shows(written, value)) found.push(`${here.id}: "${written}" is not ${op} of ${paths.join()} (${value})`);
          // A figure marked as exact is the stored number to the last place.
          if (node.attrs['data-exact'] !== undefined && Number(written.replace(/,/g, '')) !== value) {
            found.push(`${here.id}: "${written}" is not exactly ${value} at ${paths.join()}`);
          }
        } else if (at(result, text!) !== written) {
          found.push(`${here.id}: "${written}" is not the text stored at ${text}`);
        }
      } catch (error) {
        found.push(`${here.id}: ${(error as Error).message}`);
      }
      return;
    }
    for (const child of node.children) {
      if (typeof child !== 'string') walk(child, here);
      else if (/\d/.test(child)) found.push(`untraced number in "${child.trim().slice(0, 80)}"`);
    }
  }
  walk(parse(html), null);
  return found;
}

/** The words a tab writes itself: all text and spoken attributes that are not stored text or figures. */
export function ownWords(node: Node, skip: (n: Node) => boolean = () => false): string {
  if (node.attrs['data-text'] !== undefined || node.attrs['data-num'] !== undefined || skip(node)) return ' ';
  const spoken = SPOKEN.map((name) => node.attrs[name] ?? '').join(' ');
  return `${spoken} ${node.children.map((c) => (typeof c === 'string' ? c : ownWords(c, skip))).join(' ')}`;
}
