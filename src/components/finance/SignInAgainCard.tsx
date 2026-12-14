'use client';

import { signIn } from 'next-auth/react';
import { Card } from '@/components/ui/Card';
import type { GateCode } from '@/lib/lastGood';

export function savedStamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Saved earlier';
  const formatted = date.toLocaleString('en-US', {
    timeZone: 'America/New_York',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  return `Saved ${formatted}`;
}

export function SignInAgainCard({ code }: { code: GateCode }) {
  if (code === 'sheet_unavailable') {
    return (
      <Card className="p-4">
        <p className="text-sm text-secondary">Couldn&apos;t reach your finance sheet. Pull down to retry.</p>
      </Card>
    );
  }
  return (
    <Card className="p-4">
      <p className="text-sm text-secondary">Google sign-in expired. Sign in again to refresh your finance numbers.</p>
      <button
        type="button"
        onClick={() => signIn('google', { callbackUrl: '/finance' })}
        className="mt-3 text-sm font-semibold text-amber"
      >
        Sign in again
      </button>
    </Card>
  );
}
