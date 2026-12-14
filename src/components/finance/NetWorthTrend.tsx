'use client';

import { useMemo, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Chart, CHART_RANGES } from '@/components/ui/Chart';
import { money } from '@/lib/money';

export interface NetWorthPoint {
  date: string;
  net_worth: number;
  mahlon_net_worth?: number;
}

export function NetWorthTrend({
  points,
  source,
}: {
  points: NetWorthPoint[];
  source?: 'daily' | 'balances';
}) {
  const [range, setRange] = useState('All');
  const shown = useMemo(
    () => points
      .filter((point) => point && /^\d{4}-\d{2}-\d{2}/.test(point.date) && Number.isFinite(Number(point.net_worth)))
      .map((point) => ({ date: point.date.slice(0, 10), value: Number(point.net_worth) })),
    [points],
  );
  const mahlon = useMemo(
    () => points
      .filter((point) => point && Number.isFinite(Number(point.mahlon_net_worth)))
      .map((point) => ({ date: String(point.date).slice(0, 10), value: Number(point.mahlon_net_worth) })),
    [points],
  );

  return (
    <Card className="p-4">
      <p className="t-label mb-3 text-muted">Net worth trend</p>
      <Chart
        points={shown}
        overlay={mahlon.length ? { points: mahlon, color: 'var(--green)' } : undefined}
        formatValue={money}
        ranges={CHART_RANGES.map((item) => ({ ...item }))}
        range={range}
        onRange={setRange}
        ariaLabel="Net worth trend"
      />
      <p className="t-micro mt-2 text-muted">
        {source === 'daily'
          ? 'Daily snapshots. Dashed line is Mahlon only when that balance is on file.'
          : 'Month-end history from the finance sheet, until daily snapshots arrive.'}
      </p>
    </Card>
  );
}
