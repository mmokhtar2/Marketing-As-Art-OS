/**
 * Classifies a failed `supabase.auth.verifyOtp` / `verifyOtp` call into one
 * of the three reasons a customer can actually act on, each with its own
 * message, for app/auth/confirm/page.tsx.
 *
 * Honesty limit, stated plainly: Supabase's GoTrue API does not return a
 * distinct error code for "this token was already used" versus "this token
 * expired" — both surface as the same `otp_expired` code / "Token has
 * expired or is invalid" message. There is no server signal that lets this
 * page tell the two apart with certainty. What follows is a best-effort,
 * message-text classification that produces the right answer for the
 * message text Supabase documents today; it is not a guarantee against a
 * future wording change. "invalid" is the deliberate fallback for anything
 * unrecognised, rather than guessing a more specific (and possibly wrong)
 * reason.
 */

export type ConfirmFailureReason = 'expired' | 'already_used' | 'invalid';

export const FAILURE_MESSAGES: Record<ConfirmFailureReason, string> = {
  expired: 'This link has expired. Links are valid for a limited time after they are sent.',
  already_used: 'This link has already been used. Each confirmation link works only once.',
  invalid: 'This link is invalid. It may have been copied incorrectly, or the account it belongs to no longer exists.',
};

/**
 * `code` is the `AuthError.code` field when supabase-js provides one
 * (preferred — it is stable API surface, not prose). `message` is the
 * human-readable fallback supabase-js always provides.
 */
export function classifyConfirmError(
  code: string | null | undefined,
  message: string | null | undefined
): ConfirmFailureReason {
  const text = `${code ?? ''} ${message ?? ''}`.toLowerCase();

  if (/already\b.*(confirm|verif|use)|consumed/.test(text)) {
    return 'already_used';
  }
  if (/expir/.test(text)) {
    return 'expired';
  }
  return 'invalid';
}
