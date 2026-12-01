'use client';

import type { ReactNode } from 'react';

/** Grouped iOS settings section: rounded rows on #2c2c2e. */
export function FormSection({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      {title ? (
        <p className="px-4 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-[#555]">{title}</p>
      ) : null}
      <div className="min-w-0 overflow-hidden rounded-xl bg-[#2c2c2e]">{children}</div>
    </div>
  );
}

export function FormError({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return <p className="px-1 font-mono text-xs text-[#ef4444]">{children}</p>;
}
