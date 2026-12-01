import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { createClient } from '@supabase/supabase-js';
import { addCalendarDays, easternToday } from '@/lib/dates';
import { parseHealthNumber } from '@/lib/healthTrends';

export const dynamic = 'force-dynamic';

const USER_ID = 'b0572935-26c9-44b5-8645-229bf5b78743';

const NO_STORE = { headers: { 'Cache-Control': 'no-store' } };

/** NUMERIC columns. Supabase returns them as strings; parseFloat keeps the value. */
const METRIC_FIELDS = [
  'steps',
  'active_calories',
  'total_calories',
  'bmr',
  'distance_km',
  'flights_climbed',
  'activity_minutes',
  'stand_hours',
  'sleep_duration_minutes',
  'sleep_total_hours',
  'sleep_core_hours',
  'sleep_deep_hours',
  'sleep_rem_hours',
  'sleep_awake_hours',
  'sleep_in_bed_hours',
  'heart_rate_avg',
  'heart_rate_min',
  'heart_rate_max',
  'resting_heart_rate',
  'hrv',
  'weight_lbs',
  'bmi',
  'body_fat_pct',
  'lean_body_mass_lbs',
  'vo2_max',
  'spo2',
  'respiratory_rate',
  'blood_pressure_systolic',
  'blood_pressure_diastolic',
  'blood_glucose',
  'body_temperature',
  'water_ml',
  'calories_dietary',
  'protein_g',
  'carbs_g',
  'fat_g',
] as const;

type MetricField = (typeof METRIC_FIELDS)[number];
type HealthLogRow = { log_date: string } & Record<MetricField, number | null>;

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
    .select(`
      log_date,
      steps,
      active_calories,
      total_calories,
      bmr,
      distance_km,
      flights_climbed,
      activity_minutes,
      stand_hours,
      sleep_duration_minutes,
      sleep_total_hours,
      sleep_core_hours,
      sleep_deep_hours,
      sleep_rem_hours,
      sleep_awake_hours,
      sleep_in_bed_hours,
      heart_rate_avg,
      heart_rate_min,
      heart_rate_max,
      resting_heart_rate,
      hrv,
      weight_lbs,
      bmi,
      body_fat_pct,
      lean_body_mass_lbs,
      vo2_max,
      spo2,
      respiratory_rate,
      blood_pressure_systolic,
      blood_pressure_diastolic,
      blood_glucose,
      body_temperature,
      water_ml,
      calories_dietary,
      protein_g,
      carbs_g,
      fat_g
    `)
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
