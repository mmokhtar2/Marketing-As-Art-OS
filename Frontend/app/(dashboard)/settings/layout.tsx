'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const menu = [
  { name: 'General', path: '/settings' },
  { name: 'Account Protocol', path: '/settings/account' },
  { name: 'Integrations', path: '/settings/integrations' },
  { name: 'API Health', path: '/settings/api-health' },
];

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="max-w-7xl mx-auto flex gap-12">
      <div className="w-64 space-y-2">
        <h2 className="text-2xl font-black uppercase tracking-tighter mb-8">System Config</h2>
        {menu.map((item) => (
          <Link key={item.path} href={item.path}>
            <div className={`px-6 py-4 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
              pathname === item.path ? 'bg-[#f59e0b] text-black shadow-lg' : 'bg-white/3 text-white/40 hover:bg-white/5'
            }`}>
              {item.name}
            </div>
          </Link>
        ))}
      </div>
      <div className="flex-1 neural-panel p-10 rounded-[3rem] bg-white/3 border-white/5">
        {children}
      </div>
    </div>
  );
}