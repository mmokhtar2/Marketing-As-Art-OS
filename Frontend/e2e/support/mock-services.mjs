// Local stand-in for Supabase (auth + REST) and the MAA backend, for the
// end-to-end suite (T12). The e2e build points NEXT_PUBLIC_SUPABASE_URL and
// NEXT_PUBLIC_BACKEND_URL here, so no test talks to a real project and none
// needs a credential.
//
//   GET  /auth/v1/user        the fake signed-in user (any bearer token)
//   *    /rest/v1/*           []   (every table is empty)
//   GET  /api/account/review  an active, non-admin account
//   GET  /api/account/connections   nothing connected
//   *    /api/*               404, as a backend without that data would answer
import http from 'node:http';

const PORT = Number(process.env.E2E_MOCK_PORT || 4010);
const ORIGIN = process.env.E2E_APP_ORIGIN || `http://localhost:${process.env.E2E_PORT || 3100}`;
export const E2E_USER = { id: '0b6e1f9a-0000-4000-8000-0000000000e2', email: 'e2e@example.com' };

const ROUTES = {
  'GET /api/account/review': { account_status: 'active', is_admin: false, questions: [] },
  'GET /api/account/connections': { connected: [], is_admin: false },
};

function send(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': ORIGIN,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
  });
  res.end(body === undefined ? '' : JSON.stringify(body));
}

http
  .createServer((req, res) => {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    req.resume();
    req.on('end', () => {
      if (req.method === 'OPTIONS') return send(res, 204);
      if (url.pathname === '/health') return send(res, 200, { ok: true });
      if (url.pathname === '/auth/v1/user') {
        const auth = req.headers.authorization || '';
        if (!auth.startsWith('Bearer ')) return send(res, 401, { message: 'no session' });
        return send(res, 200, {
          ...E2E_USER, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {},
          factors: [], created_at: '2026-10-01T08:00:00Z',
        });
      }
      if (url.pathname.startsWith('/rest/v1/')) return send(res, 200, []);
      const key = `${req.method} ${url.pathname}`;
      if (key in ROUTES) return send(res, 200, ROUTES[key]);
      return send(res, 404, { detail: 'Not Found' });
    });
  })
  .listen(PORT, () => console.log(`e2e mock services on ${PORT}`));
