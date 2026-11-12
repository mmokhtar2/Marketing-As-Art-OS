/**
 * Business-email policy (PLAN.md W2). The SERVER is the authority:
 * Backend/app/services/email_policy.py. This helper only asks it.
 *
 * Used by:
 *  - the signup server actions (app/login/actions.ts), before any account is created
 *  - the work-email field (components/auth/WorkEmailField.tsx), on blur and on submit
 */
export const WORK_EMAIL_MESSAGE =
  "Please use your work email. Personal addresses such as Gmail or Outlook aren't accepted for business accounts.";
export const WORK_EMAIL_MESSAGE_AR =
  'يرجى استخدام بريدك الإلكتروني الخاص بالعمل. لا نقبل العناوين الشخصية مثل Gmail أو Outlook لحسابات الأعمال.';
export const EMAIL_CHECK_UNAVAILABLE = "We couldn't verify your email right now. Please try again.";

const BACKEND_URL = (
  process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com'
).replace(/\/$/, '');

export type EmailEntryPoint = 'signup' | 'email_change' | 'invite' | 'magic_link' | 'social_login';

export interface EmailPolicyResult {
  allowed: boolean;
  /** Present when the address is refused, or the check could not be made. */
  message?: string;
  /** True when the server could not be reached (the caller decides what to do). */
  unavailable?: boolean;
}

export async function checkBusinessEmail(
  email: string,
  entryPoint: EmailEntryPoint = 'signup',
): Promise<EmailPolicyResult> {
  try {
    const res = await fetch(`${BACKEND_URL}/api/auth/email-policy/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, entry_point: entryPoint }),
      cache: 'no-store',
    });
    if (res.ok) return { allowed: true };
    if (res.status === 422) {
      const body = await res.json().catch(() => null);
      return { allowed: false, message: body?.detail?.message || WORK_EMAIL_MESSAGE };
    }
    return { allowed: false, unavailable: true, message: EMAIL_CHECK_UNAVAILABLE };
  } catch {
    return { allowed: false, unavailable: true, message: EMAIL_CHECK_UNAVAILABLE };
  }
}
