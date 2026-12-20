/**
 * Exercises the health ingest route with a metrics payload and a workouts-only payload.
 * The Supabase client is mocked. Nothing is written to a database.
 *
 *   npx --yes tsx --tsconfig tsconfig.json scripts/health-ingest-check.ts
 */
import assert from 'node:assert/strict';
import { POST } from '../src/app/api/ingest/health/route';
import type { HealthIngestDb, OverlapWorkoutRow } from '../src/lib/healthIngest';
import { setHealthIngestClientForTests } from '../src/lib/healthIngestDb';
import { HEALTH_USER_ID } from '../src/lib/healthUser';

process.env.HEALTH_INGEST_SECRET = 'test-secret';

type Call = { table: string; row: Record<string, unknown>; onConflict: string };

function install(failDates = new Set<string>(), overlaps: OverlapWorkoutRow[] = []): Call[] {
  const calls: Call[] = [];
  const db: HealthIngestDb = {
    from(table: string) {
      return {
        async upsert(values, options) {
          calls.push({ table, row: values, onConflict: options.onConflict });
          if (table === 'health_logs' && failDates.has(String(values.log_date))) {
            return { error: { message: 'boom' } };
          }
          return { error: null };
        },
      };
    },
    async findOverlappingWorkouts({ workoutType, startedAt, windowMs }) {
      const start = new Date(startedAt).getTime();
      const data = overlaps.filter((row) => {
        if (row.workout_type !== workoutType) return false;
        const other = new Date(row.started_at).getTime();
        return Number.isFinite(start) && Number.isFinite(other) && Math.abs(other - start) <= windowMs;
      });
      return { data, error: null };
    },
  };
  setHealthIngestClientForTests(() => db);
  return calls;
}

function post(body: unknown, secret = 'test-secret') {
  return POST(new Request('http://localhost/api/ingest/health', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${secret}`,
      'content-type': 'application/json',
      'x-ingest-secret': 'should-not-be-logged',
    },
    body: JSON.stringify(body),
  }));
}

function close(actual: number, expected: number, label: string) {
  assert.ok(Math.abs(actual - expected) < 0.02, `${label}: ${actual} vs ${expected}`);
}

const logs: string[] = [];
const originalLog = console.log;
console.log = (...args: unknown[]) => {
  logs.push(args.map((item) => String(item)).join(' '));
};

const results: string[] = [];
function pass(name: string) {
  results.push(`PASS ${name}`);
}

async function main() {
  const calls = install();

  const denied = await post({ data: { workouts: [{ name: 'Run', start: '2024-06-01 07:00:00 -0400' }] } }, 'nope');
  assert.equal(denied.status, 401);
  assert.equal(calls.length, 0);
  pass('unauthorized does not touch the database');

  const metricsBody = {
    data: {
      metrics: [
        {
          name: 'walking_running_distance',
          units: 'mi',
          data: [{ date: '2024-06-01 12:00:00 -0400', qty: 2 }],
        },
        {
          name: 'apple_standtime',
          units: 'min',
          data: [{ date: '2024-06-01 12:00:00 -0400', qty: 45 }],
        },
        {
          name: 'apple_move_time',
          units: 'hr',
          data: [{ date: '2024-06-01 12:00:00 -0400', qty: 1 }],
        },
        {
          name: 'time_in_daylight',
          units: 's',
          data: [{ date: '2024-06-01 12:00:00 -0400', qty: 600 }],
        },
        {
          name: 'walking_heart_rate',
          units: 'count/min',
          data: [{ date: '2024-06-01 12:00:00 -0400', qty: 98.4 }],
        },
        {
          name: 'apple_sleeping_wrist_temperature',
          units: 'degC',
          data: [{ date: '2024-06-01 12:00:00 -0400', qty: 0.2 }],
        },
        {
          name: 'waist_circumference',
          units: 'cm',
          data: [{ date: '2024-06-01 12:00:00 -0400', qty: 81.28 }],
        },
        {
          name: 'walking_speed',
          units: 'km/h',
          data: [{ date: '2024-06-01 12:00:00 -0400', qty: 6.4 }],
        },
        {
          name: 'headphone_audio',
          units: 'dB',
          data: [{ date: '2024-06-01 12:00:00 -0400', qty: 70 }],
        },
        {
          name: 'mindful_minutes',
          units: 'min',
          data: [{ date: '2024-06-01 12:00:00 -0400', qty: 12 }],
        },
        {
          name: 'step_count',
          units: 'count',
          data: [
            { date: '2024-06-03 08:00:00 -0400', qty: 1000 },
            { date: '2024-06-04 08:00:00 -0400', qty: null },
          ],
        },
      ],
    },
  };

  calls.length = 0;
  const metricsRes = await post(metricsBody);
  const metricsJson = await metricsRes.json() as { dates_processed: number; dates: string[]; workouts_processed: number };
  assert.equal(metricsRes.status, 200);
  assert.equal(metricsJson.workouts_processed, 0);
  assert.deepEqual(metricsJson.dates.sort(), ['2024-06-01', '2024-06-03']);
  const day = calls.find((call) => call.table === 'health_logs' && call.row.log_date === '2024-06-01');
  assert.ok(day);
  assert.equal(day.row.user_id, HEALTH_USER_ID);
  assert.equal(day.onConflict, 'user_id,log_date');
  close(Number(day.row.distance_km), 2 * 1.609344, 'miles stored as km');
  assert.equal(day.row.stand_minutes, 45);
  assert.equal(day.row.move_minutes, 60);
  assert.equal(day.row.daylight_minutes, 10);
  close(Number(day.row.walking_heart_rate), 98.4, 'walking heart rate');
  close(Number(day.row.wrist_temperature), 0.36, 'wrist delta C to F');
  close(Number(day.row.waist_in), 32, 'waist cm to inches');
  close(Number(day.row.walking_speed_mph), 6.4 * 0.621371, 'speed km/h to mph');
  assert.equal(day.row.headphone_audio_db, 70);
  assert.equal(day.row.mindful_minutes, 12);
  assert.equal('steps' in day.row, false);
  assert.equal('weight_lbs' in day.row, false);
  assert.equal(calls.some((call) => call.row.log_date === '2024-06-04'), false);
  assert.ok(logs.some((line) => line.includes('walking_running_distance')));
  assert.ok(logs.every((line) => !line.includes('test-secret') && !line.includes('should-not-be-logged')));
  pass('metrics payload converts units, omits nulls, skips an empty day');

  calls.length = 0;
  const workoutsBody = {
    data: {
      workouts: [
        {
          id: 'abc-123',
          name: 'Running',
          start: '2024-06-01 07:00:00 -0400',
          end: '2024-06-01 07:40:00 -0400',
          duration: 2400,
          activeEnergyBurned: { qty: 400, units: 'kJ' },
          totalEnergy: { qty: 500, units: 'kcal' },
          distance: { qty: 5, units: 'km' },
          heartRate: { avg: 150.2, min: 100, max: 170 },
          elevationUp: { qty: 30, units: 'm' },
          isIndoor: false,
          source: "Mahlon's Apple Watch",
          route: [{ lat: 1, lon: 2 }],
        },
        {
          name: 'Walking',
          start: '2024-06-02 08:00:00 -0400',
          end: '2024-06-02 08:30:00 -0400',
          duration: 1800,
        },
      ],
    },
  };
  const workoutRes = await post(workoutsBody);
  const workoutJson = await workoutRes.json() as { workouts_processed: number; dates_processed: number };
  assert.equal(workoutRes.status, 200);
  assert.equal(workoutJson.dates_processed, 0);
  assert.equal(workoutJson.workouts_processed, 2);
  assert.equal(calls.filter((call) => call.table === 'health_logs').length, 0);
  const run = calls.find((call) => call.row.workout_uuid === 'abc-123');
  assert.ok(run);
  assert.equal(run.table, 'health_workouts');
  assert.equal(run.onConflict, 'user_id,workout_uuid');
  assert.equal(run.row.user_id, HEALTH_USER_ID);
  assert.equal(run.row.workout_type, 'Running');
  assert.equal(run.row.workout_date, '2024-06-01');
  assert.equal(run.row.started_at, '2024-06-01T11:00:00.000Z');
  assert.equal(run.row.duration_seconds, 2400);
  assert.equal(run.row.is_indoor, false);
  close(Number(run.row.active_kcal), 400 / 4.184, 'kJ to kcal');
  assert.equal(run.row.total_kcal, 500);
  close(Number(run.row.distance_mi), 5 * 0.621371, 'km to miles');
  close(Number(run.row.elevation_up_ft), 30 * 3.280839895, 'meters to feet');
  assert.equal(run.row.avg_heart_rate, 150.2);
  assert.equal('route' in run.row, false);
  assert.equal(JSON.stringify(run.row).includes('"lat"'), false);
  const walk = calls.find((call) => call.row.workout_type === 'Walking');
  assert.ok(walk);
  assert.equal(walk.row.workout_uuid, 'Walking|2024-06-02 08:00:00 -0400');
  assert.equal(walk.row.user_id, HEALTH_USER_ID);
  pass('workouts-only payload upserts workouts and does not write a health log');

  calls.length = 0;
  const otherRes = await post({
    data: {
      workouts: [
        { name: 'Other', start: '2024-06-03 08:00:00 -0400', end: '2024-06-03 08:10:00 -0400' },
        { name: 'HKWorkoutActivityTypeOther', start: '2024-06-03 09:00:00 -0400' },
        { id: 'keep-walk', name: 'Outdoor Walk', start: '2024-06-03 10:00:00 -0400', end: '2024-06-03 10:25:00 -0400' },
      ],
    },
  });
  const otherJson = await otherRes.json() as { workouts_processed: number };
  assert.equal(otherJson.workouts_processed, 1);
  assert.equal(calls.filter((call) => call.table === 'health_workouts').length, 1);
  assert.equal(calls[0]?.row.workout_type, 'Outdoor Walk');
  pass('Other workouts are skipped');

  const overlapCalls = install(new Set(), [{
    workout_uuid: 'export|Outdoor Walk|2024-06-03T14:00:00.000Z',
    workout_type: 'Outdoor Walk',
    started_at: '2024-06-03T14:00:00.000Z',
  }]);
  const overlapRes = await post({
    data: {
      workouts: [
        {
          id: 'healthkit-uuid-1',
          name: 'Outdoor Walk',
          start: '2024-06-03 10:01:00 -0400',
          end: '2024-06-03 10:26:00 -0400',
        },
      ],
    },
  });
  const overlapJson = await overlapRes.json() as { workouts_processed: number; workouts_skipped: string[] };
  assert.equal(overlapJson.workouts_processed, 0);
  assert.deepEqual(overlapJson.workouts_skipped, ['healthkit-uuid-1']);
  assert.equal(overlapCalls.filter((call) => call.table === 'health_workouts').length, 0);
  pass('live HealthKit UUID does not duplicate a workout within 2 minutes');

  calls.length = 0;
  const split = install(new Set(['2024-06-01']));
  const splitRes = await post({
    data: {
      metrics: [
        {
          name: 'step_count',
          units: 'count',
          data: [
            { date: '2024-06-01 08:00:00 -0400', qty: 10 },
            { date: '2024-06-02 08:00:00 -0400', qty: 20 },
          ],
        },
      ],
    },
  });
  const splitJson = await splitRes.json() as { ok: boolean; dates: string[]; errors: string[] };
  assert.equal(splitJson.ok, false);
  assert.deepEqual(splitJson.errors, ['2024-06-01']);
  assert.deepEqual(splitJson.dates, ['2024-06-02']);
  assert.equal(split.filter((call) => call.table === 'health_logs').length, 2);
  pass('one failed day does not block the rest of the batch');

  console.log = originalLog;
  setHealthIngestClientForTests(null);
  results.forEach((line) => originalLog(line));
}

main().catch((error) => {
  console.log = originalLog;
  setHealthIngestClientForTests(null);
  originalLog(error);
  process.exit(1);
});
