import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // next/image refuses remote hosts that are not listed here.
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'ftqbsvzwcwnvonyobgmn.supabase.co', pathname: '/storage/v1/object/public/maa-images/**' },
    ],
  },
  trailingSlash: true,
  // Serve the marketing landing page at "/" (2026-08-19).
  //
  // The landing page is a self-contained static page (public/landing.html)
  // built from the design export in app/(dashboard)/landing page.html — a
  // React 18 UMD app rendered by its own "dc-runtime", with React, ReactDOM
  // and the icon extracted to public/maa/ so it has no external CDN
  // dependency at runtime.
  //
  // `beforeFiles` matters: it runs BEFORE filesystem/App Router resolution,
  // so "/" is served the static file rather than a route. There is
  // intentionally no app/page.tsx any more (the old Coming Soon page moved
  // to app/coming-soon) — so if this rewrite is ever removed, "/" 404s
  // loudly instead of silently serving the wrong page.
  //
  // This is a rewrite, not a redirect: the URL stays
  // https://www.biaaai.com/ with no visible /landing.html.
  async rewrites() {
    return {
      beforeFiles: [
        { source: '/', destination: '/landing.html' },
        // /privacy and /terms are linked from the signup form and the
        // coming-soon page. Before this they had no route at all and 404'd —
        // found by the navigation-graph audit. They resolve to the shared
        // legal document route. See MIGRATION_LOG.md D-010.
        { source: '/privacy', destination: '/legal/privacy' },
        { source: '/terms', destination: '/legal/terms' },
      ],
      afterFiles: [],
      fallback: [],
    };
  },

  // Short public addresses people type or share. They had no route, so a
  // signed-out visitor was sent to /login. Redirects run before middleware.
  async redirects() {
    return [
      { source: '/pricing', destination: '/#pricing', permanent: false },
      { source: '/case-studies', destination: '/BIAA-case-studies/index.html', permanent: false },
    ];
  },

  /**
  * Security response headers (2026-09-13).
  *
  * MEASURED, not assumed: a live fetch of https://www.biaaai.com/
  * returned only `strict-transport-security` and `server`. These five were
  * absent, and they are the ones an automated domain-security scan looks
  * for. Adding them does not tell us why TikTok rejected the developer
  * profile "due to the security of the domain" — their message names no
  * specific finding — but these are real, checkable gaps and closing them
  * is correct regardless of that review.
  *
  * Content-Security-Policy is deliberately NOT set here. public/landing.html
  * is a React UMD bundle with inline bootstrapping, and the dashboard loads
  * Supabase and the Render backend; a CSP written without measuring every
  * origin this app actually calls would break production. That belongs in
  * its own change, staged with Content-Security-Policy-Report-Only first.
  */
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          // Stops MIME-type sniffing turning an uploaded file into script.
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          // Clickjacking. SAMEORIGIN, not DENY: the app frames its own
          // preview routes.
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          // Do not leak full URLs (which can carry ids) to third parties.
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // No page here needs camera, microphone or geolocation.
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
          },
          // Already served by Vercel on the apex; set explicitly so it is
          // guaranteed on every host and path, with preload eligibility.
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
        ],
      },
    ];
  },
};

export default nextConfig;