import { healthLogSelect } from '@/lib/healthMetrics';
import { parseHealthDay, parseWorkout, type HealthDay } from '@/lib/healthRead';
import { fetchAllPages } from '@/lib/healthQuery';
import { HEALTH_USER_ID, healthDb } from '@/lib/healthServer';
import type { WorkoutRecord } from '@/lib/healthMetrics';
import { parseLiftSession, parseLiftSet, type LiftSession, type LiftSet } from '@/lib/healthLifts';

const WORKOUT_COLUMNS = [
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

export async function loadHealthDays(today: string, since?: string): Promise<{ days: HealthDay[]; error: string | null }> {
  const { rows, error } = await fetchAllPages<Record<string, unknown>>(async (from, to) => {
    let query = healthDb()
      .from('health_logs')
      .select(healthLogSelect())
      .eq('user_id', HEALTH_USER_ID)
      .lte('log_date', today)
      .order('log_date', { ascending: true })
      .range(from, to);
    if (since) query = query.gte('log_date', since);
    const result = await query;
    return { data: (result.data ?? []) as unknown as Record<string, unknown>[], error: result.error };
  });
  return { days: rows.map(parseHealthDay), error };
}

export async function loadHealthWorkouts(today: string): Promise<{ workouts: WorkoutRecord[]; error: string | null }> {
  const { rows, error } = await fetchAllPages<Record<string, unknown>>(async (from, to) => {
    const result = await healthDb()
      .from('health_workouts')
      .select(WORKOUT_COLUMNS)
      .eq('user_id', HEALTH_USER_ID)
      .lte('workout_date', today)
      .order('started_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to);
    return { data: (result.data ?? []) as unknown as Record<string, unknown>[], error: result.error };
  });
  return { workouts: rows.map(parseWorkout), error };
}

export async function loadLiftSessions(): Promise<{ sessions: LiftSession[]; error: string | null }> {
  const { rows, error } = await fetchAllPages<Record<string, unknown>>(async (from, to) => {
    const result = await healthDb()
      .from('workout_sessions')
      .select('id, session_date, workout_type, name, duration_minutes, calories_burned, distance_miles, avg_heart_rate, notes')
      .eq('user_id', HEALTH_USER_ID)
      .order('session_date', { ascending: true })
      .order('id', { ascending: true })
      .range(from, to);
    return { data: (result.data ?? []) as unknown as Record<string, unknown>[], error: result.error };
  });
  return { sessions: rows.map(parseLiftSession), error };
}

export async function loadLiftSets(): Promise<{ sets: LiftSet[]; error: string | null }> {
  const { rows, error } = await fetchAllPages<Record<string, unknown>>(async (from, to) => {
    const result = await healthDb()
      .from('workout_sets')
      .select('id, session_id, exercise_name, set_number, reps, weight_lbs, notes, muscle_group')
      .eq('user_id', HEALTH_USER_ID)
      .order('id', { ascending: true })
      .range(from, to);
    return { data: (result.data ?? []) as unknown as Record<string, unknown>[], error: result.error };
  });
  return { sets: rows.map(parseLiftSet), error };
}

export { WORKOUT_COLUMNS };
