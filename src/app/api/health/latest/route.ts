import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { createClient } from '@supabase/supabase-js';
import { addCalendarDays, easternToday } from '@/lib/dates';
import { HEALTH_METRIC_KEYS, healthLogSelect } from '@/lib/healthMetrics';
import { parseHealthNumber } from '@/lib/healthTrends';

export const dynamic = 'force-dynamic';

const USER_ID = 'b0572935-26c9-44b5-8645-229bf5b78743';

const NO_STORE = { headers: { 'Cache-Control': 'no-store' } };

/** NUMERIC columns. Supabase returns them as strings; parseFloat keeps the value. */
const METRIC_FIELDS = HEALTH_METRIC_KEYS;

type HealthLogRow = { log_date: string; [field: string]: number | null | string };

function parseLog(row: Record<string, unknown>): HealthLogRow {
  const log = { log_date: String(row.log_date ?? '').slice(0, 10) } as HealthLogRow;
  for (const field of METRIC_FIELDS) {
    const parsed = parseHealthNumber(row[field]);
    log[field] = parsed;
  }
  return log;
}

function hasAnyMetric(row: HealthLogRow): boolean {
  return METRIC_FIELDS.some((field) => row[field] !== null);
}

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, ...NO_STORE });

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const today = easternToday();
  const since = addCalendarDays(today, -30);

  const { data, error } = await supabase
    .from('health_logs')
    .select(healthLogSelect())
    .eq('user_id', USER_ID)
    .gte('log_date', since)
    .lte('log_date', today)
    .order('log_date', { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500, ...NO_STORE });
  }

  const rows = ((data ?? []) as unknown as Record<string, unknown>[]).map(parseLog).filter(hasAnyMetric);
  const todayRow = rows.find((row) => row.log_date === today);
  const latest = todayRow ?? rows[0] ?? null;
  const history = rows.slice(0, 7).reverse();

  return NextResponse.json({
    log: latest,
    latest,
    history,
    all: rows,
    asOf: latest?.log_date ?? null,
    isToday: latest?.log_date === today,
  }, NO_STORE);
}
