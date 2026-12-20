'use client';

import { Card } from '@/components/ui/Card';
import type { YoyPayload } from '@/lib/healthYoy';

function fmt(value: number | null, digits = 0): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return value.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function YearCompare({ payload }: { payload: YoyPayload }) {
  const years = [...payload.years].sort((a, b) => b.year - a.year);
  return (
    <section className="space-y-3">
      <p className="t-label px-1 text-muted">Year over year</p>
      <Card className="overflow-hidden">
        <div className="grid grid-cols-5 gap-1 border-b border-hairline px-3 py-2">
          <p className="t-micro text-muted">Year</p>
          <p className="t-micro text-right text-muted">Gym</p>
          <p className="t-micro text-right text-muted">Walks</p>
          <p className="t-micro text-right text-muted">Steps</p>
          <p className="t-micro text-right text-muted">Workouts</p>
        </div>
        {years.map((row) => {
          const current = row.year === payload.current_year || row.year === payload.current_year + 1;
          const peak = row.year === payload.peak_year;
          return (
            <div
              key={row.year}
              className={`grid grid-cols-5 gap-1 px-3 py-2 ${current ? 'bg-amber/10' : ''}`}
            >
              <p className={`t-caption font-mono ${current ? 'text-amber' : 'text-white'}`}>
                {row.year}
                {peak ? <span className="t-micro ml-1 text-muted">peak</span> : null}
              </p>
              <p className="t-caption text-right font-mono text-white">{row.gym_days}</p>
              <p className="t-caption text-right font-mono text-white">{row.outdoor_walk_days}</p>
              <p className="t-caption text-right font-mono text-white">{fmt(row.avg_daily_steps)}</p>
              <p className="t-caption text-right font-mono text-white">{row.workout_count}</p>
            </div>
          );
        })}
      </Card>
      <p className="t-micro px-1 text-muted">
        Gym days and outdoor walk days are distinct dates. Other workouts are excluded.
        {payload.peak_year ? ` ${payload.peak_year} is the prior gym-day peak.` : ''}
      </p>
    </section>
  );
}
