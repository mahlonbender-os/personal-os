'use client';

import { Chart, type ChartPoint } from '@/components/ui/Chart';
import { formatAxisDate } from '@/lib/dates';

export interface TrendPoint {
  date: string;
  value: number;
}

export default function TrendLine({
  points,
  color,
  label,
  formatValue,
}: {
  points: TrendPoint[];
  color: string;
  label: string;
  formatValue: (value: number) => string;
  withYear?: boolean;
}) {
  const shown: ChartPoint[] = points
    .filter((point) => Number.isFinite(point.value) && point.date)
    .map((point) => ({ date: point.date.slice(0, 10), value: point.value }));

  if (shown.length === 0) {
    return <p className="t-micro py-6 text-center text-muted">Not enough history to chart</p>;
  }

  if (shown.length === 1) {
    return (
      <div className="py-6 text-center">
        <p className="font-mono text-[15px]" style={{ color }}>{formatValue(shown[0].value)}</p>
        <p className="t-micro mt-1 text-muted">{formatAxisDate(shown[0].date, false)}</p>
      </div>
    );
  }

  return (
    <Chart
      points={shown}
      color={color}
      formatValue={formatValue}
      ariaLabel={label}
      height={120}
    />
  );
}
