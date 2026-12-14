'use client';

import { usePathname, useRouter } from 'next/navigation';
import { Ellipsis, Heart, House, Wallet } from 'lucide-react';
import { ICON_STROKE } from '@/components/ui/icons';

const tabs = [
  { id: 'home', label: 'Home', href: '/', icon: House },
  { id: 'finance', label: 'Finance', href: '/finance', icon: Wallet },
  { id: 'health', label: 'Health', href: '/health', icon: Heart },
  { id: 'more', label: 'More', href: '/more', icon: Ellipsis },
];

function tabFromPath(pathname: string): string {
  if (pathname === '/' || pathname === '/today') return 'home';
  if (pathname === '/finance' || pathname.startsWith('/finance/')) return 'finance';
  if (pathname === '/health' || pathname.startsWith('/health/')) return 'health';
  return 'more';
}

export default function BottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  const active = tabFromPath(pathname || '/');

  return (
    <div
      className="fixed bottom-0 left-0 right-0 z-50 border-t border-hairline bg-black"
      style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="mx-auto flex h-14 max-w-lg items-center justify-around px-2">
        {tabs.map((tab) => {
          const isActive = active === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => router.push(tab.href)}
              className="press relative flex flex-1 flex-col items-center gap-0.5 py-1"
            >
              {isActive ? (
                <span className="absolute top-0 h-0.5 w-6 rounded-full bg-amber shadow-[0_0_10px_rgba(240,160,80,0.85)]" />
              ) : null}
              <Icon
                size={22}
                strokeWidth={ICON_STROKE}
                className={isActive ? 'text-amber drop-shadow-[0_0_8px_rgba(240,160,80,0.55)]' : 'text-nav'}
              />
              <span className={`t-micro font-medium ${isActive ? 'text-amber' : 'text-nav'}`}>{tab.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
