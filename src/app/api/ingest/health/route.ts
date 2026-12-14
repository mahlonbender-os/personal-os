import { NextResponse } from 'next/server';
import { planHealthIngest } from '@/lib/healthIngest';
import { healthIngestDb } from '@/lib/healthIngestDb';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const authHeader = request.headers.get('authorization');
  const bearerSecret = authHeader?.replace(/^Bearer\s+/i, '').trim();
  const customSecret = request.headers.get('x-ingest-secret');
  const provided = bearerSecret || customSecret;

  if (provided !== process.env.HEALTH_INGEST_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const plan = planHealthIngest(body);
  console.log('[health ingest] metric names', plan.metricNames.join(', ') || '(none)');
  console.log('[health ingest] workout types', plan.workoutTypes.join(', ') || '(none)');

  const supabase = healthIngestDb();

  if (plan.mode === 'flat') {
    if (plan.flatSkipped || plan.logs.length === 0) {
      return NextResponse.json({
        ok: true,
        skipped: true,
        log_date: plan.flatDate,
        source: 'apple_watch_shortcut',
      });
    }
    const { error } = await supabase
      .from('health_logs')
      .upsert(plan.logs[0], { onConflict: 'user_id,log_date' });
    if (error) {
      console.error('[health ingest] Supabase error:', error.message);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, log_date: plan.flatDate, source: 'apple_watch_shortcut' });
  }

  const upserted: string[] = [];
  const errors: string[] = [];
  for (const record of plan.logs) {
    const logDate = String(record.log_date || '');
    const { error } = await supabase
      .from('health_logs')
      .upsert(record, { onConflict: 'user_id,log_date' });
    if (error) {
      console.error(`[health ingest] Supabase error for ${logDate}:`, error.message);
      errors.push(logDate);
    } else {
      upserted.push(logDate);
    }
  }

  const workoutUpserted: string[] = [];
  const workoutErrors: string[] = [];
  for (const record of plan.workouts) {
    const key = String(record.workout_uuid || '');
    const { error } = await supabase
      .from('health_workouts')
      .upsert(record, { onConflict: 'user_id,workout_uuid' });
    if (error) {
      console.error(`[health ingest] workout error for ${key}:`, error.message);
      workoutErrors.push(key);
    } else {
      workoutUpserted.push(key);
    }
  }

  return NextResponse.json({
    ok: errors.length === 0 && workoutErrors.length === 0,
    dates_processed: upserted.length,
    dates: upserted,
    errors,
    workouts_processed: workoutUpserted.length,
    workouts: workoutUpserted,
    workout_errors: workoutErrors,
  });
}
