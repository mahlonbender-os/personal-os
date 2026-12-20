import { NextResponse } from 'next/server';
import { easternToday } from '@/lib/dates';
import { loadHealthWorkouts, loadLiftSessions, WORKOUT_COLUMNS } from '@/lib/healthLoad';
import { parseWorkout } from '@/lib/healthRead';
import {
  countInRange,
  gymDayDates,
  isOtherWorkoutType,
  mergeOutdoorWalkSegments,
  monthWindow,
  outdoorWalks,
  weekWindow,
} from '@/lib/healthWorkouts';
import { HEALTH_USER_ID, NO_STORE, healthDb, requireHealthUser } from '@/lib/healthServer';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const denied = await requireHealthUser();
  if (denied) return denied;

  const id = new URL(request.url).searchParams.get('id');
  const today = easternToday();

  if (id) {
    const { data, error } = await healthDb()
      .from('health_workouts')
      .select(WORKOUT_COLUMNS)
      .eq('user_id', HEALTH_USER_ID)
      .eq('id', id)
      .maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500, ...NO_STORE });
    if (!data) return NextResponse.json({ error: 'Not found' }, { status: 404, ...NO_STORE });
    const workout = parseWorkout(data as unknown as Record<string, unknown>);
    if (isOtherWorkoutType(workout.workout_type)) {
      return NextResponse.json({ error: 'Not found' }, { status: 404, ...NO_STORE });
    }
    return NextResponse.json({ workout }, NO_STORE);
  }

  const [{ workouts, error }, lifts] = await Promise.all([
    loadHealthWorkouts(today),
    loadLiftSessions(),
  ]);
  if (error || lifts.error) {
    return NextResponse.json({ error: error || lifts.error }, { status: 500, ...NO_STORE });
  }

  const display = mergeOutdoorWalkSegments(workouts);
  const week = weekWindow(today);
  const month = monthWindow(today);
  const gymDates = gymDayDates(workouts, lifts.sessions.map((session) => session.session_date));
  const walks = outdoorWalks(workouts);

  return NextResponse.json({
    workouts: display.slice(0, 300),
    counts: {
      week_gym_days: countInRange(gymDates, week.from, week.to),
      week_walks: walks.filter((walk) => walk.workout_date >= week.from && walk.workout_date <= week.to).length,
      month_gym_days: countInRange(gymDates, month.from, month.to),
      month_walks: walks.filter((walk) => walk.workout_date >= month.from && walk.workout_date <= month.to).length,
      total: display.length,
    },
  }, NO_STORE);
}
