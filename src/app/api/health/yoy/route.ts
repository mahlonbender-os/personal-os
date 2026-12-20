import { NextResponse } from 'next/server';
import { easternToday } from '@/lib/dates';
import { loadHealthDays, loadHealthWorkouts, loadLiftSessions } from '@/lib/healthLoad';
import { buildYearOverYear } from '@/lib/healthYoy';
import { NO_STORE, requireHealthUser } from '@/lib/healthServer';

export const dynamic = 'force-dynamic';

export async function GET() {
  const denied = await requireHealthUser();
  if (denied) return denied;

  const today = easternToday();
  const [logs, workouts, lifts] = await Promise.all([
    loadHealthDays(today),
    loadHealthWorkouts(today),
    loadLiftSessions(),
  ]);
  const error = logs.error || workouts.error || lifts.error;
  if (error) return NextResponse.json({ error }, { status: 500, ...NO_STORE });

  return NextResponse.json(
    buildYearOverYear(
      logs.days,
      workouts.workouts,
      lifts.sessions.map((session) => session.session_date),
      Number(today.slice(0, 4)),
    ),
    NO_STORE,
  );
}
