/**
 * Automation rule types the picker may offer (T07).
 *
 * Source of truth: GET /api/automation/rule-types, built from
 * Backend/app/services/automation_engine.py (EXECUTORS). A type without an
 * executor is never offered, and appears as soon as the backend gains one.
 */

type Fetcher = (url: string) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

export type RuleTypeInfo = { type: string; label: string; executable: boolean };

export async function loadRuleTypes(fetcher: Fetcher, backendUrl: string): Promise<RuleTypeInfo[]> {
  try {
    const res = await fetcher(`${backendUrl}/api/automation/rule-types`);
    if (!res.ok) return [];
    const body = (await res.json()) as { rule_types?: RuleTypeInfo[] };
    return Array.isArray(body.rule_types) ? body.rule_types : [];
  } catch {
    return [];
  }
}

export function pickableRuleTypes(types: RuleTypeInfo[]): RuleTypeInfo[] {
  return types.filter((t) => t.executable === true);
}
