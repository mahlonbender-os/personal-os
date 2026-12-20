import { NextResponse } from 'next/server';
import { easternToday } from '@/lib/dates';
import { fetchAllPages } from '@/lib/healthQuery';
import { HEALTH_USER_ID, NO_STORE, healthDb, requireHealthUser } from '@/lib/healthServer';
import {
  buildHealthTrends,
  toHealthTrendRow,
  trendQueryStart,
  parseHealthRange,
  type HealthLogInput,
} from '@/lib/healthTrends';

export const dynamic = 'force-dynamic';

const COLUMNS = [
  'log_date',
  'steps',
  'active_calories',
  'activity_minutes',
  'distance_km',
  'flights_climbed',
  'stand_hours',
  'sleep_total_hours',
  'sleep_duration_minutes',
  'resting_heart_rate',
  'hrv',
  'heart_rate_avg',
  'spo2',
  'respiratory_rate',
  'vo2_max',
].join(', ');

export async function GET(req: Request) {
  const denied = await requireHealthUser();
  if (denied) return denied;

  const requested = new URL(req.url).searchParams.get('range');
  const range = requested == null || requested === '' ? '30D' : parseHealthRange(requested);
  if (!range) {
    return NextResponse.json({ error: 'Range must be 30D, 90D, or 1Y' }, { status: 400, ...NO_STORE });
  }

  const today = easternToday();
  const since = trendQueryStart(range, today);

  const { rows, error } = await fetchAllPages<HealthLogInput>(async (from, to) => {
    const result = await healthDb()
      .from('health_logs')
      .select(COLUMNS)
      .eq('user_id', HEALTH_USER_ID)
      .gte('log_date', since)
      .lte('log_date', today)
      .order('log_date', { ascending: true })
      .range(from, to);
    return { data: (result.data ?? []) as unknown as HealthLogInput[], error: result.error };
  });

  if (error) return NextResponse.json({ error }, { status: 500, ...NO_STORE });

  return NextResponse.json(buildHealthTrends(rows.map(toHealthTrendRow), range, today), NO_STORE);
}
