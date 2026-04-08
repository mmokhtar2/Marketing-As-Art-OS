// @ts-nocheck
/** @type {import('next').NextConfig} */

const nextConfig = {
  transpilePackages: ['lucide-react'], 
  
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'ftqbsvzwcwnvonyobgmn.supabase.co',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'marketing-as-art-os.onrender.com',
        pathname: '/**',
      },
    ],
  },

  eslint: {
    ignoreDuringBuilds: true,
  },
  
  typescript: {
    ignoreBuildErrors: true,
  },
};

export default nextConfig;