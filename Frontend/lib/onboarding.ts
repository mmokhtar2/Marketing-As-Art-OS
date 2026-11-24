/**
 * Onboarding step progression (early-access signup).
 *
 *   Brand DNA -> Audience -> SWOT -> Workspace -> Ecosystem Connect -> /pending-review
 *
 * Progress lives in the Supabase auth user's metadata (`onboarding_steps`), so
 * it survives refreshes and devices and needs no migration. Marking a step is
 * additive and idempotent: revisiting or refreshing a finished step never
 * removes progress.
 */

export type OnboardingStep = 'brand-dna' | 'audience' | 'swot-workspace' | 'ecosystem-connect';

export const ONBOARDING_STEPS: readonly OnboardingStep[] = [
  'brand-dna',
  'audience',
  'swot-workspace',
  'ecosystem-connect',
];

export const stepPath = (s: OnboardingStep) => `/${s}`;

/** Routes an `onboarding` account may open (everything else waits at /pending-review). */
export const ONBOARDING_ROUTES: readonly string[] = [
  '/plan-selection',
  '/payment-confirm',
  ...ONBOARDING_STEPS.map(stepPath),
];

export function isOnboardingRoute(pathname: string): boolean {
  return ONBOARDING_ROUTES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** Read the completed steps out of user metadata, ignoring anything unknown. */
export function completedSteps(metadata: unknown): OnboardingStep[] {
  const raw = (metadata as { onboarding_steps?: unknown } | null | undefined)?.onboarding_steps;
  if (!Array.isArray(raw)) return [];
  return ONBOARDING_STEPS.filter((s) => raw.includes(s));
}

/** The first step not yet completed, or null when all are done. */
export function firstIncompleteStep(done: readonly string[]): OnboardingStep | null {
  return ONBOARDING_STEPS.find((s) => !done.includes(s)) ?? null;
}

/** Where "Continue setup" resumes: the first incomplete step (never a finished one). */
export function resumePath(metadata: unknown): string {
  const next = firstIncompleteStep(completedSteps(metadata));
  return stepPath(next ?? 'ecosystem-connect');
}

/**
 * Middleware gate. Returns the path to redirect to, or null to let the request
 * through. `onboarding` accounts may use the onboarding routes; every other
 * non-active account waits at /pending-review.
 */
export function gateRedirect(status: string | null | undefined, pathname: string): string | null {
  const s = String(status ?? 'active').trim().toLowerCase();
  if (s === 'active') return null;
  if (s === 'onboarding' && isOnboardingRoute(pathname)) return null;
  return '/pending-review';
}

/** Mark a step complete (additive, idempotent). Never throws: navigation must not depend on it. */
export async function markStepComplete(step: OnboardingStep): Promise<void> {
  try {
    const { supabase } = await import('@/lib/supabase');
    const { data } = await supabase.auth.getUser();
    const done = completedSteps(data.user?.user_metadata);
    if (done.includes(step)) return;
    await supabase.auth.updateUser({ data: { onboarding_steps: [...done, step] } });
  } catch {
    /* non-blocking */
  }
}

/** Resume path for the signed-in user (falls back to the first step). */
export async function fetchResumePath(): Promise<string> {
  try {
    const { supabase } = await import('@/lib/supabase');
    const { data } = await supabase.auth.getUser();
    return resumePath(data.user?.user_metadata);
  } catch {
    return stepPath('brand-dna');
  }
}
