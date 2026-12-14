'use client';

import { Fuel } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Bars, Chart } from '@/components/ui/Chart';
import { CountUp } from '@/components/ui/CountUp';
import { EmptyState } from '@/components/ui/EmptyState';
import { money } from '@/lib/money';
import { formatEasternMonthDay } from '@/lib/dates';
import type { analyzeFuel } from '@/lib/fuelStats';

type Stats = ReturnType<typeof analyzeFuel>;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export default function FuelInsights({ stats }: { stats: Stats }) {
  if (stats.rows.length === 0) {
    return (
      <Card>
        <EmptyState icon={Fuel} sentence="No fill-ups logged yet." />
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <Card hero className="p-4">
        <p className="t-label text-muted">Fuel</p>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <div>
            <p className="t-num-card text-white">
              {stats.lifetimeMpg != null ? <CountUp value={stats.lifetimeMpg} format={(n) => n.toFixed(1)} /> : '—'}
            </p>
            <p className="t-micro text-muted">Lifetime mpg</p>
          </div>
          <div>
            <p className="t-num-card text-white">{stats.costPerMile != null ? money(stats.costPerMile) : '—'}</p>
            <p className="t-micro text-muted">Per mile</p>
          </div>
          <div>
            <p className="t-num-card text-white">{money(stats.yearSpend)}</p>
            <p className="t-micro text-muted">This year</p>
          </div>
        </div>
        {(stats.best || stats.worst) ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {stats.best ? (
              <span className="rounded-full bg-money/15 px-2.5 py-1 t-micro font-semibold text-money">
                Best {stats.best.mpg.toFixed(1)} mpg · {formatEasternMonthDay(stats.best.date)}
              </span>
            ) : null}
            {stats.worst ? (
              <span className="rounded-full bg-debt/15 px-2.5 py-1 t-micro font-semibold text-debt">
                Worst {stats.worst.mpg.toFixed(1)} mpg · {formatEasternMonthDay(stats.worst.date)}
              </span>
            ) : null}
          </div>
        ) : null}
      </Card>

      <Card className="p-4">
        <p className="t-label mb-2 text-muted">Price per gallon</p>
        <Chart points={stats.pricePoints} formatValue={(value) => `$${value.toFixed(3)}`} ariaLabel="Price per gallon" height={120} />
      </Card>

      <Card className="p-4">
        <p className="t-label mb-2 text-muted">Miles per gallon</p>
        <Chart
          points={stats.mpgPoints}
          overlay={{ points: stats.rolling, color: 'var(--text-secondary)' }}
          formatValue={(value) => `${value.toFixed(1)} mpg`}
          ariaLabel="Miles per gallon"
          height={120}
        />
        <p className="t-micro mt-1 text-muted">Dashed line is a 5-tank rolling average.</p>
      </Card>

      <Card className="p-4">
        <p className="t-label mb-2 text-muted">Monthly spend</p>
        <Bars
          groups={stats.monthly.map((month) => ({
            label: MONTHS[(Number(month.month.slice(5, 7)) || 1) - 1] || month.month,
            bars: [{ value: month.value, color: 'var(--amber)' }],
          }))}
          formatValue={money}
        />
      </Card>

      <Card className="overflow-hidden">
        <div className="px-4 py-3">
          <p className="t-label text-muted">Stations</p>
        </div>
        {stats.leaderboard.length === 0 ? (
          <EmptyState icon={Fuel} sentence="No station names on these fill-ups." />
        ) : stats.leaderboard.slice(0, 8).map((station) => (
          <div key={station.name} className="flex items-center gap-3 border-t border-hairline px-4 py-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-3 font-mono text-[13px] text-amber">
              {station.name.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="t-body-sm truncate text-white">{station.name}</p>
              <p className="t-micro text-muted">{station.fills} fills{station.avgPrice != null ? ` · $${station.avgPrice.toFixed(3)}/gal` : ''}</p>
            </div>
            <p className="shrink-0 font-mono text-[15px] text-secondary">{money(station.spend)}</p>
          </div>
        ))}
      </Card>
    </div>
  );
}
