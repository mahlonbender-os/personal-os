import { addCalendarDays, weekStart } from '@/lib/dates';
import type { HealthDay } from '@/lib/healthRead';
import {
  countInRange,
  gymDayDates,
  monthWindow,
  outdoorWalks,
  weekWindow,
} from '@/lib/healthWorkouts';
import type { WorkoutRecord } from '@/lib/healthMetrics';

/** Activity ring goals. Change these in one place when the targets move. */
export const ACTIVITY_GOALS = {
  moveKcal: 800,
  exerciseMinutes: 30,
  standHours: 12,
} as const;

export const GYM_PLAN_START = '2027-01-04';
export const GYM_HOLD_THROUGH = '2026-12-28';
export const DELOAD_WEEK_STARTS = ['2027-01-25', '2027-02-22', '2027-03-22'] as const;
export const WALK_TARGET_MIN = 4;
export const WALK_TARGET_MAX = 5;
export const SLEEP_IN_BED_GOAL = 7.5;
export const SLEEP_ASLEEP_GOAL = 7;
export const SLEEP_NIGHTS_GOAL = 5;
export const WEIGHT_GOAL_LBS = 230.5;
export const WEIGHT_GOAL_DATE = '2027-03-28';
export const WEIGHT_CHECKPOINTS = [
  { date: '2027-01-31', lbs: 238.5 },
  { date: '2027-02-28', lbs: 234.5 },
  { date: '2027-03-28', lbs: 230.5 },
] as const;

export type GoalTrackerPayload = {
  date: string;
  week_start: string;
  gym: {
    days: number;
    target: number;
    deload: boolean;
    month_days: number;
  };
  walks: {
    count: number;
    target_min: number;
    target_max: number;
    month_count: number;
  };
  sleep: {
    nights_hit: number;
    nights_in_bed: number;
    nights_asleep: number;
    target_nights: number;
    in_bed_goal: number;
    asleep_goal: number;
  };
  weight: {
    rolling_7: number | null;
    latest: number | null;
    latest_date: string | null;
    goal_lbs: number;
    goal_date: string;
    next_checkpoint: { date: string; lbs: number } | null;
    checkpoints: { date: string; lbs: number }[];
  };
};

export function gymTargetForWeek(weekMonday: string): { target: number; deload: boolean } {
  if ((DELOAD_WEEK_STARTS as readonly string[]).includes(weekMonday)) {
    return { target: 3, deload: true };
  }
  if (weekMonday >= GYM_PLAN_START) return { target: 4, deload: false };
  return { target: 3, deload: false };
}

function sleepInBed(day: HealthDay): number | null {
  if (day.values.sleep_in_bed_hours != null) return day.values.sleep_in_bed_hours;
  if (day.values.sleep_total_hours == null) return null;
  return Number((day.values.sleep_total_hours + (day.values.sleep_awake_hours ?? 0)).toFixed(2));
}

function rollingWeight(days: HealthDay[], today: string): { avg: number | null; latest: number | null; latestDate: string | null } {
  const from = addCalendarDays(today, -6);
  const window = days
    .filter((day) => day.log_date >= from && day.log_date <= today && day.values.weight_lbs != null)
    .map((day) => day.values.weight_lbs as number);
  const latestDay = [...days]
    .filter((day) => day.log_date <= today && day.values.weight_lbs != null)
    .sort((a, b) => b.log_date.localeCompare(a.log_date))[0];
  return {
    avg: window.length ? window.reduce((sum, value) => sum + value, 0) / window.length : null,
    latest: latestDay?.values.weight_lbs ?? null,
    latestDate: latestDay?.log_date ?? null,
  };
}

export function buildGoalTracker(
  days: HealthDay[],
  workouts: WorkoutRecord[],
  liftDates: string[],
  today: string,
): GoalTrackerPayload {
  const week = weekWindow(today);
  const month = monthWindow(today);
  const gymDates = gymDayDates(workouts, liftDates);
  const walks = outdoorWalks(workouts);
  const gym = gymTargetForWeek(week.from);

  let nightsHit = 0;
  let nightsInBed = 0;
  let nightsAsleep = 0;
  for (const day of days) {
    if (day.log_date < week.from || day.log_date > week.to || day.log_date > today) continue;
    const asleep = day.values.sleep_total_hours;
    const inBed = sleepInBed(day);
    const inBedHit = inBed != null && inBed >= SLEEP_IN_BED_GOAL;
    const asleepHit = asleep != null && asleep >= SLEEP_ASLEEP_GOAL;
    if (inBedHit) nightsInBed += 1;
    if (asleepHit) nightsAsleep += 1;
    if (inBedHit && asleepHit) nightsHit += 1;
  }

  const weight = rollingWeight(days, today);
  const next = WEIGHT_CHECKPOINTS.find((checkpoint) => checkpoint.date >= today) ?? WEIGHT_CHECKPOINTS[WEIGHT_CHECKPOINTS.length - 1];

  return {
    date: today,
    week_start: weekStart(today),
    gym: {
      days: countInRange(gymDates, week.from, week.to),
      target: gym.target,
      deload: gym.deload,
      month_days: countInRange(gymDates, month.from, month.to),
    },
    walks: {
      count: walks.filter((walk) => walk.workout_date >= week.from && walk.workout_date <= week.to && walk.workout_date <= today).length,
      target_min: WALK_TARGET_MIN,
      target_max: WALK_TARGET_MAX,
      month_count: walks.filter((walk) => walk.workout_date >= month.from && walk.workout_date <= month.to).length,
    },
    sleep: {
      nights_hit: nightsHit,
      nights_in_bed: nightsInBed,
      nights_asleep: nightsAsleep,
      target_nights: SLEEP_NIGHTS_GOAL,
      in_bed_goal: SLEEP_IN_BED_GOAL,
      asleep_goal: SLEEP_ASLEEP_GOAL,
    },
    weight: {
      rolling_7: weight.avg,
      latest: weight.latest,
      latest_date: weight.latestDate,
      goal_lbs: WEIGHT_GOAL_LBS,
      goal_date: WEIGHT_GOAL_DATE,
      next_checkpoint: next ?? null,
      checkpoints: WEIGHT_CHECKPOINTS.map((checkpoint) => ({ ...checkpoint })),
    },
  };
}

export function isGoalTrackerPayload(value: unknown): value is GoalTrackerPayload {
  if (!value || typeof value !== 'object') return false;
  const payload = value as GoalTrackerPayload;
  return Boolean(payload.gym && payload.walks && payload.sleep && payload.weight && /^\d{4}-\d{2}-\d{2}$/.test(payload.date || ''));
}
