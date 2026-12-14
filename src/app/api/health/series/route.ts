import { NextResponse } from 'next/server';
import { easternToday } from '@/lib/dates';
import { metricByKey, parseSeriesRange } from '@/lib/healthMetrics';
import { buildSeries, parseHealthDay, rangeStart } from '@/lib/healthRead';
import { HEALTH_USER_ID, NO_STORE, healthDb, requireHealthUser } from '@/lib/healthServer';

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
  const since = rangeStart(range, today);
  const { data, error } = await healthDb()
    .from('health_logs')
    .select(`log_date, ${metric.key}`)
    .eq('user_id', HEALTH_USER_ID)
    .gte('log_date', since)
    .lte('log_date', today)
    .order('log_date', { ascending: true })
    .limit(2000);

  if (error) return NextResponse.json({ error: error.message }, { status: 500, ...NO_STORE });

  const days = ((data ?? []) as unknown as Record<string, unknown>[]).map(parseHealthDay);
  const series = buildSeries(days, metric.key, range, today);
  return NextResponse.json(series, NO_STORE);
}
