'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function Card({
  children,
  className = '',
  hero = false,
  onClick,
}: {
  children: ReactNode;
  className?: string;
  hero?: boolean;
  onClick?: () => void;
}) {
  return (
    <div
      onClick={onClick}
      className={cn(
        'relative overflow-hidden rounded-2xl border border-hairline bg-surface-2',
        'shadow-[inset_0_1px_0_rgba(255,255,255,0.07),inset_0_-16px_28px_rgba(0,0,0,0.35)]',
        hero && 'bg-[radial-gradient(120%_90%_at_100%_-10%,rgba(240,160,80,0.18),transparent_52%),linear-gradient(#111,#111)]',
        onClick && 'press cursor-pointer',
        className,
      )}
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
      {children}
    </div>
  );
}
