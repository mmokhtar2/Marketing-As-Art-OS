// The causal wording guard of ordi/core/wording.py, repeated so the demo can check what it shows.
// __tests__/ordi-demo-data.test.ts fails if the pattern or the disclaimers drift from the Python file.
export const CAUSAL_PATTERN =
  String.raw`\b(caus(?:e|es|ed|al|ally|ality|ing|ation)|effects?|affect(?:s|ed|ing)?|impact(?:s|ed|ing)?|due\s+to|` +
  String.raw`because\s+of|attributable|lead(?:s|ing)?\s+to|led\s+to|drives|driven|result(?:s|ed|ing)?\s+in|` +
  String.raw`thanks\s+to|uplift|boost(?:s|ed|ing)?)\b`;

// Sentences that deny a causal reading. Only these exact sentences may use the words.
export const DISCLAIMERS = [
  'This is not a causal claim.',
  'This shows what the model uses, not what causes the outcome.',
  'What the model relies on is not evidence of what causes the outcome.',
  'Differences between segments may be chance, and do not show a cause.',
];

const REFUTATIONS = ['data_subset', 'placebo_treatment', 'random_common_cause'];

// A comparison is against a documented simple rule, never against the reader's own way of working.
export const FRAMING_PATTERN =
  String.raw`\b(?:your|their|the|our)\s+(?:current|existing|present)\s+` +
  String.raw`(?:process|practice|approach|plan|method|system|way)\b|\bcurrent\s+process\b`;

export function framingTerms(text: string): string[] {
  return Array.from(text.matchAll(new RegExp(FRAMING_PATTERN, 'gi')), (m) => m[0]);
}

/** Causal words in a text. Names in curly quotes are the user's own column names and are not claims. */
export function causalTerms(text: string): string[] {
  let rest = text;
  for (const sentence of DISCLAIMERS) rest = rest.split(sentence).join(' ');
  return Array.from(rest.replace(/“[^”]*”/g, ' ').matchAll(new RegExp(CAUSAL_PATTERN, 'gi')), (m) => m[0]);
}

/** May this stored result speak of causes? */
export function earned(result: any): boolean {
  const refutations: any[] = result?.outputs?.refutations ?? [];
  return (
    result?.capability === 'causal' &&
    result.status === 'succeeded' &&
    result.outputs?.claim === 'causal' &&
    result.data_sufficiency?.level !== 'insufficient' &&
    refutations.map((r) => r.name).sort().join() === REFUTATIONS.join() &&
    refutations.every((r) => r.passed === true)
  );
}
