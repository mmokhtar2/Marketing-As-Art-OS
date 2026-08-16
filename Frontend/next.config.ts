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
const nextConfig: NextConfig = {};

export default nextConfig;
