'use client';

import { useRouter } from 'next/navigation';
import { signOut } from 'next-auth/react';
import {
  Briefcase,
  Calendar,
  Car,
  CheckSquare,
  ChevronRight,
  CloudSun,
  CreditCard,
  Fuel,
  Heart,
  House,
  LineChart,
  PieChart,
} from 'lucide-react';
import PullToRefresh from '@/components/PullToRefresh';
import { ICON_STROKE } from '@/components/ui/icons';

const GROUPS = [
  {
    label: 'Personal',
    items: [
      { label: 'Vehicle', href: '/vehicle', icon: Car },
      { label: 'Fuel log', href: '/vehicle?tab=fuel', icon: Fuel },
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
    items: [
      { label: 'Weather', href: '/weather', icon: CloudSun },
    ],
  },
];

export default function MorePage() {
  const router = useRouter();

  return (
    <div className="min-h-screen bg-black">
      <PullToRefresh onRefresh={async () => { window.location.reload(); }}>
        <div className="page-enter px-4 pb-24 pt-14">
          <div className="mb-5">
            <h1 className="t-title text-white">More</h1>
            <p className="t-caption mt-0.5 text-muted">All modules</p>
          </div>
          <div className="space-y-5">
            {GROUPS.map((group) => (
              <div key={group.label}>
                <p className="t-label mb-2 px-1 text-muted">{group.label}</p>
                <div className="overflow-hidden rounded-2xl border border-hairline bg-surface-2">
                  {group.items.map((mod, index) => {
                    const Icon = mod.icon;
                    return (
                      <div
                        key={mod.href}
                        onClick={() => router.push(mod.href)}
                        className={`press flex cursor-pointer items-center gap-3.5 px-4 py-3.5 ${
                          index < group.items.length - 1 ? 'border-b border-hairline' : ''
                        }`}
                      >
                        <Icon size={20} strokeWidth={ICON_STROKE} className="text-amber" />
                        <span className="t-body-sm flex-1 font-medium text-white">{mod.label}</span>
                        <ChevronRight size={16} strokeWidth={ICON_STROKE} className="text-muted" />
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => signOut({ callbackUrl: '/' })}
            className="press mt-6 w-full rounded-2xl border border-[#2a1010] py-3.5 text-sm font-medium text-debt"
          >
            Sign Out
          </button>
          <p className="t-micro mt-5 text-center text-muted">Personal OS</p>
        </div>
      </PullToRefresh>
    </div>
  );
}
