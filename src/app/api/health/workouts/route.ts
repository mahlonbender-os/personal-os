import { NextResponse } from 'next/server';
import { easternToday } from '@/lib/dates';
import { parseWorkout } from '@/lib/healthRead';
import { HEALTH_USER_ID, NO_STORE, healthDb, requireHealthUser } from '@/lib/healthServer';

export const dynamic = 'force-dynamic';

const COLUMNS = [
  'id',
  'workout_uuid',
  'workout_date',
  'started_at',
  'ended_at',
  'workout_type',
  'duration_seconds',
  'active_kcal',
  'total_kcal',
  'distance_mi',
  'avg_heart_rate',
  'min_heart_rate',
  'max_heart_rate',
  'elevation_up_ft',
  'is_indoor',
  'source_name',
].join(', ');

export async function GET(request: Request) {
  const denied = await requireHealthUser();
  if (denied) return denied;

  const id = new URL(request.url).searchParams.get('id');
  const today = easternToday();
  const query = healthDb()
    .from('health_workouts')
    .select(COLUMNS)
    .eq('user_id', HEALTH_USER_ID);

  if (id) {
    const { data, error } = await query.eq('id', id).maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500, ...NO_STORE });
    if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404, ...NO_STORE });
    return NextResponse.json({ workout: parseWorkout(data as unknown as Record<string, unknown>) }, NO_STORE);
  }

  const { data, error } = await query
    .lte('workout_date', today)
    .order('started_at', { ascending: false })
    .limit(300);

  if (error) return NextResponse.json({ error: error.message }, { status: 500, ...NO_STORE });

  const workouts = ((data ?? []) as unknown as Record<string, unknown>[]).map(parseWorkout);
  return NextResponse.json({ workouts }, NO_STORE);
}
