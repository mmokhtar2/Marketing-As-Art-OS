import type { NextConfig } from 'next';

// Minimal config — pages use plain <img> tags (no next/image usage found in
// the codebase), so no remotePatterns are required for the Supabase storage
// domain at this time. Add them here if next/image is adopted later:
//
// images: {
//   remotePatterns: [
//     { protocol: 'https', hostname: 'ftqbsvzwcwnvonyobgmn.supabase.co' },
//   ],
// },
const nextConfig: NextConfig = {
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
  // https://www.marketingasart.art/ with no visible /landing.html.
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
};

export default nextConfig;
