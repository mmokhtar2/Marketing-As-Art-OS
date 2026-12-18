// Minimal stand-in for Supabase for the Playwright suite.
//
// The route middleware validates the session SERVER-side (auth.getUser against
// NEXT_PUBLIC_SUPABASE_URL), which page.route cannot intercept. The e2e build is
// pointed at this stub so a test can present a signed-in user without a real
// Supabase project, credentials, or network. It answers only what the middleware
// and client session read need; everything else is 404.
import http from 'node:http';

const PORT = Number(process.env.STUB_SUPABASE_PORT || 54329);

export const STUB_USER = {
  id: '00000000-0000-4000-8000-000000000001',
  aud: 'authenticated',
  role: 'authenticated',
  email: 'e2e@example.test',
  app_metadata: { provider: 'email' },
  user_metadata: {},
  created_at: '2026-01-01T00:00:00Z',
};

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
};

http
  .createServer((req, res) => {
    const url = req.url || '';
    const send = (code, body) => {
      res.writeHead(code, { 'content-type': 'application/json', ...CORS });
      res.end(JSON.stringify(body));
    };
    if (req.method === 'OPTIONS') return send(204, {});
    if (url.startsWith('/health')) return send(200, { ok: true });
    if (url.startsWith('/auth/v1/user')) return send(200, STUB_USER);
    if (url.startsWith('/rest/v1/user_profiles')) {
      // .maybeSingle() asks for one object; anything else gets a list.
      const row = { account_status: 'active' };
      return send(200, String(req.headers.accept || '').includes('vnd.pgrst.object') ? row : [row]);
    }
    return send(404, { message: 'not stubbed' });
  })
  .listen(PORT, '127.0.0.1');
