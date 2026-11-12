'use client';

/**
 * Email field for creating an account (PLAN.md W2 step 6).
 *
 * Validates on blur and blocks submit with the same message the server
 * returns. The server remains the authority: the signup server action and the
 * backend repeat the check, so bypassing this field changes nothing.
 */
import * as React from 'react';
import { MaaField } from '@/components/maa';
import { checkBusinessEmail, type EmailEntryPoint } from '@/lib/emailPolicy';

export default function WorkEmailField({
  entryPoint = 'signup',
  label = 'Work email',
  placeholder = 'you@company.com',
}: {
  entryPoint?: EmailEntryPoint;
  label?: string;
  placeholder?: string;
}) {
  const [error, setError] = React.useState<string | undefined>();
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const lastChecked = React.useRef<string>('');

  const validate = React.useCallback(
    async (value: string) => {
      const email = value.trim();
      if (!email || !email.includes('@')) {
        setError(undefined);
        inputRef.current?.setCustomValidity('');
        return;
      }
      lastChecked.current = email;
      const result = await checkBusinessEmail(email, entryPoint);
      if (lastChecked.current !== email) return; // a newer value is being checked
      // A refusal blocks the form. If the check itself was unavailable the form
      // is not blocked here: the server action repeats the check and decides.
      const refused = !result.allowed && !result.unavailable;
      setError(refused ? result.message : undefined);
      inputRef.current?.setCustomValidity(refused ? result.message || 'Please use your work email.' : '');
    },
    [entryPoint],
  );

  return (
    <MaaField
      label={label}
      name="email"
      type="email"
      required
      autoComplete="email"
      placeholder={placeholder}
      hint="Use your company address. Personal mailboxes aren't accepted."
      error={error}
      onBlur={(e) => {
        inputRef.current = e.currentTarget;
        void validate(e.currentTarget.value);
      }}
      onChange={(e) => {
        inputRef.current = e.currentTarget;
        if (error) {
          setError(undefined);
          e.currentTarget.setCustomValidity('');
        }
      }}
    />
  );
}
