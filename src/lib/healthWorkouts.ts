import { addCalendarDays, weekStart } from '@/lib/dates';
import type { WorkoutRecord } from '@/lib/healthMetrics';
import { isOtherWorkoutType } from '@/lib/healthIngest';

export const WALK_MERGE_MS = 10 * 60 * 1000;

export type CountedWorkout = WorkoutRecord & {
  merged_count?: number;
  segment_ids?: string[];
};

export function isOutdoorWalkOrRun(workout: Pick<WorkoutRecord, 'workout_type' | 'is_indoor'>): boolean {
  if (isOtherWorkoutType(workout.workout_type)) return false;
  if (workout.is_indoor === true) return false;
  const name = workout.workout_type.toLowerCase();
  if (name.includes('indoor')) return false;
  return name.includes('walk') || name.includes('run') || name.includes('jog') || name.includes('hik');
}

export function isGymWorkout(workout: Pick<WorkoutRecord, 'workout_type' | 'is_indoor'>): boolean {
  if (isOtherWorkoutType(workout.workout_type)) return false;
  return !isOutdoorWalkOrRun(workout);
}

function startMs(workout: WorkoutRecord): number {
  const value = new Date(workout.started_at).getTime();
  return Number.isFinite(value) ? value : 0;
}

function endMs(workout: WorkoutRecord): number {
  if (workout.ended_at) {
    const value = new Date(workout.ended_at).getTime();
    if (Number.isFinite(value)) return value;
  }
  const duration = workout.duration_seconds;
  if (duration != null && Number.isFinite(duration)) return startMs(workout) + duration * 1000;
  return startMs(workout);
}

function addNullable(a: number | null, b: number | null): number | null {
  if (a == null && b == null) return null;
  return (a ?? 0) + (b ?? 0);
}

function mergePair(left: CountedWorkout, right: CountedWorkout): CountedWorkout {
  const leftDur = left.duration_seconds ?? 0;
  const rightDur = right.duration_seconds ?? 0;
  const totalDur = leftDur + rightDur;
  const weightedHr = (() => {
    if (left.avg_heart_rate == null && right.avg_heart_rate == null) return null;
    if (left.avg_heart_rate == null) return right.avg_heart_rate;
    if (right.avg_heart_rate == null) return left.avg_heart_rate;
    if (totalDur <= 0) return (left.avg_heart_rate + right.avg_heart_rate) / 2;
    return (left.avg_heart_rate * leftDur + right.avg_heart_rate * rightDur) / totalDur;
  })();
  return {
    ...left,
    ended_at: right.ended_at ?? left.ended_at,
    duration_seconds: totalDur || left.duration_seconds,
    active_kcal: addNullable(left.active_kcal, right.active_kcal),
    total_kcal: addNullable(left.total_kcal, right.total_kcal),
    distance_mi: addNullable(left.distance_mi, right.distance_mi),
    avg_heart_rate: weightedHr == null ? null : Math.round(weightedHr),
    min_heart_rate: left.min_heart_rate == null
      ? right.min_heart_rate
      : right.min_heart_rate == null
        ? left.min_heart_rate
        : Math.min(left.min_heart_rate, right.min_heart_rate),
    max_heart_rate: left.max_heart_rate == null
      ? right.max_heart_rate
      : right.max_heart_rate == null
        ? left.max_heart_rate
        : Math.max(left.max_heart_rate, right.max_heart_rate),
    elevation_up_ft: addNullable(left.elevation_up_ft, right.elevation_up_ft),
    merged_count: (left.merged_count ?? 1) + (right.merged_count ?? 1),
    segment_ids: [...(left.segment_ids ?? [left.id]), ...(right.segment_ids ?? [right.id])],
  };
}

/** Merge split outdoor walk/run segments when the next start is within 10 minutes of the previous end. */
export function mergeOutdoorWalkSegments(workouts: WorkoutRecord[]): CountedWorkout[] {
  const kept = workouts.filter((workout) => !isOtherWorkoutType(workout.workout_type));
  const outdoor = kept
    .filter((workout) => isOutdoorWalkOrRun(workout))
    .sort((a, b) => startMs(a) - startMs(b) || a.id.localeCompare(b.id));
  const rest = kept.filter((workout) => !isOutdoorWalkOrRun(workout));

  const merged: CountedWorkout[] = [];
  for (const workout of outdoor) {
    const prev = merged[merged.length - 1];
    if (
      prev
      && prev.workout_type === workout.workout_type
      && startMs(workout) - endMs(prev) <= WALK_MERGE_MS
    ) {
      merged[merged.length - 1] = mergePair(prev, workout);
    } else {
      merged.push({ ...workout, merged_count: 1, segment_ids: [workout.id] });
    }
  }

  return [...rest, ...merged].sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)));
}

export function gymDayDates(workouts: WorkoutRecord[], extraDates: string[] = []): string[] {
  const dates = new Set<string>();
  for (const workout of workouts) {
    if (!isGymWorkout(workout)) continue;
    if (workout.workout_date) dates.add(workout.workout_date);
  }
  for (const date of extraDates) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) dates.add(date);
  }
  return Array.from(dates).sort();
}

export function outdoorWalks(workouts: WorkoutRecord[]): CountedWorkout[] {
  return mergeOutdoorWalkSegments(workouts).filter((workout) => isOutdoorWalkOrRun(workout));
}

export function outdoorWalkDayDates(workouts: WorkoutRecord[]): string[] {
  const dates = new Set(outdoorWalks(workouts).map((workout) => workout.workout_date).filter(Boolean));
  return Array.from(dates).sort();
}

export function countInRange(dates: string[], from: string, to: string): number {
  return dates.filter((date) => date >= from && date <= to).length;
}

export function weekWindow(today: string): { from: string; to: string } {
  const from = weekStart(today);
  return { from, to: addCalendarDays(from, 6) };
}

export function monthWindow(today: string): { from: string; to: string } {
  return { from: `${today.slice(0, 7)}-01`, to: today };
}

export { isOtherWorkoutType };
