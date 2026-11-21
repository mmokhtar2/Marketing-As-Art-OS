/**
 * Review-mode onboarding (T03): where an account may go while the founder
 * reviews it.
 *
 * The server is the gate (Backend/app/services/access.py refuses product API
 * calls with `account_in_review`). This module only decides which screen to
 * show, from the state the server reports at GET /api/account/review.
 */
import { MAA_CONSTANTS } from '@/lib/supabase';
import { authedFetch } from '@/lib/api/authedFetch';

export type AccountStatus = 'onboarding' | 'pending_review' | 'active';

export interface ReviewQuestion {
  id: string;
  question: string;
  asked_at: string | null;
  answer: string | null;
  answered_at: string | null;
}

export interface ReviewState {
  account_status: AccountStatus;
  is_admin: boolean;
  review_requested_at?: string | null;
  approved_at?: string | null;
  /** null when the questions could not be read (shown as such, not as "none"). */
  questions: ReviewQuestion[] | null;
}

export const WAITING_PATH = '/pending-review';
export const CONTINUE_ONBOARDING_PATH = '/brand-dna';

/** True when the account is held in review and may not use the product yet. */
export function isHeld(status: AccountStatus | null | undefined): boolean {
  return status === 'onboarding' || status === 'pending_review';
}

/**
 * Where to send the customer after the ecosystem-connection step, from the
 * response of POST /api/account/onboarding-complete. Only an account the server
 * reports as active goes on to build its workspace; anything else (waiting,
 * or a status the server could not report) goes to the waiting screen, where
 * the real state is read again.
 */
export function afterOnboarding(status: string | null | undefined): string {
  return status === 'active' ? '/initialize' : WAITING_PATH;
}

const BACKEND = MAA_CONSTANTS.BACKEND_URL;

export async function fetchReviewState(): Promise<{ status: number; body: ReviewState | null }> {
  const res = await authedFetch(`${BACKEND}/api/account/review`, { cache: 'no-store' });
  return { status: res.status, body: res.ok ? ((await res.json()) as ReviewState) : null };
}

export async function replyToQuestion(id: string, answer: string): Promise<{ ok: boolean; message?: string }> {
  const res = await authedFetch(`${BACKEND}/api/account/review/questions/${encodeURIComponent(id)}/reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ answer }),
  });
  if (res.ok) return { ok: true };
  const body = await res.json().catch(() => ({}));
  const detail = (body as { detail?: { message?: string } | string }).detail;
  return { ok: false, message: typeof detail === 'string' ? detail : detail?.message ?? 'Your answer could not be saved.' };
}
