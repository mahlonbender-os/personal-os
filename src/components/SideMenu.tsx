'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Briefcase,
  Calendar,
  Car,
  CheckSquare,
  ChevronRight,
  CloudSun,
  CreditCard,
  Ellipsis,
  Heart,
  House,
  LineChart,
  Menu,
  PieChart,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { ICON_STROKE } from '@/components/ui/icons';

type Item = { label: string; href: string; icon: LucideIcon };

const GROUPS: { label: string; items: Item[] }[] = [
  {
    label: 'Main',
    items: [
      { label: 'Home', href: '/', icon: House },
      { label: 'Finance', href: '/finance', icon: Wallet },
      { label: 'Health', href: '/health', icon: Heart },
      { label: 'More', href: '/more', icon: Ellipsis },
    ],
  },
  {
    label: 'Personal',
    items: [
      { label: 'Vehicle', href: '/vehicle', icon: Car },
      { label: 'Home', href: '/home', icon: House },
      { label: 'Health', href: '/health', icon: Heart },
    ],
  },
  {
    label: 'Schedule',
    items: [
      { label: 'Calendar', href: '/calendar', icon: Calendar },
      { label: 'Tasks', href: '/tasks', icon: CheckSquare },
    ],
  },
  {
    label: 'Finance & Assets',
    items: [
      { label: 'Investments', href: '/investments', icon: LineChart },
      { label: 'Credit', href: '/finance?tab=credit', icon: CreditCard },
      { label: '401(k)', href: '/retirement', icon: Briefcase },
      { label: 'Equity Optimizer', href: '/real-estate', icon: PieChart },
    ],
  },
  {
    label: 'Lifestyle',
    items: [{ label: 'Weather', href: '/weather', icon: CloudSun }],
  },
];

function isCurrent(href: string, pathname: string, tab: string | null): boolean {
  if (href === '/') return pathname === '/' || pathname === '/today';
  if (href === '/finance') return (pathname === '/finance' || pathname.startsWith('/finance/')) && tab !== 'credit';
  if (href === '/finance?tab=credit') return pathname === '/finance' && tab === 'credit';
  const path = href.split('?')[0];
  return pathname === path || pathname.startsWith(`${path}/`);
}

function MenuDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const pathname = usePathname() || '/';
  const tab = useSearchParams().get('tab');
  const router = useRouter();
  const touch = useRef<{ x: number; y: number } | null>(null);

  function choose(href: string) {
    onClose();
    router.push(href);
  }

  return (
    <div className={`fixed inset-0 z-[70] ${open ? '' : 'pointer-events-none'}`} aria-hidden={!open}>
      <button
        type="button"
        aria-label="Close menu"
        tabIndex={open ? 0 : -1}
        className={`drawer-fade fixed inset-0 bg-black/70 ${open ? 'opacity-100' : 'opacity-0'}`}
        onClick={onClose}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        className={`drawer-slide fixed inset-y-0 left-0 flex w-[min(20rem,86vw)] flex-col border-r border-hairline bg-black ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
        style={{
          paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
          paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        }}
        onTouchStart={(event) => {
          const point = event.changedTouches[0];
          if (!point) return;
          touch.current = { x: point.clientX, y: point.clientY };
        }}
        onTouchEnd={(event) => {
          const start = touch.current;
          touch.current = null;
          const point = event.changedTouches[0];
          if (!start || !point) return;
          const dx = point.clientX - start.x;
          const dy = point.clientY - start.y;
          if (dx < -48 && Math.abs(dx) > Math.abs(dy)) onClose();
        }}
      >
        <div className="px-4 pb-4">
          <h2 className="t-title text-white">Menu</h2>
        </div>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 pb-2">
          {GROUPS.map((group) => (
            <div key={group.label}>
              <p className="t-label mb-2 px-1 text-muted">{group.label}</p>
              <div className="overflow-hidden rounded-2xl border border-hairline bg-surface-2">
                {group.items.map((item, index) => {
                  const Icon = item.icon;
                  const active = isCurrent(item.href, pathname, tab);
                  return (
                    <button
                      key={`${group.label}-${item.href}`}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      tabIndex={open ? 0 : -1}
                      onClick={() => choose(item.href)}
                      className={`press flex w-full items-center gap-3.5 px-4 py-3.5 text-left ${
                        active ? 'bg-amber/15' : ''
                      } ${index < group.items.length - 1 ? 'border-b border-hairline' : ''}`}
                    >
                      <Icon size={20} strokeWidth={ICON_STROKE} className="text-amber" />
                      <span className={`t-body-sm flex-1 font-medium ${active ? 'text-amber' : 'text-white'}`}>
                        {item.label}
                      </span>
                      <ChevronRight size={16} strokeWidth={ICON_STROKE} className={active ? 'text-amber' : 'text-muted'} />
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}

export default function SideMenu() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        aria-label="Open menu"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="press fixed left-4 z-[60] flex h-11 w-11 items-center justify-center rounded-xl border border-hairline bg-black text-white"
        style={{ top: 'max(0.5rem, calc(env(safe-area-inset-top) + 0.25rem))' }}
      >
        <Menu size={22} strokeWidth={ICON_STROKE} />
      </button>
      <Suspense fallback={null}>
        <MenuDrawer open={open} onClose={() => setOpen(false)} />
      </Suspense>
    </>
  );
}
