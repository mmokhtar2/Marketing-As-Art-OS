/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['lucide-react'],
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'ftqbsvzwcwnvonyobgmn.supabase.co',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'marketing-as-art-os.onrender.com',
        port: '',
        pathname: '/**',
      },
    ],
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  // The 'eslint' block has been removed to stop the Vercel build error
  poweredByHeader: false,
  reactStrictMode: true,
};

export default nextConfig;