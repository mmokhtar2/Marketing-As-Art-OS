import type { BrowserContext } from '@playwright/test';

/**
 * A fake Supabase session cookie for the e2e build (T12). The build's Supabase
 * URL is the local mock (e2e/support/mock-services.mjs), whose /auth/v1/user
 * accepts any bearer token, so this cookie signs the browser in without any
 * real credential. The cookie name follows @supabase/ssr: sb-<host>-auth-token.
 */
const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

export const E2E_USER = { id: '0b6e1f9a-0000-4000-8000-0000000000e2', email: 'e2e@example.com' };

export async function signIn(context: BrowserContext): Promise<void> {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const jwt = [
    b64url({ alg: 'HS256', typ: 'JWT' }),
    b64url({ sub: E2E_USER.id, email: E2E_USER.email, role: 'authenticated', aud: 'authenticated',
             aal: 'aal1', amr: [{ method: 'password', timestamp: exp - 3600 }], exp }),
    'ZmFrZXNpZw', // "fakesig": the mock never checks it
  ].join('.');
  const session = {
    access_token: jwt, refresh_token: 'e2e-refresh', expires_in: 3600, expires_at: exp, token_type: 'bearer',
    user: { ...E2E_USER, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, factors: [] },
  };
  await context.addCookies([
    { name: 'sb-localhost-auth-token', value: `base64-${b64url(session)}`, domain: 'localhost', path: '/' },
  ]);
}
