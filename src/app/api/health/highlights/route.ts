import { NextResponse } from 'next/server';
import { addCalendarDays, easternToday } from '@/lib/dates';
import { healthLogSelect } from '@/lib/healthMetrics';
import { buildHighlights, parseHealthDay } from '@/lib/healthRead';
import { HEALTH_USER_ID, NO_STORE, healthDb, requireHealthUser } from '@/lib/healthServer';

export const dynamic = 'force-dynamic';

export async function GET() {
  const denied = await requireHealthUser();
  if (denied) return denied;

  const today = easternToday();
  const since = addCalendarDays(today, -89);
  const { data, error } = await healthDb()
    .from('health_logs')
    .select(healthLogSelect())
    .eq('user_id', HEALTH_USER_ID)
    .gte('log_date', since)
    .lte('log_date', today)
    .order('log_date', { ascending: true })
    .limit(200);

  if (error) return NextResponse.json({ error: error.message }, { status: 500, ...NO_STORE });

  const days = ((data ?? []) as unknown as Record<string, unknown>[]).map(parseHealthDay);
  return NextResponse.json({ cards: buildHighlights(days, today) }, NO_STORE);
}
