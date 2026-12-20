'use client';

import { useEffect, useState } from 'react';
import { Chart } from '@/components/ui/Chart';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { Activity } from 'lucide-react';
import { freshFetch } from '@/lib/freshFetch';
import { formatEasternMonthDay } from '@/lib/dates';
import { formatHealthValue, metricByKey, SERIES_RANGES, type SeriesPayload, type SeriesRange } from '@/lib/healthMetrics';
import { isSeriesPayload } from '@/lib/healthRead';
import { parseHealthNumber } from '@/lib/healthTrends';

const SERIES_PREFIX = 'health-series-v2:';

function cacheKey(metric: string, range: SeriesRange): string {
  return `${SERIES_PREFIX}${metric}:${range}`;
}

function readSeries(metric: string, range: SeriesRange): SeriesPayload | null {
  try {
    const raw = localStorage.getItem(cacheKey(metric, range));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { v?: number; payload?: unknown };
    if (parsed.v !== 1 || !isSeriesPayload(parsed.payload)) return null;
    if (parsed.payload.metric !== metric || parsed.payload.range !== range) return null;
    return parsed.payload;
  } catch {
    return null;
  }
}

function writeSeries(payload: SeriesPayload) {
  try {
    localStorage.setItem(cacheKey(payload.metric, payload.range), JSON.stringify({ v: 1, payload }));
  } catch {
    // A full cache should not block the chart.
  }
}

function shown(value: number | null, payload: SeriesPayload): string {
  if (value == null) return '—';
  const parsed = parseHealthNumber(value);
  if (parsed == null) return '—';
  return formatHealthValue(parsed, payload);
}

export function MetricDetail({ metricKey }: { metricKey: string }) {
  const metric = metricByKey(metricKey);
  const [range, setRange] = useState<SeriesRange>('M');
  const [payload, setPayload] = useState<SeriesPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!metric) return;
    let cancelled = false;
    const cached = readSeries(metric.key, range);
    setPayload(cached);
    setLoading(!cached);
    (async () => {
      try {
        const res = await freshFetch(`/api/health/series?metric=${encodeURIComponent(metric.key)}&range=${range}`);
        if (cancelled) return;
        if (!res.ok) {
          if (!cached) setPayload(null);
          return;
        }
        const json: unknown = await res.json();
        if (!isSeriesPayload(json) || json.metric !== metric.key || json.range !== range) return;
        setPayload(json);
        writeSeries(json);
      } catch {
        if (!cached && !cancelled) setPayload(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [metric, range]);

  if (!metric) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1">
        {SERIES_RANGES.map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => setRange(id)}
            className={`press rounded-full border px-2.5 py-1 t-micro font-semibold ${
              range === id ? 'border-amber/40 bg-amber/15 text-amber' : 'border-hairline text-muted'
            }`}
          >
            {id}
          </button>
        ))}
      </div>
      {loading && !payload ? <Skeleton className="h-36 w-full rounded-xl" /> : null}
      {payload && payload.points.length > 0 ? (
        <Chart
          points={payload.points}
          color={metric.color}
          ariaLabel={metric.label}
          formatValue={(value) => formatHealthValue(value, metric)}
          overlay={payload.rolling && payload.rolling.length > 1
            ? { points: payload.rolling, color: 'var(--text-secondary)' }
            : undefined}
        />
      ) : null}
      {payload?.rolling && payload.rolling.length > 1 ? (
        <p className="t-micro text-muted">Dashed line is the 7-day rolling average.</p>
      ) : null}
      {!loading && payload && payload.points.length === 0 ? (
        <EmptyState icon={Activity} sentence="No readings in this range." />
      ) : null}
      {payload ? (
        <>
          <div className="grid grid-cols-3 gap-2">
            {([
              ['Min', payload.min],
              ['Avg', payload.avg],
              ['Max', payload.max],
            ] as const).map(([label, value]) => (
              <div key={label} className="rounded-xl border border-hairline bg-surface-3 px-2 py-3 text-center">
                <p className="t-micro text-muted">{label}</p>
                <p className="t-body-sm mt-1 font-mono text-white">{shown(value, payload)}</p>
                {metric.unit ? <p className="t-micro text-muted">{metric.unit}</p> : null}
              </div>
            ))}
          </div>
          {payload.latest ? (
            <p className="t-caption text-secondary">
              Latest {shown(payload.latest.value, payload)}{metric.unit ? ` ${metric.unit}` : ''} on {formatEasternMonthDay(payload.latest.date)}
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

export function clearSeriesCache() {
  try {
    Object.keys(localStorage).forEach((key) => {
      if (key.startsWith(SERIES_PREFIX)) localStorage.removeItem(key);
    });
  } catch {
    // Private mode can block storage.
  }
}
