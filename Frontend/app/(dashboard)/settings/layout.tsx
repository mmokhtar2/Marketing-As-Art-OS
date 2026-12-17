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
  const pathname = usePathname()?.replace(/\/$/, '');

  return (
    <div className="flex h-full min-h-0 flex-col">
      <nav aria-label="Settings" className="flex shrink-0 flex-wrap gap-2 border-b border-white/10 px-6 py-3">
        {menu.map((item) => (
          <Link
            key={item.path}
            href={item.path}
            aria-current={pathname === item.path ? 'page' : undefined}
            className={`rounded-lg px-4 py-2 text-[10px] font-black uppercase tracking-widest ${
              pathname === item.path ? 'bg-[#f59e0b] text-black' : 'bg-white/5 text-white/60 hover:bg-white/10'
            }`}
          >
            {item.name}
          </Link>
        ))}
      </nav>
      {/* The transform makes this box the containing block for pages that use
          `fixed inset-0`, so they fill the area below the menu, not the screen. */}
      <div className="relative min-h-0 flex-1 overflow-y-auto p-6" style={{ transform: 'translateZ(0)' }}>
        {children}
      </div>
    </div>
  );
}
