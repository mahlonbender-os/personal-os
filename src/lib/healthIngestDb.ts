import { createClient } from '@supabase/supabase-js';
import type { HealthIngestDb, OverlapWorkoutRow } from '@/lib/healthIngest';

function defaultDb(): HealthIngestDb {
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  );
  return {
    from(table: string) {
      return {
        upsert(values, options) {
          return client.from(table).upsert(values, options) as unknown as Promise<{ error: { message: string } | null }>;
        },
      };
    },
    async findOverlappingWorkouts({ userId, workoutType, startedAt, windowMs }) {
      const startMs = new Date(startedAt).getTime();
      if (!Number.isFinite(startMs)) {
        return { data: [], error: { message: 'Invalid started_at' } };
      }
      const from = new Date(startMs - windowMs).toISOString();
      const to = new Date(startMs + windowMs).toISOString();
      const { data, error } = await client
        .from('health_workouts')
        .select('workout_uuid, workout_type, started_at')
        .eq('user_id', userId)
        .eq('workout_type', workoutType)
        .gte('started_at', from)
        .lte('started_at', to);
      return {
        data: ((data ?? []) as OverlapWorkoutRow[]),
        error: error ? { message: error.message } : null,
      };
    },
  };
}

let clientFactory: () => HealthIngestDb = defaultDb;

/** Tests inject a fake client so the route can run without a database. */
export function setHealthIngestClientForTests(next: (() => HealthIngestDb) | null) {
  clientFactory = next ?? defaultDb;
}

export function healthIngestDb(): HealthIngestDb {
  return clientFactory();
}
