/**
 * Unit checks for Build 6 health helpers.
 *
 *   npx --yes tsx --tsconfig tsconfig.json scripts/health-build6-check.ts
 */
import assert from 'node:assert/strict';
import { deriveSleepInBedHours, planHealthIngest, toKilometers } from '../src/lib/healthIngest';
import { epley1rm, exercisePrs, type LiftSession, type LiftSet } from '../src/lib/healthLifts';
import { gymDayDates, mergeOutdoorWalkSegments } from '../src/lib/healthWorkouts';
import type { WorkoutRecord } from '../src/lib/healthMetrics';

const results: string[] = [];
function pass(name: string) {
  results.push(`PASS ${name}`);
}

function close(actual: number, expected: number, label: string) {
  assert.ok(Math.abs(actual - expected) < 0.02, `${label}: ${actual} vs ${expected}`);
}

function workout(partial: Partial<WorkoutRecord> & Pick<WorkoutRecord, 'id' | 'workout_type' | 'started_at' | 'workout_date'>): WorkoutRecord {
  return {
    workout_uuid: partial.id,
    ended_at: partial.ended_at ?? null,
    duration_seconds: partial.duration_seconds ?? 1200,
    active_kcal: partial.active_kcal ?? 80,
    total_kcal: partial.total_kcal ?? 100,
    distance_mi: partial.distance_mi ?? 1,
    avg_heart_rate: partial.avg_heart_rate ?? 110,
    min_heart_rate: partial.min_heart_rate ?? 90,
    max_heart_rate: partial.max_heart_rate ?? 130,
    elevation_up_ft: partial.elevation_up_ft ?? 10,
    is_indoor: partial.is_indoor ?? false,
    source_name: partial.source_name ?? 'Watch',
    ...partial,
  };
}

close(toKilometers(2, 'km', 10000), 2, 'explicit km stays km even with steps');
close(toKilometers(2, 'kilometer'), 2, 'explicit kilometer stays km');
close(toKilometers(2, 'mi'), 2 * 1.609344, 'miles convert to km');
close(toKilometers(2, 'Miles'), 2 * 1.609344, 'Miles label converts');
close(toKilometers(5, '', 10000), 5 * 1.609344, 'missing units + mile/step ratio convert');
close(toKilometers(8.5, '', 10000), 8.5, 'missing units + km/step ratio stay km');
close(toKilometers(8.5, 'steps', 10000), 8.5, 'unrecognized units use the step ratio');
pass('distance unit fix keeps km, converts miles, and infers missing units from steps');

const missingMileUnits = planHealthIngest({
  data: {
    metrics: [
      {
        name: 'walking_running_distance',
        data: [{ date: '2026-12-16 12:00:00 -0500', qty: 5 }],
      },
      {
        name: 'step_count',
        units: 'count',
        data: [{ date: '2026-12-16 12:00:00 -0500', qty: 10000 }],
      },
    ],
  },
});
close(Number(missingMileUnits.logs[0]?.distance_km), 5 * 1.609344, 'HAE miles without units store km');

const missingKmUnits = planHealthIngest({
  data: {
    metrics: [
      {
        name: 'walking_running_distance',
        data: [{ date: '2026-12-17 12:00:00 -0500', qty: 8.5 }],
      },
      {
        name: 'step_count',
        units: 'count',
        data: [{ date: '2026-12-17 12:00:00 -0500', qty: 10000 }],
      },
    ],
  },
});
close(Number(missingKmUnits.logs[0]?.distance_km), 8.5, 'HAE km without units stay km');

const kmUnits = planHealthIngest({
  data: {
    metrics: [
      {
        name: 'walking_running_distance',
        units: 'km',
        data: [{ date: '2026-12-16 12:00:00 -0500', qty: 3 }],
      },
    ],
  },
});
close(Number(kmUnits.logs[0]?.distance_km), 3, 'explicit km payload stays km');
pass('ingest stores true kilometers for live HAE distance');

assert.equal(deriveSleepInBedHours(null, 7.1, 0.4), 7.5);
assert.equal(deriveSleepInBedHours(null, 7.03, null), 7.03);
assert.equal(deriveSleepInBedHours(8.2, 7.1, 0.4), 8.2);
const sleepPlan = planHealthIngest({
  data: {
    metrics: [
      {
        name: 'sleep_analysis',
        units: 'hr',
        data: [{ date: '2026-12-19 07:00:00 -0500', core: 4.2, rem: 1.5, deep: 1.3, awake: 0.4 }],
      },
    ],
  },
});
assert.equal(sleepPlan.logs[0]?.sleep_total_hours, 7);
assert.equal(sleepPlan.logs[0]?.sleep_in_bed_hours, 7.4);
pass('Time in Bed derives from asleep plus awake when InBed is missing');

const merged = mergeOutdoorWalkSegments([
  workout({
    id: 'a',
    workout_type: 'Outdoor Walk',
    workout_date: '2026-12-16',
    started_at: '2026-12-16T22:00:00.000Z',
    ended_at: '2026-12-16T22:20:00.000Z',
    duration_seconds: 1200,
    distance_mi: 1.1,
  }),
  workout({
    id: 'b',
    workout_type: 'Outdoor Walk',
    workout_date: '2026-12-16',
    started_at: '2026-12-16T22:28:00.000Z',
    ended_at: '2026-12-16T22:48:00.000Z',
    duration_seconds: 1200,
    distance_mi: 1.0,
  }),
  workout({
    id: 'c',
    workout_type: 'Outdoor Walk',
    workout_date: '2026-12-16',
    started_at: '2026-12-16T23:10:00.000Z',
    ended_at: '2026-12-16T23:30:00.000Z',
    duration_seconds: 1200,
    distance_mi: 0.9,
  }),
  workout({
    id: 'other',
    workout_type: 'Other',
    workout_date: '2026-12-16',
    started_at: '2026-12-16T18:00:00.000Z',
    ended_at: '2026-12-16T18:10:00.000Z',
  }),
]);
assert.equal(merged.length, 2);
const combined = merged.find((row) => row.id === 'a');
assert.ok(combined);
assert.equal(combined.merged_count, 2);
close(Number(combined.distance_mi), 2.1, 'merged walk distance');
assert.equal(merged.some((row) => row.workout_type === 'Other'), false);
pass('outdoor walk segments within 10 minutes merge and Other is dropped');

assert.deepEqual(
  gymDayDates([
    workout({
      id: 'gym',
      workout_type: 'Traditional Strength Training',
      workout_date: '2026-12-16',
      started_at: '2026-12-16T21:48:58.000Z',
      is_indoor: true,
    }),
  ], ['2026-12-17']),
  ['2026-12-16', '2026-12-17'],
);
pass('gym-day counts include lift-session dates with no Watch workout');

assert.equal(epley1rm(200, 1), 200);
close(epley1rm(200, 10), 200 * (1 + 10 / 30), 'Epley 10 reps');

const sessions: LiftSession[] = [
  {
    id: 's1',
    session_date: '2026-11-16',
    workout_type: 'Strength',
    name: 'Upper A',
    duration_minutes: 50,
    calories_burned: 300,
    distance_miles: null,
    avg_heart_rate: 120,
    notes: null,
  },
  {
    id: 's2',
    session_date: '2026-12-01',
    workout_type: 'Strength',
    name: 'Upper A',
    duration_minutes: 50,
    calories_burned: 310,
    distance_miles: null,
    avg_heart_rate: 122,
    notes: null,
  },
];
const sets: LiftSet[] = [
  {
    id: 'set1',
    session_id: 's1',
    exercise_name: 'Iso-Lateral Back',
    set_number: 1,
    reps: 10,
    weight_lbs: 147,
    notes: null,
    muscle_group: 'Back',
  },
  {
    id: 'set2',
    session_id: 's2',
    exercise_name: 'Iso-Lateral Back',
    set_number: 1,
    reps: 10,
    weight_lbs: 147,
    notes: null,
    muscle_group: 'Back',
  },
];
const prs = exercisePrs(sessions, sets);
assert.equal(prs.length, 1);
assert.equal(prs[0].session_date, '2026-11-16');
assert.equal(prs[0].weight_lbs, 147);
pass('Epley PR ties keep the earliest original date');

results.forEach((line) => console.log(line));
