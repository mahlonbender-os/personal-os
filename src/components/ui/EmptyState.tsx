'use client';

import type { LucideIcon } from 'lucide-react';
import { ICON_STROKE } from '@/components/ui/icons';

export function EmptyState({
  icon: Icon,
  sentence,
  action,
}: {
  icon: LucideIcon;
  sentence: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="px-4 py-8 text-center">
      <Icon strokeWidth={ICON_STROKE} className="mx-auto mb-3 text-muted" size={26} />
      <p className="t-body-sm text-secondary">{sentence}</p>
      {action ? (
        <button
          type="button"
          onClick={action.onClick}
          className="press mt-4 rounded-xl bg-amber px-4 py-2 text-sm font-semibold text-black"
        >
          {action.label}
        </button>
      ) : null}
    </div>
  );
}
