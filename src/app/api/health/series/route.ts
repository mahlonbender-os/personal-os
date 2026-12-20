import { NextResponse } from 'next/server';
import { addCalendarDays, easternToday } from '@/lib/dates';
import { metricByKey, parseSeriesRange } from '@/lib/healthMetrics';
import { loadHealthDays } from '@/lib/healthLoad';
import { buildSeries, rangeStart, ROLLING_METRIC_KEYS } from '@/lib/healthRead';
import { NO_STORE, requireHealthUser } from '@/lib/healthServer';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const denied = await requireHealthUser();
  if (denied) return denied;

  const url = new URL(request.url);
  const key = url.searchParams.get('metric') || '';
  const range = parseSeriesRange(url.searchParams.get('range'));
  const metric = metricByKey(key);
  if (!metric || !range) {
    return NextResponse.json({ error: 'metric and range are required' }, { status: 400, ...NO_STORE });
  }

  const today = easternToday();
  const since = ROLLING_METRIC_KEYS.has(metric.key)
    ? addCalendarDays(rangeStart(range, today), -6)
    : rangeStart(range, today);
  const { days, error } = await loadHealthDays(today, since);
  if (error) return NextResponse.json({ error }, { status: 500, ...NO_STORE });

  const series = buildSeries(days, metric.key, range, today);
  return NextResponse.json(series, NO_STORE);
}
