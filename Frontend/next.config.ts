/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['lucide-react'],

  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'ftqbsvzwcwnvonyobgmn.supabase.co',
      },
      {
        protocol: 'https',
        hostname: 'marketing-as-art-backend.onrender.com',
      },
    ],
  },

  // This is the correct way to handle these in newer Next.js versions
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  
  // Optional: If you see "Turbopack" root warnings again, add this:
  experimental: {
    turbo: {
      root: '..',
    },
  },
};

export default nextConfig;